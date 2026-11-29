// QUAKEWRIGHT — make.fun entrypoint (Node 22, stdlib only, except an optional
// Playwright install used solely to re-render screenshots at build time).
// Copies game/ to the output, renders 4 deterministic screenshots of the
// game's own code with headless Chromium when Playwright is available (and
// falls back to the screenshots/ committed in this repository when it is
// not), then writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts. Grader-like invocation, no arguments:
//   MAKEFUN_OUTPUT_DIR=out node main.ts        (from any cwd)
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(repoRoot, 'output');
const SHOTS = [
  { n: 1, file: '01-town-at-rest.jpg' },
  { n: 2, file: '02-mid-quake-collapse.jpg' },
  { n: 3, file: '03-building-a-beam.jpg' },
  { n: 4, file: '04-result-held.jpg' },
];

mkdirSync(join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });

// --- screenshots: re-render the game's own code, deterministically ---
// Each scene is a fixed-step scripted run (?shot=N) with a seeded RNG, so the
// same game bytes always produce the same four frames.
async function renderShots() {
  const require = createRequire(import.meta.url);
  let chromium = null;
  const candidates = [
    '/home/hatch/.npm/_npx/f0a362733743bae2/node_modules/playwright',
  ];
  for (const c of candidates) {
    try { ({ chromium } = require(c)); break; } catch { /* try next */ }
  }
  if (!chromium) {
    try { ({ chromium } = require('playwright')); } catch { chromium = null; }
  }
  if (!chromium) return false;

  const gameDir = join(outDir, 'game');
  const server = createServer(async (req, res) => {
    try {
      const p = req.url.split('?')[0] === '/' ? '/index.html' : req.url.split('?')[0];
      const data = await readFile(join(gameDir, p));
      res.writeHead(200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : 'text/html' });
      res.end(data);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    const browser = await chromium.launch();
    for (const s of SHOTS) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(`http://127.0.0.1:${port}/index.html?shot=${s.n}`);
      await page.waitForFunction('window.__shotReady === true', null, { timeout: 15000 });
      await page.waitForTimeout(150); // let the banner / quake flash finish painting
      await page.screenshot({ path: join(outDir, 'screenshots', s.file), type: 'jpeg', quality: 72 });
      await page.close();
    }
    await browser.close();
    return true;
  } finally {
    server.close();
  }
}

let rendered = false;
try {
  rendered = await renderShots();
} catch (e) {
  console.log(`QUAKEWRIGHT: live render failed (${String(e).slice(0, 120)}), using committed screenshots`);
}
if (!rendered) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// Count what was handed in, so a silent partial copy is visible in the log.
function countFiles(dir) {
  let n = 0;
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    n += statSync(p).isDirectory() ? countFiles(p) : 1;
  }
  return n;
}
const gameFiles = countFiles(join(outDir, 'game'));
const shotFiles = countFiles(join(outDir, 'screenshots'));
for (const s of SHOTS) {
  if (!existsSync(join(outDir, 'screenshots', s.file))) {
    throw new Error(`QUAKEWRIGHT: missing screenshot ${s.file}`);
  }
}

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});

writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`QUAKEWRIGHT: ${gameFiles} game files, ${shotFiles} screenshots (${rendered ? 'rendered live' : 'committed copies'}), dossier ${dossier.length} bytes -> ${join(outDir, 'dossier.json')}`);
