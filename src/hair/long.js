// Długie i kręcone włosy: symulacja prowadnic (Verlet + follow-the-leader, kolizje z głową, uszami, szyją, barkami),
// dzieci wokół prowadnic (kosmyki), skręt (helisa), afro (obwiednia), liny (twisty/dready), kok, cornrows.
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const len = a => Math.hypot(a[0], a[1], a[2]);
const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// --- kolidery: głowa (HeadField), uszy (kule), szyja (kapsuła), barki (elipsoida) ---
export function makeColliders(model, hf, ref) {
  const P = model.P, S = model.ict.parts.headNeck[1] + 1;
  // promień szyi na wysokości ~ -11 cm
  let rs = 0, n = 0, cz = 0;
  for (let i = 0; i < S; i++) { const y = P[3 * i + 1]; if (y > -12 && y < -10) { cz += P[3 * i + 2]; n++; } }
  cz /= n || 1; n = 0;
  for (let i = 0; i < S; i++) { const y = P[3 * i + 1]; if (y > -12 && y < -10) { rs += Math.hypot(P[3 * i], P[3 * i + 2] - cz); n++; } }
  const neckR = rs / (n || 1);
  const ears = [[ref.ear[0] + 0.3, ref.ear[1], ref.ear[2] - 0.3], [-(ref.ear[0] + 0.3), ref.ear[1], ref.ear[2] - 0.3]];
  return {
    hf, ref, neck: { a: [0, ref.nape + 1, cz], b: [0, -26, cz], r: neckR + 0.25 }, ears, earR: 2.0,
    sh: { c: [0, -25.5, cz - 0.5], r: [18.5, 7.0, 10.5] },
    face: null,
    push(p, minH) {
      // głowa (tylko tam, gdzie rzut z środka jest wiarygodny)
      const [th, ph, rr] = hf.angles(p[0], p[1], p[2]);
      if (ph > -50) { const R = hf.radius(th, ph) + minH; if (rr < R) { const c = hf.c, k = R / rr; p[0] = c[0] + (p[0] - c[0]) * k; p[1] = c[1] + (p[1] - c[1]) * k; p[2] = c[2] + (p[2] - c[2]) * k; } }
      // uszy
      // uszy: wypychanie na zewnątrz (w bok) – radialne zakleszczało włosy między uchem a głową
      for (const e of this.ears) { const dy = p[1] - e[1], dz = p[2] - e[2], q2 = this.earR * this.earR - dy * dy - dz * dz;
        if (q2 > 0) { const xs = Math.abs(e[0]) + Math.sqrt(q2) * 0.8; if (p[0] * e[0] > 0 && Math.abs(p[0]) < xs && Math.abs(p[0]) > Math.abs(e[0]) - 2.5) p[0] = Math.sign(e[0]) * xs; } }
      // szyja: kapsuła pionowa
      { const N = this.neck; if (p[1] < N.a[1] && p[1] > N.b[1]) { const dx = p[0], dz = p[2] - N.a[2], l = Math.hypot(dx, dz), R = N.r + minH * 0.5; if (l < R) { const k = R / (l || 1); p[0] = dx * k; p[2] = N.a[2] + dz * k; } } }
      // twarz: włosy nie wiszą przed twarzą (poniżej brwi) – wypychane na boki
      if (this.face && p[1] < this.face.y1 && p[1] > this.face.y0 && p[2] > this.face.z) {
        const hw = this.face.w * (1 - 0.35 * Math.max(0, (this.face.y1 - p[1]) / (this.face.y1 - this.face.y0)) ** 2);
        if (Math.abs(p[0]) < hw) p[0] = Math.sign(p[0] || 1) * hw;
      }
      // barki
      // barki: wypychanie w górę na powierzchnię (radialne wypychanie odwracało włosy do góry)
      { const E = this.sh, dx = (p[0] - E.c[0]) / E.r[0], dz = (p[2] - E.c[2]) / E.r[2], q2 = 1 - dx * dx - dz * dz;
        if (q2 > 0) { const ys = E.c[1] + E.r[1] * Math.sqrt(q2) + minH * 0.5; if (p[1] < ys && p[1] > E.c[1] - E.r[1]) p[1] = ys; } }
    },
  };
}

