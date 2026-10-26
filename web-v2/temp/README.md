# Temporary local work

This directory is ignored by Git and excluded from the final application build.
Files were moved here rather than deleted.

- `docs/`: route inventory, design decisions and migration notes.
- `scripts/`: migration-only route comparison tool.
- `preview/`: foundation gallery and its development entry point.
- `assets/figma/`: sample photos used only by the gallery.
- `assets/legacy/`: unused image copies from the old application, retained for reference.

`npm run dev` uses the gallery while `temp/preview/main.tsx` exists. A checkout
without this folder uses the application entry point instead. `npm run build`
always uses the application entry point and excludes these references.

To recheck migration coverage from `web-v2/`:

```sh
node temp/scripts/check-routes.mjs
```

Promote an asset into `src/assets/` only when an implemented page needs it.
Keep permanent UI, tokens, public constants, tests, dependency manifests and
build configuration outside this folder. Important product requirements also
remain in the root README, including English / Español and route preservation.
