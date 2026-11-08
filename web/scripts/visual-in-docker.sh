#!/bin/sh
# Runs the screenshot checks inside the Playwright image the web-visual CI job uses, so local and
# CI renders match. Needs Docker. Run from web/ through npm:
#   npm run e2e:visual:docker    compare against the baselines
#   npm run e2e:visual:update    rewrite the baselines in e2e-visual/__screenshots__
# Extra arguments go to Playwright, for example: npm run e2e:visual:update -- -g docente-inicio
set -eu
IMAGE=mcr.microsoft.com/playwright:v1.63.0-noble
REPO=$(cd .. && pwd)
# linux/amd64 matches the GitHub runners; Chromium can render a little differently on arm64.
docker run --rm --platform linux/amd64 -e CI= -v "$REPO/web":/src/web:ro -v "$REPO/shared":/src/shared:ro -v "$REPO/web/e2e-visual":/out "$IMAGE" sh -c '
  set -e
  mkdir -p /work/web && cp -R /src/shared /work/shared
  cd /src/web && tar --exclude=./node_modules --exclude=./dist --exclude="./test-results*" --exclude="./playwright-report*" -cf - . | tar -xf - -C /work/web
  cd /work/web && npm ci --no-audit --no-fund > /dev/null
  status=0
  npx playwright test --config playwright.visual.config.ts "$@" || status=$?
  rm -rf /out/__screenshots__ && cp -R e2e-visual/__screenshots__ /out/
  exit $status
' sh "$@"
