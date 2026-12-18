import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Search,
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

export default function LibraryPage() {
  const { user } = useAuth();
  const [images, setImages] = useState<ImageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editTags, setEditTags] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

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
    setDeletingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink">Image Library</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Your private collection of custom card photos ({images.length}{' '}
            {images.length === 1 ? 'image' : 'images'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
            Upload photos of friends, pets, movie characters, or inside jokes. Everything stays
            private unless you share a board or start a match.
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

            return (
              <div
                key={img.id}
                className="flex flex-col overflow-hidden rounded-2xl border-2 border-border-warm bg-card-paper shadow-[var(--shadow-card)]"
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

                  {!isEditing && (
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

      <ImageUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(created) => setImages((prev) => [...created, ...prev])}
      />
    </div>
  );
}
