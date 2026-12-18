import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Loader2, RotateCw, Trophy, XCircle } from 'lucide-react';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import { playVictoryFanfare, playWrongBuzzer } from '../../lib/sound';
import type { Tables } from '../../types/database';
import ConfettiBurst from './ConfettiBurst';

type MatchCardRow = Tables<'match_cards'>;

interface GameOverModalProps {
  open: boolean;
  didWin: boolean;
  winReason: string | null;
  myName: string;
  opponentName: string;
  mySecretCard: MatchCardRow | null;
  opponentSecretCard: MatchCardRow | null;
  urls: Record<string, string>;
  myRemaining: number;
  opponentRemaining: number;
  totalCards: number;
  rematchReadyCode: string | null;
  creatingRematch: boolean;
  onRematch: () => void;
  onCloseOverlay: () => void;
}

export default function GameOverModal({
  open,
  didWin,
  winReason,
  myName,
  opponentName,
  mySecretCard,
  opponentSecretCard,
  urls,
  myRemaining,
  opponentRemaining,
  totalCards,
  rematchReadyCode,
  creatingRematch,
  onRematch,
  onCloseOverlay,
}: GameOverModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 165);
  const playedSoundRef = useRef(false);

  useEffect(() => {
    if (!open || playedSoundRef.current) return;
    playedSoundRef.current = true;
    if (didWin) {
      playVictoryFanfare();
    } else {
      playWrongBuzzer();
    }
  }, [open, didWin]);

  if (!mounted) return null;

  const reasonLabel =
    winReason === 'correct_guess'
      ? didWin
        ? 'You nailed their secret character!'
        : `${opponentName} guessed your secret character.`
      : winReason === 'opponent_wrong_guess'
        ? didWin
          ? `${opponentName} missed a Sudden Death guess!`
          : 'You missed a Sudden Death guess.'
        : winReason === 'forfeit'
          ? didWin
            ? `${opponentName} forfeited the match.`
            : 'You forfeited the match.'
          : 'Match finished.';

  return (
    <>
      {didWin && open && <ConfettiBurst />}
      <div
        data-state={state}
        className="wg-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      >
        <div
          data-state={state}
          className="wg-surface wg-modal w-full max-w-xl p-6 text-center sm:p-8"
        >
          <div
            className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
              didWin ? 'bg-sage-soft text-sage' : 'bg-coral-soft text-coral'
            }`}
          >
            {didWin ? <Trophy className="h-8 w-8" /> : <XCircle className="h-8 w-8" />}
          </div>

          <h2 className="mt-4 text-3xl font-extrabold text-ink">
            {didWin ? 'Victory!' : 'Better Luck Next Round!'}
          </h2>
          <p className="mt-1 text-sm font-medium text-ink-muted">{reasonLabel}</p>

          <div className="mt-6 grid grid-cols-2 gap-4">
            <RevealCard
              heading={`${myName}'s Secret`}
              card={mySecretCard}
              url={mySecretCard ? urls[mySecretCard.storage_path_snapshot] : undefined}
              subtitle={`${myRemaining}/${totalCards} cards left`}
            />
            <RevealCard
              heading={`${opponentName}'s Secret`}
              card={opponentSecretCard}
              url={opponentSecretCard ? urls[opponentSecretCard.storage_path_snapshot] : undefined}
              subtitle={`${opponentRemaining}/${totalCards} cards left`}
            />
          </div>

          {rematchReadyCode && (
            <div className="mt-4 rounded-xl border border-cobalt/35 bg-cobalt-soft px-3.5 py-2 text-xs font-bold text-cobalt-dark">
              Rematch room <span className="font-mono">{rematchReadyCode}</span> is ready!
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={creatingRematch}
              onClick={onRematch}
              className="wg-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-50"
            >
              {creatingRematch ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCw className="h-4 w-4" />
              )}
              {rematchReadyCode ? 'Join Rematch Now' : 'Instant Rematch'}
            </button>

            <Link
              to="/play"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-tabletop px-4 py-3 text-xs font-bold text-ink hover:bg-tabletop-deep"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Play
            </Link>
          </div>

          <button
            type="button"
            onClick={onCloseOverlay}
            className="mt-4 text-xs font-semibold text-ink-muted hover:text-ink hover:underline"
          >
            Inspect final board
          </button>
        </div>
      </div>
    </>
  );
}

function RevealCard({
  heading,
  card,
  url,
  subtitle,
}: {
  heading: string;
  card: MatchCardRow | null;
  url?: string;
  subtitle: string;
}) {
  return (
    <div className="rounded-2xl border border-border-warm bg-tabletop p-3">
      <p className="truncate text-[11px] font-bold uppercase tracking-wide text-ink-muted">
        {heading}
      </p>
      <div className="wg-foil-sheen relative mt-2 aspect-square overflow-hidden rounded-xl border border-border-warm bg-card-paper">
        {url ? (
          <img
            src={url}
            alt={card?.label_snapshot ?? 'Secret card'}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}
      </div>
      <p className="mt-2 truncate text-sm font-bold text-ink">
        {card?.label_snapshot ?? 'Loading...'}
      </p>
      <p className="text-[11px] text-ink-muted">{subtitle}</p>
    </div>
  );
}
