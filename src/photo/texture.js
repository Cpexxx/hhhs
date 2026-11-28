// Tekstura twarzy ze zdjęć (przód + profile): wypalanie do UV modelu ICT (atlas 2 kafle: twarz u∈[0,1], tył głowy u∈[1,2]).
// Dla każdego teksela skóry: pozycja 3D z bieżącej siatki -> rzut do każdego zdjęcia (kamera z dopasowania),
// test widoczności (bufor głębi), maska skóry z segmentacji (bez włosów, tła, ubrania), waga = (n·v)^3.
// Potem: usunięcie oświetlenia ze zdjęcia (dzielenie przez rozmytą jasność), dopasowanie średniej do wybranego
// odcienia skóry (zachowuje względne różnice: rumień, piegi, przebarwienia, brwi), wypełnienie braków kolorem bazowym.
import MPMAP from './mpmap.json';
import { similarity } from './fit.js';
import { segment } from './profile.js';

const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const toS = v => { v = Math.max(0, Math.min(1, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); };
const LUT = Float32Array.from({ length: 256 }, (_, i) => lin(i));

function imageData(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); return { W, H, d: g.getImageData(0, 0, W, H).data };
}

// --- kamery ---
// przód: podobieństwo 3D model -> punkty MediaPipe (px, y w górę); słaba perspektywa
export function frontCamera(model, det) {
  const P = model.P, X = [], T = [], w = [];
  MPMAP.forEach(([v, r], mp) => { X.push([P[3 * v], P[3 * v + 1], P[3 * v + 2]]); T.push(det.pts[mp]); w.push(1 / (1 + (r / 0.22) ** 2)); });
  const { s, R, t } = similarity(X, T, w);
  const vd = [R[2][0], R[2][1], R[2][2]];   // kierunek do kamery w układzie modelu (R^T e_z)
  // lokalna korekta: reszty 468 punktów (zdjęcie − rzut modelu) rozprowadzone gaussowsko po wierzchołkach (σ ≈ 0,9 cm),
  // tekstura trafia na właściwe rysy nawet gdy kształt różni się o kilka mm
  const res = X.map((x, i) => { const q0 = s * (R[0][0] * x[0] + R[0][1] * x[1] + R[0][2] * x[2]) + t[0], q1 = s * (R[1][0] * x[0] + R[1][1] * x[1] + R[1][2] * x[2]) + t[1]; return [T[i][0] - q0, -(T[i][1] - q1), w[i]]; });
  const N = model.ict.parts.headNeck[1] + 1, vcorr = new Float32Array(model.ict.N * 2), sg2 = 2 * 0.9 * 0.9;
  for (let v = 0; v < N; v++) { let sx = 0, sy = 0, sw = 0.15; for (let i = 0; i < X.length; i++) { const d2 = (P[3 * v] - X[i][0]) ** 2 + (P[3 * v + 1] - X[i][1]) ** 2 + (P[3 * v + 2] - X[i][2]) ** 2; if (d2 > 9) continue; const g = Math.exp(-d2 / sg2) * res[i][2]; sx += g * res[i][0]; sy += g * res[i][1]; sw += g; } vcorr[2 * v] = sx / sw; vcorr[2 * v + 1] = sy / sw; }
  return { vcorr,
    project(p, out) { const q0 = s * (R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2]) + t[0], q1 = s * (R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2]) + t[1], q2 = s * (R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2]) + t[2]; out[0] = q0; out[1] = -q1; out[2] = q2 / s; return out; },
    vd, W: det.W, H: det.H,
  };
}
// profil: kamera ortogonalna wzdłuż ±x; mapowanie zdjęcie <-> (z, y) z dopasowania linii profilu
export function profileCamera(prof, match) {
  const { ma, mb, ar, ai } = match.map, den = ar * ar + ai * ai, side = prof.dir < 0 ? 1 : -1;   // twarz w lewo na zdjęciu = kamera po stronie +x
  const sx = prof.W / prof.maskW, xMax = (prof.maskW - 1) * sx;
  return {
    project(p, out) { // model (z, y) -> zdjęcie (x do przodu, y w górę) = ma + (q - mb) / a
      const qx = p[2] - mb[0], qy = p[1] - mb[1], fx = ma[0] + (qx * ar + qy * ai) / den, fy = ma[1] + (qy * ar - qx * ai) / den;
      out[0] = prof.dir > 0 ? fx : xMax - fx; out[1] = -fy; out[2] = p[0] * side; return out;
    },
    vd: [side, 0, 0], W: prof.W, H: prof.H,
  };
}

