# Changelog

All notable changes to **WhoGuesser** are documented in this file.

## [0.5.10] - 2026-12-18

### Polish
- **Personal-Color Q&A & Reactions (`LiveMatchView`):** Updated Q&A history question bubbles, incoming/pending question strips, Q&A reference bars, and floating reaction chips to dynamically tint and accent using each player's chosen personal board color instead of hardcoded red/blue.

## [0.5.9] - 2026-12-18

### Polish
- **Mobile Room Code Alignment (`HomePage`):** Removed the `max-w-xs` width cap on mobile for the Room Code input + Join form so both edges line up flush with the full-width `Host a Match` button above it.

## [0.5.8] - 2026-12-18

### Polish
- **Red & Blue Split-Box Favicon (`public/favicon.svg` & `index.html`):** Added a crisp geometric SVG favicon matching the split Blue (`#1D4ED8`) and Red (`#DC2626`) square mark from the navbar.

## [0.5.7] - 2026-12-18

### Polish
- **Cleaner Headers (`Navbar` & `LiveMatchView`):** Removed the standalone sound mute/unmute button from both the main navbar and the in-game match header since SFX toggling lives directly inside the adjacent Settings modal.

## [0.5.6] - 2026-12-18

### Polish
- **Home Page Cleanup (`HomePage`):** Removed the Photos / Boards / Friends count statline (and its extra count queries) from the signed-in home screen for a cleaner mobile and desktop layout.

## [0.5.5] - 2026-12-18

### Polish
- **Centered Settings Modal (`CustomizePopover`):** Converted the settings dropdown into a centered, backdrop-dimmed modal rendered via React Portal (`createPortal`) across both desktop and mobile (in-game and out-of-game), with animated open/close transitions, Escape dismissal, and a Done footer button.

## [0.5.4] - 2026-12-18

### Polish
- **Settings Cog Trigger (`CustomizePopover`):** Replaced the plain color-square button with a crisp `Settings` cog icon so the customization/settings menu is immediately recognizable in both the compact in-game header and the main navbar.

## [0.5.3] - 2026-12-18

### Polish
- **Quick Reaction Button Placement (`LiveMatchView`):** Moved the Quick Reaction (`SmilePlus`) popover out of the top match header into a compact square button sitting inline next to the `Q&A` | `Chat` tab toggle inside the history panel (desktop and mobile).

## [0.5.2] - 2026-12-18

### Polish
- **Secret Card Styling (`LiveMatchView`):** Removed the foil shimmer (`wg-foil-sheen`) from desktop secret cards and replaced hardcoded `border-black` lines with theme-adaptive neutral `border-ink` tokens on both desktop and mobile secret cards so frames stay crisp across Light, Dark, High Contrast, and Card Club themes.

## [0.5.1] - 2026-12-18

### Fixes
- **Q&A Tab Question Counter (`LiveMatchView`):** Updated the `Q&A` tab badge in Structured mode to count only `question` events instead of system events like joining the room, starting the match, answers, or turn ends.

## [0.5.0] - 2026-12-18

### Phase E — Deck & Library QOL
- **Interactive Drag & Zoom Face-Safe Square Cropper (`ImageCropModal`):**
  - Added zero-dependency HTML5 Canvas cropper (`src/components/ImageCropModal.tsx`) with mouse/touch drag repositioning, `1.0×`–`2.5×` zoom slider and steppers, rule-of-thirds framing guide, and Reset control.
  - Shared `computeSquareCropRect` and `SquareCropParams` (`src/lib/validation.ts`, `src/lib/imageProcessor.ts`) so the live preview matches the encoded `512×512` card pixel-for-pixel.
  - Wired per-staged-item **Crop** buttons (plus thumbnail click-to-crop) and `initialFiles` ingestion into `ImageUploadModal`.
- **Page-Level Drag-and-Drop Upload (`LibraryPage` & `BoardEditorPage`):**
  - Dragging photo files anywhere over **Image Library** or **Board Editor** reveals a full-page drop overlay and opens `ImageUploadModal` pre-populated with the dropped files.
  - Photos dropped onto **Board Editor** are automatically selected and added to the deck upon upload.
