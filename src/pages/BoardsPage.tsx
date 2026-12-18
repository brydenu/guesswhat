import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CopyPlus,
  Eye,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { cloneBoard } from '../lib/boards';
import { supabase } from '../lib/supabase';

type BoardTab = 'mine' | 'friends' | 'public';

interface BoardSummary {
  id: number;
  owner_id: string;
  title: string;
  description: string;
  visibility: string;
  cover_image_id: number | null;
  updated_at: string;
  owner_username: string | null;
  owner_display_name: string | null;
  card_count: number;
  cover_storage_path: string | null;
}

export function VisibilityBadge({ visibility }: { visibility: string }) {
  if (visibility === 'public') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-0.5 text-[11px] font-bold text-sage">
        <Globe className="h-3 w-3" />
        Public
      </span>
    );
  }
  if (visibility === 'friends') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-cobalt-soft px-2.5 py-0.5 text-[11px] font-bold text-cobalt-dark">
        <Users className="h-3 w-3" />
        Friends
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-tabletop-deep px-2.5 py-0.5 text-[11px] font-bold text-ink-muted">
      <Lock className="h-3 w-3" />
      Private
    </span>
  );
}

export default function BoardsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<BoardTab>('mine');
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [cloningId, setCloningId] = useState<number | null>(null);

  const loadBoards = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const { data, error: fetchError } = await supabase
      .from('boards')
      .select(
        `
        id,
        owner_id,
        title,
        description,
        visibility,
        cover_image_id,
        updated_at,
        profiles!boards_owner_id_fkey ( username, display_name ),
        cover:images!boards_cover_image_id_fkey ( storage_path ),
        board_images (
          position,
          images ( storage_path )
        )
      `
      )
      .order('updated_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
      setBoards([]);
      setLoading(false);
      return;
    }

    const mapped: BoardSummary[] = (data ?? []).map((row) => {
      const owner = row.profiles as { username: string | null; display_name: string | null } | null;
      const coverObj = row.cover as { storage_path: string } | null;
      const items = (row.board_images ?? []) as Array<{
        position: number;
        images: { storage_path: string } | null;
      }>;
      const sortedItems = [...items].sort((a, b) => a.position - b.position);
      const fallbackPath = sortedItems[0]?.images?.storage_path ?? null;

      return {
        id: row.id,
        owner_id: row.owner_id,
        title: row.title,
        description: row.description,
        visibility: row.visibility,
        cover_image_id: row.cover_image_id,
        updated_at: row.updated_at,
        owner_username: owner?.username ?? null,
        owner_display_name: owner?.display_name ?? null,
        card_count: items.length,
        cover_storage_path: coverObj?.storage_path ?? fallbackPath,
      };
    });

    setBoards(mapped);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  const coverPaths = useMemo(() => boards.map((b) => b.cover_storage_path), [boards]);
  const { urls } = useSignedImageUrls(coverPaths);

  const myBoards = useMemo(
    () => boards.filter((b) => b.owner_id === user?.id),
    [boards, user?.id]
  );
  const friendsBoards = useMemo(
    () => boards.filter((b) => b.owner_id !== user?.id && b.visibility === 'friends'),
    [boards, user?.id]
  );
  const publicBoards = useMemo(
    () => boards.filter((b) => b.owner_id !== user?.id && b.visibility === 'public'),
    [boards, user?.id]
  );

  const visibleBoards =
    tab === 'mine' ? myBoards : tab === 'friends' ? friendsBoards : publicBoards;

  const handleDelete = async (board: BoardSummary) => {
    const confirmed = window.confirm(
      `Delete board "${board.title}"? Your uploaded images will stay safe in your Library.`
    );
    if (!confirmed) return;

    setDeletingId(board.id);
    setError(null);
    const { error: deleteError } = await supabase.from('boards').delete().eq('id', board.id);
    if (deleteError) {
      setError(deleteError.message);
    } else {
      setBoards((prev) => prev.filter((b) => b.id !== board.id));
    }
    setDeletingId(null);
  };

  const handleClone = async (board: BoardSummary) => {
    if (!user || cloningId !== null) return;
    setCloningId(board.id);
    setError(null);
    try {
      const clonedId = await cloneBoard(board.id, user.id);
      navigate(`/boards/${clonedId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate board.');
      setCloningId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink">Saved Boards</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Create reusable decks from your uploaded photos, or browse shared boards.
          </p>
        </div>

        <Link
          to="/boards/new"
          className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-4 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark"
        >
          <Plus className="h-4 w-4" />
          New Board
        </Link>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border-2 border-border-warm bg-card-paper p-1.5 shadow-[var(--shadow-card)]">
        <TabButton
          active={tab === 'mine'}
          onClick={() => setTab('mine')}
          label={`My Boards (${myBoards.length})`}
        />
        <TabButton
          active={tab === 'friends'}
          onClick={() => setTab('friends')}
          label={`Friends' Boards (${friendsBoards.length})`}
        />
        <TabButton
          active={tab === 'public'}
          onClick={() => setTab('public')}
          label={`Public Boards (${publicBoards.length})`}
        />
      </div>

      {/* Board Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-coral" />
        </div>
      ) : visibleBoards.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-border-warm bg-card-paper p-12 text-center shadow-[var(--shadow-card)]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cobalt-soft text-cobalt">
            <Layers className="h-7 w-7" />
          </div>
          {tab === 'mine' ? (
            <>
              <h2 className="mt-4 text-xl font-bold text-ink">No saved boards yet</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
                Group your uploaded photos into reusable decks so you can launch matches in one
                click.
              </p>
              <Link
                to="/boards/new"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark"
              >
                <Plus className="h-4 w-4" />
                Create Your First Board
              </Link>
            </>
          ) : tab === 'friends' ? (
            <>
              <h2 className="mt-4 text-xl font-bold text-ink">No friend-shared boards yet</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
                When accepted friends set a board&apos;s visibility to Friends, it will appear here.
              </p>
            </>
          ) : (
            <>
              <h2 className="mt-4 text-xl font-bold text-ink">No public boards yet</h2>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-muted">
                Public boards shared by other players will show up here.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleBoards.map((board) => {
            const coverUrl = board.cover_storage_path ? urls[board.cover_storage_path] : null;
            const isOwner = board.owner_id === user?.id;
            const isDeleting = deletingId === board.id;

            return (
              <div
                key={board.id}
                className="flex flex-col overflow-hidden rounded-2xl border-2 border-border-warm bg-card-paper shadow-[var(--shadow-card)] transition hover:-translate-y-0.5"
              >
                <Link to={`/boards/${board.id}`} className="relative aspect-[16/10] bg-tabletop">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt={board.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-ink-muted">
                      <ImageIcon className="h-8 w-8 opacity-40" />
                      <span className="text-xs font-medium">No cover image</span>
                    </div>
                  )}
                  <div className="absolute left-3 top-3">
                    <VisibilityBadge visibility={board.visibility} />
                  </div>
                  <div className="absolute bottom-3 right-3 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
                    {board.card_count} {board.card_count === 1 ? 'card' : 'cards'}
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <Link
                      to={`/boards/${board.id}`}
                      className="block truncate text-lg font-bold text-ink hover:text-coral-dark"
                    >
                      {board.title}
                    </Link>
                    {!isOwner && (
                      <p className="mt-0.5 text-xs font-semibold text-cobalt-dark">
                        by {board.owner_username ? `@${board.owner_username}` : 'Player'}
                      </p>
                    )}
                    {board.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                        {board.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-warm pt-3">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/boards/${board.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-tabletop px-3 py-1.5 text-xs font-bold text-ink transition hover:bg-tabletop-deep"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Preview
                      </Link>
                      <button
                        type="button"
                        disabled={cloningId === board.id}
                        onClick={() => void handleClone(board)}
                        title={isOwner ? 'Duplicate board' : 'Clone to My Boards'}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-card-paper px-2.5 py-1.5 text-xs font-bold text-ink transition hover:border-cobalt hover:text-cobalt-dark disabled:opacity-50"
                      >
                        {cloningId === board.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CopyPlus className="h-3.5 w-3.5" />
                        )}
                        Clone
                      </button>
                    </div>

                    {isOwner && (
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/boards/${board.id}/edit`}
                          className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-card-paper px-2.5 py-1.5 text-xs font-bold text-ink transition hover:border-cobalt hover:text-cobalt-dark"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Link>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(board)}
                          title="Delete board"
                          className="rounded-lg border border-border-warm bg-card-paper p-1.5 text-ink-muted transition hover:border-coral hover:bg-coral-soft hover:text-coral-dark disabled:opacity-50"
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
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
        active
          ? 'bg-cobalt text-white shadow-sm'
          : 'text-ink-muted hover:bg-tabletop hover:text-ink'
      }`}
    >
      {label}
    </button>
  );
}