// przepróbkowanie łamanej do kroku ds
export function resample(pts, ds, maxPts = 160) {
  const n = pts.length / 3, cum = [0];
  for (let k = 1; k < n; k++) cum.push(cum[k - 1] + Math.hypot(pts[3 * k] - pts[3 * k - 3], pts[3 * k + 1] - pts[3 * k - 2], pts[3 * k + 2] - pts[3 * k - 1]));
  const L = cum[n - 1]; if (L <= 0) return pts;
  const m = Math.min(maxPts, Math.max(2, Math.ceil(L / ds) + 1)), out = new Float32Array(m * 3);
  let j = 0;
  for (let i = 0; i < m; i++) {
    const s = L * i / (m - 1); while (j < n - 2 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    for (let c = 0; c < 3; c++) out[3 * i + c] = pts[3 * j + c] + (pts[3 * j + 3 + c] - pts[3 * j + c]) * t;
  }
  return out;
}

// --- symulacja prowadnicy: start z kształtu „uczesanego" (rest), luźna część opada ---
export function simulate(rest, col, opt) {
  const { seg = 0.7, iters = 70, grav = 1, hold = 0.6, minH = 0.12, pinLen = 1.0 } = opt;
  const p = resample(rest, seg, 80), n = p.length / 3;
  { const q = [0, 0, 0]; for (let k = 1; k < n; k++) { q[0] = p[3 * k]; q[1] = p[3 * k + 1]; q[2] = p[3 * k + 2]; col.push(q, minH); p[3 * k] = q[0]; p[3 * k + 1] = q[1]; p[3 * k + 2] = q[2]; } }
  const r = Float32Array.from(p), prev = Float32Array.from(p);
  const ls = []; for (let k = 1; k < n; k++) ls.push(Math.hypot(p[3 * k] - p[3 * k - 3], p[3 * k + 1] - p[3 * k - 2], p[3 * k + 2] - p[3 * k - 1]));
  let L = 0; const sAt = [0]; for (const l of ls) { L += l; sAt.push(L); }
  const pinN = sAt.filter(s => s <= pinLen).length;
  const g = 0.012 * grav, q = [0, 0, 0];
  for (let it = 0; it < iters; it++) {
    for (let k = pinN; k < n; k++) {
      const vx = (p[3 * k] - prev[3 * k]) * 0.9, vy = (p[3 * k + 1] - prev[3 * k + 1]) * 0.9, vz = (p[3 * k + 2] - prev[3 * k + 2]) * 0.9;
      prev[3 * k] = p[3 * k]; prev[3 * k + 1] = p[3 * k + 1]; prev[3 * k + 2] = p[3 * k + 2];
      p[3 * k] += vx; p[3 * k + 1] += vy - g; p[3 * k + 2] += vz;
      // przyciąganie do kształtu uczesania: mocne przy skórze, słabnie ku końcom
      const s = sAt[k] / L, a = hold * (1 - s) * (1 - s) * 0.25;
      p[3 * k] += (r[3 * k] - p[3 * k]) * a; p[3 * k + 1] += (r[3 * k + 1] - p[3 * k + 1]) * a; p[3 * k + 2] += (r[3 * k + 2] - p[3 * k + 2]) * a;
    }
    // follow-the-leader + kolizje
    for (let k = 1; k < n; k++) {
      if (k >= pinN) {
        const dx = p[3 * k] - p[3 * k - 3], dy = p[3 * k + 1] - p[3 * k - 2], dz = p[3 * k + 2] - p[3 * k - 1], d = Math.hypot(dx, dy, dz) || 1, l = ls[k - 1];
        p[3 * k] = p[3 * k - 3] + dx / d * l; p[3 * k + 1] = p[3 * k - 2] + dy / d * l; p[3 * k + 2] = p[3 * k - 1] + dz / d * l;
        q[0] = p[3 * k]; q[1] = p[3 * k + 1]; q[2] = p[3 * k + 2];
        col.push(q, minH * (0.6 + 0.4 * (1 - sAt[k] / L)));
        p[3 * k] = q[0]; p[3 * k + 1] = q[1]; p[3 * k + 2] = q[2];
      }
    }
  }
  // zabezpieczenie: prowadnica zawinięta (pętla przy uchu/barku) – wróć do kształtu spoczynkowego
  { let t = 0; for (let k = 1; k < n - 1; k++) { const ax = p[3 * k] - p[3 * k - 3], ay = p[3 * k + 1] - p[3 * k - 2], az = p[3 * k + 2] - p[3 * k - 1], bx = p[3 * k + 3] - p[3 * k], by = p[3 * k + 4] - p[3 * k + 1], bz = p[3 * k + 5] - p[3 * k + 2];
      const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz); if (la * lb > 0) t += Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (la * lb)))); }
    if (t > 6) p.set(r); }
  // wygładzenie (kolizje zostawiały zygzaki/pętle) + ponowne kolizje
  for (let it = 0; it < 4; it++) {
    for (let k = Math.max(1, pinN); k < n - 1; k++) for (let j = 0; j < 3; j++) p[3 * k + j] = p[3 * k + j] * 0.5 + (p[3 * k - 3 + j] + p[3 * k + 3 + j]) * 0.25;
    for (let k = Math.max(1, pinN); k < n; k++) { q[0] = p[3 * k]; q[1] = p[3 * k + 1]; q[2] = p[3 * k + 2]; col.push(q, minH * 0.6); p[3 * k] = q[0]; p[3 * k + 1] = q[1]; p[3 * k + 2] = q[2]; }
  }
  return p;
}

