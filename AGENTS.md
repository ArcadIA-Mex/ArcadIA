# AGENTS.md

## Architecture
- **Backend**: Hono + Bun (TypeScript) API server on port 3001, SQLite database
- **Frontend**: Expo (React Native) web app on port 8081 (mapped to host 3000), uses `rork` CLI wrapper fetched via `bunx`
- **Database**: SQLite at `DATA_DIR/arcadia.db`, auto-created on first boot with schema + curriculum indices + HS chunks

## Setup
- Backend bootstraps on startup: creates tables, imports bundled curriculum indices + HS chunks
- Seed: `bun run seed:test` creates test accounts for all roles (all password `Test1234!`)
  - `admin@test.com` → Admin
  - `teacher0@test.com` → Docente Grade 6 Grupo A
  - `student0@test.com` → Estudiante Grade 6 Grupo A
- Frontend uses `rork start --web` (not raw expo) — rork is fetched via bunx at runtime
- The seed service runs automatically after backend healthcheck passes

## Environment
- `JWT_SECRET`: signs auth tokens (falls back to insecure default if unset)
- `OPENROUTER_API_KEY`: powers all AI features (app boots without it, AI returns placeholders)
- `EXPO_PUBLIC_API_URL`: backend URL for frontend API calls (set to public backend URL in compose)
- `ALLOWED_ORIGINS`: comma-separated CORS origins for the backend
- `DATA_DIR`: where arcadia.db lives (set to named volume `/app/data` in compose)

## Verification
- Backend health: `GET /health` returns `{ status: 'ok' }`
- Frontend: Expo web dev server on port 8081 (mapped to host 3000)
- Test accounts: `admin@test.com`, `teacher0@test.com`, `student0@test.com` — all password `Test1234!`

## Design System
- Theme tokens live in `expo/constants/theme.ts` — all screens import from here
- UI primitives (buttons, chips, badges, loading, empty states) in `expo/components/ui.tsx`
- AppShell component provides the desktop sidebar + topbar layout for authenticated screens
- Design: cream surfaces, navy ink ramp, teal accent, Inter/Source Serif 4 type, 6px radii, no shadows/gradients/emoji
