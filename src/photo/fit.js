// Dopasowanie twarzy ze zdjęcia: MediaPipe Face Landmarker (478 punktów 3D, ekspresja ARKit) -> pozycja głowy
// (Procrustes) + liniowe najmniejsze kwadraty z regularyzacją na: cechach PCA (ICT) i kontrolkach anatomicznych
// (wszystkie są liniowymi deltami, więc dopasowanie jest jednym układem równań). Mimikę ze zdjęcia odejmujemy
// (blendshape'y ARKit ICT), wynik jest twarzą neutralną.
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { toneColor } from '../render/skin.js';
import { profileFeatures } from './profile.js';
import MPMAP from './mpmap.json';   // punkt MediaPipe -> [wierzchołek ICT, rms cm] (kalibracja: 8 twarzy × 4 widoki, tools: patrz HANDOFF)

const OVAL = new Set([10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]);

// punkty dlib-68 w indeksach siatki MediaPipe (powszechnie używane odwzorowanie); ICT ma te same 68 (lm68)
export const MP68 = [127, 234, 93, 132, 58, 172, 136, 150, 152, 379, 365, 397, 288, 361, 323, 454, 356,
  70, 63, 105, 66, 107, 336, 296, 334, 293, 300, 168, 197, 5, 4, 75, 97, 2, 326, 305,
  33, 160, 158, 133, 153, 144, 362, 385, 387, 263, 373, 380,
  61, 39, 37, 0, 267, 269, 291, 405, 314, 17, 84, 181, 78, 82, 13, 312, 308, 317, 14, 87];

let landmarker = null;
export async function getLandmarker() {
  if (landmarker) return landmarker;
  const fs = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
  landmarker = await FaceLandmarker.createFromOptions(fs, {
    baseOptions: { modelAssetPath: './mediapipe/face_landmarker.task', delegate: 'CPU' },
    runningMode: 'IMAGE', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
  return landmarker;
}

// obraz (img/canvas) -> punkty w pikselach (y w górę, z do kamery), ekspresja
export async function detectFace(src) {
  const lmk = await getLandmarker();
  const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  const r = lmk.detect(src);
  if (!r.faceLandmarks || !r.faceLandmarks.length) return null;
  const pts = r.faceLandmarks[0].map(p => [p.x * W, -p.y * H, -p.z * W]);
  const bs = {}; (r.faceBlendshapes?.[0]?.categories || []).forEach(c => { bs[c.categoryName] = c.score; });
  return { pts, raw: r.faceLandmarks[0], bs, W, H };
}

// --- algebra ---
function solveSym(A, b, n) { // Cholesky z małym tłumieniem
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i * n + j]; for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j];
  }
  const y = new Float64Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * n + k] * y[k]; y[i] = s / L[i * n + i]; }
  const x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * x[k]; x[i] = s / L[i * n + i]; }
  return x;
}
// Umeyama: T ≈ s R X + t (punkty 3D, wagi)
export function similarity(X, T, w) {
  const n = X.length; let sw = 0; const mx = [0, 0, 0], mt = [0, 0, 0];
  for (let i = 0; i < n; i++) { sw += w[i]; for (let d = 0; d < 3; d++) { mx[d] += X[i][d] * w[i]; mt[d] += T[i][d] * w[i]; } }
  for (let d = 0; d < 3; d++) { mx[d] /= sw; mt[d] /= sw; }
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let vx = 0;
  for (let i = 0; i < n; i++) {
    const a = [X[i][0] - mx[0], X[i][1] - mx[1], X[i][2] - mx[2]], b = [T[i][0] - mt[0], T[i][1] - mt[1], T[i][2] - mt[2]];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r][c] += w[i] * b[r] * a[c];
    vx += w[i] * (a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  }
  // SVD 3x3 przez iterację biegunową (rotacja = czynnik ortogonalny C)
  let R = C.map(r => r.slice());
  for (let it = 0; it < 60; it++) {
    const inv = inv3(R); if (!inv) break;
    R = R.map((row, i) => row.map((v, j) => 0.5 * (v + inv[j][i])));
  }
  if (det3(R) < 0) R = R.map(r => r.map(v => -v)); // (rzadkie) odbicie
  let tr = 0; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) tr += R[r][c] * C[r][c];
  const s = tr / vx;
  const Rmx = mul3(R, mx); const t = [mt[0] - s * Rmx[0], mt[1] - s * Rmx[1], mt[2] - s * Rmx[2]];
  return { s, R, t };
}
const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
function inv3(m) { const d = det3(m); if (Math.abs(d) < 1e-20) return null; const c = (a, b, e, f) => a * f - b * e;
  return [[c(m[1][1], m[1][2], m[2][1], m[2][2]) / d, -c(m[0][1], m[0][2], m[2][1], m[2][2]) / d, c(m[0][1], m[0][2], m[1][1], m[1][2]) / d],
    [-c(m[1][0], m[1][2], m[2][0], m[2][2]) / d, c(m[0][0], m[0][2], m[2][0], m[2][2]) / d, -c(m[0][0], m[0][2], m[1][0], m[1][2]) / d],
    [c(m[1][0], m[1][1], m[2][0], m[2][1]) / d, -c(m[0][0], m[0][1], m[2][0], m[2][1]) / d, c(m[0][0], m[0][1], m[1][0], m[1][1]) / d]]; }
