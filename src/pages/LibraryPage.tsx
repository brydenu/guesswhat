import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CheckSquare,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
  Square,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import ImageUploadModal, { type ImageRow } from '../components/ImageUploadModal';
import { useAuth } from '../contexts/AuthContext';
import { invalidateSignedUrl, useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { parseTagsInput } from '../lib/imageProcessor';
import { supabase } from '../lib/supabase';

interface OwnedBoardOption {
  id: number;
  title: string;
  cover_image_id: number | null;
}

export default function LibraryPage() {
  const { user } = useAuth();
  const [images, setImages] = useState<ImageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [pageDragging, setPageDragging] = useState(false);
  const dragDepthRef = useRef(0);

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editTags, setEditTags] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // Bulk select state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkPanel, setBulkPanel] = useState<'none' | 'board' | 'tags'>('none');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkTagsInput, setBulkTagsInput] = useState('');
  const [ownedBoards, setOwnedBoards] = useState<OwnedBoardOption[]>([]);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [targetBoardId, setTargetBoardId] = useState<string>('');

  const loadImages = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const { data, error: fetchError } = await supabase
      .from('images')
      .select('*')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
    } else {
      setImages(data ?? []);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadImages();
  }, [loadImages]);

  const loadOwnedBoards = useCallback(async () => {
    if (!user) return;
    setLoadingBoards(true);
    const { data } = await supabase
      .from('boards')
      .select('id, title, cover_image_id')
      .eq('owner_id', user.id)
      .order('updated_at', { ascending: false });
    const list = data ?? [];
    setOwnedBoards(list);
    if (list.length > 0 && !targetBoardId) {
      setTargetBoardId(String(list[0].id));
    }
    setLoadingBoards(false);
  }, [user, targetBoardId]);

  const storagePaths = useMemo(() => images.map((img) => img.storage_path), [images]);
  const { urls } = useSignedImageUrls(storagePaths);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const img of images) {
      for (const tag of img.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [images]);

  const filteredImages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return images.filter((img) => {
      if (selectedTag && !img.tags.includes(selectedTag)) return false;
      if (!q) return true;
      return (
        img.label.toLowerCase().includes(q) ||
        img.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [images, search, selectedTag]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds([]);
    setBulkPanel('none');
    setBulkTagsInput('');
  };

  const toggleSelectImage = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllVisible = () => {
    const visibleIds = filteredImages.map((img) => img.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  // Page-level Drag & Drop
  const hasFilePayload = (e: DragEvent) =>
    Array.from(e.dataTransfer.types ?? []).includes('Files');

  const handlePageDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (uploadOpen || !hasFilePayload(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setPageDragging(true);
  };

  const handlePageDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (uploadOpen || !hasFilePayload(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handlePageDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (uploadOpen || !hasFilePayload(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setPageDragging(false);
    }
  };

  const handlePageDrop = (e: DragEvent<HTMLDivElement>) => {
    if (uploadOpen || !hasFilePayload(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setPageDragging(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      setDroppedFiles(files);
      setUploadOpen(true);
    }
  };

  const startEditing = (img: ImageRow) => {
    setEditingId(img.id);
    setEditLabel(img.label);
    setEditTags(img.tags.join(', '));
  };

  const handleSaveEdit = async (id: number) => {
    const cleanLabel = editLabel.trim();
    if (!cleanLabel) return;
    setSavingEdit(true);
    setError(null);

    const parsedTags = parseTagsInput(editTags);
    const { data, error: updateError } = await supabase
      .from('images')
      .update({ label: cleanLabel.slice(0, 60), tags: parsedTags })
      .eq('id', id)
      .select('*')
      .single();

    if (updateError || !data) {
      setError(updateError?.message ?? 'Failed to update image.');
    } else {
      setImages((prev) => prev.map((img) => (img.id === id ? data : img)));
      setEditingId(null);
    }
    setSavingEdit(false);
  };

  const handleDelete = async (img: ImageRow) => {
    const confirmed = window.confirm(
      `Delete "${img.label}"? It will also be removed from any saved boards using it.`
    );
    if (!confirmed) return;

    setDeletingId(img.id);
    setError(null);

    const { data: canDeleteFile } = await supabase.rpc('can_delete_image_storage', {
      p_storage_path: img.storage_path,
    });

    const { error: dbError } = await supabase.from('images').delete().eq('id', img.id);
    if (dbError) {
      setError(dbError.message);
      setDeletingId(null);
      return;
    }

    if (canDeleteFile) {
      await supabase.storage.from('card-images').remove([img.storage_path]);
      invalidateSignedUrl(img.storage_path);
    }
    setImages((prev) => prev.filter((item) => item.id !== img.id));
    setSelectedIds((prev) => prev.filter((id) => id !== img.id));
    setDeletingId(null);
  };

  const handleBulkAddToBoard = async (e: FormEvent) => {
    e.preventDefault();
    const boardIdNum = Number(targetBoardId);
    if (!boardIdNum || selectedIds.length === 0) return;

    setBulkBusy(true);
    setError(null);
    setFeedback(null);

    const { data: existingRows, error: fetchErr } = await supabase
      .from('board_images')
      .select('image_id, position')
      .eq('board_id', boardIdNum);

    if (fetchErr) {
      setError(fetchErr.message);
      setBulkBusy(false);
      return;
    }

    const existingSet = new Set((existingRows ?? []).map((r) => r.image_id));
    let nextPos =
      (existingRows ?? []).reduce((max, r) => Math.max(max, r.position), -1) + 1;

    const toInsert = selectedIds
      .filter((id) => !existingSet.has(id))
      .map((imageId) => ({
        board_id: boardIdNum,
        image_id: imageId,
        position: nextPos++,
      }));

    if (toInsert.length === 0) {
      const boardName = ownedBoards.find((b) => b.id === boardIdNum)?.title ?? 'that board';
      setFeedback(`All selected photos are already on "${boardName}".`);
      setBulkPanel('none');
      setBulkBusy(false);
      return;
    }

    const { error: insertErr } = await supabase.from('board_images').insert(toInsert);
    if (insertErr) {
      setError(insertErr.message);
      setBulkBusy(false);
      return;
    }

    const chosenBoard = ownedBoards.find((b) => b.id === boardIdNum);
    if (chosenBoard && !chosenBoard.cover_image_id) {
      await supabase
        .from('boards')
        .update({ cover_image_id: toInsert[0].image_id })
        .eq('id', boardIdNum);
      setOwnedBoards((prev) =>
        prev.map((b) =>
          b.id === boardIdNum ? { ...b, cover_image_id: toInsert[0].image_id } : b
        )
      );
    }

    setFeedback(
      `Added ${toInsert.length} ${toInsert.length === 1 ? 'photo' : 'photos'} to "${chosenBoard?.title ?? 'board'}".`
    );
    setBulkPanel('none');
    setSelectedIds([]);
    setSelectMode(false);
    setBulkBusy(false);
  };

  const handleBulkAddTags = async (e: FormEvent) => {
    e.preventDefault();
    const newTags = parseTagsInput(bulkTagsInput);
    if (newTags.length === 0 || selectedIds.length === 0) return;

    setBulkBusy(true);
    setError(null);
    setFeedback(null);

    const targets = images.filter((img) => selectedSet.has(img.id));
    const updatedMap = new Map<number, ImageRow>();
    const failures: string[] = [];

    for (const img of targets) {
      const merged = Array.from(new Set([...img.tags, ...newTags])).slice(0, 10);
      const { data, error: updateErr } = await supabase
        .from('images')
        .update({ tags: merged })
        .eq('id', img.id)
        .select('*')
        .single();

      if (updateErr || !data) {
        failures.push(img.label);
      } else {
        updatedMap.set(img.id, data);
      }
    }

    if (updatedMap.size > 0) {
      setImages((prev) => prev.map((img) => updatedMap.get(img.id) ?? img));
    }

    if (failures.length > 0) {
      setError(`Could not update tags for: ${failures.join(', ')}`);
    } else {
      setFeedback(
        `Added ${newTags.map((t) => `#${t}`).join(', ')} to ${updatedMap.size} ${updatedMap.size === 1 ? 'photo' : 'photos'}.`
      );
      setBulkTagsInput('');
      setBulkPanel('none');
      setSelectedIds([]);
      setSelectMode(false);
    }
    setBulkBusy(false);
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    const confirmed = window.confirm(
      `Delete ${selectedIds.length} selected ${selectedIds.length === 1 ? 'photo' : 'photos'}? They will also be removed from saved boards using them.`
    );
    if (!confirmed) return;

    setBulkBusy(true);
    setError(null);
    setFeedback(null);

    const targets = images.filter((img) => selectedSet.has(img.id));
    const deletedIds = new Set<number>();
    const removablePaths: string[] = [];
    const failures: string[] = [];

    for (const img of targets) {
      const { data: canDeleteFile } = await supabase.rpc('can_delete_image_storage', {
        p_storage_path: img.storage_path,
      });

      const { error: dbErr } = await supabase.from('images').delete().eq('id', img.id);
      if (dbErr) {
        failures.push(img.label);
        continue;
      }

      deletedIds.add(img.id);
      if (canDeleteFile) {
        removablePaths.push(img.storage_path);
      }
    }

    if (removablePaths.length > 0) {
      await supabase.storage.from('card-images').remove(removablePaths);
      removablePaths.forEach((p) => invalidateSignedUrl(p));
    }

    if (deletedIds.size > 0) {
      setImages((prev) => prev.filter((img) => !deletedIds.has(img.id)));
    }

    if (failures.length > 0) {
      setError(`Failed to delete: ${failures.join(', ')}`);
    } else {
      setFeedback(
        `Deleted ${deletedIds.size} ${deletedIds.size === 1 ? 'photo' : 'photos'}.`
      );
    }

    exitSelectMode();
    setBulkBusy(false);
  };

  return (
    <div
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
      className={`relative space-y-6 ${selectMode ? 'pb-28' : ''}`}
    >
      {/* Full-Page Drag-and-Drop Overlay */}
      {pageDragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-cobalt/15 p-6 backdrop-blur-[2px]">
          <div className="wg-surface flex max-w-md flex-col items-center gap-3 border-2 border-dashed border-cobalt px-8 py-10 text-center shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-cobalt-soft text-cobalt">
              <Upload className="h-7 w-7" />
            </div>
            <p className="font-display text-lg font-bold text-ink">
              Drop photos to upload
            </p>
            <p className="text-xs text-ink-muted">
              Release to open the uploader and crop or label your custom cards.
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink">Image Library</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Your private collection of custom card photos ({images.length}{' '}
            {images.length === 1 ? 'image' : 'images'}) · drag &amp; drop photos anywhere to upload.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {images.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectMode) {
                  exitSelectMode();
                } else {
                  setEditingId(null);
                  setSelectMode(true);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-3.5 py-2.5 text-xs font-bold transition ${
                selectMode
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-card-paper text-ink hover:bg-tabletop-deep'
              }`}
            >
              <CheckSquare className="h-4 w-4" />
              {selectMode ? 'Done Selecting' : 'Select'}
            </button>
          )}

          {images.length >= 4 && (
            <Link
              to="/boards/new"
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-card-paper px-4 py-2.5 text-xs font-bold text-ink transition hover:bg-tabletop-deep"
            >
              <Layers className="h-4 w-4 text-cobalt" />
              New Board
            </Link>
          )}
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-4 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark"
          >
            <Upload className="h-4 w-4" />
            Upload Photos
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-sage/35 bg-sage-soft px-4 py-3 text-xs font-bold text-sage">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-0.5 hover:bg-black/5"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search & Tag Filter */}
      {images.length > 0 && (
        <div className="space-y-3 rounded-2xl border-2 border-border-warm bg-card-paper p-4 shadow-[var(--shadow-card)]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by card label or tag..."
              className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2 pl-10 pr-4 text-sm font-medium text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="mr-1 h-3.5 w-3.5 text-ink-muted" />
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  selectedTag === null
                    ? 'bg-cobalt text-white'
                    : 'bg-tabletop text-ink-muted hover:text-ink'
                }`}
              >
                All
              </button>
              {allTags.map(([tag, count]) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag((prev) => (prev === tag ? null : tag))}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    selectedTag === tag
                      ? 'bg-cobalt text-white'
                      : 'bg-tabletop text-ink-muted hover:text-ink'
                  }`}
                >
                  #{tag} ({count})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-coral" />
        </div>
      ) : images.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-border-warm bg-card-paper p-12 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-coral-soft text-coral">
            <ImageIcon className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-ink">No custom images yet</h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
            Drag and drop photos here or click below to upload friends, pets, movie characters, or
            inside jokes. Everything stays private unless you share a board or start a match.
          </p>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark"
          >
            <Plus className="h-4 w-4" />
            Upload Your First Photos
          </button>
        </div>
      ) : filteredImages.length === 0 ? (
        <div className="rounded-2xl border-2 border-border-warm bg-card-paper p-8 text-center">
          <p className="text-sm font-bold text-ink">No images match your search.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedTag(null);
            }}
            className="mt-2 text-xs font-bold text-cobalt hover:underline"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {filteredImages.map((img) => {
            const signedUrl = urls[img.storage_path];
            const isEditing = editingId === img.id;
            const isDeleting = deletingId === img.id;
            const isSelected = selectedSet.has(img.id);

            return (
              <div
                key={img.id}
                onClick={() => {
                  if (selectMode) toggleSelectImage(img.id);
                }}
                className={`flex flex-col overflow-hidden rounded-2xl border-2 bg-card-paper shadow-[var(--shadow-card)] transition ${
                  selectMode ? 'cursor-pointer' : ''
                } ${
                  isSelected
                    ? 'border-cobalt ring-2 ring-cobalt/35'
                    : 'border-border-warm'
                }`}
              >
                <div className="relative aspect-square bg-tabletop">
                  {signedUrl ? (
                    <img
                      src={signedUrl}
                      alt={img.label}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-ink-muted">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  )}

                  {selectMode && (
                    <div
                      className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-md border-2 shadow-sm transition ${
                        isSelected
                          ? 'border-cobalt bg-cobalt text-white'
                          : 'border-white/90 bg-black/45 text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </div>
                  )}

                  {!selectMode && !isEditing && (
                    <div className="absolute right-2 top-2 flex gap-1">
                      <button
                        type="button"
                        onClick={() => startEditing(img)}
                        title="Edit label & tags"
                        className="rounded-lg bg-card-paper/90 p-1.5 text-ink shadow-sm backdrop-blur transition hover:bg-cobalt hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(img)}
                        title="Delete image"
                        className="rounded-lg bg-card-paper/90 p-1.5 text-ink shadow-sm backdrop-blur transition hover:bg-coral hover:text-white disabled:opacity-50"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-3">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={editLabel}
                        maxLength={60}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="w-full rounded-lg border border-cobalt bg-tabletop px-2 py-1 text-xs font-bold text-ink outline-none"
                        placeholder="Label"
                      />
                      <input
                        type="text"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        className="w-full rounded-lg border border-border-warm bg-tabletop px-2 py-1 text-[11px] text-ink outline-none"
                        placeholder="tag1, tag2"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-lg border border-border-warm p-1 text-ink-muted hover:text-ink"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={savingEdit || !editLabel.trim()}
                          onClick={() => void handleSaveEdit(img.id)}
                          className="rounded-lg bg-sage p-1 text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {savingEdit ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="truncate text-sm font-bold text-ink" title={img.label}>
                        {img.label}
                      </p>
                      {img.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {img.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-tabletop px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sticky Bulk Action Bar */}
      {selectMode && (
        <div className="fixed inset-x-0 bottom-16 z-30 mx-auto max-w-3xl px-4 md:bottom-5">
          <div className="wg-surface space-y-3 border-2 border-cobalt p-3.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-extrabold text-cobalt-dark">
                  {selectedIds.length} selected
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllVisible}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-tabletop px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-tabletop-deep"
                >
                  {filteredImages.length > 0 &&
                  filteredImages.every((img) => selectedSet.has(img.id)) ? (
                    <>
                      <Square className="h-3 w-3" />
                      Deselect Visible
                    </>
                  ) : (
                    <>
                      <CheckSquare className="h-3 w-3" />
                      Select Visible ({filteredImages.length})
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectedIds.length === 0 || bulkBusy}
                  onClick={() => {
                    if (bulkPanel === 'board') {
                      setBulkPanel('none');
                    } else {
                      setBulkPanel('board');
                      void loadOwnedBoards();
                    }
                  }}
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                    bulkPanel === 'board'
                      ? 'border-cobalt bg-cobalt text-white'
                      : 'border-border-warm bg-tabletop text-ink hover:border-cobalt'
                  }`}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  Add to Board
                </button>

                <button
                  type="button"
                  disabled={selectedIds.length === 0 || bulkBusy}
                  onClick={() =>
                    setBulkPanel((prev) => (prev === 'tags' ? 'none' : 'tags'))
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                    bulkPanel === 'tags'
                      ? 'border-cobalt bg-cobalt text-white'
                      : 'border-border-warm bg-tabletop text-ink hover:border-cobalt'
                  }`}
                >
                  <Tag className="h-3.5 w-3.5" />
                  Add Tags
                </button>

                <button
                  type="button"
                  disabled={selectedIds.length === 0 || bulkBusy}
                  onClick={() => void handleBulkDelete()}
                  className="inline-flex items-center gap-1 rounded-lg border border-coral/40 bg-coral-soft px-3 py-1.5 text-xs font-bold text-coral-dark transition hover:bg-coral hover:text-white disabled:opacity-40"
                >
                  {bulkBusy && bulkPanel === 'none' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Delete
                </button>
              </div>
            </div>

            {bulkPanel === 'board' && (
              <form
                onSubmit={(e) => void handleBulkAddToBoard(e)}
                className="flex flex-wrap items-center gap-2 border-t border-border-warm pt-2.5"
              >
                {loadingBoards ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading your boards...
                  </span>
                ) : ownedBoards.length === 0 ? (
                  <span className="text-xs text-ink-muted">
                    You don&apos;t have any saved boards yet.{' '}
                    <Link to="/boards/new" className="font-bold text-cobalt hover:underline">
                      Create one first
                    </Link>
                    .
                  </span>
                ) : (
                  <>
                    <select
                      value={targetBoardId}
                      onChange={(e) => setTargetBoardId(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-border-warm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink outline-none focus:border-cobalt"
                    >
                      {ownedBoards.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={bulkBusy || !targetBoardId}
                      className="wg-btn-secondary inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold disabled:opacity-40"
                    >
                      {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Add ({selectedIds.length})
                    </button>
                  </>
                )}
              </form>
            )}

            {bulkPanel === 'tags' && (
              <form
                onSubmit={(e) => void handleBulkAddTags(e)}
                className="flex flex-wrap items-center gap-2 border-t border-border-warm pt-2.5"
              >
                <input
                  type="text"
                  value={bulkTagsInput}
                  onChange={(e) => setBulkTagsInput(e.target.value)}
                  placeholder="Enter tags separated by commas (e.g. friends, 2026)"
                  className="min-w-0 flex-1 rounded-lg border border-border-warm bg-tabletop px-3 py-1.5 text-xs text-ink outline-none focus:border-cobalt focus:bg-card-paper"
                />
                <button
                  type="submit"
                  disabled={bulkBusy || parseTagsInput(bulkTagsInput).length === 0}
                  className="wg-btn-secondary inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold disabled:opacity-40"
                >
                  {bulkBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Apply Tags
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      <ImageUploadModal
        open={uploadOpen}
        initialFiles={droppedFiles}
        onConsumedInitialFiles={() => setDroppedFiles([])}
        onClose={() => {
          setUploadOpen(false);
          setDroppedFiles([]);
        }}
        onUploaded={(created) => setImages((prev) => [...created, ...prev])}
      />
    </div>
  );
}
