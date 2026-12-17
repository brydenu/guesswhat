# GuessWhat

A customizable, real-time multiplayer **"Guess Who"-style** web application where every board is built from **100% user-uploaded images** — private by default, shareable with friends, and synced live across desktop and mobile.

> **Zero AI-generated art:** GuessWhat contains no starter decks or AI-generated imagery. Every game card is uploaded by players and organized into reusable personal or shared boards.

---

## Features

### Accounts & Profiles
- **Email/Password** and **Google OAuth** authentication via Supabase Auth (`/auth` & `/auth/callback`).
- Mandatory unique **`@username`** onboarding (3–20 lowercase alphanumeric/underscore characters) with live availability checks.
- Editable display name, `@username`, and client-side auto-cropped (`256×256` WebP/JPEG) profile avatar.

### Private Image Library & Saved Boards (Decks)
- **Bulk drag-and-drop uploader** with client-side `512×512` square center-cropping and WebP compression (JPEG fallback).
- Editable card display names and `#tags` with instant search and tag filtering.
- **Reusable Saved Boards** built from your library with card ordering and custom cover selection.
- Three board visibility levels enforced at the database and Storage layers:
  - **Private** (default) — only visible to you, automatically unlocked for your opponent inside an active match.
  - **Friends** — browseable and playable by accepted friends.
  - **Public** — browseable and playable by any signed-in player.

### Friends System & Live Invites
- Search players by `@username`, send/accept/decline/cancel friend requests, and view friends' shared boards directly from `/friends`.
- **Real-time in-app notifications** (Supabase Realtime `postgres_changes`): live navbar badges for incoming friend requests & match invites, plus a floating **Live Game Invite** toast with one-click room joining anywhere in the app.

### Customizable Match Builder & Live Lobby
- Join rooms via a **6-character room code** (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, no ambiguous `0/O/1/I`), a **shareable `/room/:code` link**, or a **live friend invite**.
- Pick any accessible saved board **or** switch to **Custom Mix** to cherry-pick across your library and shared boards.
- Configure board size (`12`, `16`, `24`, `32`, or custom `N` ≥ 4) using **Random Subset (Reshuffle)** or **Manual Cherry-Pick**.
- Host-configurable match rules synced live in the lobby:
  - **Game Mode**: `Structured Q&A` (turn-based Ask → Yes/No → Flip → End Turn) or `Free Play / Voice` (flip freely while talking on Discord/Zoom/in person, with optional text chat).
  - **Secret Card**: `Random` server assignment or `Pick Your Own` secret phase.
  - **Wrong Final Guess**: `Sudden Death` (classic instant loss) or `Forgiving` (flips guessed card down and passes turn).
- Real-time **Presence** (`Online` / `Offline`) indicators for both player seats.

### Live Multiplayer Gameplay
- **3D flip cards** (`rotateY(180deg)`) styled with Player 1 (coral) and Player 2 (cobalt) accents, persisted in Postgres so mid-match page reloads restore your exact board.
- **Opponent Mini-Board** showing your opponent's remaining standing card count in real time without ever leaking *which* specific cards they flipped.
- Privacy-toggleable **Your Secret Card** dock to prevent shoulder-surfing.
- **Server-validated Final Guess** modal (`Standing Only` / `All Cards` filter) with side-by-side **Secret Card Reveal** on game over and one-click **Instant Rematch** (`create_rematch` RPC) pre-seating both players in a fresh room.

---

## Tech Stack