// --- skręt: helisa wokół linii pasma ---
export function applyCurl(pts, H, rnd, center, grnd = rnd) {
  const c = H.curl; if (c <= 0.02) return pts;
  // typ: 0.33 fale (2A-2C), 0.66 loki (3A-3C), 1 sprężynki (4A-4C)
  // faza, skok i kierunek wspólne dla kosmyka (grnd = losowe prowadnicy) – sąsiednie włosy falują razem
  const g1 = grnd(), g2 = grnd(), g3 = grnd(), g4 = grnd();
  const tight = c > 0.75 ? 1 : 0;   // przy sprężynkach (4A-4C) każdy włos bardziej po swojemu
  const pitch = (c < 0.4 ? 4.5 - c * 6 : c < 0.75 ? 2.6 - (c - 0.4) * 4.5 : 1.0 - (c - 0.75) * 2.4) * H.curlSize * (0.85 + 0.3 * (tight ? rnd() : g1)) * (0.96 + 0.08 * rnd());
  const rad = (c < 0.4 ? 0.15 + c * 0.6 : c < 0.75 ? 0.55 - (c - 0.4) * 0.5 : 0.38 - (c - 0.75) * 0.6) * H.curlSize * (0.8 + 0.4 * g2) * (0.9 + 0.2 * rnd());
  const p = resample(pts, Math.min(0.5, pitch / 7), 150), n = p.length / 3, out = new Float32Array(p.length);
  const ph0 = (tight ? rnd() : g3) * 6.283 + (rnd() - 0.5) * 0.6; let s = 0;
  const fp = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3, rnd() * 6.3];
  const dir2 = g4 < 0.5 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
    const T = nrm([p[3 * b] - p[3 * a], p[3 * b + 1] - p[3 * a + 1], p[3 * b + 2] - p[3 * a + 2]]);
    const out0 = nrm(sub([p[3 * k], p[3 * k + 1], p[3 * k + 2]], center));
    let N = nrm(cross(T, out0)); if (!isFinite(N[0])) N = [1, 0, 0];
    const B = cross(T, N);
    if (k) s += Math.hypot(p[3 * k] - p[3 * k - 3], p[3 * k + 1] - p[3 * k - 2], p[3 * k + 2] - p[3 * k - 1]);
    const A = rad * sm(0, 1.2, s), w = ph0 + dir2 * s / pitch * 6.283;
    // frizz: gładki szum (kilka sinusów o losowych fazach), mocniejszy przy ciaśniejszym skręcie
    const fz = H.frizz * (0.04 + 0.16 * c) * sm(0, 3, s);
    const f1 = Math.sin(s * 2.3 + fp[0]) + 0.5 * Math.sin(s * 5.1 + fp[1]), f2 = Math.sin(s * 2.9 + fp[2]) + 0.5 * Math.sin(s * 6.3 + fp[3]);
    for (let j = 0; j < 3; j++) out[3 * k + j] = p[3 * k + j] + (N[j] * Math.cos(w) + B[j] * Math.sin(w)) * A + (N[j] * f1 + B[j] * f2) * fz;
  }
  return out;
}

