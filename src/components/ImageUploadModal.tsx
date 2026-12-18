import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { AlertCircle, CheckCircle2, Crop, Loader2, Trash2, Upload, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import {
  deriveLabelFromFilename,
  parseTagsInput,
  prepareCardImage,
  type ProcessedCardImage,
} from '../lib/imageProcessor';
import { supabase } from '../lib/supabase';
import { DEFAULT_SQUARE_CROP, type SquareCropParams } from '../lib/validation';
import type { Tables } from '../types/database';
import ImageCropModal from './ImageCropModal';

export type ImageRow = Tables<'images'>;

interface StagedItem {
  localId: string;
  file: File;
  fileName: string;
  label: string;
  tagsRaw: string;
  crop: SquareCropParams;
  processed: ProcessedCardImage;
}

interface ImageUploadModalProps {
  open: boolean;
  initialFiles?: File[];
  onConsumedInitialFiles?: () => void;
  onClose: () => void;
  onUploaded: (created: ImageRow[]) => void;
}

export default function ImageUploadModal({
  open,
  initialFiles,
  onConsumedInitialFiles,
  onClose,
  onUploaded,
}: ImageUploadModalProps) {
  const { user } = useAuth();
  const { mounted, state } = useAnimatedPresence(open, 160);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<StagedItem[]>([]);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [croppingItemId, setCroppingItemId] = useState<string | null>(null);

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setError(null);
    setProcessing(true);

    const errors: string[] = [];
    const staged: StagedItem[] = [];

    for (const file of files) {
      try {
        const processed = await prepareCardImage(file, DEFAULT_SQUARE_CROP);
        staged.push({
          localId: crypto.randomUUID(),
          file,
          fileName: file.name,
          label: deriveLabelFromFilename(file.name),
          tagsRaw: '',
          crop: { ...DEFAULT_SQUARE_CROP },
          processed,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Failed to process ${file.name}`);
      }
    }

    if (errors.length > 0) {
      setError(errors.join(' '));
    }

    if (staged.length > 0) {
      setItems((prev) => [...prev, ...staged]);
    }
    setProcessing(false);
  }, []);

  // Ingest page-level dropped files when opened via drag-and-drop
  useEffect(() => {
    if (open && initialFiles && initialFiles.length > 0) {
      void addFiles(initialFiles);
      onConsumedInitialFiles?.();
    }
  }, [open, initialFiles, addFiles, onConsumedInitialFiles]);

  // Clean up object URLs on unmount or close
  useEffect(() => {
    if (!open) {
      setItems((prev) => {
        prev.forEach((item) => URL.revokeObjectURL(item.processed.previewUrl));
        return [];
      });
      setCroppingItemId(null);
      setError(null);
      setUploading(false);
      setUploadProgress({ done: 0, total: 0 });
    }
  }, [open]);

  if (!mounted) return null;

  const croppingItem = croppingItemId
    ? items.find((i) => i.localId === croppingItemId) ?? null
    : null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void addFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files) {
      void addFiles(e.dataTransfer.files);
    }
  };

  const removeItem = (localId: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target) URL.revokeObjectURL(target.processed.previewUrl);
      return prev.filter((i) => i.localId !== localId);
    });
  };

  const updateItem = (localId: string, patch: Partial<Pick<StagedItem, 'label' | 'tagsRaw'>>) => {
    setItems((prev) => prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item)));
  };

  const handleApplyCrop = async (nextCrop: SquareCropParams) => {
    if (!croppingItem) return;
    const targetId = croppingItem.localId;
    const targetFile = croppingItem.file;
    setCroppingItemId(null);

    try {
      const reprocessed = await prepareCardImage(targetFile, nextCrop);
      setItems((prev) =>
        prev.map((item) => {
          if (item.localId !== targetId) return item;
          URL.revokeObjectURL(item.processed.previewUrl);
          return {
            ...item,
            crop: nextCrop,
            processed: reprocessed,
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply crop.');
    }
  };

  const handleUploadAll = async () => {
    if (!user || items.length === 0) return;

    const invalidItem = items.find((i) => i.label.trim().length === 0);
    if (invalidItem) {
      setError('Every image needs a card label before uploading.');
      return;
    }

    setError(null);
    setUploading(true);
    setUploadProgress({ done: 0, total: items.length });

    const createdRows: ImageRow[] = [];
    const failedErrors: string[] = [];

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const storagePath = `${user.id}/${crypto.randomUUID()}.${item.processed.ext}`;

      const { error: uploadError } = await supabase.storage
        .from('card-images')
        .upload(storagePath, item.processed.blob, {
          contentType: item.processed.mimeType,
          upsert: false,
        });

      if (uploadError) {
        failedErrors.push(`${item.label}: ${uploadError.message}`);
        continue;
      }

      const { data: inserted, error: dbError } = await supabase
        .from('images')
        .insert({
          owner_id: user.id,
          label: item.label.trim().slice(0, 60),
          storage_path: storagePath,
          tags: parseTagsInput(item.tagsRaw),
        })
        .select('*')
        .single();

      if (dbError || !inserted) {
        // Roll back orphaned storage object
        await supabase.storage.from('card-images').remove([storagePath]);
        failedErrors.push(`${item.label}: ${dbError?.message ?? 'Failed to save metadata'}`);
        continue;
      }

      createdRows.push(inserted);
      setUploadProgress({ done: idx + 1, total: items.length });
    }

    setUploading(false);

    if (createdRows.length > 0) {
      onUploaded(createdRows);
    }

    if (failedErrors.length > 0) {
      setError(failedErrors.join(' '));
      // Remove successfully uploaded items from queue
      const uploadedLabels = new Set(createdRows.map((r) => r.label));
      setItems((prev) => prev.filter((item) => !uploadedLabels.has(item.label.trim())));
    } else {
      onClose();
    }
  };

  return (
    <>
      <div
        data-state={state}
        onClick={() => !uploading && !croppingItem && onClose()}
        className="wg-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      >
        <div
          data-state={state}
          onClick={(e) => e.stopPropagation()}
          className="wg-surface wg-modal flex max-h-[90vh] w-full max-w-3xl flex-col shadow-xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border-warm px-6 py-4">
            <div>
              <h2 className="text-xl font-bold text-ink">Upload Custom Card Images</h2>
              <p className="text-xs text-ink-muted">
                Auto-cropped to 512×512 squares — click any thumbnail or Crop to adjust framing.
              </p>
            </div>
            <button
              type="button"
              disabled={uploading}
              onClick={onClose}
              className="rounded-xl p-2 text-ink-muted transition hover:bg-tabletop hover:text-ink disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => !uploading && fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition ${
                dragging
                  ? 'border-cobalt bg-cobalt-soft'
                  : 'border-border-warm bg-tabletop hover:border-cobalt/60 hover:bg-tabletop-deep/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              {processing ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 className="h-7 w-7 animate-spin text-cobalt" />
                  <p className="text-sm font-bold text-ink">Cropping &amp; compressing images...</p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Upload className="h-7 w-7 text-cobalt" />
                  <p className="text-sm font-bold text-ink">
                    Drag &amp; drop photos here, or click to browse
                  </p>
                  <p className="text-xs text-ink-muted">
                    Select multiple files at once · JPEG, PNG, or WebP
                  </p>
                </div>
              )}
            </div>

            {/* Staged Queue */}
            {items.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                    Ready to upload ({items.length})
                  </span>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      items.forEach((i) => URL.revokeObjectURL(i.processed.previewUrl));
                      setItems([]);
                    }}
                    className="text-xs font-semibold text-ink-muted hover:text-coral-dark disabled:opacity-50"
                  >
                    Clear all
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {items.map((item) => (
                    <div
                      key={item.localId}
                      className="flex items-start gap-3 rounded-2xl border border-border-warm bg-tabletop p-3"
                    >
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setCroppingItemId(item.localId)}
                        title="Adjust crop & zoom"
                        className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border-warm bg-card-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-cobalt disabled:opacity-60"
                      >
                        <img
                          src={item.processed.previewUrl}
                          alt={item.label}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                          <Crop className="h-4 w-4 text-white" />
                        </span>
                      </button>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div>
                          <label className="sr-only">Card Label</label>
                          <input
                            type="text"
                            value={item.label}
                            maxLength={60}
                            disabled={uploading}
                            onChange={(e) => updateItem(item.localId, { label: e.target.value })}
                            placeholder="Card label (shown on board)"
                            className="w-full rounded-lg border border-border-warm bg-card-paper px-2.5 py-1.5 text-xs font-bold text-ink outline-none focus:border-cobalt"
                          />
                        </div>
                        <div>
                          <label className="sr-only">Tags</label>
                          <input
                            type="text"
                            value={item.tagsRaw}
                            disabled={uploading}
                            onChange={(e) => updateItem(item.localId, { tagsRaw: e.target.value })}
                            placeholder="Tags (comma separated, optional)"
                            className="w-full rounded-lg border border-border-warm bg-card-paper px-2.5 py-1 text-[11px] text-ink outline-none focus:border-cobalt"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => setCroppingItemId(item.localId)}
                          title="Crop & zoom photo"
                          className="rounded-lg p-1.5 text-ink-muted transition hover:bg-cobalt-soft hover:text-cobalt-dark disabled:opacity-40"
                        >
                          <Crop className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => removeItem(item.localId)}
                          title="Remove from queue"
                          className="rounded-lg p-1.5 text-ink-muted transition hover:bg-coral-soft hover:text-coral-dark disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-border-warm px-6 py-4">
            <div className="text-xs font-medium text-ink-muted">
              {uploading ? (
                <span className="inline-flex items-center gap-1.5 text-cobalt-dark">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading {uploadProgress.done} / {uploadProgress.total}...
                </span>
              ) : items.length > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-sage">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {items.length} {items.length === 1 ? 'photo' : 'photos'} cropped &amp; ready
                </span>
              ) : (
                'All uploads are private to you until added to a shared board or match.'
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={onClose}
                className="rounded-xl border-2 border-border-warm bg-tabletop px-4 py-2 text-xs font-bold text-ink transition hover:bg-tabletop-deep disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploading || processing || items.length === 0}
                onClick={() => void handleUploadAll()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-5 py-2 text-xs font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark disabled:opacity-50"
              >
                {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Upload {items.length > 0 ? `(${items.length})` : ''}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ImageCropModal
        open={Boolean(croppingItem)}
        file={croppingItem?.file ?? null}
        label={croppingItem?.label ?? ''}
        initialCrop={croppingItem?.crop ?? DEFAULT_SQUARE_CROP}
        onClose={() => setCroppingItemId(null)}
        onApply={(nextCrop) => void handleApplyCrop(nextCrop)}
      />
    </>
  );
}
