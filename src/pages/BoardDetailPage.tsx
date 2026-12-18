import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, CopyPlus, Loader2, Pencil, Play, Share2, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { cloneBoard } from '../lib/boards';
import { supabase } from '../lib/supabase';
import { VisibilityBadge } from './BoardsPage';

interface BoardCard {
  id: number;
  label: string;
  storage_path: string;
  position: number;
}

interface BoardDetail {
  id: number;
  owner_id: string;
  title: string;
  description: string;
  visibility: string;
  owner_username: string | null;
  cards: BoardCard[];
}

export default function BoardDetailPage() {
  const { id } = useParams<{ id: string }>();
  const boardId = id ? Number(id) : null;
  const { user } = useAuth();
  const navigate = useNavigate();

  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!boardId) {
      setError('Invalid board ID.');
      setLoading(false);
      return;
    }

    let active = true;
    async function load() {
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
          profiles!boards_owner_id_fkey ( username ),
          board_images (
            position,
            images ( id, label, storage_path )
          )
        `
        )
        .eq('id', boardId!)
        .maybeSingle();

      if (!active) return;

      if (fetchError || !data) {
        setError(fetchError?.message ?? 'Board not found or not accessible.');
        setLoading(false);
        return;
      }

      const owner = data.profiles as { username: string | null } | null;
      const items = ((data.board_images ?? []) as Array<{
        position: number;
        images: { id: number; label: string; storage_path: string } | null;
      }>)
        .filter((item): item is { position: number; images: { id: number; label: string; storage_path: string } } =>
          Boolean(item.images)
        )
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          id: item.images.id,
          label: item.images.label,
          storage_path: item.images.storage_path,
          position: item.position,
        }));

      setBoard({
        id: data.id,
        owner_id: data.owner_id,
        title: data.title,
        description: data.description,
        visibility: data.visibility,
        owner_username: owner?.username ?? null,
        cards: items,
      });
      setLoading(false);
    }

    void load();
    return () => {
      active = false;
    };
  }, [boardId]);

  const storagePaths = useMemo(
    () => (board ? board.cards.map((c) => c.storage_path) : []),
    [board]
  );
  const { urls } = useSignedImageUrls(storagePaths);

  const handleDelete = async () => {
    if (!board) return;
    const confirmed = window.confirm(
      `Delete board "${board.title}"? Your uploaded images will remain in your Library.`
    );
    if (!confirmed) return;

    setDeleting(true);
    const { error: deleteErr } = await supabase.from('boards').delete().eq('id', board.id);
    if (deleteErr) {
      setError(deleteErr.message);
      setDeleting(false);
    } else {
      navigate('/boards');
    }
  };

  const handleClone = async () => {
    if (!board || !user || cloning) return;
    setCloning(true);
    setError(null);
    try {
      const clonedId = await cloneBoard(board.id, user.id);
      navigate(`/boards/${clonedId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate board.');
      setCloning(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-coral" />
      </div>
    );
  }

  if (error || !board) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border-2 border-border-warm bg-card-paper p-8 text-center shadow-[var(--shadow-card)]">
        <AlertCircle className="mx-auto h-10 w-10 text-coral" />
        <h1 className="mt-3 text-xl font-bold text-ink">Unable to load board</h1>
        <p className="mt-1 text-sm text-ink-muted">{error}</p>
        <Link
          to="/boards"
          className="mt-5 inline-flex items-center gap-2 rounded-xl border-2 border-border-warm bg-tabletop px-4 py-2 text-xs font-bold text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Boards
        </Link>
      </div>
    );
  }

  const isOwner = board.owner_id === user?.id;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/boards"
              className="rounded-lg border border-border-warm bg-tabletop p-1.5 text-ink-muted hover:text-ink"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <VisibilityBadge visibility={board.visibility} />
            <span className="text-xs font-semibold text-ink-muted">
              {board.cards.length} {board.cards.length === 1 ? 'card' : 'cards'}
              {board.owner_username ? ` · by @${board.owner_username}` : ''}
            </span>
          </div>
          <h1 className="text-3xl font-bold text-ink">{board.title}</h1>
          {board.description && <p className="max-w-2xl text-sm text-ink-muted">{board.description}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(board.visibility === 'public' || board.visibility === 'friends') && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                } catch {
                  setError('Could not copy link to clipboard.');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2.5 text-xs font-bold text-ink transition hover:border-cobalt hover:bg-tabletop-deep"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-sage" />
                  Link Copied
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-cobalt" />
                  Copy Share Link
                </>
              )}
            </button>
          )}
          {board.cards.length >= 4 && (
            <Link
              to={`/play/new?board=${board.id}`}
              className="wg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
            >
              <Play className="h-4 w-4" />
              Play This Board
            </Link>
          )}
          {user && (
            <button
              type="button"
              disabled={cloning}
              onClick={() => void handleClone()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2.5 text-xs font-bold text-ink transition hover:border-cobalt hover:bg-tabletop-deep disabled:opacity-50"
            >
              {cloning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CopyPlus className="h-3.5 w-3.5 text-cobalt" />
              )}
              {isOwner ? 'Duplicate' : 'Clone to My Boards'}
            </button>
          )}
          {isOwner && (
            <>
              <Link
                to={`/boards/${board.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-4 py-2.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Link>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-card-paper px-3.5 py-2.5 text-xs font-bold text-ink-muted hover:border-coral hover:bg-coral-soft hover:text-coral-dark disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete
              </button>
            </>
          )}
        </div>
      </div>

      {board.cards.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-border-warm bg-card-paper p-10 text-center text-sm text-ink-muted">
          This board doesn&apos;t have any cards yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {board.cards.map((card) => {
            const url = urls[card.storage_path];
            return (
              <div
                key={card.id}
                className="overflow-hidden rounded-2xl border-2 border-border-warm bg-card-paper shadow-[var(--shadow-card)]"
              >
                <div className="aspect-square bg-tabletop">
                  {url ? (
                    <img
                      src={url}
                      alt={card.label}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-ink-muted">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  )}
                </div>
                <div className="px-2.5 py-2 text-center">
                  <p className="truncate text-xs font-bold text-ink" title={card.label}>
                    {card.label}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
