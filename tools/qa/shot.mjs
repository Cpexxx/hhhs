// QA: zrzuty z aplikacji w headless Chromium (SwiftShader w chmurze, GPU lokalnie).
// node tools/qa/shot.mjs spec.mjs outdir
// spec: export default { W, H, shots: [{ name, setup: 'kod JS (string) wykonywany w stronie', cam: [az, el, dist, tx,ty,tz] }] }
import { createServer } from 'vite';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright'); // lokalnie: npm i -D playwright
import fs from 'fs'; import path from 'path'; import url from 'url';
const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '../..');
const [specPath, outDir = '.qa'] = process.argv.slice(2);
const spec = (await import(path.resolve(specPath))).default;
fs.mkdirSync(outDir, { recursive: true });
const server = await createServer({ root, server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: spec.W || 900, height: spec.H || 900 }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); else if (process.env.QA_LOG) console.log('[page]', m.text()); });
await page.goto('http://localhost:5199/' + (spec.query || ''));
await page.waitForFunction(() => window.__ready, null, { timeout: 120000 });
await page.evaluate(() => { window.app.viewer.accMax = 1; });
for (const s of spec.shots) {
  const t0 = Date.now();
  await page.evaluate(async ({ setup, cam }) => {
    if (setup) await (0, eval)(`(async()=>{${setup}})()`);
    const { viewer, model } = window.app;
    model.update();
    if (cam) {
      const [az, el, d, tx = 0, ty = 1, tz = 0] = cam;
      viewer.setView([tx, ty, tz], d, az, el);
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (viewer.converge) { viewer.accMax = window.__conv ?? 8; viewer.invalidate(); viewer.converge(viewer.accMax); }
  }, s);
  await page.screenshot({ path: path.join(outDir, s.name + '.png'), timeout: 600000 });
  console.log(s.name, Date.now() - t0, 'ms');
}
if (errs.length) console.log('BŁĘDY:', errs.join('\n')); else console.log('0 błędów');
await browser.close(); await server.close();