const mul3 = (R, v) => [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];

const FIT_CATS = ['forehead', 'eyes', 'nose', 'cheeks', 'maxilla', 'mouth', 'jaw'];

// det: wynik detectFace; opcje: reg (siła regularyzacji), K (liczba cech PCA), controls (czy kontrolki)
export function fitFace(model, rig, det, { reg = 1, K = 50, controls = true, zw = 0.3, fixScale = true, profile = null, profileWeight = 2 } = {}) {
  const ict = model.ict, N = ict.N, base = ict.base, IS = ict.meta.identScale, ES = ict.meta.exprScale;
  // --- ekspresja ze zdjęcia (ARKit) -> ICT ---
  const ex = new Float64Array(ict.E);
  ict.meta.exprNames.forEach((n, j) => { const mp = n.replace('_L', 'Left').replace('_R', 'Right'); ex[j] = det.bs[mp] || 0; });
  const exprAt = (v, out) => { out[0] = out[1] = out[2] = 0; for (let j = 0; j < ict.E; j++) { const e = ex[j]; if (e < 0.02) continue; const o = (j * N + v) * 3; out[0] += ict.expr[o] * ES[j] * e; out[1] += ict.expr[o + 1] * ES[j] * e; out[2] += ict.expr[o + 2] * ES[j] * e; } return out; };
  // --- kolumny bazy: PCA (K) + kontrolki ---
  const ctrl = controls ? rig.defs.filter(d => FIT_CATS.includes(d.cat) && !d.hidden && rig.deltas.has(d.id)) : [];
  const nU = K + ctrl.length;
  const dense = ctrl.map(d => { const D = rig.deltas.get(d.id), m = new Map(); for (let j = 0; j < D.idx.length; j++) m.set(D.idx[j], j); return { D, m }; });
  const basisAt = (v) => { // [nU][3]
    const B = new Float64Array(nU * 3);
    for (let k = 0; k < K; k++) { const o = (k * N + v) * 3; B[3 * k] = ict.ident[o] * IS[k]; B[3 * k + 1] = ict.ident[o + 1] * IS[k]; B[3 * k + 2] = ict.ident[o + 2] * IS[k]; }
    dense.forEach(({ D, m }, c) => { const j = m.get(v); if (j == null) return; const i = 3 * (K + c); B[i] = D.d[3 * j]; B[i + 1] = D.d[3 * j + 1]; B[i + 2] = D.d[3 * j + 2]; });
    return B;
  };
  // prior: PCA w σ (N(0,1)), kontrolki: σ = ćwierć zakresu
  const noise = 0.2; // cm – niepewność punktu (mediana z kalibracji)
  const lam = new Float64Array(nU);
  for (let k = 0; k < K; k++) lam[k] = reg * noise * noise * (1 + k * 0.04);
  ctrl.forEach((d, c) => { const sd = (d.max - d.min) / 4; lam[K + c] = reg * 2 * noise * noise / (sd * sd); });

  // --- korespondencje: wszystkie 468 punktów MediaPipe (tabela kalibracyjna) ---
  // waga punktu: stabilność z kalibracji (rms) – niestabilne punkty (kontur, wnętrze ust) mniej ważą
  const corr = MPMAP.map(([v, r], mp) => ({ vs: [[v, 1]], mp, w: (OVAL.has(mp) ? 0.6 : 1) / (1 + (r / 0.22) ** 2) }));
  const u = new Float64Array(nU), tmp = [0, 0, 0];
  const B = new Map();
  const getB1 = v => { let b = B.get(v); if (!b) { b = basisAt(v); B.set(v, b); } return b; };
  const getB = c => { if (c.B) return c.B; const out = new Float64Array(nU * 3); for (const [v, w] of c.vs) { const b = getB1(v); for (let i = 0; i < out.length; i++) out[i] += b[i] * w; } return (c.B = out); };
  const base0 = c => { if (c.x0) return c.x0; const x = [0, 0, 0], e = [0, 0, 0]; for (const [v, w] of c.vs) { exprAt(v, e); for (let d = 0; d < 3; d++) x[d] += (base[3 * v + d] + e[d]) * w; } return (c.x0 = x); };
  const pos = c => { const b = getB(c), p = base0(c).slice(); for (let i = 0; i < nU; i++) { if (!u[i]) continue; p[0] += b[3 * i] * u[i]; p[1] += b[3 * i + 1] * u[i]; p[2] += b[3 * i + 2] * u[i]; } return p; };
  let pose = null, err = 0, profErr = 0, lastProf = null;
  // --- profil (zdjęcie z boku): kandydaci na sylwetkę z boku = skóra blisko linii środkowej, z przodu ---
  const pc = [];
  if (profile) for (let v = 0; v <= ict.parts.face[1]; v++) if (!ict.isEar[v] && Math.abs(base[3 * v]) < 2.2 && base[3 * v + 2] > 4) pc.push(v);
  const posV = v => { const b = getB1(v), p = [base[3 * v], base[3 * v + 1], base[3 * v + 2]]; for (let i = 0; i < nU; i++) { if (!u[i]) continue; p[0] += b[3 * i] * u[i]; p[1] += b[3 * i + 1] * u[i]; p[2] += b[3 * i + 2] * u[i]; } return p; };
  const LI = rig.landmarks;
  const profileRows = (AtA, Atb) => {
    const bin = 0.15, P = pc.map(v => [v, posV(v)]);
    const yTop = base[3 * LI.g + 1] + 4.4, yBot = base[3 * LI.me + 1] - 1.6, nb = Math.ceil((yTop - yBot) / bin);
    const zb = new Float64Array(nb).fill(-1e9), vb = new Int32Array(nb).fill(-1);
    for (const [v, p] of P) { const k = Math.floor((yTop - p[1]) / bin); if (k >= 0 && k < nb && p[2] > zb[k]) { zb[k] = p[2]; vb[k] = v; } }
    const f = Array.from(zb, z => z > -1e8 ? z : NaN);
    const C = profile.curve, fp = profile.feats;
    // model: czubek nosa i broda z punktów antropometrycznych (pewne), zakres krzywej: gładzizna..broda
    const prnM = posV(LI.prn), pgM = posV(LI.pg), gM = posV(LI.g);
    const kg = Math.max(0, Math.floor((yTop - gM[1]) / bin) - 3), kpg = Math.min(nb - 1, Math.floor((yTop - pgM[1]) / bin) + 6);
    const Mcurve = []; for (let k = kg; k <= kpg; k++) if (isFinite(f[k])) Mcurve.push([f[k], yTop - (k + 0.5) * bin]);
    // zdjęcie: czubek nosa = max w środku, broda = max w dolnej części twarzy
    const prnP = fp.prn, pgP = (() => { let b = -1, bv = -1e9; for (let i = Math.round(prnP + fp.faceN * 0.2); i < fp.faceN; i++) { const v = C[i] && C[i][0]; if (isFinite(v) && v > bv) { bv = v; b = i; } } return b; })();
    if (prnP < 0 || pgP < 0) return;
    const sim = (A, Bp) => { // A (zdjęcie) -> Bp (model), liczby zespolone
      const n = A.length, ma = [0, 0], mb = [0, 0]; A.forEach((p, i) => { ma[0] += p[0]; ma[1] += p[1]; mb[0] += Bp[i][0]; mb[1] += Bp[i][1]; }); ma[0] /= n; ma[1] /= n; mb[0] /= n; mb[1] /= n;
      let ar = 0, ai = 0, nn = 0; A.forEach((p, i) => { const px = p[0] - ma[0], py = p[1] - ma[1], qx = Bp[i][0] - mb[0], qy = Bp[i][1] - mb[1]; ar += qx * px + qy * py; ai += qy * px - qx * py; nn += px * px + py * py; });
      ar /= nn; ai /= nn; return p => { const px = p[0] - ma[0], py = p[1] - ma[1]; return [mb[0] + ar * px - ai * py, mb[1] + ai * px + ar * py]; };
    };
    let map = sim([C[prnP], C[pgP]], [[prnM[2], prnM[1]], [pgM[2], pgM[1]]]);
    // segment zdjęcia odpowiadający gładziźnie..brodzie (z zapasem) i ICP po krzywej modelu
    const span = pgP - prnP, Pseg = C.slice(Math.max(0, Math.round(prnP - span * 1.6)), Math.min(C.length, Math.round(pgP + span * 0.25))).filter(p => isFinite(p[0]));
    const closest = q => { let best = null, bd = 1e9; for (let i = 1; i < Mcurve.length; i++) { const a = Mcurve[i - 1], b = Mcurve[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; let t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); const c = [a[0] + dx * t, a[1] + dy * t], d = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2; if (d < bd) { bd = d; best = c; } } return best; };
    for (let k = 0; k < 12; k++) { const A = Pseg.map(map), Bm = A.map(closest); map = sim(Pseg, Bm); }
    const Cm = Pseg.map(map).sort((a, b) => b[1] - a[1]);
    const zAt = y => { for (let i = 1; i < Cm.length; i++) if (Cm[i][1] <= y) { const a = Cm[i - 1], b = Cm[i], t = (y - a[1]) / (b[1] - a[1] || 1); return a[0] + (b[0] - a[0]) * t; } return NaN; };
    lastProf = { n: Pseg.length };
    const fm = { g: kg + 3, pg: kpg - 6 };
    const kTop = Math.max(0, fm.g), kBot = Math.min(nb - 1, fm.pg + Math.round(0.8 / bin));
    profErr = 0; let pn = 0;
    for (let k = kTop; k <= kBot; k++) {
      const v = vb[k]; if (v < 0) continue; const y = yTop - (k + 0.5) * bin, zt = zAt(y); if (!isFinite(zt)) continue;
      const r = zt - f[k], b = getB1(v), w = profileWeight;
      if (Math.abs(r) > 1.5) continue;   // odrzucenie błędów segmentacji
      for (let i = 0; i < nU; i++) { const a = b[3 * i + 2]; if (!a) continue; Atb[i] += w * a * r; for (let j = 0; j <= i; j++) { const aj = b[3 * j + 2]; if (aj) AtA[i * nU + j] += w * a * aj; } }
      profErr += Math.abs(r); pn++;
    }
    profErr = pn ? profErr / pn : 0;
  };
  let s0 = 0;   // skala ustalona na średniej twarzy (absolutna wielkość głowy jest niewidoczna na zdjęciu)
  for (let it = 0; it < (profile ? 9 : 6); it++) {
    const X = corr.map(c => pos(c)), T = corr.map(c => det.pts[c.mp]);
    pose = similarity(X, T, corr.map(c => c.w));
    if (fixScale) { if (!s0) s0 = pose.s; else { const k = s0 / pose.s; const mx = [0, 0, 0], mt = [0, 0, 0]; let sw = 0; corr.forEach((c, i) => { sw += c.w; for (let d = 0; d < 3; d++) { mx[d] += X[i][d] * c.w; mt[d] += T[i][d] * c.w; } }); const Rm = mul3(pose.R, mx.map(x => x / sw)); pose.s = s0; pose.t = mt.map((x, d) => x / sw - s0 * Rm[d]); } }
    // liniowe najmniejsze kwadraty w przestrzeni modelu (cm): R(X0 + B u) + t/s ≈ T/s
    const AtA = new Float64Array(nU * nU), Atb = new Float64Array(nU), { s, R, t } = pose;
    err = 0; let ew = 0;
    for (let ci = 0; ci < corr.length; ci++) {
      const c = corr[ci], b = getB(c), x0 = base0(c);
      const Rx = mul3(R, x0), T0 = det.pts[c.mp];
      const r = [T0[0] / s - t[0] / s - Rx[0], T0[1] / s - t[1] / s - Rx[1], T0[2] / s - t[2] / s - Rx[2]];
      // kolumny R·b_i
      const cols = new Float64Array(nU * 3);
      for (let i = 0; i < nU; i++) { const v = mul3(R, [b[3 * i], b[3 * i + 1], b[3 * i + 2]]); cols[3 * i] = v[0]; cols[3 * i + 1] = v[1]; cols[3 * i + 2] = v[2]; }
      for (let d = 0; d < 3; d++) {
        const wd = c.w * (d === 2 ? zw : 1);
        for (let i = 0; i < nU; i++) { const ai = cols[3 * i + d]; if (!ai) continue; Atb[i] += wd * ai * r[d]; for (let j = 0; j <= i; j++) { const aj = cols[3 * j + d]; if (aj) AtA[i * nU + j] += wd * ai * aj; } }
      }
      const fx = pos(c), Rf = mul3(R, fx); err += c.w * Math.hypot(Rf[0] + t[0] / s - T0[0] / s, Rf[1] + t[1] / s - T0[1] / s); ew += c.w;
    }
    if (profile && it >= 1) profileRows(AtA, Atb);
    for (let i = 0; i < nU; i++) { for (let j = 0; j < i; j++) AtA[j * nU + i] = AtA[i * nU + j]; AtA[i * nU + i] += lam[i]; }
    const sol = solveSym(AtA, Atb, nU);
    for (let i = 0; i < nU; i++) u[i] = sol[i];
    // kontrolki w swoich zakresach
    ctrl.forEach((d, c) => { u[K + c] = Math.max(d.min, Math.min(d.max, u[K + c])); });
    err /= ew;
  }
  // --- zastosowanie ---
  model.ident.fill(0); for (let k = 0; k < K; k++) model.ident[k] = Math.max(-3.5, Math.min(3.5, u[k]));
  model.identDirty = true;
  for (const d of rig.defs) if (FIT_CATS.includes(d.cat) && !d.hidden) model.values[d.id] = 0;
  model.values.masc = 0;
  ctrl.forEach((d, c) => { model.values[d.id] = +u[K + c].toFixed(2); });
  model.dirty = true;
  return { err2d: err * 10, points: corr.length, pose, expr: ex, profErr: profErr * 10, prof: lastProf };
}