// --- bufor głębi dla widoku (skóra) ---
function zbuffer(cam, P, tris, scale) {
  const W = Math.ceil(cam.W * scale), H = Math.ceil(cam.H * scale), Z = new Float32Array(W * H).fill(-1e9), q = [0, 0, 0];
  const pr = new Float32Array(P.length);
  for (let i = 0; i < P.length / 3; i++) { cam.project([P[3 * i], P[3 * i + 1], P[3 * i + 2]], q); pr[3 * i] = q[0] * scale; pr[3 * i + 1] = q[1] * scale; pr[3 * i + 2] = q[2]; }
  for (let k = 0; k < tris.length; k += 3) {
    const a = 3 * tris[k], b = 3 * tris[k + 1], c = 3 * tris[k + 2];
    const x0 = pr[a], y0 = pr[a + 1], x1 = pr[b], y1 = pr[b + 1], x2 = pr[c], y2 = pr[c + 1];
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / den, l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / den, l2 = 1 - l0 - l1;
      if (l0 < -0.01 || l1 < -0.01 || l2 < -0.01) continue;
      const z = l0 * pr[a + 2] + l1 * pr[b + 2] + l2 * pr[c + 2], o = y * W + x; if (z > Z[o]) Z[o] = z;
    }
  }
  return { Z, W, H, scale };
}

// maska skóry (0..1) z segmentacji, z erozją brzegu (próbki w promieniu)
function skinMask(seg, imgW, imgH) {
  const { W, H, cat } = seg, M = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) M[i] = (cat[i] === 3 || cat[i] === 2) ? 1 : 0;
  const E = new Float32Array(W * H), r = 4;   // erozja ~2 piksele maski (~1% obrazu)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let mn = 1; for (let dy = -r; dy <= r && mn > 0; dy++) for (let dx = -r; dx <= r; dx++) { const xx = Math.min(W - 1, Math.max(0, x + dx)), yy = Math.min(H - 1, Math.max(0, y + dy)); if (!M[yy * W + xx]) { mn = Math.min(mn, Math.hypot(dx, dy) / (r + 1)); } }
    E[y * W + x] = M[y * W + x] ? mn : 0;
  }
  return (px, py) => { const x = Math.floor(px / imgW * W), y = Math.floor(py / imgH * H); return x < 0 || y < 0 || x >= W || y >= H ? 0 : E[y * W + x]; };
}