// --- dziecko z prowadnicy: przesunięcie korzenia, zlepianie, liny (skręcone) ---
export function childFrom(gp, rootOff, H, rnd, rope, center = null, glayer = null) {
  const n = gp.length / 3, out = new Float32Array(gp.length);
  const ol = len(rootOff);
  let s = 0;
  // lina: stały mały promień, obrót wokół osi wzdłuż długości
  const rr = rope ? rope.r * Math.sqrt(rnd()) : 0, a0 = rnd() * 6.283, ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3], layer = glayer != null ? Math.min(1, Math.max(0, glayer + (rnd() - 0.5) * 0.25)) : Math.pow(rnd(), 0.8);   // warstwa wspólna dla kosmyka (całe kosmyki unoszą się razem, bez mgiełki)
  for (let k = 0; k < n; k++) {
    if (k) s += Math.hypot(gp[3 * k] - gp[3 * k - 3], gp[3 * k + 1] - gp[3 * k - 2], gp[3 * k + 2] - gp[3 * k - 1]);
    const t = k / (n - 1);
    if (rope) {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
      const T = nrm([gp[3 * b] - gp[3 * a], gp[3 * b + 1] - gp[3 * a + 1], gp[3 * b + 2] - gp[3 * a + 2]]);
      let N = nrm(cross(T, [0.3, 1, 0.2])); const B = cross(T, N);
      const w = a0 + s * rope.twist, conv = sm(0, 0.9, s);
      const fuzz = rope.fuzz * (rnd() - 0.5);
      for (let j = 0; j < 3; j++) out[3 * k + j] = gp[3 * k + j] + rootOff[j] * (1 - conv) + (N[j] * Math.cos(w) + B[j] * Math.sin(w)) * (rr + fuzz * 0.3) * conv;
    } else {
      const c = H.clump * sm(0.05, 1, t) * 0.9;
      const keep = 1 - c;
      const nz = 0.05 * H.texture * t * (1 + ol);
      // objętość: warstwy – każdy włos odsunięty od głowy o własną wysokość (rośnie od nasady), włosy nie leżą w jednej skorupie
      let rx = 0, ry = 0, rz = 0;
      if (center && H.volume > 0) { const dx = gp[3 * k] - center[0], dy = gp[3 * k + 1] - center[1], dz = gp[3 * k + 2] - center[2], dl = Math.hypot(dx, dy, dz) || 1;
        const lift = layer * H.volume * 0.9 * sm(0.2, 3.5, s) * (1 - 0.5 * sm(8, 20, s)); rx = dx / dl * lift; ry = dy / dl * lift; rz = dz / dl * lift; }
      out[3 * k] = gp[3 * k] + rootOff[0] * keep + Math.sin(s * 1.3 + ph[0]) * nz + rx;
      out[3 * k + 1] = gp[3 * k + 1] + rootOff[1] * keep + Math.sin(s * 1.7 + ph[1]) * nz + ry;
      out[3 * k + 2] = gp[3 * k + 2] + rootOff[2] * keep + Math.sin(s * 2.1 + ph[2]) * nz + rz;
    }
  }
  return out;
}

