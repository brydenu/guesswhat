import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Loader2, Search, ShieldAlert, X } from 'lucide-react';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import type { Tables } from '../../types/database';

type MatchCardRow = Tables<'match_cards'>;

interface GuessModalProps {
  open: boolean;
  cards: MatchCardRow[];
  urls: Record<string, string>;
  flippedSet: Set<number>;
  wrongGuessRule: string;
  submitting: boolean;
  onClose: () => void;
  onConfirmGuess: (cardId: number) => void;
}

export default function GuessModal({
  open,
  cards,
  urls,
  flippedSet,
  wrongGuessRule,
  submitting,
  onClose,
  onConfirmGuess,
}: GuessModalProps) {
  const [search, setSearch] = useState('');
  const [onlyStanding, setOnlyStanding] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { mounted, state } = useAnimatedPresence(open, 160);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cards.filter((card) => {
      if (onlyStanding && flippedSet.has(card.id)) return false;
      if (!q) return true;
      return card.label_snapshot.toLowerCase().includes(q);
    });
  }, [cards, flippedSet, onlyStanding, search]);

  if (!mounted) return null;

  const selectedCard = cards.find((c) => c.id === selectedId) ?? null;
  const isSuddenDeath = wrongGuessRule === 'sudden_death';

  return (
    <div
      data-state={state}
      onClick={() => !submitting && onClose()}
      className="wg-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
    >
      <div
        data-state={state}
        onClick={(e) => e.stopPropagation()}
        className="wg-surface wg-modal flex max-h-[90vh] w-full max-w-2xl flex-col shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border-warm px-6 py-4">
          <div>
            <h2 className="text-xl font-bold text-ink">Make Your Final Guess</h2>
            <p className="text-xs text-ink-muted">
              Select who you think is your opponent&apos;s secret character.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-xl p-2 text-ink-muted hover:bg-tabletop hover:text-ink disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Rule Warning */}
        <div
          className={`mx-6 mt-4 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
            isSuddenDeath
              ? 'border-coral/40 bg-coral-soft text-coral-dark'
              : 'border-cobalt/30 bg-cobalt-soft text-cobalt-dark'
          }`}
        >
          {isSuddenDeath ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="h-4 w-4 shrink-0" />
          )}
          <span>
            {isSuddenDeath
              ? 'Sudden Death is active: guessing wrong loses the round immediately!'
              : 'Forgiving rule is active: a wrong guess flips that card down and passes your turn.'}
          </span>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-2 px-6 pt-4">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search character name..."
              className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2 pl-9 pr-3 text-xs font-semibold text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyStanding((v) => !v)}
            className={`rounded-xl border-2 px-3 py-2 text-xs font-bold transition ${
              onlyStanding
                ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                : 'border-border-warm bg-tabletop text-ink-muted'
            }`}
          >
            {onlyStanding ? 'Standing Only' : 'Showing All Cards'}
          </button>
        </div>

        {/* Card Picker */}
        <div className="flex-1 overflow-y-auto p-6">
          {filteredCards.length === 0 ? (
            <p className="py-8 text-center text-xs font-medium text-ink-muted">
              No matching cards. Toggle &ldquo;Standing Only&rdquo; to show flipped cards.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {filteredCards.map((card) => {
                const isSelected = selectedId === card.id;
                const url = urls[card.storage_path_snapshot];
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => setSelectedId(card.id)}
                    className={`overflow-hidden rounded-xl border-2 text-left transition ${
                      isSelected
                        ? 'border-coral bg-coral-soft ring-2 ring-coral/30'
                        : 'border-border-warm bg-tabletop hover:border-cobalt'
                    }`}
                  >
                    <div className="relative aspect-square bg-tabletop-deep">
                      {url && (
                        <img
                          src={url}
                          alt={card.label_snapshot}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {isSelected && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-coral text-white">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <p className="truncate px-2 py-1.5 text-center text-xs font-bold text-ink">
                      {card.label_snapshot}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-border-warm px-6 py-4">
          <span className="text-xs font-semibold text-ink-muted">
            {selectedCard ? (
              <>
                Guessing: <strong className="text-ink">{selectedCard.label_snapshot}</strong>
              </>
            ) : (
              'Select a card above'
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border-2 border-border-warm bg-tabletop px-4 py-2 text-xs font-bold text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedId || submitting}
              onClick={() => selectedId && onConfirmGuess(selectedId)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-5 py-2 text-xs font-bold text-white shadow-[var(--shadow-button-coral)] hover:bg-coral-dark disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Submit Final Guess
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
