# Changelog

All notable changes to **WhoGuesser** are documented in this file.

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