// kolor skóry ze zdjęcia: policzki + czoło (średnia, sRGB -> liniowo) -> melanina i podton
export function skinFromPhoto(src, det) {
  const W = det.W, H = det.H, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, W, H);
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const acc = [0, 0, 0]; let n = 0;
  for (const i of [50, 280, 151, 101, 330]) {
    const p = det.raw[i], cx = Math.round(p.x * W), cy = Math.round(p.y * H), R = Math.max(2, Math.round(W * 0.012));
    const d = g.getImageData(Math.max(0, cx - R), Math.max(0, cy - R), 2 * R, 2 * R).data;
    for (let k = 0; k < d.length; k += 4) { acc[0] += lin(d[k]); acc[1] += lin(d[k + 1]); acc[2] += lin(d[k + 2]); n++; }
  }
  const c = acc.map(v => v / n), L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  // dopasuj melaninę po jasności (zdjęcie jest oświetlone inaczej – korekta 1.15), podton po stosunku b/r
  let best = 0, bd = 1e9;
  for (let m = 0; m <= 1.0001; m += 0.01) { const t = toneColor(m, 0); const l = 0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b; const e = Math.abs(Math.log((l + 1e-4) / (L * 1.15 + 1e-4))); if (e < bd) { bd = e; best = m; } }
  const t0 = toneColor(best, 0), rb = (c[2] / c[0]) / (t0.b / t0.r);
  const under = Math.max(-1, Math.min(1, (1 - rb) * 4));
  return { melanin: +best.toFixed(2), undertone: +under.toFixed(2), rgb: c };
}

