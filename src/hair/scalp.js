// Pole głowy (promień na kierunek), linia włosów, strefy długości i kierunek czesania.
// Układ: cm, +x lewa strona postaci, y w górę, z do przodu. Azymut θ: 0 = przód, ±90° = boki, 180° = tył.
const D2R = Math.PI / 180;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const GUARDS = [ // numer nasadki -> długość (cm)
  ['#0', 0.08], ['#0.5', 0.15], ['#1', 0.3], ['#1.5', 0.45], ['#2', 0.6], ['#3', 1.0], ['#4', 1.3], ['#5', 1.6], ['#6', 1.9], ['#7', 2.2], ['#8', 2.5],
];
export const guardName = L => { let b = GUARDS[0], d = 1e9; for (const g of GUARDS) { const e = Math.abs(g[1] - L); if (e < d) { d = e; b = g; } } return L > 2.7 ? `${(L * 10).toFixed(0)} mm` : (d < 0.03 ? b[0] : `${(L * 10).toFixed(1)} mm`); };

// Norwood 1..7 -> [zakola (cm w górę), cofnięcie czoła, łysina na koronie (promień cm)]
export function norwood(n) {
  const T = [[1, 0, 0, 0], [2, 1.0, 0.2, 0], [3, 2.0, 0.6, 0], [4, 2.6, 1.6, 2.8], [5, 3.2, 2.4, 4.0], [6, 4.2, 4.5, 6.0], [7, 5.5, 7.5, 8.0]];
  n = clamp(n, 1, 7); const k = Math.min(5, Math.floor(n - 1)), f = n - 1 - k;
  return T[k].slice(1).map((v, j) => v + (T[k + 1][j + 1] - v) * f);
}

export class HeadField {
  constructor(model, L) {
    this.model = model; this.L = L;
    this.TH = 180; this.PH = 110; this.ph0 = -88; this.ph1 = 90;
    this.r = new Float32Array(this.TH * this.PH);
  }
  // kierunek <-> indeks
  dir(th, ph) { const t = th * D2R, p = ph * D2R; return [Math.sin(t) * Math.cos(p), Math.sin(p), Math.cos(t) * Math.cos(p)]; }
  angles(x, y, z) { const c = this.c, dx = x - c[0], dy = y - c[1], dz = z - c[2], r = Math.hypot(dx, dy, dz); return [Math.atan2(dx, dz) / D2R, Math.asin(clamp(dy / r, -1, 1)) / D2R, r]; }