- **Library Bulk Select Actions (`LibraryPage`):**
  - Added a **Select** mode toggle with multi-select checkboxes, **Select / Deselect Visible**, and a sticky bulk action bar supporting **Add to Board**, **Add Tags**, and match-safe **Delete** (preserving storage files still referenced by `match_cards`).
- **Duplicate / Clone Board (`src/lib/boards.ts`, `BoardsPage`, `BoardDetailPage`, `BoardEditorPage`):**
  - Added one-click **Clone / Duplicate** actions on both `BoardsPage` and `BoardDetailPage` to copy any accessible board (yours, a friend's, or public) into a new private board owned by you.
  - Updated `BoardEditorPage` to hydrate non-owned attached images from cloned boards so they display and reorder cleanly while editing.

## [0.4.0] - 2026-12-18

### Phase D — Instant Messaging, Async Turn Alerts & In-Game QOL
- **Friends Direct Messaging (`add_direct_messages` migration & `DirectMessagesDrawer`):**
  - Added `public.direct_messages` table with composite and partial unread indexes, a `BEFORE UPDATE` immutability trigger (restricting updates to `read_at` only), strict friend-gated RLS policies, and Realtime publication support.
  - Built an animated slide-over **Messages** drawer (`src/components/DirectMessagesDrawer.tsx`) accessible from the Navbar Messages icon (with live unread badge) and from a new **Message** button on every friend card in `FriendsPage`.
  - Supports real-time 1-on-1 delivery, optimistic instant send, friend list sorting by latest message, automatic mark-as-read, and a quick **Challenge** button inside each thread.
- **Live Async Turn & Notification Alerts:**
  - Extended `RealtimeNotificationsContext` to track live `unreadMessagesCount` and `yourTurnCount` across active Structured matches where a turn or answer is waiting on you.
  - Added a live unread badge on the Navbar **Messages** icon and combined pending invites + waiting turns on the Navbar **Play** badge.
  - Dynamically updates the browser tab title (`(Your Turn!) WhoGuesser`, `(Answer!) WhoGuesser`, `(Pick Secret) WhoGuesser`) during matches and resets cleanly on exit.
- **In-Match Chat Tab (`LiveMatchView`):**
  - Added a `Q&A` | `Chat` tab switcher inside the Match History panel (both desktop right column and mobile below-board section) with a live unread badge and inline chat composer so players can chat in Structured mode without cluttering Q&A History.
- **Suspect Star / Highlight (`FlipCard` & `LiveMatchView`):**
  - Added a toggleable gold Suspect Star button on every standing card (plus right-click shortcut) to highlight top suspects without flipping them down, persisted locally per match with a one-click clear chip.
- **Board Search & Local Shuffle (`LiveMatchView`):**
  - Added a local **Shuffle** button to randomize your own board grid order (great for side-by-side play).
  - Added an inline **Find card...** search filter for decks with 16+ cards (automatically hidden in No-Names Mode).
- **Quick Mid-Game Reactions (`LiveMatchView`):**
  - Added an animated **Quick Reaction** popover (`Nice!`, `Whoa!`, `Hmm...`, `So Close!`, `Haha!`, `GG!`) powered by ephemeral Supabase Realtime Broadcast (`room-fx:<matchId>`, zero database writes) with floating reaction chips that respect Reduced Motion.
- **One-Click Deck Share Link (`BoardDetailPage`):**
  - Added a **Copy Share Link** button for `public` and `friends` boards with instant clipboard confirmation.

## [0.3.0] - 2026-12-18

### Stats, Match History & Active Room Upgrades
- **Player Stats & Head-to-Head Match History (`/stats`):**
  - Added `src/lib/stats.ts` and `src/pages/StatsPage.tsx`, linked from the desktop Navbar, mobile bottom bar, and account menu.
  - Displays overall and per-opponent head-to-head statistics: total wins, win percentage, average questions before guessing, guess accuracy, wins by correct guess vs. opponent's wrong guess (with % of wins and % of all games), plus a filterable chronological Match History feed.
- **Richer Active Room Cards & Private Deck Name Snapshot (`add_match_board_title_snapshot` migration):**
  - Added `ActiveRoomCard` (`src/components/ActiveRoomCard.tsx`) showing who you are playing against (`vs. <Name>`), live turn status badge, deck title, and live flipped-down card counts for both players (`You flipped X/N` vs. opponent).
  - Snapshotted `matches.board_title_snapshot` at match creation and across rematches so Player 2 always sees the true deck name even when Player 1's board is private.
  - Filtered active rooms strictly to participant matches and refreshed on invite changes so declined invitations disappear immediately from "Your Open Rooms".
- **Tabletop Polish:**
  - Added crisp `2px` outlines in the opponent's personal color on folded-down opponent mini-cards (`OpponentMiniBoard`) for higher contrast.
  - Thinned the mobile secret card border to `1px` and renamed `"Flip All Up"` to `"Unflip All"`.

### Phase A — Edge-Case Hardening & Core Polish
- **Match-Safe Image Deletion (`protect_active_match_images` migration):**
  - Added `public.can_delete_image_storage(p_storage_path)` RPC so deleting an image from `LibraryPage` preserves the underlying storage object if any active or historical `match_cards` row still references it.
- **Graceful Missing-Image Fallbacks:**
  - Extended `useSignedImageUrls` to track `failedPaths` and introduced reusable `CardPhoto` (`src/components/CardPhoto.tsx`) so broken or deleted images show a clean `ImageOff` fallback instead of infinite spinners across all game views and modals.
- **Guess Modal Polish (`GuessModal`):**
  - Resets search and selection state cleanly when reopened, closes on `Escape`, and auto-selects when the exact required number of standing cards remains.

### Phase B — Chess.com-Style Rematch Session Scoreboard & Series Mode
- **Series Tracking (`add_match_series_tracking` migration):**
  - Added `matches.series_id` (indexed) and `matches.series_best_of` (`null`, `3`, `5`, or `7`), and updated `create_rematch` to carry `series_id` across rematches and start a fresh series once a Best-of-N set is clinched.
- **Live Session Scoreboard (`SessionScorePill`):**
  - Added `src/components/game/SessionScorePill.tsx` (`compact` and `card` variants) showing the live `You W – L Opponent` session record, round counter, and Best-of-N clinch status across `CreateMatchWizardPage`, `RoomPage`, `LiveMatchView`, and `GameOverModal`.

### Phase C — Progressive-Disclosure Game Twists
- **Database Schema & Authoritative Twist RPCs (`add_match_twist_columns`, `update_match_flow_rpcs_for_twists`, `update_guess_and_timeout_rpcs` migrations):**
  - Added `hide_card_names`, `question_limit`, `turn_timer_seconds`, `turn_timer_action` (`soft` / `auto_pass` / `forfeit`), `turn_started_at`, `secret_count` (`1` / `2`), and `double_secret_guess_mode` (`one_by_one` / `bonus_turn` / `both_at_once`) to `matches`, plus `second_secret_match_card_id` and `found_secret_card_ids` to `match_secrets`.
  - Updated `start_match`, `pick_secret_card`, `ask_question`, `answer_question`, `end_turn`, `submit_guess`, and `create_rematch`, and added server-verified `enforce_turn_timeout`.
- **Collapsible Twist Rules UI:**
  - Added a progressive-disclosure **Twist Rules** accordion in `CreateMatchWizardPage` and `RoomPage` (host-editable in lobby, live read-only badges for guests) with nested options for Turn Timer actions and Double Secret guess rules.
- **Live Gameplay Twist Support:**
  - **No-Names Mode:** Hides card labels across `FlipCard`, `SecretPickView`, `GuessModal`, `CardZoomModal`, and secret card holders during active play; reveals names on Game Over.
  - **Question Limit:** Tracks remaining questions per player and prompts a final guess when `0` remain.
  - **Turn Timer:** Displays a live synced countdown pill with warning highlight, audio chime, and server-verified timeout handling (`soft`, `auto_pass`, or `forfeit`).
  - **Double Secret:** Supports picking 2 distinct secrets, side-by-side desktop and dual mobile secret holders, `Found` badges on discovered secrets, partial-find banners, 2-card guessing in `both_at_once` mode, and full 4-card reveal in `GameOverModal`.

## [0.2.0] - 2026-12-18

### Visual Identity, Themes & Personalization
- **Sharp Red & Blue Modern Redesign:** Replaced soft rounded styling with crisp architectural geometry (`2px–6px` radii), Space Grotesk + Inter + JetBrains Mono typography, and a bold Classic Red (`#DC2626`) and Classic Blue (`#1D4ED8`) primary palette.
- **4 Switchable Themes:** Added `ThemeContext` supporting **Red & Blue Light** (default), **Red & Blue Dark**, **High Contrast** (`0px` edges, stark black borders), and **Card Club** (baize green dark), persisted in `localStorage`.
- **Full-Spectrum Persistent Personal Board Color:**
  - Added hex-validated `profiles.board_color` column in Supabase (`add_profile_board_color` migration) and updated generated TypeScript types.
  - Added automatic WCAG contrast and border-shade helpers (`src/lib/color.ts`) so any custom hex color (e.g., Cyan, Yellow, Pink) renders with readable ink and crisp frames.
  - Persists across sessions/devices and broadcasts live over the room's Realtime Presence channel so opponents immediately see your across-the-table mini card-backs and lobby seat accent in your chosen color.
- **Streamlined Settings Popover (`CustomizePopover`):**
  - Collapsible **Theme** section (starts minimized, smoothly expands to show all 4 theme boxes).
  - Clean **Your Color** row showing only a clickable color swatch that opens an animated popup with a full spectrum picker, hex input, and common color presets.
  - **Cards / Row** stepper (`Auto`, `2`–`8`) that evenly resizes every `4:5` board card (`repeat(N, minmax(0, 1fr))`) and compacts labels/buttons on dense rows.
  - **Card Flip** animation selector (`Vertical`, `Spin`, `Fade`) positioned right above the **SFX On/Off** and **Full Motion / Reduced** toggles.
- **Profile Settings Sync:** Added Personal Board Color (with live flipped-card and opponent-view mini preview) and Cards Per Row controls to `ProfilePage`.
- **Web Audio Sound Effects & Confetti:** Added synthesized tabletop sound effects (`src/lib/sound.ts`) and victory confetti bursts (`ConfettiBurst.tsx`), respecting mute and Reduced Motion preferences.
- **Consistent Open & Close Animations:** Created `useAnimatedPresence` hook and sharp `.wg-popover`, `.wg-modal`, `.wg-backdrop`, `.wg-sheet`, `.wg-toast`, `.wg-accordion`, and `.wg-zoom-*` transitions across all menus, modals, lightboxes, accordions, and toasts in Full Motion mode (instant in Reduced Motion mode).

### Live Gameplay & Tabletop Layout Overhaul
- **Unified 3D Card Flip & Solid Full-Color Flipped Cards:**
  - Rebuilt `FlipCard` with a unified back-to-back 3D flip (`Vertical Flip`, `Side Spin`, and `Quick Fade`) and individual personal-color card borders (removing the boxy outer board frame).
  - Flipped cards now turn cleanly into solid full-color blocks of the player's chosen color with auto-contrasting subtle labels and hover lift-up icon.
  - Added an always-visible **Enlarge** (`Maximize2`) button on every standing card's nameplate bar.
- **Across-the-Table Opponent Mini-Board:** Positioned `OpponentMiniBoard` directly above your cards showing upright vs. folded-flat mini card-backs in the opponent's chosen personal color (without leaking which specific cards were flipped).
- **Single-Line Match Header:** Moved Room Code (with copy button), Match Properties (Mode, Wrong Guess rule, Deck Size, and live Free-Text Answers toggle), and Forfeit into an animated **Match** dropdown menu so the top bar stays on a single clean row on mobile and desktop.
- **Desktop Tabletop Ergonomics:**
  - **Right Column:** Neutral black-framed **Your Secret Card** at the top (`90%` photo width, card title inside a board-style nameplate bar directly below the photo, wide `Hide` / `Show` button underneath, and muted `Click image to enlarge` hint) followed by **Q&A History / Match Feed**.
  - **Unified Centered Bottom Dock:** Anchored cleanly to the bottom-center of the board column (`bottom-4`, aligned to the `lg:col-span-8 xl:col-span-9` grid track so it never overlaps the right sidebar) for every phase: asking a question (`Your Turn — Ask a question or make a guess`), waiting for an answer, answering an incoming question (with `Show Photo` button), reviewing Q&A while flipping down cards (`End Turn`), and Free Play chat/guessing.
- **Mobile Tabletop Ergonomics:**
  - **Flush Bottom Dock:** Connected directly to the bottom edge of the screen; active questions (both asked and incoming) cleanly replace the dock until answered, and the latest Q&A reference strip stays visible above `End Turn` while flipping cards.
  - **Slide-Out Secret Card:** Clean `96×96px` black-bordered thumbnail fixed on the bottom-right with zero overlays or title, tappable to enlarge, with a thin full-height left arrow tab that smoothly slides the card off to the side of the screen and pulls it back out.
  - **Below-Board History:** Q&A History renders naturally underneath the board photos on mobile.
- **Smooth Enlarge Lightbox with Pinned Q&A Bar (`CardZoomModal`):**
  - Added smooth scale/fade zoom transitions and cached content during close.
  - Keeps the opponent's incoming question + answer controls (or your Q&A reference strip while flipping cards) pinned to the bottom of the screen even while inspecting an enlarged secret or board photo.

### Match Rules & Backend Updates
- **Optional Free-Text Answers (`add_allow_free_text_answers` migration):**
  - Added `matches.allow_free_text_answers` (default `false`), updated `public.answer_question` and `public.create_rematch`, and added `public.set_match_free_text_answers` RPC (authenticated participants only).
  - Configurable in the Match Setup Wizard, Live Lobby, and live mid-game inside the Match menu, allowing responders to click `YES`/`NO` or type a custom reply.
- **New-Turn-Only Final Guess Rule (`enforce_guess_on_new_turn` migration):**
  - Updated `public.submit_guess` and `LiveMatchView` so in Structured Q&A mode (both Sudden Death and Forgiving), a player can only make a final guess at the start of a fresh turn (`turn_phase = 'ask'`) and cannot guess after already asking a question on that turn.

### Navigation, Pages & Polish
- **Decluttered Landing Page:** Centered `WHOGUESSER` wordmark with `Sign In` and `Create Account` actions only; removed marketing eyebrow tags, demo board, how-to box, and bottom blurbs.
- **3-Step Match Creation Wizard (`CreateMatchWizardPage`) & Calm Play Hub (`PlayPage`):** Split match setup into a dedicated `/play/new` wizard (`1. Deck` → `2. Cards` → `3. Rules`) and streamlined `/play`.
- **Streamlined Friends, Boards & Navigation:** Reorganized `FriendsPage` into 3 tabs (`Friends`, `Requests`, `Add Friend`) with an animated shared-boards accordion, added mobile tab switching in `BoardEditorPage`, added a mobile bottom navigation bar and animated account dropdown in `Navbar`, and moved live health diagnostics into a compact `FooterHealthBar` modal.
- **Dark-Mode Modal Contrast Fixes:** Updated modal backdrops across upload, guess, profile, and board views to use dark translucent scrims (`bg-black/65`) instead of theme-inverted `bg-ink/50`.

## [0.1.0] - 2026-12-17

### Initial Release
- End-to-end customizable live multiplayer "Guess Who" web app built with Vite, React 19, TypeScript, Tailwind CSS v4, and Supabase (Auth + Google OAuth, Postgres with strict anti-cheat RLS & RPCs, private signed-URL image storage, Realtime rooms & invites).
- User profiles, custom image library & reusable decks/boards, friends & board sharing, room codes & real-time invites, live structured & free-play matches, and Vercel SPA deployment setup (`whoguesser.com`).
