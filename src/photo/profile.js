// Profil ze zdjęcia z boku: segmentacja MediaPipe (klasy: tło, włosy, skóra ciała, skóra twarzy, ubranie, inne)
// -> linia profilu twarzy (krawędź skóry po stronie nosa) -> punkty charakterystyczne (nasion, czubek nosa,
// subnasale, warga, broda). Dopasowanie do sylwetki modelu z boku robi fitFace (opcja profile).
import { ImageSegmenter, FilesetResolver } from '@mediapipe/tasks-vision';

let seg = null;
async function getSegmenter() {
  if (seg) return seg;
  const fs = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
  seg = await ImageSegmenter.createFromOptions(fs, {
    baseOptions: { modelAssetPath: './mediapipe/selfie_multiclass_256x256.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false,
  });
  return seg;
}

const smooth = (a, r) => a.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const v = a[i + k]; if (v != null && isFinite(v)) { s += v; n++; } } return n ? s / n : NaN; });

// punkty charakterystyczne na krzywej f(i) (i rośnie w dół, f = wysunięcie do przodu)
export function profileFeatures(f) {
  const n = f.length, idx = (a, b, fn) => { let best = -1, bv = fn === 'max' ? -1e9 : 1e9; for (let i = Math.max(0, a | 0); i <= Math.min(n - 1, b | 0); i++) { const v = f[i]; if (!isFinite(v)) continue; if (fn === 'max' ? v > bv : v < bv) { bv = v; best = i; } } return best; };
  // najgłębszy punkt względem cięciwy między i0 a i1 (nasion, subnasale, bruzda bródkowa)
  const deep = (i0, i1) => { let best = -1, bv = 1e9; for (let i = i0 + 1; i < i1; i++) { const v = f[i]; if (!isFinite(v)) continue; const t = (i - i0) / (i1 - i0), l = f[i0] + (f[i1] - f[i0]) * t; if (v - l < bv) { bv = v - l; best = i; } } return best; };
  const prn = idx(n * 0.3, n * 0.75, 'max');
  const g = idx(n * 0.04, prn - n * 0.18, 'max');          // gładzizna: najbardziej wysunięty punkt czoła nad nosem
  const nas = deep(g, prn);
  const ls = idx(prn + n * 0.06, prn + n * 0.2, 'max');
  const sn = deep(prn, ls);
  const pg = idx(ls + n * 0.1, n - 1, 'max');
  return { g, nas, prn, sn, ls, pg };
}

// obraz profilu -> { curve: [[x_px(do przodu), y_px(w górę)], ...] od góry twarzy w dół, feats: indeksy, mask }
// segmentacja: klasy 0 tło, 1 włosy, 2 skóra ciała, 3 skóra twarzy, 4 ubranie, 5 inne
export async function segment(src) {
  const s = await getSegmenter(); const r = s.segment(src);
  const m = r.categoryMask, out = { W: m.width, H: m.height, cat: Uint8Array.from(m.getAsUint8Array()) }; r.close?.(); return out;
}

export async function detectProfile(src) {
  const { W, H, cat } = await segment(src); const r = {};
  const iw = src.naturalWidth || src.width, ih = src.naturalHeight || src.height, sx = iw / W, sy = ih / H;
  // kierunek twarzy: od środka włosów do środka skóry twarzy
  let hx = 0, hn = 0, fx = 0, fn = 0, top = H, bot = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = cat[y * W + x]; if (c === 1) { hx += x; hn++; } else if (c === 3) { fx += x; fn++; top = Math.min(top, y); bot = Math.max(bot, y); } }
  r.close?.();
  if (fn < 200) return null;
  const dir = hn > 50 ? Math.sign(fx / fn - hx / hn) || 1 : 1;
  // krawędź skóry (twarz + szyja) po stronie twarzy, wiersz po wierszu
  const raw = [];
  for (let y = top; y <= Math.min(H - 1, bot + Math.round((bot - top) * 0.1)); y++) {
    let ex = NaN;
    for (let x = 0; x < W; x++) { const xx = dir > 0 ? W - 1 - x : x, c = cat[y * W + xx]; if (c === 3 || (c === 2 && y > bot - (bot - top) * 0.15)) { ex = xx; break; } }
    raw.push(isFinite(ex) ? (dir > 0 ? ex : W - 1 - ex) : NaN);
  }
  const f = smooth(raw, 1);
  const feats = profileFeatures(f.slice(0, bot - top + 1));
  feats.faceN = bot - top + 1;
  const curve = f.map((v, i) => [v * sx, -(top + i) * sy]);   // x: do przodu (px), y: w górę
  return { curve, feats, dir, W: iw, H: ih, maskW: W, maskH: H, cat, top, bot };
}