  build() {
    const m = this.model, ict = m.ict, P = m.P, S = ict.parts.headNeck[1] + 1;
    const Li = this.L;
    // środek: na wysokości uszu, nieco za środkiem twarzy
    this.c = [0, P[3 * Li.t + 1] + 1.0, (P[3 * Li.t + 2] + P[3 * Li.op + 2]) * 0.5 + 0.8];
    const { TH, PH, r } = this; r.fill(0);
    const put = (x, y, z) => {
      const [th, ph, rr] = this.angles(x, y, z); if (ph < this.ph0 || ph > this.ph1) return;
      const i = Math.floor((th + 180) / 360 * TH) % TH, j = Math.min(PH - 1, Math.floor((ph - this.ph0) / (this.ph1 - this.ph0) * PH));
      const k = j * TH + i; if (rr > r[k]) r[k] = rr;
    };
    const isEar = ict.isEar;
    for (let i = 0; i < S; i++) if (!isEar[i]) put(P[3 * i], P[3 * i + 1], P[3 * i + 2]);
    const Q = ict.quads;
    for (let q = 0; q < Q.length; q += 4) {
      const a = Q[q], b = Q[q + 1], c = Q[q + 2], d = Q[q + 3];
      if (a >= S || b >= S || c >= S || d >= S || isEar[a] || isEar[b] || isEar[c] || isEar[d]) continue;
      for (const [u, v] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const w = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v];
        put(...[0, 1, 2].map(j => w[0] * P[3 * a + j] + w[1] * P[3 * b + j] + w[2] * P[3 * c + j] + w[3] * P[3 * d + j]));
      }
    }
    // dziury: średnia sąsiadów; potem wygładzenie
    for (let it = 0; it < 40; it++) {
      let holes = 0; const r2 = Float32Array.from(r);
      for (let j = 0; j < PH; j++) for (let i = 0; i < TH; i++) {
        const k = j * TH + i; if (r[k] > 0) continue; holes++;
        let s = 0, n = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const jj = j + dj; if (jj < 0 || jj >= PH) continue; const v = r[jj * TH + (i + di + TH) % TH]; if (v > 0) { s += v; n++; } }
        if (n) r2[k] = s / n;
      }
      r.set(r2); if (!holes) break;
    }
    const r3 = Float32Array.from(r);
    for (let j = 1; j < PH - 1; j++) for (let i = 0; i < TH; i++) {
      const k = j * TH + i; let s = r3[k] * 4, n = 4;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { s += r3[(j + dj) * TH + (i + di + TH) % TH]; n++; }
      r[k] = s / n;
    }
  }

  radius(th, ph) {
    const { TH, PH, r } = this;
    const fi = ((th + 180) / 360 * TH - 0.5 + TH) % TH, fj = clamp((ph - this.ph0) / (this.ph1 - this.ph0) * PH - 0.5, 0, PH - 1.001);
    const i0 = Math.floor(fi), j0 = Math.floor(fj), u = fi - i0, v = fj - j0, i1 = (i0 + 1) % TH;
    return (r[j0 * TH + i0] * (1 - u) + r[j0 * TH + i1] * u) * (1 - v) + (r[(j0 + 1) * TH + i0] * (1 - u) + r[(j0 + 1) * TH + i1] * u) * v;
  }
  surf(th, ph, h = 0) { const d = this.dir(th, ph), R = this.radius(th, ph) + h, c = this.c; return [c[0] + d[0] * R, c[1] + d[1] * R, c[2] + d[2] * R]; }
  normal(th, ph) {
    const e = 1.2, a = this.surf(th - e, ph), b = this.surf(th + e, ph), c = this.surf(th, ph - e), d = this.surf(th, ph + e);
    const t1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t2 = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
    const n = [t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]];
    const l = Math.hypot(...n) || 1; return n.map(x => x / l);
  }
  // wysokość punktu nad skórą (wzdłuż promienia)
  height(p) { const [th, ph, rr] = this.angles(...p); return rr - this.radius(th, ph); }
}

// ---------- linia włosów i strefy ----------
// zwraca wysokość (y, cm) linii włosów dla azymutu |θ| (symetrycznie), z parametrami fryzury
export function hairlineY(absTh, H, ref) {
  const [temple, front, ] = norwood(H.norwood);
  const tr = ref.tr + H.hairline + front;
  // punkty kontrolne (|θ|°, y) – azymuty z landmarków: skroń (thT), baczek (thSb), przód/tył ucha (thEF/thEB)
  const T = ref.thT, Sb = ref.thSb, EF = ref.thEF, EB = ref.thEB, sbY = ref.sb - H.sideburns;
  const pts = [
    [0, tr - H.widow * 0.9], [T * 0.3, tr - H.widow * 0.15], [T * 0.7, tr + 0.25 + temple * 0.4 + H.temples * 0.4],
    [T, tr + 0.35 + temple + H.temples], [T + (Sb - T) * 0.35, tr - 0.6 + temple * 0.6 + H.temples * 0.5],
    [T + (Sb - T) * 0.7, (tr + sbY) * 0.5 + 0.6], [Sb, sbY], [EF + 1, sbY + 0.9], [EF + 4, ref.earTop + 0.9],
    [(EF + EB) / 2, ref.earTop + 1.3], [EB + 4, ref.earTop + 0.8], [EB + 16, ref.earTop - 1.4],
    [EB + 40, ref.nape + 2.0 - H.napeH * 0.5], [152, ref.nape + 0.5 - H.napeH], [166, ref.nape + 0.1 - H.napeH], [180, ref.nape - H.napeH],
  ].filter((p, i, a) => i === 0 || p[0] > a[i - 1][0]);
  const x = Math.min(180, absTh);
  let k = 0; while (k < pts.length - 2 && x > pts[k + 1][0]) k++;
  const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
  const t = (x - p1[0]) / (p2[0] - p1[0]);
  const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return cr(p0[1], p1[1], p2[1], p3[1]);
}

