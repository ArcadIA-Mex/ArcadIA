# Application visual assets

These assets are used by the reusable UI. Source: ArcadIA Figma file `pjc8R555rq1sIhzvz8QzRK`, Components frame `313:808`, retrieved 2026-10-17.

| File | Figma layer | Component / geometry |
|---|---|---|
| `figma/book.svg` | `313:886` | ContentCard media, native 48×48 |
| `figma/arrow-right.svg` | `313:893` | ContentCard link, native 20×20 |
| `figma/menu.svg` | `313:595` / `313:842` | IconButton, native 24×24 in a 44×44 control |
| `figma/logo.png` | `332:609` | Logo; brand sheet cropped to the 135.083×41.511 wordmark slot |

SVG root dimensions and the logo crop match the returned design context. Files are local; no temporary Figma URLs are used at runtime. Shared styling lives in `../styles/tokens.css`.

Gallery-only Figma photos now live in `../../temp/assets/figma/`, with layer IDs 335:622 (leaf), 335:623 (globe), 335:624 (numbers) and 335:625 (reading). Unused images copied from `web/src/assets/brand/` and `web/public/og.jpg` are retained in `../../temp/assets/legacy/`. That temporary folder is ignored by Git. Promote a reference asset back here when a product page actually needs it.

## Step 3 page exports

Retrieved 2026-10-17 from **Arcadia design systems** (`313:2`). Files are exact local exports, without SVG path edits or forced SVG sizing. Duplicate logo, login/register icons and classroom photo exports were verified byte-for-byte before reuse. Unused copies live in `temp/assets/unused-step3/`.

| Local asset | Frame / layer | Runtime placement |
|---|---|---|
| `site/home/imgRectangle14.jpg` and `site/home/imgRectangle14.webp` | `356:456` / `356:486` | Homepage hero; optimized web formats; 750.593×534.118 image slot on desktop |
| `site/home/imgRectangle13.svg` | `474:248` | Hero mask, 836×454 at 34.492px/40.059px within image slot |
| `site/home/imgRectangle15.jpg` and `site/home/imgRectangle15.webp` | `356:504` | Teacher card, optimized web formats; 508×226 |
| `site/home/imgRectangle16.jpg` and `site/home/imgRectangle16.webp` | `356:512` | Student card, optimized web formats; 508×226 |
| `site/home/imgRectangle8.jpg` and `site/home/imgRectangle8.webp` | `356:489`, identical to `370:1142` | School promo and intake hero, optimized web formats; 606×342 |
| `site/home/imgEllipse19.svg`, `imgEllipse20.svg` | `356:485`, `357:738`, `356:487–488` | Native 207px decorative circles |
| `site/home/imgIcon.svg` | `356:722` | Native 16px loose hero arrow, at the source layer position |
| `site/home/imgArrowRight.svg` | `356:509`, `356:517` | Native 14px role-card arrows |
| `site/home/imgChevronDown.svg` | `356:462`, identical auth exports | Native 12px header language chevron |
| `site/home/imgIconContainer*.svg` | `356:525`, `356:528`, `356:531` | Native 18px footer social marks; decorative until destinations are supplied |
| `site/home/imgLine.svg` | `356:548` | Native 1280×1 footer rule, clipped on narrow screens |
| `site/login/imgEllipse22.svg` | `474:250`, identical `474:251` | Native 908px auth backdrop circle |
| `site/login/imgMail.svg`, `imgLock.svg`, `imgEye.svg` | `357:1040`, `357:1048`, `357:1052`; identical registration exports | Native 16px field icons; reveal-state eye-off uses the shared interactive control |
| `site/login/imgLine.svg` | `357:1060`, `357:1062` | Native 176×1 auth divider, clipped on narrow screens |
| `site/school/imgEllipse20.svg`, `imgEllipse21.svg` | `370:1133–1134` | Native 207px and 147px hero circles |
| `site/school/imgEllipse11–14.svg` | `370:1149–1151`, `370:1164` | Native 122.104px step backgrounds |
| `site/school/imgEllipse15.svg` | `370:1168–1171` | Native 29.371px number badges |
| `site/school/imgVector*.svg` | `370:1159`, `370:1161–1163`, `370:1166–1167` | Native-size step illustrations; grouped offsets preserved |
| `site/school/imgIconContainer.svg` | `370:1195`, `370:1219` | Native 14px select chevron |
| `site/school/imgIconContainer1.svg` | `370:1247` | Native 16px contact-team arrow |

The shared `figma/logo.png` is identical to all selected page logo exports. The auth-card wordmark uses a 219.970×67.597 slot with the same crop percentages. The SVG circle sizes remain fixed on mobile; raster photo slots and the hero mask adapt to the viewport.

The school footer uses its own `site/school/imgIconContainer2–4.svg` exports (layers `370:1256`, `370:1259`, `370:1262`), also at native 18×18, rather than assuming the homepage footer files are identical.