// --- afro: pasma od skóry na zewnątrz, do obwiedni ---
export function afroPath(root, hf, H, rnd, Lz = H.top, flatY = Infinity) {
  const [th, ph] = hf.angles(...root);
  const n = hf.normal(th, ph), L = Lz;
  // kierunek: normalna + lekko w górę i od twarzy
  let d = nrm([n[0] + (rnd() - 0.5) * 0.5, n[1] + 0.25 + (rnd() - 0.5) * 0.5, n[2] - 0.15 + (rnd() - 0.5) * 0.5]);
  const steps = Math.max(3, Math.round(L / 0.6)), out = new Float32Array((steps + 1) * 3), p = [...root];
  const shell = hf.radius(th, ph) + L * 0.55 * H.volume * (0.85 + 0.3 * rnd());
  for (let k = 0; k <= steps; k++) {
    out.set(p, 3 * k);
    p[0] += d[0] * L / steps; p[1] += d[1] * L / steps; p[2] += d[2] * L / steps;
    const [t2, p2, r2] = hf.angles(...p); const sh = hf.radius(t2, p2) + (shell - hf.radius(th, ph));
    if (r2 > sh) { const c = hf.c, kk = sh / r2; for (let j = 0; j < 3; j++) p[j] = c[j] + (p[j] - c[j]) * kk; d = nrm([d[0] + (rnd() - 0.5), d[1] + (rnd() - 0.5), d[2] + (rnd() - 0.5)]); }
    if (p[1] > flatY) { p[1] = flatY - rnd() * 0.15; d = nrm([d[0] * 1.5, -0.2, d[2] * 1.5]); }   // high-top: płaski wierzch
  }
  return out;
}

// --- kok: włosy do punktu z tyłu głowy, potem owinięte wokół kuli ---
// kok: marsz po powierzchni prosto do punktu koka, potem spirala wokół kuli
export function bunPath2(root, hf, bun, L, rnd, col) {
  const out = [root.slice()]; let p = root.slice(), s = 0;
  if (hf.angles(...root)[1] < -40 && col) { // kark: cięciwa do koka wypychana z głowy i szyi
    const d = sub(bun.c, root), l = len(d), m = Math.ceil(l / 0.5), q = [0, 0, 0];
    for (let i = 1; i <= m; i++) { const t = i / m * (1 - bun.r * 1.3 / l); q[0] = root[0] + d[0] * t; q[1] = root[1] + d[1] * t; q[2] = root[2] + d[2] * t; col.push(q, 0.15); col.push(q, 0.15); out.push(q.slice()); s += 0.5; }
    const rest = new Float32Array(out.length * 3); out.forEach((v, i) => rest.set(v, 3 * i));
    return bunPath(rest, bun, rnd, Math.max(4, L - s));
  }
  for (let i = 0; i < 80 && len(sub(p, bun.c)) > bun.r * 1.5 && s < L; i++) {
    const [th, ph] = hf.angles(...p), n = hf.normal(th, ph); let d = sub(bun.c, p); const dn = dot(d, n); d = nrm([d[0] - dn * n[0], d[1] - dn * n[1], d[2] - dn * n[2]]);
    const q = [p[0] + d[0] * 0.5, p[1] + d[1] * 0.5, p[2] + d[2] * 0.5]; const [t2, p2] = hf.angles(...q);
    p = hf.surf(t2, p2, 0.06 + 0.25 * Math.min(1, s / 6)); out.push(p); s += 0.5;
  }
  const rest = new Float32Array(out.length * 3); out.forEach((q, i) => rest.set(q, 3 * i));
  return bunPath(rest, bun, rnd, Math.max(4, L - s));
}

