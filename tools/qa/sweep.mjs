// Przegląd kontrolek: dla każdej min | 0 | max z kamery kategorii. node tools/qa/sweep.mjs outdir [kat1,kat2]
import { createServer } from 'vite';
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import url from 'url';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const [outDir = '.qa/sweep', cats] = process.argv.slice(2);
const CAM = { skull: [1.2, 0.15, 75], forehead: [1.0, 0.1, 55, 0, 5, 5], eyes: [0.4, 0.05, 20, 2.6, 3.4, 9], nose: [1.15, 0.0, 34, 0, 1, 11],
  cheeks: [0.5, 0.05, 55, 1.5, 1, 6], maxilla: [1.35, 0.0, 50, 0, -1, 10], mouth: [0.6, 0.0, 34, 0, -3, 9], jaw: [1.0, 0.0, 62, 0, -3, 6],
  ears: [1.75, 0.1, 40, 6, 1.5, 0], neck: [1.3, 0.0, 75, 0, -6, 0], tissue: [0.7, 0.05, 60, 0, -1, 4] };
fs.mkdirSync(outDir, { recursive: true });
const server = await createServer({ root, server: { port: 5198 }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 360 } });
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto('http://localhost:5198/'); await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
await page.evaluate(() => { document.getElementById('ui').style.display = 'none'; window.app.viewer.setShift(0); });
const defs = await page.evaluate(() => window.app.rig.defs.filter(d => !d.hidden).map(d => ({ id: d.id, cat: d.cat, min: d.min, max: d.max, label: d.label })));
const want = cats ? cats.split(',') : null;
for (const d of defs) {
  if ((want && !want.includes(d.cat)) || !CAM[d.cat]) continue;
  const files = [];
  for (const [k, v] of [['a', d.min], ['b', 0], ['c', d.max]]) {
    await page.evaluate(({ id, v, cam }) => {
      const { model, viewer } = window.app; for (const k in model.values) model.values[k] = 0;
      model.set(id, v); model.update(); const [az, el, dist, tx = 0, ty = 1, tz = 0] = cam; viewer.setView([tx, ty, tz], dist, az, el);
      return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, { id: d.id, v, cam: CAM[d.cat] });
    const f = path.join(outDir, `${d.cat}-${d.id}-${k}.png`); await page.screenshot({ path: f }); files.push(f);
  }
  console.log(d.cat, d.id, d.label, d.min, d.max);
}
console.log(errs.length ? 'BŁĘDY: ' + errs.join('\n') : '0 błędów');
await browser.close(); await server.close();
