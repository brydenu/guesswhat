import { Link } from 'react-router-dom';
import { ArrowRight, Gamepad2, Layers } from 'lucide-react';
import { getBorderShadeHex, isValidHexColor } from '../lib/color';

export interface ActiveRoomSummary {
  id: number;
  room_code: string;
  status: string;
  game_mode: string;
  turn_phase: string;
  current_turn_user_id: string | null;
  card_count: number;
  host_id: string;
  guest_id: string | null;
  host_remaining_count: number;
  guest_remaining_count: number;
  opponent_name: string | null;
  opponent_color: string | null;
  board_title: string | null;
}

export const ACTIVE_ROOM_SELECT = `
  id,
  room_code,
  status,
  game_mode,
  turn_phase,
  current_turn_user_id,
  card_count,
  board_title_snapshot,
  host_id,
  guest_id,
  host_remaining_count,
  guest_remaining_count,
  host:profiles!matches_host_id_fkey ( display_name, username, board_color ),
  guest:profiles!matches_guest_id_fkey ( display_name, username, board_color ),
  source_board:boards!matches_source_board_id_fkey ( title )
`;

interface RawRoomRow {
  id: number;
  room_code: string;
  status: string;
  game_mode: string;
  turn_phase: string;
  current_turn_user_id: string | null;
  card_count: number;
  board_title_snapshot: string | null;
  host_id: string;
  guest_id: string | null;
  host_remaining_count: number;
  guest_remaining_count: number;
  host: unknown;
  guest: unknown;
  source_board: unknown;
}

export function mapActiveRoomRow(row: RawRoomRow, currentUserId: string): ActiveRoomSummary {
  const host = row.host as {
    display_name: string | null;
    username: string | null;
    board_color: string | null;
  } | null;
  const guest = row.guest as {
    display_name: string | null;
    username: string | null;
    board_color: string | null;
  } | null;
  const board = row.source_board as { title: string } | null;

  const isHost = row.host_id === currentUserId;
  const opp = isHost ? guest : host;
  const oppName = opp?.display_name || (opp?.username ? `@${opp.username}` : null);

  return {
    id: row.id,
    room_code: row.room_code,
    status: row.status,
    game_mode: row.game_mode,
    turn_phase: row.turn_phase,
    current_turn_user_id: row.current_turn_user_id,
    card_count: row.card_count,
    host_id: row.host_id,
    guest_id: row.guest_id,
    host_remaining_count: row.host_remaining_count,
    guest_remaining_count: row.guest_remaining_count,
    opponent_name: oppName,
    opponent_color: opp?.board_color ?? null,
    board_title: row.board_title_snapshot ?? board?.title ?? null,
  };
}

function getTurnBadge(
  room: ActiveRoomSummary,
  currentUserId: string
): { label: string; tone: 'action' | 'answer' | 'neutral' } {
  if (room.status === 'lobby') {
    return { label: room.guest_id ? 'Lobby · Ready' : 'Lobby · Waiting', tone: 'neutral' };
  }
  if (room.status === 'picking') {
    return { label: 'Picking Secrets', tone: 'answer' };
  }
  if (room.game_mode !== 'structured') {
    return { label: 'Free Play', tone: 'neutral' };
  }

  const isMyTurn = room.current_turn_user_id === currentUserId;
  const oppLabel = room.opponent_name ?? 'Opponent';

  if (!isMyTurn && room.turn_phase === 'answer') {
    return { label: 'Your Turn · Answer', tone: 'answer' };
  }
  if (isMyTurn && room.turn_phase === 'ask') {
    return { label: 'Your Turn', tone: 'action' };
  }
  if (isMyTurn && room.turn_phase === 'flip_or_guess') {
    return { label: 'Your Turn · Flip Cards', tone: 'action' };
  }
  if (isMyTurn && room.turn_phase === 'answer') {
    return { label: `${oppLabel} Answering`, tone: 'neutral' };
  }
  return { label: `${oppLabel}'s Turn`, tone: 'neutral' };
}

export default function ActiveRoomCard({
  room,
  currentUserId,
}: {
  room: ActiveRoomSummary;
  currentUserId: string;
}) {
  const isHost = room.host_id === currentUserId;
  const myRemaining = isHost ? room.host_remaining_count : room.guest_remaining_count;
  const oppRemaining = isHost ? room.guest_remaining_count : room.host_remaining_count;
  const myFlipped = Math.max(0, Math.min(room.card_count, room.card_count - myRemaining));
  const oppFlipped = Math.max(0, Math.min(room.card_count, room.card_count - oppRemaining));

  const turn = getTurnBadge(room, currentUserId);
  const badgeClasses =
    turn.tone === 'action'
      ? 'bg-coral-soft text-coral-dark'
      : turn.tone === 'answer'
        ? 'bg-cobalt-soft text-cobalt-dark'
        : 'bg-card-paper text-ink-muted';

  const hasOppColor = isValidHexColor(room.opponent_color);

  return (
    <Link
      to={`/room/${room.room_code}`}
      className="group block space-y-2.5 rounded-sm border border-border-warm bg-tabletop p-3.5 transition hover:border-coral"
    >
      {/* Top Row: Opponent Name + Turn Status Badge */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {hasOppColor ? (
            <span
              className="h-3 w-3 shrink-0 rounded-[2px] border"
              style={{
                backgroundColor: room.opponent_color!,
                borderColor: getBorderShadeHex(room.opponent_color!),
              }}
            />
          ) : (
            <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-coral" />
          )}
          <span className="truncate text-sm font-bold text-ink">
            {room.opponent_name ? `vs. ${room.opponent_name}` : 'Waiting for opponent'}
          </span>
        </div>

        <span
          className={`shrink-0 rounded-sm px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeClasses}`}
        >
          {turn.label}
        </span>
      </div>

      {/* Middle Row: Board Name + Card Count */}
      <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 shrink-0 text-cobalt" />
          <span className="truncate font-semibold text-ink">
            {room.board_title ?? 'Custom Mix'}
          </span>
          <span className="shrink-0">· {room.card_count} cards</span>
        </span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-ink" />
      </div>

      {/* Bottom Row: Flipped Card Counts (You vs. Opponent) */}
      <div className="grid grid-cols-2 gap-2 border-t border-border-warm pt-2 text-[11px]">
        <div className="flex items-center justify-between gap-1 rounded-sm bg-card-paper px-2.5 py-1">
          <span className="font-semibold text-ink-muted">You flipped</span>
          <span className="font-mono font-bold text-ink">
            {myFlipped}/{room.card_count}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1 rounded-sm bg-card-paper px-2.5 py-1">
          <span className="truncate font-semibold text-ink-muted">
            {room.opponent_name ?? 'Opponent'}
          </span>
          <span className="font-mono font-bold text-ink">
            {room.guest_id ? `${oppFlipped}/${room.card_count}` : '—'}
          </span>
        </div>
      </div>
    </Link>
  );
}
