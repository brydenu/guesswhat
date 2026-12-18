import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Globe,
  Loader2,
  Lock,
  Save,
  Search,
  Star,
  Upload,
  Users,
  X,
} from 'lucide-react';
import ImageUploadModal, { type ImageRow } from '../components/ImageUploadModal';
import { useAuth } from '../contexts/AuthContext';
import { useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { supabase } from '../lib/supabase';

type Visibility = 'private' | 'friends' | 'public';

export default function BoardEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const boardId = id ? Number(id) : null;

  const { user } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [coverImageId, setCoverImageId] = useState<number | null>(null);

  const [library, setLibrary] = useState<ImageRow[]>([]);
  const [attachedImages, setAttachedImages] = useState<ImageRow[]>([]);
  const [search, setSearch] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[]>([]);
  const [pageDragging, setPageDragging] = useState(false);
  const dragDepthRef = useRef(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileSection, setMobileSection] = useState<'details' | 'cards'>('details');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const { data: libData, error: libError } = await supabase
      .from('images')
      .select('*')
      .eq('owner_id', user.id)
      .order('created_at', { ascending: false });

    if (libError) {
      setError(libError.message);
      setLoading(false);
      return;
    }

    setLibrary(libData ?? []);

    if (isEditing && boardId) {
      const { data: boardData, error: boardError } = await supabase
        .from('boards')
        .select('*, board_images ( image_id, position, images ( * ) )')
        .eq('id', boardId)
        .eq('owner_id', user.id)
        .maybeSingle();

      if (boardError || !boardData) {
        setError(boardError?.message ?? 'Board not found or you do not have permission to edit it.');
        setLoading(false);
        return;
      }

      setTitle(boardData.title);
      setDescription(boardData.description);
      setVisibility(boardData.visibility as Visibility);
      setCoverImageId(boardData.cover_image_id);

      const rawItems = (boardData.board_images ?? []) as Array<{
        image_id: number;
        position: number;
        images: ImageRow | null;
      }>;
      const sorted = [...rawItems].sort((a, b) => a.position - b.position);
      setSelectedIds(sorted.map((row) => row.image_id));
      setAttachedImages(
        sorted.map((row) => row.images).filter((img): img is ImageRow => Boolean(img))
      );
    }

    setLoading(false);
  }, [user, isEditing, boardId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const storagePaths = useMemo(() => {
    const set = new Set<string>();
    for (const img of library) set.add(img.storage_path);
    for (const img of attachedImages) set.add(img.storage_path);
    return Array.from(set);
  }, [library, attachedImages]);
  const { urls } = useSignedImageUrls(storagePaths);

  const libraryById = useMemo(() => {
    const map = new Map<number, ImageRow>();
    for (const img of attachedImages) map.set(img.id, img);
    for (const img of library) map.set(img.id, img);
    return map;
  }, [library, attachedImages]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredLibrary = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return library;
    return library.filter(
      (img) =>
        img.label.toLowerCase().includes(q) ||
        img.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [library, search]);

  const toggleImage = (imageId: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(imageId)) {
        const next = prev.filter((item) => item !== imageId);
        if (coverImageId === imageId) {
          setCoverImageId(next[0] ?? null);
        }
        return next;
      }
      if (prev.length === 0 && !coverImageId) {
        setCoverImageId(imageId);
      }
      return [...prev, imageId];
    });
  };

  const moveSelected = (index: number, delta: -1 | 1) => {
    setSelectedIds((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = [...prev];
      for (const img of filteredLibrary) {
        if (!next.includes(img.id)) next.push(img.id);
      }
      if (!coverImageId && next.length > 0) {
        setCoverImageId(next[0]);
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a title for your board.');
      return;
    }

    if (selectedIds.length === 0) {
      setError('Select at least 1 image for this board (at least 4 are needed to play a match).');
      return;
    }

    const effectiveCover =
      coverImageId && selectedIds.includes(coverImageId) ? coverImageId : selectedIds[0];

    setSaving(true);
    try {
      let targetBoardId = boardId;

      if (isEditing && targetBoardId) {
        const { error: updateErr } = await supabase
          .from('boards')
          .update({
            title: cleanTitle.slice(0, 80),
            description: description.trim().slice(0, 300),
            visibility,
            cover_image_id: effectiveCover,
          })
          .eq('id', targetBoardId)
          .eq('owner_id', user.id);

        if (updateErr) throw updateErr;

        // Replace board_images cleanly
        const { error: clearErr } = await supabase
          .from('board_images')
          .delete()
          .eq('board_id', targetBoardId);

        if (clearErr) throw clearErr;
      } else {
        const { data: created, error: createErr } = await supabase
          .from('boards')
          .insert({
            owner_id: user.id,
            title: cleanTitle.slice(0, 80),
            description: description.trim().slice(0, 300),
            visibility,
            cover_image_id: effectiveCover,
          })
          .select('id')
          .single();

        if (createErr || !created) throw createErr ?? new Error('Failed to create board.');
        targetBoardId = created.id;
      }

      const rows = selectedIds.map((imageId, index) => ({
        board_id: targetBoardId!,
        image_id: imageId,
        position: index,
      }));

      const { error: insertImagesErr } = await supabase.from('board_images').insert(rows);
      if (insertImagesErr) throw insertImagesErr;

      navigate(`/boards/${targetBoardId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save board.');
    } finally {
      setSaving(false);
    }
  };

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

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-coral" />
      </div>
    );
  }

  return (
    <div
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
      className="relative space-y-6"
    >
      {/* Full-Page Drag-and-Drop Overlay */}
      {pageDragging && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-cobalt/15 p-6 backdrop-blur-[2px]">
          <div className="wg-surface flex max-w-md flex-col items-center gap-3 border-2 border-dashed border-cobalt px-8 py-10 text-center shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-cobalt-soft text-cobalt">
              <Upload className="h-7 w-7" />
            </div>
            <p className="font-display text-lg font-bold text-ink">
              Drop photos to add to this board
            </p>
            <p className="text-xs text-ink-muted">
              Uploaded cards will automatically be selected and added to your deck.
            </p>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/boards"
            className="rounded-xl border-2 border-border-warm bg-card-paper p-2 text-ink-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-ink sm:text-3xl">
              {isEditing ? 'Edit Board' : 'Create Saved Board'}
            </h1>
            <p className="text-xs text-ink-muted">
              Choose cards from your library, set card order, and control who can view this board.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
        {/* Mobile Section Tabs (prevents long cluttered stack on phones) */}
        <div className="wg-card grid grid-cols-2 gap-1.5 p-1.5 md:hidden">
          <button
            type="button"
            onClick={() => setMobileSection('details')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mobileSection === 'details' ? 'bg-cobalt text-white' : 'text-ink-muted'
            }`}
          >
            1. Details &amp; Privacy
          </button>
          <button
            type="button"
            onClick={() => setMobileSection('cards')}
            className={`rounded-xl py-2 text-xs font-bold transition ${
              mobileSection === 'cards' ? 'bg-cobalt text-white' : 'text-ink-muted'
            }`}
          >
            2. Cards ({selectedIds.length})
          </button>
        </div>

        {/* Board Details */}
        <section
          className={`wg-surface grid gap-4 p-6 md:grid-cols-2 ${
            mobileSection === 'details' ? 'grid' : 'hidden md:grid'
          }`}
        >
          <div className="space-y-4">
            <div>
              <label htmlFor="board-title" className="block text-xs font-bold text-ink">
                Board Title
              </label>
              <input
                id="board-title"
                type="text"
                required
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. College Friends, Our Pets, Movie Villains"
                className="mt-1.5 w-full rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2.5 text-sm font-semibold text-ink outline-none focus:border-cobalt focus:bg-card-paper"
              />
            </div>

            <div>
              <label htmlFor="board-desc" className="block text-xs font-bold text-ink">
                Description <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <textarea
                id="board-desc"
                rows={2}
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short note about this deck..."
                className="mt-1.5 w-full rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2 text-sm text-ink outline-none focus:border-cobalt focus:bg-card-paper"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-bold text-ink">Visibility</span>
            <div className="grid gap-2">
              <VisibilityOption
                active={visibility === 'private'}
                onClick={() => setVisibility('private')}
                icon={<Lock className="h-4 w-4" />}
                title="Private"
                subtitle="Only you can browse it. Opponents still see cards when you host a match."
              />
              <VisibilityOption
                active={visibility === 'friends'}
                onClick={() => setVisibility('friends')}
                icon={<Users className="h-4 w-4" />}
                title="Friends"
                subtitle="Accepted friends can preview this board and play matches with it."
              />
              <VisibilityOption
                active={visibility === 'public'}
                onClick={() => setVisibility('public')}
                icon={<Globe className="h-4 w-4" />}
                title="Public"
                subtitle="Any signed-in player can browse and play with this board."
              />
            </div>
          </div>
        </section>

        {/* Selected Deck Order */}
        <section
          className={`wg-surface p-6 ${mobileSection === 'cards' ? 'block' : 'hidden md:block'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">
                Selected Cards ({selectedIds.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Click the star to choose the cover photo. Reorder cards with the arrows.
              </p>
            </div>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([]);
                  setCoverImageId(null);
                }}
                className="text-xs font-bold text-coral-dark hover:underline"
              >
                Clear selection
              </button>
            )}
          </div>

          {selectedIds.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border-warm bg-tabletop p-6 text-center text-xs text-ink-muted">
              Pick cards from your library below to add them to this board.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {selectedIds.map((imgId, idx) => {
                const img = libraryById.get(imgId);
                if (!img) return null;
                const isCover = (coverImageId ?? selectedIds[0]) === imgId;
                const url = urls[img.storage_path];

                return (
                  <div
                    key={imgId}
                    className={`overflow-hidden rounded-xl border-2 bg-tabletop ${
                      isCover ? 'border-amber-warm' : 'border-border-warm'
                    }`}
                  >
                    <div className="relative aspect-square">
                      {url && (
                        <img
                          src={url}
                          alt={img.label}
                          className="h-full w-full object-cover"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => setCoverImageId(imgId)}
                        title={isCover ? 'Board cover image' : 'Set as cover image'}
                        className={`absolute left-1.5 top-1.5 rounded-md p-1 shadow-sm ${
                          isCover
                            ? 'bg-amber-warm text-white'
                            : 'bg-card-paper/85 text-ink-muted hover:text-amber-warm'
                        }`}
                      >
                        <Star className="h-3 w-3 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleImage(imgId)}
                        title="Remove from board"
                        className="absolute right-1.5 top-1.5 rounded-md bg-card-paper/85 p-1 text-ink-muted shadow-sm hover:bg-coral hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                      <span className="truncate text-[11px] font-bold text-ink">{img.label}</span>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSelected(idx, -1)}
                          className="rounded p-0.5 text-ink-muted hover:text-ink disabled:opacity-30"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedIds.length - 1}
                          onClick={() => moveSelected(idx, 1)}
                          className="rounded p-0.5 text-ink-muted hover:text-ink disabled:opacity-30"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Image Library Picker */}
        <section
          className={`wg-surface p-6 ${mobileSection === 'cards' ? 'block' : 'hidden md:block'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-ink">Your Image Library</h2>
              <p className="text-xs text-ink-muted">Click images to add or remove them.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {filteredLibrary.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className="rounded-xl border border-border-warm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
                >
                  Select All ({filteredLibrary.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cobalt px-3.5 py-1.5 text-xs font-bold text-white shadow-[var(--shadow-button-cobalt)] hover:bg-cobalt-dark"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload More Photos
              </button>
            </div>
          </div>

          {library.length > 0 && (
            <div className="relative mt-4">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter your library by label or tag..."
                className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2 pl-10 pr-4 text-sm text-ink outline-none focus:border-cobalt focus:bg-card-paper"
              />
            </div>
          )}

          {library.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border-warm bg-tabletop p-8 text-center">
              <p className="text-sm font-bold text-ink">Your library is empty</p>
              <p className="mt-1 text-xs text-ink-muted">
                Upload custom photos first to assemble your board.
              </p>
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-coral px-4 py-2 text-xs font-bold text-white shadow-[var(--shadow-button-coral)]"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Photos Now
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {filteredLibrary.map((img) => {
                const isSelected = selectedSet.has(img.id);
                const url = urls[img.storage_path];

                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => toggleImage(img.id)}
                    className={`group overflow-hidden rounded-xl border-2 text-left transition ${
                      isSelected
                        ? 'border-cobalt bg-cobalt-soft ring-2 ring-cobalt/25'
                        : 'border-border-warm bg-tabletop hover:border-cobalt/50'
                    }`}
                  >
                    <div className="relative aspect-square bg-tabletop-deep">
                      {url && (
                        <img
                          src={url}
                          alt={img.label}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      )}
                      <div
                        className={`absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${
                          isSelected
                            ? 'border-cobalt bg-cobalt text-white'
                            : 'border-white/80 bg-black/40 text-transparent group-hover:border-white'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </div>
                    </div>
                    <p className="truncate px-2 py-1.5 text-xs font-bold text-ink">{img.label}</p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Save Bar */}
        <div className="flex items-center justify-end gap-3">
          <Link
            to="/boards"
            className="rounded-xl border-2 border-border-warm bg-card-paper px-5 py-2.5 text-sm font-bold text-ink hover:bg-tabletop-deep"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving || selectedIds.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-coral px-6 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {isEditing ? 'Save Board Changes' : 'Save Board'}
          </button>
        </div>
      </form>

      <ImageUploadModal
        open={uploadOpen}
        initialFiles={droppedFiles}
        onConsumedInitialFiles={() => setDroppedFiles([])}
        onClose={() => {
          setUploadOpen(false);
          setDroppedFiles([]);
        }}
        onUploaded={(created) => {
          setLibrary((prev) => [...created, ...prev]);
          // Auto-select newly uploaded images for convenience!
          const newIds = created.map((c) => c.id);
          setSelectedIds((prev) => [...prev, ...newIds]);
          if (!coverImageId && newIds.length > 0) {
            setCoverImageId(newIds[0]);
          }
        }}
      />
    </div>
  );
}

function VisibilityOption({
  active,
  onClick,
  icon,
  title,
  subtitle,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-start gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left transition ${
        active
          ? 'border-cobalt bg-cobalt-soft'
          : 'border-border-warm bg-tabletop hover:bg-tabletop-deep/60'
      }`}
    >
      <div className={`mt-0.5 ${active ? 'text-cobalt-dark' : 'text-ink-muted'}`}>{icon}</div>
      <div>
        <p className="text-xs font-bold text-ink">{title}</p>
        <p className="text-[11px] text-ink-muted">{subtitle}</p>
      </div>
    </button>
  );
}
