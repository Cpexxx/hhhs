// Generator pasm: korzenie na trójkątach skóry (gęstość z linii włosów), marsz po powierzchni głowy na zadanej
// wysokości (warstwy – brak przenikania skóry), unoszenie (quiff), grawitacja, fale, zlepianie w kosmyki.
import { HeadField, densityAt, zoneLength, combDir } from './scalp.js';
import { makeColliders, simulate, applyCurl, childFrom, afroPath, bunPath2, cornrowPath } from './long.js';

const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function hairRefs(model, Li, hf) {
  const P = model.P, v = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  const g = v(Li.g), op = v(Li.op), t = v(Li.t), et = v(Li.earTop), el = v(Li.earLobe), vx = v(Li.v), ft = v(Li.ft), eb = v(Li.earBack);
  const ref = {
    tr: g[1] + 4.4, sb: t[1] - 0.6, earTop: et[1], nape: op[1] - 10.3,
    crown: [0, vx[1] - 1.6, op[2] + 4.2], bun: [0, vx[1] - 2.6, op[2] + 0.6], ear: [Math.abs(t[0]) + 0.2, (et[1] + el[1]) / 2, t[2] - 1.0],
  };
  if (hf) { // azymuty charakterystycznych miejsc (zależą od kształtu głowy)
    const az = p => Math.abs(hf.angles(Math.abs(p[0]), p[1], p[2])[0]);
    ref.thT = az(ft); ref.thEF = az(t); ref.thEB = az(eb); ref.thSb = ref.thEF - 6;
  }
  return ref;
}

