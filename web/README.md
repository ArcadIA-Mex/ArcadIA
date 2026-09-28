# ArcadIA web

Browser app for ArcadIA: React DOM + TypeScript, built with [Rsbuild](https://rsbuild.rs).
It replaces the Expo web app (`../expo`), which stays in place until this one passes
verification. See `docs/ARCHITECTURE_DECISIONS.md` and `docs/MIGRATION_CONTRACT.md` on the
`codex/architecture-decisions` branch for the target architecture. Work is tracked in the
[frontend roadmap](https://github.com/ArcadIA-Mex/ArcadIA/issues/57).

## Setup

Requires Node 22+.

```bash
cd web
npm install
cp .env.example .env   # optional
npm run dev            # http://localhost:3000 (set PORT to use another port)
```

| Variable | Purpose |
|---|---|
| `PUBLIC_API_URL` | Backend API origin. Defaults to `http://localhost:3001`. |
| `PORT` | Dev server port. Defaults to `3000`, which the backend CORS allows; other ports need adding to the backend's `ALLOWED_ORIGINS`. |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload and SPA fallback for deep links |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | Vitest (jsdom + Testing Library) |

## Routes

Routes are prefixed by role. Expo served every role's home at `/home` and picked the
screen after auth loaded, which bounced hard refreshes to login.

| Path | Screen |
|---|---|
| `/` | Public homepage (server-rendered on Cloudflare later) |
| `/ingresar`, `/registro` | Login and invite-code registration |
| `/estudiante/*` | Student app |
| `/docente/*` | Teacher app |
| `/admin/*` | School administrator app |

## Layout

```
src/
  app/        entry (main.tsx), route table (router.tsx), route screens
  lib/        framework-free helpers (env, formatting, …)
  test/       test setup
```
