import { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Lock } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../types/database';
import CardPhoto from '../CardPhoto';

type MatchCardRow = Tables<'match_cards'>;

interface SecretPickViewProps {
  matchId: number;
  cards: MatchCardRow[];
  urls: Record<string, string>;
  failedPaths?: Set<string>;
  secretCount: number;
  hideCardNames?: boolean;
  mySecretCardId: number | null;
  mySecondSecretCardId?: number | null;
  opponentName: string;
  onPicked: (cardId: number, secondCardId: number | null) => void;
}

export default function SecretPickView({
  matchId,
  cards,
  urls,
  failedPaths,
  secretCount,
  hideCardNames = false,
  mySecretCardId,
  mySecondSecretCardId = null,
  opponentName,
  onPicked,
}: SecretPickViewProps) {
  const { cardsPerRow } = useTheme();
  const required = secretCount === 2 ? 2 : 1;
  const initialSelected = [mySecretCardId, mySecondSecretCardId].filter(
    (id): id is number => id !== null
  );

  const [selectedIds, setSelectedIds] = useState<number[]>(initialSelected);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLocked =
    required === 2
      ? mySecretCardId !== null && mySecondSecretCardId !== null
      : mySecretCardId !== null;

  const handleToggleSelect = (cardId: number) => {
    if (isLocked || submitting) return;
    if (required === 1) {
      setSelectedIds([cardId]);
      return;
    }
    setSelectedIds((prev) => {
      if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
      if (prev.length >= 2) return [prev[1], cardId];
      return [...prev, cardId];
    });
  };

  const handleConfirm = async () => {
    if (selectedIds.length < required) return;
    setSubmitting(true);
    setError(null);

    const firstId = selectedIds[0];
    const secondId = required === 2 ? selectedIds[1] : null;

    const { error: rpcErr } = await supabase.rpc('pick_secret_card', {
      p_match_id: matchId,
      p_match_card_id: firstId,
      p_second_match_card_id: secondId ?? undefined,
    });

    if (rpcErr) {
      setError(rpcErr.message);
      setSubmitting(false);
      return;
    }

    onPicked(firstId, secondId);
    setSubmitting(false);
  };

  const activeIds = isLocked
    ? [mySecretCardId, mySecondSecretCardId].filter((id): id is number => id !== null)
    : selectedIds;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border-2 border-cobalt/40 bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cobalt-soft px-3 py-1 text-xs font-bold text-cobalt-dark">
              <Lock className="h-3.5 w-3.5" />
              Secret Selection Phase {required === 2 ? '· Double Secret' : ''}
            </span>
            <h1 className="mt-2 text-2xl font-bold text-ink">
              {required === 2 ? 'Pick Your 2 Secret Characters' : 'Pick Your Secret Character'}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Choose {required === 2 ? 'the 2 cards' : 'the card'} {opponentName} will have to
              guess. Your choice stays hidden on the server.
            </p>
          </div>

          {isLocked ? (
            <div className="flex items-center gap-2 rounded-2xl border border-sage/30 bg-sage-soft px-4 py-3 text-xs font-bold text-sage">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Locked in! Waiting for {opponentName} to pick...</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={selectedIds.length < required || submitting}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-3 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              {required === 2
                ? `Lock In 2 Secrets (${selectedIds.length}/2)`
                : 'Lock In Secret Card'}
            </button>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-coral/30 bg-coral-soft px-3.5 py-2.5 text-xs font-semibold text-coral-dark">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div
        style={
          cardsPerRow !== 'auto'
            ? { gridTemplateColumns: `repeat(${cardsPerRow}, minmax(0, 1fr))` }
            : undefined
        }
        className={`grid ${
          cardsPerRow === 'auto'
            ? 'grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'
            : cardsPerRow >= 6
              ? 'gap-1.5 sm:gap-2'
              : 'gap-2.5 sm:gap-3'
        }`}
      >
        {cards.map((card) => {
          const chosenIndex = activeIds.indexOf(card.id);
          const isChosen = chosenIndex !== -1;
          const url = urls[card.storage_path_snapshot];

          return (
            <button
              key={card.id}
              type="button"
              disabled={isLocked || submitting}
              onClick={() => handleToggleSelect(card.id)}
              className={`relative overflow-hidden rounded-2xl border-2 text-left transition ${
                isChosen
                  ? 'border-coral bg-coral-soft ring-2 ring-coral/30 -translate-y-0.5'
                  : 'border-border-warm bg-card-paper hover:border-cobalt/60'
              } disabled:cursor-default`}
            >
              <div className="relative aspect-square bg-tabletop">
                <CardPhoto
                  src={url}
                  alt={hideCardNames ? 'Character card' : card.label_snapshot}
                  unavailable={failedPaths?.has(card.storage_path_snapshot)}
                  className="h-full w-full object-cover"
                />
                {isChosen && (
                  <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-sm bg-coral font-mono text-xs font-extrabold text-white shadow">
                    {required === 2 ? `#${chosenIndex + 1}` : '✓'}
                  </span>
                )}
              </div>
              {!hideCardNames && (
                <p className="truncate px-2 py-2 text-center text-xs font-bold text-ink">
                  {card.label_snapshot}
                </p>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
