// Dev-only screenshot helper: renders game/?shot=N with headless Chromium.
// NOT part of the entry output; main.ts carries the same logic for grading.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/.npm/_npx/f0a362733743bae2/node_modules/playwright');
const root = dirname(fileURLToPath(import.meta.url));
const gameDir = join(root, '..', 'game');
const outDir = join(root, '..', 'screenshots');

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
const browser = await chromium.launch();
const names = { 1: '01-town-at-rest.jpg', 2: '02-mid-quake-collapse.jpg', 3: '03-building-a-beam.jpg', 4: '04-result-held.jpg' };
for (const n of [1, 2, 3, 4]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('shot', n, 'pageerror:', String(e).slice(0, 200)));
  await page.goto(`http://127.0.0.1:${port}/index.html?shot=${n}`);
  await page.waitForFunction('window.__shotReady === true', null, { timeout: 15000 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(outDir, names[n]), type: 'jpeg', quality: 72 });
  console.log('shot', n, '->', names[n]);
  await page.close();
}
await browser.close();
server.close();
console.log('done');
