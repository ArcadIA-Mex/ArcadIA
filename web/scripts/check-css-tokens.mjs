#!/usr/bin/env node
/**
 * Part of `npm run lint`. CSS in src/ takes colors and font sizes from src/styles/tokens.css:
 * a raw hex color or a raw font size in a module fails the check. Add a token there instead.
 * The public site (src/features/site) keeps its own type sizes, so only its colors are checked.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../src/', import.meta.url).pathname;
const TOKEN_FILES = new Set(['styles/tokens.css', 'styles/teacher-tokens.css']);

function* cssFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* cssFiles(path);
    else if (name.endsWith('.css')) yield path;
  }
}

/** Drops comments and var(...) fallbacks, keeping line breaks so line numbers stay right. */
function clean(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
    .replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g, (v) => v.replace(/[^\n]/g, ' '));
}

const problems = [];
for (const file of cssFiles(root)) {
  const rel = relative(root, file);
  if (TOKEN_FILES.has(rel)) continue;
  const text = clean(readFileSync(file, 'utf8'));
  const checkSizes = !rel.startsWith('features/site/');
  const declaration = /([a-z-]+)\s*:\s*([^;{}]+)/g;
  let m;
  while ((m = declaration.exec(text))) {
    const [, prop, value] = m;
    const line = text.slice(0, m.index).split('\n').length;
    if (/#[0-9a-fA-F]{3,8}\b/.test(value)) problems.push(`src/${rel}:${line} raw color in "${prop}: ${value.trim()}", use a color token`);
    if (checkSizes && (prop === 'font-size' || prop === 'font') && /(^|[\s(,/])[0-9.]+(px|rem|em)\b/.test(value)) {
      problems.push(`src/${rel}:${line} raw font size in "${prop}: ${value.trim()}", use a --font-size-* token`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} raw value(s). Colors and font sizes come from src/styles/tokens.css.`);
  process.exit(1);
}
console.log('CSS tokens check passed.');
