# ArcadIA web v2

Frontend migration on `feat/web-v2`, based on the **Arcadia design systems** page in the supplied Figma board. The teacher migration is in progress; see [HANDOFF.md](HANDOFF.md) for verified capabilities, remaining backend dependencies, and the next requirements.

## Local development

Requires Node **22.12+** and npm. On a fresh checkout, run `npm ci`, then:

```sh
cd web-v2
npm run dev
```

Open `http://localhost:3002/`. Sign-in is `/ingresar`, access-code registration is `/registro`, and school intake is `/contacto?tipo=escuela`. General contact remains `/contacto`. The temporary gallery stays at `/dev/ui` and `/dev/tokens` when `temp/preview/` exists; it is excluded from production builds.

This machine also has a compatible bundled Node runtime:

```sh
PATH="/Users/sean/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH" npm run dev
```

## Step 3 implementation

- Shared public header/footer and responsive homepage: Figma `356:456`.
- Login and invite-code registration: `357:1026` and `357:1070`.
- School intake: `370:1075`, routed through the existing contact URL.
- Existing level, pricing, contact and draft legal pages retained with shared styling. These pages have no dedicated final frame on the selected board.
- English/Español switching is available only in account settings at `/{role}/cuenta`. Preference uses the existing `arcadia.lang` browser storage key, updates document language, and preserves forms and URLs when switched.
- Existing auth contracts, session storage, role guards and same-role `next` redirects. Password recovery explains the existing school-admin process. Account settings retain password change and logout.
- Teacher routes now have guarded, lazy-loaded workflow pages and shared navigation. Student and administrator pages remain migration placeholders. Some advanced teacher tools require backend endpoints that are not implemented yet; see the handoff.

Backend calls use public build configuration `PUBLIC_API_URL` (default `http://localhost:3001`). The authentication endpoints are `/api/auth/login`, `/register`, `/me`, `/change-password`, `/logout`, and the Google OAuth start/callback routes. Configure Google OAuth only on the backend with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and `GOOGLE_FRONTEND_ORIGIN`; the provider links an existing account only for verified Gmail identities or matching Google Workspace hosted domains. Other school-domain addresses must use the existing account password instead of automatic linking. No credentials or secrets are included in the frontend. The UI does not supply a registration role; the school-issued code determines it.

School intake uses the existing **proposed** `/api/public/contact` contract (`name`, `email`, `school`, `role`, `message`). Extra school details are included in `message`. It requests contact, not school/account creation. Success requires `{ "ok": true }`; failures retain entered information. Optional `PUBLIC_CONTACT_EMAIL` enables the existing email fallback. No backend endpoint was added. Live authentication/contact delivery still needs verification against the intended backend.

## Assets and typography

Used Figma exports live in `src/assets/site/`; shared component assets are in `src/assets/figma/`. See [the asset manifest](src/assets/README.md). Photos are original exports and have not yet been optimized for a release build.

Sora and Geist are bundled locally. The board's ALT Riviera display face is not supplied, so display headings use Sora as a fallback. Exact font parity remains pending that font asset. Responsive layouts adapt the desktop frames to smaller screens.

Planning documents, design-context references, browser screenshots, migration scripts, gallery specimens and unused reference assets are under Git-ignored `temp/`. The gallery remains a Spanish design specimen; it is not a product screen.

## Verification

```sh
npm run typecheck
npm test
npm run build
```

The build in `dist/` excludes temporary material. `npm run preview -- --port 3002` serves it. For the local route-contract audit, run `node temp/scripts/check-routes.mjs` while `temp/` is present.

Interaction tests mock API responses; they do not create accounts or send contact messages. The latest teacher pass passed type checking, 38 tests, and a production build. Browser visual review and live-backend verification remain pending; the user will review in their own browser. No deployment, commit or push is part of this stage.