- **Frontend:** [Vite 6](https://vite.dev/), [React 19](https://react.dev/), [TypeScript 5.8](https://www.typescriptlang.org/), [Tailwind CSS v4](https://tailwindcss.com/), [React Router v7](https://reactrouter.com/), [Lucide Icons](https://lucide.dev/)
- **Backend:** [Supabase](https://supabase.com/)
  - **Auth:** Email/Password + Google OAuth (PKCE)
  - **Database:** PostgreSQL with strict Row-Level Security (RLS) and atomic PL/pgSQL RPCs
  - **Storage:** Private `card-images` bucket (batch signed URLs with in-memory TTL caching) + public `avatars` bucket
  - **Realtime:** `postgres_changes` + Presence channels

---

## Architecture & Security Model

GuessWhat enforces game fairness and asset privacy in PostgreSQL rather than trusting the browser:

- **Anti-Cheat Secret Isolation (`public.match_secrets`):** RLS permits each player to `SELECT` only their own secret card while a match is in progress (`status <> 'finished'`). Direct client writes are revoked. All guessing goes through the server-side `submit_guess` RPC (`SECURITY DEFINER`, `set search_path = ''`, explicit `auth.uid()` checks, row locking `FOR UPDATE`). Both secret cards become readable to participants only after `status = 'finished'`.
- **Private Flipped-Card State (`public.match_player_state`):** Players can only read and update their own `flipped_card_ids`. A private trigger (`private.sync_match_remaining_count`) syncs only the aggregate integer counts (`host_remaining_count`, `guest_remaining_count`) onto `public.matches`.
- **Private Image Storage (`card-images`):** Objects are stored under `{owner_id}/{uuid}.{webp|jpg}` in a private bucket. Storage RLS grants `SELECT` only to the owner, authorized viewers of `friends`/`public` boards containing the image, or participants of a match whose `match_cards` snapshot includes that image.
- **Hardened Privileges:** Trigger functions live in a non-exposed `private` schema, `anon` has no table or game-RPC access (only the read-only `health_check` RPC), and all foreign keys and RLS filter columns are indexed.

---

## Project Structure

```text
guesswhat/
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .env.example
└── src/
    ├── main.tsx
    ├── App.tsx                                # Route map & providers
    ├── index.css                              # Tailwind v4 theme tokens & 3D flip utilities
    ├── types/
    │   └── database.ts                        # Generated Supabase TypeScript schema types
    ├── lib/
    │   ├── supabase.ts                        # Typed Supabase client
    │   ├── validation.ts                      # Username normalization/validation & square cropper
    │   └── imageProcessor.ts                  # Card image validation, WebP compression, label/tag helpers
    ├── hooks/
    │   └── useSignedImageUrls.ts              # Batched signed-URL resolver with TTL cache
    ├── contexts/
    │   ├── AuthContext.tsx                    # Session, profile hydration, email & Google OAuth
    │   └── RealtimeNotificationsContext.tsx   # Live friend-request counts & match invites
    ├── components/
    │   ├── AppShell.tsx                       # Layout shell + global InviteToast
    │   ├── Navbar.tsx                         # Top nav with live notification badges
    │   ├── ProtectedRoute.tsx                 # Auth + @username onboarding route guard
    │   ├── ImageUploadModal.tsx               # Multi-photo drag-and-drop auto-crop uploader
    │   ├── InviteToast.tsx                    # Floating real-time match invite banner
    │   └── game/
    │       ├── FlipCard.tsx                   # 3D perspective flip card
    │       ├── OpponentMiniBoard.tsx          # Live remaining-card indicator & presence
    │       ├── SecretPickView.tsx             # Pick-Your-Own secret card phase
    │       ├── GuessModal.tsx                 # Final guess picker & rule warning
    │       ├── GameOverModal.tsx              # Side-by-side secret reveal & Instant Rematch
    │       └── LiveMatchView.tsx              # Active gameplay controller (Q&A, Free Play, flips)
    └── pages/
        ├── HomePage.tsx                       # Landing hub & live Supabase health checks
        ├── AuthPage.tsx                       # Sign In / Create Account + Google OAuth
        ├── AuthCallbackPage.tsx               # OAuth PKCE callback handler
        ├── OnboardingPage.tsx                 # Mandatory @username picker
        ├── ProfilePage.tsx                    # Profile & avatar editor
        ├── LibraryPage.tsx                    # Private image library
        ├── BoardsPage.tsx                     # My Boards / Friends' Boards / Public Boards
        ├── BoardEditorPage.tsx                # Create & edit saved boards
        ├── BoardDetailPage.tsx                # Preview board & launch match
        ├── FriendsPage.tsx                    # @username search, requests, friends & shared boards
        ├── PlayPage.tsx                       # Join by code & custom match builder
        └── RoomPage.tsx                       # Live lobby (Presence, invites, rules) & match container
```

---

## Local Development Setup

### Prerequisites
- **Node.js 22+** and **npm 10+**
- A **Supabase** project with the GuessWhat database schema, RLS policies, game RPCs, storage buckets (`card-images` private, `avatars` public), and Realtime publications configured.

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project URL and publishable key (`sb_publishable_...`):

```bash
cp .env.example .env.local
```

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

> Never commit `.env.local` or use a `service_role` / secret key in the browser.

### 3. Configure Supabase Auth (Recommended)

In your **Supabase Dashboard**:
1. **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:5173`
   - **Redirect URLs:** add `http://localhost:5173/auth/callback`
2. **Authentication → Providers → Email**:
   - For local testing without hitting Supabase's built-in email rate limit (~2 emails/hour), toggle **Confirm email** off (or configure custom SMTP under **Project Settings → Auth → SMTP Settings** for production).
3. **Authentication → Providers → Google** *(optional, for Google Sign-In)*:
   - Create a Web OAuth 2.0 client in Google Cloud Console with:
     - **Authorized JavaScript origins:** `http://localhost:5173` and `https://<project-ref>.supabase.co`
     - **Authorized redirect URI:** `https://<project-ref>.supabase.co/auth/v1/callback`
   - Paste the **Client ID** and **Client Secret** into Supabase and enable the Google provider.

### 4. Run Locally

```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The home page includes a live **Supabase Status** panel verifying Postgres/RPC, Auth, and Realtime WebSocket connectivity.

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server on `http://localhost:5173` |
| `npm run typecheck` | Run strict TypeScript type checking (`tsc -b --noEmit`) |
| `npm run build` | Type-check and build production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |

---

## Deploying to Production

Because Supabase hosts the database, auth, storage, and real-time layer, the frontend deploys as a static SPA (e.g., **Vercel**, **Netlify**, or **Cloudflare Pages**):

1. Import this GitHub repository into your hosting provider (framework preset: **Vite**, build command: `npm run build`, output directory: `dist`).
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the host's Environment Variables settings.
3. Configure an SPA fallback rewrite so client routes like `/room/:code` and `/auth/callback` serve `index.html`.
4. Update two auth settings with your live domain:
   - **Supabase → Authentication → URL Configuration:** set **Site URL** to `https://yourdomain.com` and add `https://yourdomain.com/auth/callback` under **Redirect URLs**.
   - **Google Cloud → Google Auth Platform:** add `https://yourdomain.com` under **Authorized JavaScript origins** and publish your OAuth consent screen under **Audience**.
