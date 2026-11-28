// Automatyczne nazwy cech PCA: która cecha twarzy zmienia się najmocniej przy +1σ (względem typowej zmiany tej cechy).
import { mirrorMap } from './landmarks.js';

export function nameModes(ict, Li, count = 30) {
  const P0 = ict.base, N = ict.N, M = mirrorMap(ict);
  const near = (x, y, z) => { let b = 0, bd = Infinity; for (let i = 0; i <= ict.parts.headNeck[1]; i++) { if (ict.isEar[i]) continue; const d = (P0[3 * i] - x) ** 2 + (P0[3 * i + 1] - y) ** 2 + (P0[3 * i + 2] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const neck = near(5.5, -12, 0), cheek = near(5.2, -1.8, 7.2), temple = near(5.9, 6.4, 5.4);
  const X = (P, i) => P[3 * i], Y = (P, i) => P[3 * i + 1], Z = (P, i) => P[3 * i + 2];
  const d = (P, a, b) => Math.hypot(X(P, a) - X(P, b), Y(P, a) - Y(P, b), Z(P, a) - Z(P, b));
  const W = (P, i) => d(P, i, M[i]);
  // wielkość: średnia odległość skóry twarzy od środka
  const sz = []; for (let i = 0; i <= ict.parts.face[1]; i += 7) if (!ict.isEar[i]) sz.push(i);
  const size = P => { let cx = 0, cy = 0, cz = 0; for (const i of sz) { cx += X(P, i); cy += Y(P, i); cz += Z(P, i); } cx /= sz.length; cy /= sz.length; cz /= sz.length; let r = 0; for (const i of sz) r += Math.hypot(X(P, i) - cx, Y(P, i) - cy, Z(P, i) - cz); return r / sz.length; };
  const D = [
    ['Głowa', 'mała', 'duża', size],
    ['Twarz', 'wąska', 'szeroka', P => W(P, Li.zy)],
    ['Żuchwa', 'wąska', 'szeroka', P => W(P, Li.go)],
    ['Twarz', 'krótka', 'długa', P => d(P, Li.n, Li.me)],
    ['Głowa', 'krótka', 'długa', P => d(P, Li.g, Li.op)],
    ['Głowa', 'wąska', 'szeroka', P => W(P, Li.eu)],
    ['Sklepienie', 'niskie', 'wysokie', P => Y(P, Li.v) - Y(P, Li.n)],
    ['Czoło', 'pionowe', 'pochyłe', P => (Z(P, Li.g) - Z(P, Li.tr)) / (Y(P, Li.tr) - Y(P, Li.g))],
    ['Nos', 'krótki', 'długi', P => d(P, Li.n, Li.sn)],
    ['Nos', 'płaski', 'wydatny', P => Z(P, Li.prn) - Z(P, Li.al)],
    ['Nos', 'wąski', 'szeroki', P => W(P, Li.al)],
    ['Usta', 'wąskie', 'szerokie', P => W(P, Li.ch)],
    ['Wargi', 'cienkie', 'pełne', P => d(P, Li.ls, Li.li)],
    ['Broda', 'cofnięta', 'wysunięta', P => Z(P, Li.pg) - Z(P, Li.sn)],
    ['Oczy', 'blisko', 'szeroko', P => W(P, Li.en)],
    ['Oczy', 'krótkie', 'długie', P => d(P, Li.ex, Li.en)],
    ['Oczy', 'zmrużone', 'otwarte', P => d(P, Li.ps, Li.pi)],
    ['Łuki brwiowe', 'płaskie', 'wydatne', P => Z(P, Li.g) - Z(P, Li.n)],
    ['Środek twarzy', 'płaski', 'wysunięty', P => Z(P, Li.sn) - Z(P, Li.t)],
    ['Dolna część twarzy', 'krótka', 'długa', P => d(P, Li.sn, Li.me)],
    ['Rynienka', 'krótka', 'długa', P => Y(P, Li.sn) - Y(P, Li.ls)],
    ['Uszy', 'przylegające', 'odstające', P => X(P, Li.earOut) - X(P, Li.eu)],
    ['Szyja', 'cienka', 'gruba', P => W(P, neck)],
    ['Policzki', 'zapadnięte', 'pełne', P => W(P, cheek)],
    ['Skronie', 'wklęsłe', 'pełne', P => W(P, temple)],
    ['Oczy', 'wysunięte', 'głęboko', P => Z(P, Li.sci) - Z(P, Li.ps)],
    ['Szczęka', 'cofnięta', 'wysunięta', P => Z(P, Li.ls) - Z(P, Li.t)],
  ];
  const v0 = D.map(x => x[3](P0));
  const K = ict.K, S = ict.meta.identScale, I = ict.ident, P = new Float32Array(N * 3);
  const R = []; // R[k][j] odpowiedź cechy j na tryb k (+1σ)
  for (let k = 0; k < K; k++) {
    const o = k * N * 3, s = S[k];
    for (let i = 0; i < N * 3; i++) P[i] = P0[i] + I[o + i] * s;
    R.push(D.map((x, j) => x[3](P) - v0[j]));
  }
  const rms = D.map((_, j) => Math.sqrt(R.reduce((a, r) => a + r[j] * r[j], 0) / K) || 1);
  const used = {};
  const out = [];
  for (let k = 0; k < Math.min(count, K); k++) {
    const sc = R[k].map((r, j) => [j, r / rms[j]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
    const [j, v] = sc[0], [n, neg, pos] = D[j];
    let label = `${n}: ${neg} ↔ ${pos}`;  // suwak odwrócony, gdy cecha rośnie w lewo (sign)
    const key = n + neg; used[key] = (used[key] || 0) + 1;
    const also = sc.slice(1, 3).filter(x => Math.abs(x[1]) > 0.6 * Math.abs(v)).map(([jj, vv]) => `${D[jj][0].toLowerCase()} ${(vv > 0) === (v > 0) ? D[jj][2] : D[jj][1]}`);
    if (used[key] > 1 && also.length) label += ` (+ ${also[0]})`;
    out.push({ label, hint: also.length ? `W prawo także: ${also.join(', ')}.` : '', sign: v > 0 ? 1 : -1 });
  }
  return out;
}