// Zgodność bieżącej sylwetki modelu z linią profilu ze zdjęcia (ICP 2D jak w fitFace). Zwraca średni błąd (cm)
// i reszty po wysokości – do ręcznego/półautomatycznego dopracowania profilu.
export function profileMatch(model, rig, profile) {
  const ict = model.ict, P = model.P, base = ict.base, LI = rig.landmarks, bin = 0.15;
  const yTop = base[3 * LI.g + 1] + 4.4, yBot = base[3 * LI.me + 1] - 1.6, nb = Math.ceil((yTop - yBot) / bin);
  const zb = new Float64Array(nb).fill(-1e9);
  for (let v = 0; v <= ict.parts.face[1]; v++) {
    if (ict.isEar[v] || Math.abs(base[3 * v]) > 2.2 || base[3 * v + 2] < 4) continue;
    const k = Math.floor((yTop - P[3 * v + 1]) / bin); if (k >= 0 && k < nb && P[3 * v + 2] > zb[k]) zb[k] = P[3 * v + 2];
  }
  const f = Array.from(zb, z => z > -1e8 ? z : NaN), C = profile.curve, fp = profile.feats;
  const pv = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], prnM = pv(LI.prn), pgM = pv(LI.pg), gM = pv(LI.g);
  const kg = Math.max(0, Math.floor((yTop - gM[1]) / bin) - 3), kpg = Math.min(nb - 1, Math.floor((yTop - pgM[1]) / bin) + 6);
  const M = []; for (let k = kg; k <= kpg; k++) if (isFinite(f[k])) M.push([f[k], yTop - (k + 0.5) * bin]);
  const prnP = fp.prn; let pgP = -1, bv = -1e9;
  for (let i = Math.round(prnP + fp.faceN * 0.2); i < fp.faceN; i++) { const v = C[i] && C[i][0]; if (isFinite(v) && v > bv) { bv = v; pgP = i; } }
  if (prnP < 0 || pgP < 0) return null;
  const sim = (A, B) => { const n = A.length, ma = [0, 0], mb = [0, 0]; A.forEach((p, i) => { ma[0] += p[0]; ma[1] += p[1]; mb[0] += B[i][0]; mb[1] += B[i][1]; }); ma[0] /= n; ma[1] /= n; mb[0] /= n; mb[1] /= n;
    let ar = 0, ai = 0, nn = 0; A.forEach((p, i) => { const px = p[0] - ma[0], py = p[1] - ma[1], qx = B[i][0] - mb[0], qy = B[i][1] - mb[1]; ar += qx * px + qy * py; ai += qy * px - qx * py; nn += px * px + py * py; });
    ar /= nn; ai /= nn; const fn = p => { const px = p[0] - ma[0], py = p[1] - ma[1]; return [mb[0] + ar * px - ai * py, mb[1] + ai * px + ar * py]; }; fn.p = { ma, mb, ar, ai }; return fn; };
  let map = sim([C[prnP], C[pgP]], [[prnM[2], prnM[1]], [pgM[2], pgM[1]]]);
  const span = pgP - prnP, seg = C.slice(Math.max(0, Math.round(prnP - span * 1.6)), Math.min(C.length, Math.round(pgP + span * 0.25))).filter(p => isFinite(p[0]));
  const closest = q => { let best = null, bd = 1e9; for (let i = 1; i < M.length; i++) { const a = M[i - 1], b = M[i], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; let t = ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2; t = Math.max(0, Math.min(1, t)); const c = [a[0] + dx * t, a[1] + dy * t], d = (c[0] - q[0]) ** 2 + (c[1] - q[1]) ** 2; if (d < bd) { bd = d; best = [c, d]; } } return best; };
  for (let k = 0; k < 15; k++) { const A = seg.map(map); map = sim(seg, A.map(q => closest(q)[0])); }
  const A = seg.map(map); let e = 0; const res = A.map(q => { const [c] = closest(q); const d = q[0] - c[0]; e += Math.abs(d); return [q[1], d]; });
  return { err: e / A.length, res, photo: A, model: M, map: map.p };
}