// --- główne wypalanie ---
// views: [{ img, cam, weight }], opcje: size (kafel), target: [r,g,b] liniowe (kolor bazowy skóry), keepHue 0..1
export async function bakeTexture(model, views, { foreCm = 1.0, size = 1536, target = [0.6, 0.42, 0.33], keepHue = 0.35, delight = 0.9, onProgress } = {}) {
  const ict = model.ict, P = model.P, Nn = model.Nrm, rm = ict.rmap, uv = ict.uv, S = ict.parts.headNeck[1] + 1;
  // trójkąty skóry (render-wierzchołki) z grup M_Face i M_BackHead
  const skinTri = []; ict.groups.forEach(g => { if (g.mat === 'M_Face' || g.mat === 'M_BackHead') for (let k = g.start; k < g.start + g.count; k++) skinTri.push(ict.index[k]); });
  const baseTri = Uint32Array.from(skinTri, r => rm[r]);
  // okolice szpary powiek: pomijamy (przesunięcie o 1–2 mm nanosiłoby białko oka i rzęsy na powiekę)
  const lidMask = new Float32Array(ict.N);
  { const eyes = [ict.parts.eyeballL, ict.parts.eyeballR].map(([a, b]) => { let c = [0, 0, 0]; for (let v = a; v <= b; v++) for (let j = 0; j < 3; j++) c[j] += P[3 * v + j] / (b - a + 1); const ds = []; for (let v = a; v <= b; v++) ds.push(Math.hypot(P[3 * v] - c[0], P[3 * v + 1] - c[1], P[3 * v + 2] - c[2])); ds.sort((x, y) => x - y); return { c, r: ds[Math.floor(ds.length * 0.5)] }; });   /* promień twardówki (mediana), nie wybrzuszenie rogówki */
    for (let v = 0; v < S; v++) { let m = 1; for (const e of eyes) { const d = Math.hypot(P[3 * v] - e.c[0], P[3 * v + 1] - e.c[1], P[3 * v + 2] - e.c[2]) - e.r; m = Math.min(m, Math.min(1, Math.max(0, (d - 0.02) / 0.08))); /* tylko sam brzeg powieki (z korektą lokalną rzut jest dokładny) */ } lidMask[v] = m; } }
  // przygotowanie widoków
  const V = [];
  for (const vw of views) {
    const id = imageData(vw.img), seg = await segment(vw.img);
    V.push({ ...vw, id, mask: skinMask(seg, id.W, id.H), zb: zbuffer(vw.cam, P, baseTri, 0.5) });
  }
  const TW = size * 2, TH = size, nV = V.length;
  let yBrow = 0; for (let k = 17; k <= 26; k++) yBrow += P[3 * ict.lm68[k] + 1] / 10;
  let zEar = 0, ne = 0; for (let v = 0; v < S; v++) if (ict.isEar[v]) { zEar += P[3 * v + 2]; ne++; } zEar = zEar / Math.max(1, ne) + 2.0;
  const q = [0, 0, 0], pos = [0, 0, 0], cs = new Float32Array(nV * 3), ws = new Float32Array(nV);
  const fvd = V[0].cam.vd;
  // próbki wszystkich widoków dla teksela (wynik w cs/ws); zwraca false, gdy teksel poza skórą
  const sampleAt = (b0, b1, b2, l0, l1, l2) => {
    for (let j = 0; j < 3; j++) pos[j] = l0 * P[3 * b0 + j] + l1 * P[3 * b1 + j] + l2 * P[3 * b2 + j];
    let nx = l0 * Nn[3 * b0] + l1 * Nn[3 * b1] + l2 * Nn[3 * b2], ny = l0 * Nn[3 * b0 + 1] + l1 * Nn[3 * b1 + 1] + l2 * Nn[3 * b2 + 1], nz = l0 * Nn[3 * b0 + 2] + l1 * Nn[3 * b1 + 2] + l2 * Nn[3 * b2 + 2];
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    // obszar użyteczny: bez uszu (pozycja ucha modelu ≠ zdjęcie), bez okolic szpary powiek, wygaszanie na szyi (łańcuszek, kołnierz)
    const lid = l0 * lidMask[b0] + l1 * lidMask[b1] + l2 * lidMask[b2];
    const ear = ict.isEar[b0] + ict.isEar[b1] + ict.isEar[b2];
    const neck = Math.min(1, Math.max(0, (pos[1] + 11) / 3));
    // czoło nad brwiami: na zdjęciach często zasłonięte cienkimi kosmykami, których segmentacja nie odróżnia od skóry (smugi)
    const fore = Math.min(1, Math.max(0, (yBrow + foreCm - pos[1]) / 0.8));
    const area = ear ? 0 : lid * neck * fore;
    ws.fill(0); if (area <= 0) return;
    const ff = Math.max(0, nx * fvd[0] + ny * fvd[1] + nz * fvd[2]);
    for (let vi = 0; vi < nV; vi++) {
      const vw = V[vi], c = vw.cam, f = nx * c.vd[0] + ny * c.vd[1] + nz * c.vd[2], fmin = vi === 0 ? 0.6 : 0.3; if (f < fmin) continue;
      c.project(pos, q); let ix = q[0], iy = q[1];
      if (c.vcorr) { const C = c.vcorr; ix += l0 * C[2 * b0] + l1 * C[2 * b1] + l2 * C[2 * b2]; iy += l0 * C[2 * b0 + 1] + l1 * C[2 * b1 + 1] + l2 * C[2 * b2 + 1]; }
      if (ix < 1 || iy < 1 || ix >= c.W - 2 || iy >= c.H - 2) continue;
      const zb = vw.zb, zx = Math.floor(ix * zb.scale), zy = Math.floor(iy * zb.scale); if (q[2] < zb.Z[zy * zb.W + zx] - 0.25) continue;
      const m = vw.mask(ix, iy); if (m <= 0) continue;
      // profile tylko tam, gdzie przód widzi skórę pod ostrym kątem (policzek, żuchwa) – w środku twarzy przód jest dokładniejszy
      const pref = vi === 0 ? 1 : Math.min(1, Math.max(0, (Math.abs(pos[0]) - 3) / 1.5)) * Math.max(0, 1 - ff / 0.55) * Math.min(1, Math.max(0, (pos[2] - zEar - 1.0) / 2.5)) * Math.min(1, Math.max(0, (pos[1] + 7) / 2));   // profil: tylko policzek przed uchem (dalej błąd wyrównania rośnie)
      const w = vw.weight * Math.pow((f - fmin) / (1 - fmin), 2.5) * m * area * pref; if (w <= 1e-5) continue;
      const xi = Math.floor(ix), yi = Math.floor(iy), fx = ix - xi, fy = iy - yi, D = vw.id.d, W = vw.id.W;
      for (let j = 0; j < 3; j++) {
        const a = LUT[D[4 * (yi * W + xi) + j]], b = LUT[D[4 * (yi * W + xi + 1) + j]], cc = LUT[D[4 * ((yi + 1) * W + xi) + j]], d = LUT[D[4 * ((yi + 1) * W + xi + 1) + j]];
        cs[3 * vi + j] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + cc * (1 - fx) * fy + d * fx * fy;
      }
      ws[vi] = w;
    }
  };
  const raster = (stepPx, fn) => {
    const seen = new Uint8Array(TW * TH);   // teksel na wspólnej krawędzi trójkątów liczony raz (inaczej podwójna waga = siatka na teksturze)
    for (let k = 0; k < skinTri.length; k += 3) {
      const r0 = skinTri[k], r1 = skinTri[k + 1], r2 = skinTri[k + 2], b0 = rm[r0], b1 = rm[r1], b2 = rm[r2];
      const u0 = uv[2 * r0] * size, v0 = (1 - uv[2 * r0 + 1]) * size, u1 = uv[2 * r1] * size, v1 = (1 - uv[2 * r1 + 1]) * size, u2 = uv[2 * r2] * size, v2 = (1 - uv[2 * r2 + 1]) * size;
      const den = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2); if (Math.abs(den) < 1e-12) continue;
      const minX = Math.max(0, Math.floor(Math.min(u0, u1, u2))), maxX = Math.min(TW - 1, Math.ceil(Math.max(u0, u1, u2)));
      const minY = Math.max(0, Math.floor(Math.min(v0, v1, v2))), maxY = Math.min(TH - 1, Math.ceil(Math.max(v0, v1, v2)));
      for (let y = minY; y <= maxY; y += stepPx) for (let x = minX; x <= maxX; x += stepPx) {
        const px = x + 0.5, py = y + 0.5;
        const l0 = ((v1 - v2) * (px - u2) + (u2 - u1) * (py - v2)) / den, l1 = ((v2 - v0) * (px - u2) + (u0 - u2) * (py - v2)) / den, l2 = 1 - l0 - l1;
        if (l0 < -0.02 || l1 < -0.02 || l2 < -0.02) continue;
        const oo = y * TW + x; if (seen[oo]) continue; seen[oo] = 1;
        fn(oo, b0, b1, b2, l0, l1, l2);
      }
    }
  };
  // 1) wyrównanie barwy profili do przodu – lokalnie: mapa stosunku (przód / profil) z obszaru wspólnego, rozmyta i
  //    rozlana na resztę (inna ekspozycja i cieniowanie na każdym zdjęciu dawały widoczny szew na policzku)
  const RD = 16, RW = Math.ceil(TW / RD), RH = Math.ceil(TH / RD);
  const ovS = Array.from({ length: nV }, () => ({ a: new Float32Array(RW * RH * 3), b: new Float32Array(RW * RH * 3), w: new Float32Array(RW * RH) }));
  const glob = Array.from({ length: nV }, () => [0, 0, 0, 0, 0, 0, 0]);
  raster(2, (o, b0, b1, b2, l0, l1, l2) => { sampleAt(b0, b1, b2, l0, l1, l2); if (ws[0] <= 0) return;
    const x = o % TW, y = (o / TW) | 0, k = ((y / RD) | 0) * RW + ((x / RD) | 0);
    for (let vi = 1; vi < nV; vi++) if (ws[vi] > 0) { const w = Math.min(ws[0], ws[vi]), A = ovS[vi], G = glob[vi];
      for (let j = 0; j < 3; j++) { A.a[3 * k + j] += w * cs[j]; A.b[3 * k + j] += w * cs[3 * vi + j]; G[j] += w * cs[j]; G[3 + j] += w * cs[3 * vi + j]; } A.w[k] += w; G[6] += w; } });
  const boxBlur = (A, n, r) => { const B = new Float32Array(A.length); for (let pass = 0; pass < 3; pass++) for (let c = 0; c < n; c++) {
      for (let y = 0; y < RH; y++) { let s = 0; for (let x = -r; x < RW + r; x++) { if (x + r < RW && x + r >= 0) s += A[(y * RW + x + r) * n + c]; if (x - r - 1 >= 0 && x - r - 1 < RW) s -= A[(y * RW + x - r - 1) * n + c]; if (x >= 0 && x < RW) B[(y * RW + x) * n + c] = s; } }
      for (let x = 0; x < RW; x++) { let s = 0; for (let y = -r; y < RH + r; y++) { if (y + r < RH && y + r >= 0) s += B[((y + r) * RW + x) * n + c]; if (y - r - 1 >= 0 && y - r - 1 < RH) s -= B[((y - r - 1) * RW + x) * n + c]; if (y >= 0 && y < RH) A[(y * RW + x) * n + c] = s; } } } };
  const ratio = ovS.map((A, vi) => { if (vi === 0) return null;
    const G = glob[vi], gr = [0, 1, 2].map(j => G[6] > 1e-4 ? Math.min(1.6, Math.max(0.6, G[j] / Math.max(1e-5, G[3 + j]))) : 1);
    boxBlur(A.a, 3, 4); boxBlur(A.b, 3, 4); boxBlur(A.w, 1, 4);
    const R = new Float32Array(RW * RH * 3);
    for (let k = 0; k < RW * RH; k++) { const t = Math.min(1, A.w[k] / 0.05); for (let j = 0; j < 3; j++) { const lr = A.b[3 * k + j] > 1e-6 ? Math.min(1.8, Math.max(0.55, A.a[3 * k + j] / A.b[3 * k + j])) : gr[j]; R[3 * k + j] = gr[j] + (lr - gr[j]) * t; } }
    return R; });
  const ratioAt = (vi, x, y, j) => { const R = ratio[vi], fx = Math.min(RW - 1.001, Math.max(0, x / RD - 0.5)), fy = Math.min(RH - 1.001, Math.max(0, y / RD - 0.5)), xi = fx | 0, yi = fy | 0, ax = fx - xi, ay = fy - yi;
    return (R[3 * (yi * RW + xi) + j] * (1 - ax) + R[3 * (yi * RW + xi + 1) + j] * ax) * (1 - ay) + (R[3 * ((yi + 1) * RW + xi) + j] * (1 - ax) + R[3 * ((yi + 1) * RW + xi + 1) + j] * ax) * ay; };
  const corr = glob.map(() => [1, 1, 1]);
  // 2) wypalanie
  const acc = new Float32Array(TW * TH * 3), wsum = new Float32Array(TW * TH), skin = new Uint8Array(TW * TH);
  raster(1, (o, b0, b1, b2, l0, l1, l2) => { skin[o] = 1; sampleAt(b0, b1, b2, l0, l1, l2);
    const x = o % TW, y = (o / TW) | 0;
    for (let vi = 0; vi < nV; vi++) { const w = ws[vi]; if (!w) continue; for (let j = 0; j < 3; j++) acc[3 * o + j] += w * cs[3 * vi + j] * (vi ? ratioAt(vi, x, y, j) : 1); wsum[o] += w; } });
  if (onProgress) onProgress(1);
  // kolor średni (tylko teksele z pewnymi danymi)
  const col = new Float32Array(TW * TH * 3), cov = new Float32Array(TW * TH);
  let mean = [0, 0, 0], mn = 0;
  for (let o = 0; o < TW * TH; o++) { const w = wsum[o]; if (w <= 1e-4) continue; for (let j = 0; j < 3; j++) col[3 * o + j] = acc[3 * o + j] / w; cov[o] = Math.min(1, w / 0.12); /* pełne krycie już przy umiarkowanym kącie widzenia */ if (cov[o] > 0.5) { for (let j = 0; j < 3; j++) mean[j] += col[3 * o + j]; mn++; } }
  mean = mean.map(x => x / Math.max(1, mn));
  // wygładzenie mapy pokrycia (krawędzie trójkątów dawały siatkę linii w alfie)
  for (let pass = 0; pass < 2; pass++) { const c2 = Float32Array.from(cov);
    for (let y = 1; y < TH - 1; y++) for (let x = 1; x < TW - 1; x++) { const o = y * TW + x; if (!skin[o] || cov[o] <= 0) continue; let sm = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = o + dy * TW + dx; if (skin[q]) { sm += c2[q]; n++; } } cov[o] = sm / n; } }
  // usunięcie oświetlenia: jasność rozmyta (znormalizowany splot na siatce zmniejszonej 8×)
  const ds = 8, LW = Math.ceil(TW / ds), LH = Math.ceil(TH / ds), Ls = new Float32Array(LW * LH), Lw = new Float32Array(LW * LH), Cc = new Float32Array(LW * LH * 3);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const o = y * TW + x; if (cov[o] <= 0) continue; const l = 0.2126 * col[3 * o] + 0.7152 * col[3 * o + 1] + 0.0722 * col[3 * o + 2]; const k = Math.floor(y / ds) * LW + Math.floor(x / ds); Ls[k] += l * cov[o]; Lw[k] += cov[o]; for (let j = 0; j < 3; j++) Cc[3 * k + j] += col[3 * o + j] * cov[o]; }
  const blur = (A, r = Math.round(size / ds / 8)) => { const B = new Float32Array(A.length); for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < LH; y++) { let s = 0; for (let x = -r; x < LW + r; x++) { if (x + r < LW && x + r >= 0) s += A[y * LW + x + r]; if (x - r - 1 >= 0 && x - r - 1 < LW) s -= A[y * LW + x - r - 1]; if (x >= 0 && x < LW) B[y * LW + x] = s; } }
      for (let x = 0; x < LW; x++) { let s = 0; for (let y = -r; y < LH + r; y++) { if (y + r < LH && y + r >= 0) s += B[(y + r) * LW + x]; if (y - r - 1 >= 0 && y - r - 1 < LH) s -= B[(y - r - 1) * LW + x]; if (y >= 0 && y < LH) A[y * LW + x] = s; } } } return A; };
  // zmiękczenie brzegu obszaru ze zdjęcia: rozmyty udział pokrycia wśród tekseli skóry
  const Cs = new Float32Array(LW * LH), Ks = new Float32Array(LW * LH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const o = y * TW + x; if (!skin[o]) continue; const k = Math.floor(y / ds) * LW + Math.floor(x / ds); Cs[k] += cov[o]; Ks[k] += 1; }
  blur(Ls); blur(Lw);
  { const t = [new Float32Array(LW * LH), new Float32Array(LW * LH), new Float32Array(LW * LH)]; for (let k = 0; k < LW * LH; k++) for (let j = 0; j < 3; j++) t[j][k] = Cc[3 * k + j]; t.forEach(a => blur(a)); for (let k = 0; k < LW * LH; k++) for (let j = 0; j < 3; j++) Cc[3 * k + j] = t[j][k]; } blur(Cs, 5); blur(Ks, 5);
  const featherAt = (x, y) => { const k = Math.min(LH - 1, Math.floor(y / ds)) * LW + Math.min(LW - 1, Math.floor(x / ds)); const c = Ks[k] > 1e-6 ? Cs[k] / Ks[k] : 0; const t = Math.min(1, Math.max(0, (c - 0.3) / 0.6)); return t * t * (3 - 2 * t); };
  const meanL = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
  const lowL = (x, y) => { const fx = Math.min(LW - 1.001, Math.max(0, x / ds - 0.5)), fy = Math.min(LH - 1.001, Math.max(0, y / ds - 0.5)), xi = Math.floor(fx), yi = Math.floor(fy), ax = fx - xi, ay = fy - yi;
    const g = (i, j) => Lw[j * LW + i] > 1e-6 ? Ls[j * LW + i] / Lw[j * LW + i] : meanL;
    return (g(xi, yi) * (1 - ax) + g(xi + 1, yi) * ax) * (1 - ay) + (g(xi, yi + 1) * (1 - ax) + g(xi + 1, yi + 1) * ax) * ay; };
  // kolor: względne różnice ze zdjęcia, średnia = wybrany odcień skóry (keepHue = ile barwy zdjęcia zostaje)
  const pre = new Float32Array(TW * TH * 3); let m2 = [0, 0, 0], n2 = 0;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const o = y * TW + x; if (cov[o] <= 0) continue;
    const k = Math.pow(meanL / Math.max(1e-4, lowL(x, y)), delight); for (let j = 0; j < 3; j++) pre[3 * o + j] = col[3 * o + j] * k;
    // barwa światła zmienna na twarzy (ciepła lampa z jednej strony): wyrównanie chromatyczności niskich częstotliwości
    { const kk = Math.min(LH - 1, (y / ds) | 0) * LW + Math.min(LW - 1, (x / ds) | 0), lw = Lw[kk]; if (lw > 1e-6) { const cl = [Cc[3 * kk] / lw, Cc[3 * kk + 1] / lw, Cc[3 * kk + 2] / lw], ll = 0.2126 * cl[0] + 0.7152 * cl[1] + 0.0722 * cl[2];
      for (let j = 0; j < 3; j++) { const ratio = (cl[j] / Math.max(1e-5, ll)) / (mean[j] / Math.max(1e-5, meanL)); pre[3 * o + j] *= Math.pow(1 / Math.max(0.3, ratio), 0.85); } } }
    // odblaski ze zdjęcia (tłusta skóra, lampa): miękkie ściśnięcie jasności powyżej lokalnej średniej (połysk dodaje shader)
    { const l = 0.2126 * pre[3 * o] + 0.7152 * pre[3 * o + 1] + 0.0722 * pre[3 * o + 2], ref = meanL * Math.pow(meanL / Math.max(1e-4, lowL(x, y)), delight - 1) * lowL(x, y) / meanL * 1.15;
      if (l > ref) { const nl = ref + (l - ref) * 0.35, f = nl / l; for (let j = 0; j < 3; j++) pre[3 * o + j] *= f; } }
    if (cov[o] > 0.5) { for (let j = 0; j < 3; j++) m2[j] += pre[3 * o + j]; n2++; } }
  m2 = m2.map(v => v / Math.max(1, n2));
  const tg = target[1] / Math.max(1e-5, m2[1]);
  const gain = [0, 1, 2].map(j => (target[j] / Math.max(1e-5, m2[j])) * (1 - keepHue) + tg * keepHue);
  // push-pull: małe dziury wewnątrz obszaru ze zdjęcia (szpara powiek, nozdrza, kąciki) wypełnione kolorem z otoczenia,
  // zamiast płaskim kolorem średnim (dawało jasną obwódkę wokół oczu); duże obszary bez danych zostają przezroczyste
  const lv = [{ W: TW, H: TH, c: new Float32Array(TW * TH * 3), w: new Float32Array(TW * TH) }];
  for (let o = 0; o < TW * TH; o++) { const w = cov[o] > 0.3 ? cov[o] : 0; lv[0].w[o] = w; for (let j = 0; j < 3; j++) lv[0].c[3 * o + j] = pre[3 * o + j] * w; }
  while (lv.length < 8) { const A = lv[lv.length - 1], W = Math.ceil(A.W / 2), H = Math.ceil(A.H / 2), B = { W, H, c: new Float32Array(W * H * 3), w: new Float32Array(W * H) };
    for (let y = 0; y < A.H; y++) for (let x = 0; x < A.W; x++) { const a = y * A.W + x, b = (y >> 1) * W + (x >> 1); B.w[b] += A.w[a]; for (let j = 0; j < 3; j++) B.c[3 * b + j] += A.c[3 * a + j]; }
    lv.push(B); }
  // pull: od najgrubszego poziomu, wypełnienie z dwuliniowym powiększeniem rodzica (gładko, bez bloków)
  const Lm = lv.length - 1, F = lv.map(A => new Float32Array(A.W * A.H * 3));
  { const A = lv[Lm]; let g = [0, 0, 0], gw = 0; for (let i = 0; i < A.W * A.H; i++) { gw += A.w[i]; for (let j = 0; j < 3; j++) g[j] += A.c[3 * i + j]; } g = g.map(v => v / Math.max(1e-6, gw));
    for (let i = 0; i < A.W * A.H; i++) for (let j = 0; j < 3; j++) F[Lm][3 * i + j] = A.w[i] > 1e-6 ? A.c[3 * i + j] / A.w[i] : g[j]; }
  for (let L = Lm - 1; L >= 0; L--) { const A = lv[L], P = lv[L + 1], FP = F[L + 1], FL = F[L], thr = (1 << L) * 0.6;
    for (let y = 0; y < A.H; y++) for (let x = 0; x < A.W; x++) {
      const fx = Math.min(P.W - 1.001, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(P.H - 1.001, Math.max(0, (y + 0.5) / 2 - 0.5)), xi = Math.floor(fx), yi = Math.floor(fy), ax = fx - xi, ay = fy - yi;
      const i = y * A.W + x, al = Math.min(1, A.w[i] / thr);
      for (let j = 0; j < 3; j++) {
        const pv = (FP[3 * (yi * P.W + xi) + j] * (1 - ax) + FP[3 * (yi * P.W + xi + 1) + j] * ax) * (1 - ay) + (FP[3 * ((yi + 1) * P.W + xi) + j] * (1 - ax) + FP[3 * ((yi + 1) * P.W + xi + 1) + j] * ax) * ay;
        FL[3 * i + j] = A.w[i] > 1e-6 ? (A.c[3 * i + j] / A.w[i]) * al + pv * (1 - al) : pv;
      } } }
  // zasięg wypełnienia: gęstość danych w skali ~16 tekseli (dwuliniowo), małe dziury -> pełne krycie
  const ppCol = F[0], ppA = new Float32Array(TW * TH), A4 = lv[4];
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const o = y * TW + x; if (!skin[o] || cov[o] > 0.3) continue;
    const fx = Math.min(A4.W - 1.001, Math.max(0, (x + 0.5) / 16 - 0.5)), fy = Math.min(A4.H - 1.001, Math.max(0, (y + 0.5) / 16 - 0.5)), xi = Math.floor(fx), yi = Math.floor(fy), ax = fx - xi, ay = fy - yi;
    const d = ((A4.w[yi * A4.W + xi] * (1 - ax) + A4.w[yi * A4.W + xi + 1] * ax) * (1 - ay) + (A4.w[(yi + 1) * A4.W + xi] * (1 - ax) + A4.w[(yi + 1) * A4.W + xi + 1] * ax) * ay) / 256;
    void d; ppA[o] = 1; }   /* cała skóra: kolor rozlany płynnie z danych (bez osobnego koloru wypełnienia = bez plam) */
  // dane bez premnożenia alfy (DataTexture; wiersz 0 = dół tekstury)
  const data = new Uint8Array(TW * TH * 4), fin = [0, 0, 0, 0];
  const out = document.createElement('canvas'); out.width = TW; out.height = TH;
  const g2 = out.getContext('2d'), im = g2.createImageData(TW, TH), D = im.data;
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const o = y * TW + x, ca = cov[o] > 0 ? Math.min(cov[o], 1) : 0, pa = skin[o] ? 1 : 0, a = Math.max(ca, pa);   /* każdy teksel skóry kryjący (dane + kolor rozlany), inaczej mieszał się z kolorem bazowym shadera */
    let r = target[0], gg = target[1], b = target[2];
    if (ca > 0 || pa > 0) { const t0 = ca, t = t0 * t0 * (3 - 2 * t0);   /* brzeg danych (skośny kąt, jasny obrys) słabiej */
      for (let j = 0; j < 3; j++) { const v = ((cov[o] > 0 ? pre[3 * o + j] : ppCol[3 * o + j]) * t + ppCol[3 * o + j] * (1 - t)) * gain[j]; if (j === 0) r = v; else if (j === 1) gg = v; else b = v; } }
    if (a > 0.6) { fin[0] += r; fin[1] += gg; fin[2] += b; fin[3]++; }
    const R = toS(r), G = toS(gg), B = toS(b), A = Math.round(255 * a), od = ((TH - 1 - y) * TW + x) * 4;
    data[od] = R; data[od + 1] = G; data[od + 2] = B; data[od + 3] = A;
    D[4 * o] = R; D[4 * o + 1] = G; D[4 * o + 2] = B; D[4 * o + 3] = 255;
  }
  g2.putImageData(im, 0, 0);
  // wypełnienie szwów: rozlanie koloru 6 px w obszary bez danych (alfa zostaje – shader miesza z kolorem bazowym)
  const fill = [fin[0] / Math.max(1, fin[3]), fin[1] / Math.max(1, fin[3]), fin[2] / Math.max(1, fin[3])];   // średni kolor wyniku – do skóry poza teksturą
  return { canvas: out, data, W: TW, H: TH, mean, gain, coverage: mn, corr, fill };
}