// gęstość (0..1) w punkcie skóry; dist = odległość nad linią włosów (cm)
export function densityAt(p, th, ph, H, ref, isEar) {
  if (isEar) return { d: 0, above: -9 };
  const absTh = Math.abs(th), y = p[1];
  const hy = hairlineY(absTh, H, ref);
  // poniżej |θ| < 60° (przód) liczymy w pionie; w okolicy baczków też w pionie
  const above = y - hy;
  // przód twarzy pod linią: brak; boki twarzy (baczki) tylko blisko ucha
  if (absTh < ref.thEF && y < ref.sb - H.sideburns - 0.3) return { d: 0, above };
  let d = sm(-0.15, 0.55, above);
  // baczek: tylko wąski pas przed uchem
  if (absTh > ref.thSb - 10 && absTh < ref.thEF + 3 && y < ref.earTop + 1.0) d *= sm(ref.thSb - 8, ref.thSb - 2, absTh);
  // łysina na koronie
  const [, , crown] = norwood(H.norwood);
  if (crown > 0) {
    const c = ref.crown, dd = Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]);
    d *= sm(crown * 0.55, crown * 0.55 + 1.2, dd);
    // Norwood 6-7: zanik pasa łączącego (góra głowy)
    if (H.norwood > 5.2) d *= 1 - sm(5.2, 6.2, H.norwood) * sm(ref.tr + 1, ref.tr + 3.5, y) * (1 - sm(110, 150, absTh));
  }
  return { d: d * H.density, above };
}

export function zoneLength(p, th, ph, above, H, ref) {
  const absTh = Math.abs(th);
  // waga „góry": wysoko, albo z przodu (grzywka)
  let topW = Math.max(sm(H.topLine - 8, H.topLine + 8, ph), (1 - sm(ref.thT * 1.1, ref.thSb, absTh)) * sm(5, 22, ph));
  if (H.undercut) topW = sm(0.42, 0.58, topW);
  // faux hawk / mohawk: długa tylko wąska pręga przez środek głowy
  if (H.hawk > 0) topW *= 1 - sm(H.hawk, H.hawk + 1.4, Math.abs(p[0]));
  // grzywka: blisko przedniej linii
  const fringeW = (1 - sm(0, 3.2, above)) * (1 - sm(ref.thT * 0.9, ref.thT * 1.7, absTh));
  const Ltop = H.top + (H.fringe - H.top) * fringeW;
  // boki / tył / kark
  const backW = sm(110, 150, absTh), napeW = backW * (1 - sm(-1, 3, p[1] - ref.nape));
  let Ls = H.sides + (H.back - H.sides) * backW; Ls = Ls + (H.napeL - Ls) * napeW;
  // fade: od minimum przy linii włosów do długości boków
  const F = { none: null, taper: [0, 1.3], low: [0.3, 3.0], mid: [1.2, 5.0], high: [3.0, 8.0], skin: [1.2, 5.0], burst: [0, 1], drop: [1.2, 5.0], blurry: [0.5, 6.5] }[H.fade];
  if (F) {
    const mn = H.fade === 'skin' ? 0.01 : H.fadeMin;
    let k;
    if (H.fade === 'burst') {
      // burst: półkole wokół ucha (najkrótsze przy uchu), kark i tył zostają dłuższe
      const de = Math.hypot(p[0] - Math.sign(p[0]) * ref.ear[0], p[1] - ref.ear[1], p[2] - ref.ear[2]);
      k = sm(3.2 + H.fadeShift, 6.8 + H.fadeShift, de);
    } else if (H.fade === 'drop') {
      // drop: linia przejścia opada za uchem ku karkowi
      const drop = sm(95, 150, absTh) * 3.2;
      k = sm(F[0] + H.fadeShift - drop, F[1] + H.fadeShift - drop * 0.6, above);
    } else k = sm(F[0] + H.fadeShift, F[1] + H.fadeShift, above);
    Ls = mn + (Ls - mn) * k;
  }
  let L = Ls + (Ltop - Ls) * topW;
  // przy uszach: obcięcie wokół ucha (dla krótkich boków)
  const de = Math.hypot(p[0] - Math.sign(p[0]) * ref.ear[0], p[1] - ref.ear[1], p[2] - ref.ear[2]);
  if (H.sides < 4) L *= sm(2.6, 4.4, de) * 0.85 + 0.15 * sm(1.5, 3, de);
  // linia czoła: krótsze, rzadsze „baby hair"
  L *= 0.55 + 0.45 * sm(0, 0.9, above);
  return { L: Math.max(0.02, L), topW };
}