// wynik: { strands: [{pts:Float32Array(3n), root:[tri verts, bary], layer, guide}], ... }
export function generateHair(model, Li, H, opt = {}) {
  const ict = model.ict, P = model.P, S = ict.parts.headNeck[1] + 1;
  const hf = new HeadField(model, Li); hf.build();
  const ref = hairRefs(model, Li, hf);
  const R = rng(H.seed || 12345);
  const target = opt.count || 40000;
  // --- korzenie: trójkąty skóry (czworokąty dzielone), liczba ~ pole × gęstość ---
  const tris = [];
  const Q = ict.quads, isEar = ict.isEar;
  const pushTri = (a, b, c) => {
    if (a >= S || b >= S || c >= S) return;
    const ax = P[3 * a], ay = P[3 * a + 1], az = P[3 * a + 2];
    const ux = P[3 * b] - ax, uy = P[3 * b + 1] - ay, uz = P[3 * b + 2] - az, vx = P[3 * c] - ax, vy = P[3 * c + 1] - ay, vz = P[3 * c + 2] - az;
    const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const cx = (ax + P[3 * b] + P[3 * c]) / 3, cy = (ay + P[3 * b + 1] + P[3 * c + 1]) / 3, cz = (az + P[3 * b + 2] + P[3 * c + 2]) / 3;
    if (cy < ref.nape - 2.5) return;
    const [th, ph] = hf.angles(cx, cy, cz);
    const { d } = densityAt([cx, cy, cz], th, ph, H, ref, isEar[a] && isEar[b] && isEar[c]);
    if (d > 0.01) tris.push([a, b, c, area * d]);
  };
  for (let q = 0; q < Q.length; q += 4) { pushTri(Q[q], Q[q + 1], Q[q + 2]); pushTri(Q[q], Q[q + 2], Q[q + 3]); }
  const tot = tris.reduce((s, t) => s + t[3], 0);
  const perArea = target / Math.max(1, tot);
  const roots = [];
  for (const [a, b, c, w] of tris) {
    let n = w * perArea; let k = Math.floor(n); if (R() < n - k) k++;
    for (let j = 0; j < k; j++) {
      let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const bw = [1 - u - v, u, v];
      const p = [0, 1, 2].map(i => bw[0] * P[3 * a + i] + bw[1] * P[3 * b + i] + bw[2] * P[3 * c + i]);
      roots.push({ tri: [a, b, c], bw, p });
    }
  }
  // --- prowadnice: co ~N-ty korzeń; każdy korzeń przypisany do najbliższej prowadnicy (siatka) ---
  const guideEvery = 18;
  const guides = roots.filter((_, i) => i % guideEvery === 0);
  const cell = 1.0, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  guides.forEach((g, i) => { const k = key(...g.p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const nearestGuide = p => {
    let best = -1, bd = 1e9; const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = grid.get(`${cx + a},${cy + b},${cz + c}`); if (!L) continue;
      for (const i of L) { const g = guides[i].p, d = (g[0] - p[0]) ** 2 + (g[1] - p[1]) ** 2 + (g[2] - p[2]) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    return best;
  };

  // --- marsz jednego włosa po powierzchni ---
  const march = (root, rr, free = false) => {
    const [th0, ph0] = hf.angles(...root.p);
    const { d: dens, above } = densityAt(root.p, th0, ph0, H, ref, false);
    let { L, topW } = zoneLength(root.p, th0, ph0, above, H, ref);
    L *= 0.88 + 0.24 * rr();
    const nseg = Math.max(2, Math.min(16, Math.round(L / 0.45) + 1));
    const step = L / nseg;
    // kąt wznoszenia: krótkie stoją, długie się kładą; quiff z przodu mocno w górę
    const front = (1 - sm(ref.thT, ref.thT * 2.2, Math.abs(th0))) * (1 - sm(0, 4.5, above));
    let a0 = (75 - 52 * sm(0.4, 4.0, L)) * (0.7 + 0.6 * H.stiff) + H.lift * 18;
    if (H.comb === 'up') a0 = a0 * (1 - front) + (70 + 18 * H.lift) * front;
    a0 = Math.min(85, a0 + (rr() - 0.5) * 20 * (0.4 + H.texture));
    const layer = 0.04 + rr() * (0.15 + H.volume * 0.75 * sm(0.5, 6, L)) * (0.6 + 0.4 * topW);
    const pts = new Float32Array((nseg + 1) * 3);
    // odchylenie czesania stałe dla pasma (losowane co krok dawało poszarpane, „puszyste” pasma)
    const fixed = [rr(), rr(), rr(), rr()]; let ci = 0; const crnd = () => fixed[(ci++) % 4];
    // nisko na karku promienie z środka głowy biegną stycznie do szyi – tam prosty włos wzdłuż normalnej skóry
    if (ph0 < -48) {
      const [ta, tb, tc] = root.tri, Pm = model.P;
      const e1 = [0, 1, 2].map(j => Pm[3 * tb + j] - Pm[3 * ta + j]), e2 = [0, 1, 2].map(j => Pm[3 * tc + j] - Pm[3 * ta + j]);
      let n = normalize([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
      if (n[2] > 0.3) n = n.map(x => -x);   // na karku normalna w tył
      let d = H.comb === 'bun' ? normalize([ref.bun[0] - root.p[0], ref.bun[1] - root.p[1], ref.bun[2] - root.p[2]]) : normalize([0, -1, -0.3]);
      const dn = dot(d, n); d = normalize(d.map((x, i) => x - dn * n[i]));
      const aa = a0 * Math.PI / 180;
      for (let k = 0; k <= nseg; k++) {
        const s1 = step * k, hh = 0.015 + s1 * Math.sin(aa) * 0.8, tt = s1 * Math.cos(aa);
        for (let j = 0; j < 3; j++) pts[3 * k + j] = root.p[j] + n[j] * hh + d[j] * tt;
      }
      return { pts, L, dens };
    }
    let th = th0, ph = ph0, h = 0.015, a = a0 * Math.PI / 180;
    let dir = null;
    const lift = H.comb === 'up' ? front * (1.2 + 3.2 * H.lift) * sm(3, 9, L) : 0;
    const wave = H.wave, wl = 2.2 + rr() * 0.8, wph = rr() * 6.28;
    let s = 0;
    for (let k = 0; k <= nseg; k++) {
      const n = hf.normal(th, ph), base = hf.surf(th, ph, 0);
      // fala: przesunięcie poprzeczne w płaszczyźnie stycznej
      let off = [0, 0, 0];
      if (wave > 0 && dir) { const b = [n[1] * dir[2] - n[2] * dir[1], n[2] * dir[0] - n[0] * dir[2], n[0] * dir[1] - n[1] * dir[0]]; const A = wave * 0.35 * sm(0, 1.5, s); const o = Math.sin(s / wl * 6.283 + wph) * A; off = b.map(x => x * o); }
      const hh = h + lift * Math.sin(Math.PI * Math.min(1, s / Math.max(1, L * 0.9)));
      pts[3 * k] = base[0] + n[0] * hh + off[0]; pts[3 * k + 1] = base[1] + n[1] * hh + off[1]; pts[3 * k + 2] = base[2] + n[2] * hh + off[2];
      if (k === nseg) break;
      const cd = combDir(base, th, ph, n, topW, H, ref, crnd);
      dir = dir ? normalize(mix(dir, cd, 0.35)) : cd;
      // grawitacja dla długich na bokach/tyle
      if (L > 3) { const g = sm(3, 12, L) * 0.25 * (1 - topW * 0.6); dir = normalize([dir[0], dir[1] - g, dir[2]]); const dn = dot(dir, n); dir = normalize(dir.map((x, i) => x - dn * n[i])); }
      // krok: część w górę (kąt), część po powierzchni
      const ca = Math.cos(a), sa = Math.sin(a);
      h = Math.max(layer, h + step * sa * (k === 0 ? 1 : 0.8)) * (k === 0 ? 1 : 1) ;
      if (a < 0.2 && h > layer) h = Math.max(layer, h - step * 0.25);
      // przesunięcie po sferze: odległość styczna / promień
      const Rr = hf.radius(th, ph) + h, dt = step * ca;
      const np = [base[0] + dir[0] * dt, base[1] + dir[1] * dt, base[2] + dir[2] * dt];
      const ang = hf.angles(...np); th = ang[0]; ph = Math.min(89.5, ang[1]);
      a *= 0.55 + 0.25 * H.stiff;   // włos się kładzie
      s += step;
      void Rr;
      // długie: poniżej uszu kończy się „uczesanie" – reszta prosto w dół (ułoży ją symulacja)
      if (free && k >= 2 && (ph < -28 || (L - s) > 0 && s > 14)) {
        const last = [pts[3 * k], pts[3 * k + 1], pts[3 * k + 2]], prevP = [pts[3 * k - 3], pts[3 * k - 2], pts[3 * k - 1]];
        let d = normalize([last[0] - prevP[0], last[1] - prevP[1] - step * 0.8, last[2] - prevP[2]]);
        for (let q = k + 1; q <= nseg; q++) { const t = q - k; for (let j = 0; j < 3; j++) pts[3 * q + j] = last[j] + d[j] * step * t; }
        break;
      }
    }
    return { pts, L, dens };
  };

  const maxL = Math.max(H.top, H.fringe, H.sides, H.back, H.napeL);
  const mode = H.rows >= 1 ? 'rows' : H.afro ? 'afro' : H.comb === 'bun' ? 'bun' : (maxL > 6 || H.rope || H.curl > 0.05) ? 'long' : 'short';
  if (mode !== 'short') return generateLong({ mode, model, H, hf, ref, roots, march, R });
  const gpaths = guides.map((g, i) => march(g, rng(1000 + i * 7)));
  const strands = [];
  roots.forEach((r, i) => {
    const rr = rng(99991 + i * 13);
    const m = march(r, rr);
    // zlepianie: końcówki ciągną do prowadnicy (o podobnej długości)
    const gi = nearestGuide(r.p);
    if (gi >= 0 && H.clump > 0) {
      const gp = gpaths[gi].pts, gn = gp.length / 3, n = m.pts.length / 3;
      const dx = r.p[0] - guides[gi].p[0], dy = r.p[1] - guides[gi].p[1], dz = r.p[2] - guides[gi].p[2];
      for (let k = 1; k < n; k++) {
        const t = k / (n - 1), kk = Math.min(gn - 1, Math.round(t * (gn - 1)));
        const c = H.clump * sm(0.1, 1, t) * 0.85;
        m.pts[3 * k] += (gp[3 * kk] + dx * (1 - c) - m.pts[3 * k]) * c;
        m.pts[3 * k + 1] += (gp[3 * kk + 1] + dy * (1 - c) - m.pts[3 * k + 1]) * c;
        m.pts[3 * k + 2] += (gp[3 * kk + 2] + dz * (1 - c) - m.pts[3 * k + 2]) * c;
      }
      // po zlepieniu: nie pod skórą (poza karkiem, gdzie rzut z środka głowy jest niewiarygodny)
      if (hf.angles(...r.p)[1] > -48) for (let k = 1; k < n; k++) {
        const q = [m.pts[3 * k], m.pts[3 * k + 1], m.pts[3 * k + 2]], hh = hf.height(q);
        if (hh < 0.03) { const [th, ph] = hf.angles(...q); const s2 = hf.surf(th, ph, 0.03); m.pts[3 * k] = s2[0]; m.pts[3 * k + 1] = s2[1]; m.pts[3 * k + 2] = s2[2]; }
      }
    }
    strands.push({ pts: m.pts, root: r, rnd: rr(), L: m.L });
  });
  return { strands, hf, ref };
}

function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function normalize(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// długie / kręcone / afro / kok / liny / cornrows
function generateLong({ mode, model, H, hf, ref, roots, march, R }) {
  const col = makeColliders(model, hf, ref);
  const strands = [];
  if (mode === 'rows') {
    roots.forEach((r, i) => { const rr = rng(5000 + i * 3); strands.push({ pts: cornrowPath(r.p, hf, H, ref, rr), root: r, rnd: rr(), L: 0 }); });
    return { strands, hf, ref };
  }
  // prowadnice: liny (twisty/dready) – mało i grube; zwykle – co ~16 korzeń
  const ropeCount = H.rope === 'dreads' ? 130 : H.rope === 'twists' ? 260 : 0;
  const every = ropeCount ? Math.max(4, Math.round(roots.length / ropeCount)) : 16;
  const guides = roots.filter((_, i) => i % every === 0);
  const bun = { c: ref.bun, r: 3.1 };
  const gp = guides.map((g, i) => {
    const rr = rng(1000 + i * 7);
    if (mode === 'afro') {
      const [th, ph] = hf.angles(...g.p), { above } = densityAt(g.p, th, ph, H, ref, false), { L } = zoneLength(g.p, th, ph, above, H, ref);
      const topY = hf.c[1] + hf.radius(0, 89);
      return afroPath(g.p, hf, H, rr, L, H.flatTop > 0 ? topY + H.flatTop : Infinity);
    }
    if (mode === 'bun') return bunPath2(g.p, hf, bun, H.top, rr, col);
    const rest = march(g, rr, true).pts;
    return simulate(rest, col, { seg: 0.7, grav: H.gravity, hold: H.hold, minH: 0.1 + H.volume * 0.45, pinLen: 0.8 + H.lift * 2.5 });
  });
  // siatka prowadnic
  const cell = ropeCount ? 2.0 : 1.2, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  guides.forEach((g, i) => { const k = key(...g.p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const nearest = p => {
    let best = 0, bd = 1e9; const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      const L = grid.get(`${cx + a},${cy + b},${cz + c}`); if (!L) continue;
      for (const i of L) { const g = guides[i].p, d = (g[0] - p[0]) ** 2 + (g[1] - p[1]) ** 2 + (g[2] - p[2]) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    return best;
  };
  const rope = H.rope ? { r: H.rope === 'dreads' ? 0.55 * H.ropeR : 0.32 * H.ropeR, twist: H.rope === 'dreads' ? 1.4 : 3.2, fuzz: H.rope === 'dreads' ? 0.5 : 0.15 } : null;
  const q = [0, 0, 0];
  roots.forEach((r, i) => {
    const rr = rng(77777 + i * 11), gi = nearest(r.p), g = guides[gi];
    const off = [r.p[0] - g.p[0], r.p[1] - g.p[1], r.p[2] - g.p[2]];
    let pts = childFrom(gp[gi], off, H, rr, rope, hf.c, Math.pow(rng(31337 + gi * 17)(), 0.8));
    if (H.curl > 0.02 && !rope) pts = applyCurl(pts, H, rr, hf.c, rng(424242 + gi * 31));
    // nie pod skórą i nie w uszach/szyi
    const n = pts.length / 3;
    for (let k = 1; k < n; k++) { q[0] = pts[3 * k]; q[1] = pts[3 * k + 1]; q[2] = pts[3 * k + 2]; col.push(q, 0.05); pts[3 * k] = q[0]; pts[3 * k + 1] = q[1]; pts[3 * k + 2] = q[2]; }
    // wygładzenie po wypchnięciu (inaczej pojedyncze punkty przy uszach/barkach dawały pętle) + ponowne wypchnięcie z głowy
    if (!rope && H.curl < 0.3) for (let it = 0; it < 3; it++) {
      for (let k = 2; k < n - 1; k++) for (let j = 0; j < 3; j++) pts[3 * k + j] = pts[3 * k + j] * 0.5 + (pts[3 * k - 3 + j] + pts[3 * k + 3 + j]) * 0.25;
      for (let k = 2; k < n; k++) { q[0] = pts[3 * k]; q[1] = pts[3 * k + 1]; q[2] = pts[3 * k + 2]; col.push(q, 0.05); pts[3 * k] = q[0]; pts[3 * k + 1] = q[1]; pts[3 * k + 2] = q[2]; }
    }
    strands.push({ pts, root: r, rnd: rr(), L: 0 });
  });
  return { strands, hf, ref };
}
