/**
 * Zero-dependency bundler for Organic Polis -> docs/index.html
 *
 * Concatenates ES modules in topological order, strips import/export syntax cleanly,
 * inlines src/styles.css, and outputs a 100% self-contained static docs/index.html
 * that works offline, via file://, or on GitHub Pages with zero build step.
 */

import fs from 'node:fs';
import path from 'node:path';

const MODULES = [
  'sim/rng.js',
  'sim/terrain.js',
  'sim/dynasty.js',
  'sim/roads.js',
  'sim/buildings.js',
  'sim/agents.js',
  'sim/engine.js',
  'src/assets.js',
  'src/audio.js',
  'src/renderer.js',
  'src/ui.js',
  'src/app.js',
];

function stripModuleSyntax(src, filename) {
  // Remove multi-line or single-line import statements
  let out = src.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  // Replace `export class`, `export function`, `export const`, `export let` with plain declarations
  out = out.replace(/^\s*export\s+(?=(class|function|const|let|var)\b)/gm, '');
  // Remove barrel `export { ... };`
  out = out.replace(/^\s*export\s+\{[\s\S]*?\};?\s*$/gm, '');
  return `\n// === ${filename} ===\n${out.trim()}\n`;
}

function build() {
  const css = fs.readFileSync(path.resolve('src/styles.css'), 'utf8');
  const bundledJs = MODULES.map((m) => stripModuleSyntax(fs.readFileSync(path.resolve(m), 'utf8'), m)).join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Organic Polis — Zero-Grid Living City Terrarium</title>
  <meta name="description" content="Autonomous zero-grid desire-path living city terrarium with multi-century dynasty tracking and split-screen parallel universe timeline forking." />
  <style>
${css}
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
(function() {
'use strict';
${bundledJs}
})();
  </script>
</body>
</html>
`;

  fs.mkdirSync(path.resolve('docs'), { recursive: true });
  const outPath = path.resolve('docs/index.html');
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(`Built self-contained ${outPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
}

build();