export function bunPath(rest, bun, rnd, leftLen) {
  const n = rest.length / 3; const out = [];
  let reached = -1;
  for (let k = 0; k < n; k++) { const q = [rest[3 * k], rest[3 * k + 1], rest[3 * k + 2]]; out.push(q); if (len(sub(q, bun.c)) < bun.r * 1.6) { reached = k; break; } }
  if (reached < 0) { // nie doszło – dociągnij prosto do koka
    const last = out[out.length - 1], d = sub(bun.c, last), l = len(d), m = Math.ceil(l / 0.5);
    for (let i = 1; i <= m; i++) out.push([0, 1, 2].map(j => last[j] + d[j] * i / m * (1 - bun.r * 1.2 / l)));
    reached = n - 1;
  }
  // reszta długości owinięta spiralnie wokół koka
  let left = 3; for (let k = reached + 1; k < n; k++) left += Math.hypot(rest[3 * k] - rest[3 * k - 3], rest[3 * k + 1] - rest[3 * k - 2], rest[3 * k + 2] - rest[3 * k - 1]);
  if (leftLen) left = Math.min(leftLen, 24);
  const ax = nrm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), u = nrm(cross(ax, [0, 1, 0.1])), v = cross(ax, u);
  const turns = left / (6.283 * bun.r), m = Math.max(4, Math.round(left / 0.5));
  for (let i = 1; i <= m; i++) {
    const t = i / m, a = t * turns * 6.283, r = bun.r * (0.75 + 0.25 * Math.sin(t * 3.1)) * (0.9 + 0.2 * rnd());
    const z = (t - 0.5) * bun.r * 0.8;
    out.push([0, 1, 2].map(j => bun.c[j] + (u[j] * Math.cos(a) + v[j] * Math.sin(a)) * r + ax[j] * z));
  }
  const f = new Float32Array(out.length * 3); out.forEach((q, i) => f.set(q, 3 * i)); return f;
}

// --- cornrows: rzędy jak równoleżniki wokół osi lewo-prawo; pasmo idzie do najbliższego rzędu, potem wzdłuż ---
export function cornrowPath(root, hf, H, ref, rnd) {
  const c = hf.c, rel = sub(root, c);
  // współrzędne: szerokość geograficzna wokół osi x (lat) i długość wzdłuż rzędu (lon: 0 = przód, rośnie do tyłu)
  const lat = Math.asin(Math.max(-1, Math.min(1, rel[0] / (len(rel) || 1))));
  let lon = Math.atan2(rel[1], rel[2]); if (lon < -Math.PI / 2) lon += 2 * Math.PI;
  const rows = Math.max(1, Math.round(H.rows)), span = 0.95, step = 2 * span / rows;
  const ri = Math.max(0, Math.min(rows - 1, Math.round((lat + span) / step - 0.5))), lat0 = -span + (ri + 0.5) * step;
  const toW = (la, lo, h) => { const cl = Math.cos(la), d = [Math.sin(la), cl * Math.sin(lo), cl * Math.cos(lo)]; const [th, ph] = hf.angles(c[0] + d[0] * 10, c[1] + d[1] * 10, c[2] + d[2] * 10); return hf.surf(th, ph, h); };
  const out = [root];
  // do rzędu (krótko, w bok)
  for (let i = 1; i <= 3; i++) out.push(toW(lat + (lat0 - lat) * i / 3, lon, 0.15 + 0.1 * i / 3));
  // wzdłuż rzędu do karku (lon rośnie do tyłu i w dół), z warkoczowym przesunięciem
  const lonEnd = Math.PI * 1.32, w = step * 0.32;
  let k = 0;
  for (let lo = lon + 0.06; lo < lonEnd; lo += 0.05, k++) {
    const braid = Math.sin(k * 0.9 + rnd() * 0.3) * w * 0.6 * (rnd() < 0.5 ? 1 : -1);
    out.push(toW(lat0 + braid, lo, 0.3 + 0.12 * Math.abs(Math.cos(k * 0.9))));
  }
  // luźna końcówka warkocza
  const last = out[out.length - 1];
  for (let i = 1; i <= Math.round(H.back / 0.8); i++) out.push([last[0] * (1 - 0.03 * i), last[1] - 0.8 * i, last[2] - 0.2 * i]);
  const f = new Float32Array(out.length * 3); out.forEach((q, i) => f.set(q, 3 * i)); return f;
}
