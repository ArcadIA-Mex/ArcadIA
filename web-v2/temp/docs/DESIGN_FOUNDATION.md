# Design foundation

## Implemented structure

```text
src/
  global.ts                 # public app name, locales, roles and existing URL constants
  styles/tokens.css         # palette, semantic roles, type, spacing, corners, shadows
  styles/global.css         # base styles, focus, mobile type and reduced motion
  ui/                       # reusable components adapted from web/src/ui
  assets/brand/             # previous implementation assets
  assets/social/            # previous social-sharing image
  assets/figma/             # exact component-board exports
  app/                      # foundation preview entry point and gallery
```

Colors have one source in CSS variables. TypeScript holds public application constants only. Secrets, API credentials, private configuration, and environment reads are not included. Product copy will follow the existing localization approach; the development gallery's Spanish specimen copy is currently local to the gallery and still needs localization.

## English / Español requirement

All v2 screens and shared components must support English and Spanish. Place an English / Español language toggle in user settings, and apply the selected language consistently across the application.

- Keep user-facing text in translation dictionaries, including navigation, buttons, form labels, placeholders, validation messages, loading/error/empty states, notifications and accessibility labels. Localize the foundation gallery as well.
- Reuse the existing `web/src/i18n` approach. Components receive translated labels or read the shared locale context; avoid hardcoded Spanish or English in reusable controls.
- Persist the preference across reloads and visits. Account synchronization and the preference storage mechanism remain implementation decisions.
- Format dates, times and numbers using the selected locale. Preserve entered data and the current screen when switching languages.
- Update the document language and allow layouts to accommodate both languages without clipped labels.
- Keep existing Spanish URL paths unchanged when switching language. UI localization does not automatically translate user-generated content or source textbook material.
- Verify each migrated screen in both languages, including validation and accessibility text. Spanish remains the current default in `global.ts` until changed by the user.

This requirement is recorded; the settings toggle and locale wiring are not implemented in the foundation preview yet.

## Design evidence and decisions

Design context and screenshots were inspected for Color Guide `313:350`, Type Guide `313:462`, and Components `313:808` in file `pjc8R555rq1sIhzvz8QzRK`.

- Cream is labeled `#FDF7E1` but its swatch fill is `#F7E7B0`; purple is labeled `#8B73B4` but its fill is `#ACA2D0`. Both pairs have separate palette tokens. Background initially uses labeled cream.
- Color pair examples supply dark ink `#15533E`, success `#1E7A45` and error `#C62828`. Primary actions use the dark ink/white pairing; brand green remains available for decoration. This is an explicit readability decision across conflicting button specimens.
- Components supply mint `#B5DCCF`, disabled gray `#D9D9D9`, 8px input corners, 10px compact button corners, 16px card corners and `0 4px 16px rgba(20,20,20,.08)` card shadows. Role-specific radius names avoid the board's inconsistent generic radius names.
- Standard buttons follow the rounded 20px specimen; compact buttons follow the 16px component specimen. Controls can grow for wrapped content instead of clipping to fixed-height Figma boxes.
- SF Pro Display/Rounded are named with OS fallbacks. No font files were downloaded. Exact typography depends on font availability; some board annotations still use Inter.
- The guide provides desktop/mobile type sizes. The foundation applies mobile sizes below 768px as an initial implementation choice, not a Figma-specified breakpoint. Full responsive page compositions remain page work.
- Spacing uses the existing 4px scale. Status tints, disabled controls, loading/error/empty states and keyboard focus are explicit implementation adaptations where the board has no complete state design.
- Original component behavior is reused, including refs and native control semantics. Password reveal respects disabled state; validation descriptions preserve externally supplied accessibility references. Icon buttons require an accessible label and default to `type="button"`.
- Figma book/menu/arrow SVG dimensions are preserved. The logo source is a brand sheet: Logo reproduces the exact crop percentages and 135.083×41.511 slot. Photo samples use the Figma cover aspect ratio. See the asset manifest for layer IDs.

## Components ready for page work

`Button`, `buttonClass`, `IconButton`, `TextField`, `TextArea`, `Select`, `Checkbox`, `Switch`, `Card`, `CardHeader`, `ContentCard`, `Tag`, `Badge`, `Icon`, `IconBox`, `Logo`, `PageHeader`, `Stack`, `Row`, `Grid`, `Split`, `Muted`, `FormError`, `Spinner`, `CenteredSpinner`, `Skeleton`, `EmptyState`, and `ErrorState`.

Navigation/header/footer compositions belong to the selected page variants in steps 3–4. Specialized tables, dialogs, charts and reader tools can reuse the corresponding existing components as those workflows are migrated.

## Verification and limits

TypeScript checking, interaction tests, the production preview build and route inventory comparison are run locally. CSS references were checked for missing/duplicate tokens, and Figma asset files were checked for non-empty contents and native dimensions. Browser visual review is left to the user's requested workflow; the gallery is ready for that review. No claim of page-level pixel parity is made before variants and fonts are settled.

Step 1's route/coverage audit is complete, with variant choices recorded as open decisions. Step 2's runnable shared foundation is implemented. Step 3 public pages and authentication have not been started.

## Step 3 update — 2026-10-17

The historical step-2 status above is superseded for product screens: public/auth pages are now implemented, and the application runs at `/`. The optional gallery remains at `/dev/ui` and `/dev/tokens`. Locale context, browser persistence, public language selection and account-settings language selection are implemented. The ignored gallery is still a Spanish specimen.

Page-specific color aliases now supplement component-guide tokens using selected frames 356:456, 357:1026, 357:1070 and 370:1075. Sora and Geist are bundled; ALT Riviera is unavailable and falls back to Sora. Existing semantic components are reused with form sizing variables and optional exported icons. Source exports and verification screenshots remain in temp; used assets are permanent.