// kierunek czesania (wektor styczny) w punkcie
export function combDir(p, th, ph, n, topW, H, ref, rnd) {
  const proj = v => { const d = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; const t = [v[0] - d * n[0], v[1] - d * n[1], v[2] - d * n[2]]; const l = Math.hypot(...t) || 1; return t.map(x => x / l); };
  const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const down = proj([0, -1, 0]), back = proj([0, 0, -1]), fwd = proj([0, 0, 1]);
  let top;
  switch (H.comb) {
    case 'forward': top = add(fwd, down, 0.25); break;
    case 'back': case 'up': top = add(back, down, 0.05); break;
    case 'side': {
      const s = H.part >= 0 ? 1 : -1, px = H.part * 4.0;
      const major = (p[0] - px) * s < 0;   // strona dalej od przedziałka
      top = major ? add(proj([-s, 0, 0]), back, 0.55) : add(proj([s, -0.3, 0]), back, 0.2);
      break;
    }
    case 'flow': { // grzywka opada do przodu, boki i czubek zaczesane do tyłu (fale, „flow”)
      const fr = (1 - sm(ref.thT * 0.9, ref.thT * 1.8, Math.abs(th))) * (1 - sm(40, 62, ph));
      top = add(add(back, down, 0.1), add(fwd, down, 0.9), fr * 4); break; }
    case 'middle': { const sx = p[0] >= 0 ? 1 : -1; top = add(add(proj([sx, -0.4, 0]), back, 0.25), down, 0.35); break; }
    case 'bun': { const b = ref.bun; top = proj([b[0] - p[0], b[1] - p[1], b[2] - p[2]]); break; }
    case 'natural': { const c = ref.crown; top = add(proj([p[0] - c[0], p[1] - c[1], p[2] - c[2]]), down, 0.3); break; }
    default: { // messy
      const a = rnd() * Math.PI * 2; top = proj([Math.cos(a), 0.6 + Math.sin(a) * 0.4, Math.sin(a * 1.3)]);
    }
  }
  const side = H.comb === 'bun' ? (() => { const b = ref.bun; return [b[0] - p[0], b[1] - p[1], b[2] - p[2]]; })() : add(down, back, 0.45);
  let d = add(proj(side), proj(top), 0); d = [side[0] * (1 - topW) + top[0] * topW, side[1] * (1 - topW) + top[1] * topW, side[2] * (1 - topW) + top[2] * topW];
  // tekstura: losowe odchylenie
  const j = H.texture * 0.6; d = add(d, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], j);
  return proj(d);
}
