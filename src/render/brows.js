// Brwi z pojedynczych włosków (wstążki na powierzchni skóry). Generowane na siatce neutralnej, każdy punkt
// włoska przypięty do 3 najbliższych wierzchołków skóry (przesunięcie styczne + wysokość wzdłuż normalnej),
// więc brwi idą za każdą deformacją twarzy (PCA, kontrolki, wiek).
import * as THREE from 'three';
import { vertexNormals } from '../mesh/topology.js';

export const BROW_COLORS = {
  'Czarne': [0.012, 0.010, 0.009], 'Ciemnobrązowe': [0.022, 0.013, 0.008], 'Brązowe': [0.085, 0.05, 0.028],
  'Jasnobrązowe': [0.19, 0.115, 0.06], 'Blond': [0.42, 0.29, 0.15], 'Rude': [0.36, 0.11, 0.04], 'Siwe': [0.42, 0.41, 0.4],
};

export const BROW_DEFAULT = { density: 1, thickness: 1, arch: 0, length: 1, tail: 1, gap: 0, messy: 0.3, hairLen: 1, color: 'Ciemnobrązowe' };

const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Brows {
  constructor(model) {
    this.model = model; const ict = model.ict, P = ict.base;
    // wierzchołki skóry w okolicy brwi (obie strony) – kandydaci do rzutowania i wiązania
    this.region = [];
    for (let i = 0; i <= ict.parts.face[1]; i++) {
      const x = Math.abs(P[3 * i]), y = P[3 * i + 1], z = P[3 * i + 2];
      if (y > 3.6 && y < 8.5 && z > 5 && x < 7.5 && !ict.isEar[i]) this.region.push(i);
    }
    this.mat = new THREE.MeshPhysicalMaterial({ color: 0x222222, roughness: 0.6, specularIntensity: 0.25, side: THREE.DoubleSide, envMapIntensity: 0.35 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.params = { ...BROW_DEFAULT };
  }

  nearest(p, K = 3) {
    const P = this.model.ict.base, best = [];
    for (const i of this.region) {
      const d = (P[3 * i] - p[0]) ** 2 + (P[3 * i + 1] - p[1]) ** 2 + (P[3 * i + 2] - p[2]) ** 2;
      if (best.length < K || d < best[best.length - 1][1]) { best.push([i, d]); best.sort((a, b) => a[1] - b[1]); if (best.length > K) best.pop(); }
    }
    return best;
  }

  // normalna neutralna w wierzchołku
  n0(i) { const N = this.Nn; return [N[3 * i], N[3 * i + 1], N[3 * i + 2]]; }

  // rzut punktu na powierzchnię (płaszczyzna styczna najbliższego wierzchołka)
  project(p) {
    const P = this.model.ict.base, [[i]] = this.nearest(p, 1), n = this.n0(i);
    const d = (p[0] - P[3 * i]) * n[0] + (p[1] - P[3 * i + 1]) * n[1] + (p[2] - P[3 * i + 2]) * n[2];
    return { p: [p[0] - d * n[0], p[1] - d * n[1], p[2] - d * n[2]], n };
  }

  generate(params = this.params) {
    this.params = { ...params };
    const ict = this.model.ict, P = ict.base, lm = ict.lm68, pr = this.params;
    if (!this.Nn) this.Nn = vertexNormals(ict.N, P, ict.quads, ict.tris); // normalne neutralnej siatki
    const pos = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
    // linia środkowa lewej brwi z landmarków 22..26 (górny obrys) – przesunięta lekko w dół
    const ctrl = [22, 23, 24, 25, 26].map(k => pos(lm[k]));
    const cr = (a, b, c, d, t) => a.map((_, j) => 0.5 * (2 * b[j] + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t * t * t));
    const ext = (a, b) => a.map((v, j) => 2 * v - b[j]);
    const pts = [ext(ctrl[0], ctrl[1]), ...ctrl, ext(ctrl[4], ctrl[3])];
    const center = u => { // u 0..1 wzdłuż brwi (z ekstrapolacją > 1)
      const s = Math.max(0, Math.min(3.999, u * 4)); const k = Math.floor(s), t = s - k;
      const c = cr(pts[k], pts[k + 1], pts[k + 2], pts[k + 3], t);
      if (u < 0) { const d = ctrl[0].map((v, j) => v - ctrl[1][j]); return ctrl[0].map((v, j) => v + d[j] * (-u) * 4); }
      if (u > 1) { const e = ctrl[4], d = ctrl[4].map((v, j) => v - ctrl[3][j]); return e.map((v, j) => v + d[j] * (u - 1) * 4); }
      return c;
    };
    const R = rng(4242);
    const L = 0.92 * pr.length, u0 = 0.0 + pr.gap * 0.08;
    const thickAt = u => { // wysokość brwi (cm): głowa szeroka, ogon zwężony
      const head = 0.95, body = 0.75, tail = 0.28 * pr.tail;
      const t = (u - u0) / (L - u0);
      const h = t < 0.15 ? head - (head - body) * (t / 0.15) * 0.3 : t < 0.65 ? body * (1 - (t - 0.15) * 0.25) : body * 0.875 + (tail - body * 0.875) * smooth(0.65, 1, t);
      return h * pr.thickness;
    };
    const archAt = u => pr.arch * 0.35 * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - u0) / (L - u0))) ** 0.75);
    const count = Math.round(650 * pr.density * pr.thickness * pr.length);
    const hairs = [];
    for (let h = 0; h < count; h++) {
      // gęściej w głowie i środku
      let u = u0 + (L - u0) * Math.pow(R(), 0.92);
      const t = (u - u0) / (L - u0);
      const v = (R() * 2 - 1) * (t > 0.8 ? 0.8 : 1);          // -1 dół, +1 góra
      const th = thickAt(u);
      const c = center(u);
      const root0 = [c[0], c[1] - th * 0.42 + v * th * 0.5 + archAt(u), c[2]];
      const { p: root, n } = this.project(root0);
      // kierunek: głowa w górę, dalej na bok; górne włoski lekko w dół, dolne w górę (jodełka)
      const tan = (() => { const a = center(u - 0.02), b = center(u + 0.02); const d = b.map((x, j) => x - a[j]); const l = Math.hypot(...d); return d.map(x => x / l); })();
      const up = [0, 1, 0];
      const k = smooth(0.0, 0.28, t);
      let ang = (1 - k) * 1.25 + k * (0.32 - v * 0.42) - smooth(0.7, 1, t) * 0.25 + (R() - 0.5) * (0.25 + pr.messy * 0.9);
      let dir = tan.map((x, j) => x * Math.cos(ang) + up[j] * Math.sin(ang));
      const len = (t < 0.18 ? 0.55 : 0.8) * pr.hairLen * (0.75 + R() * 0.45);
      const seg = 5, step = len / seg, pts2 = [];
      let p = root, nn = n;
      const lift0 = 0.035 + R() * 0.03 + pr.messy * 0.04;
      for (let s = 0; s <= seg; s++) {
        const f = s / seg;
        const height = 0.02 + lift0 * Math.sin(Math.PI * Math.min(1, f * 1.3)) * (1 - f * 0.4);
        pts2.push([p[0] + nn[0] * height, p[1] + nn[1] * height, p[2] + nn[2] * height]);
        // krok w płaszczyźnie stycznej, lekkie zakrzywienie
        const dn = dir[0] * nn[0] + dir[1] * nn[1] + dir[2] * nn[2];
        dir = dir.map((x, j) => x - dn * nn[j]); const l = Math.hypot(...dir); dir = dir.map(x => x / l);
        const q = p.map((x, j) => x + dir[j] * step);
        const pj = this.project(q); p = pj.p; nn = pj.n;
        ang = -0.06; dir = dir.map((x, j) => x * Math.cos(ang) - up[j] * Math.sin(ang) * 0.15);
      }
      hairs.push(pts2);
    }
    // lustro na prawą brew
    const all = [...hairs, ...hairs.map(hp => hp.map(q => [-q[0], q[1], q[2]]))];
    this.build(all);
  }

  build(hairs) {
    this.rootsN = hairs.map(h => h[0]);
    const nPts = hairs.reduce((a, h) => a + h.length, 0);
    const bind = new Int32Array(nPts * 3), bw = new Float32Array(nPts * 3), off = new Float32Array(nPts * 9), hgt = new Float32Array(nPts);
    const P = this.model.ict.base;
    let q = 0;
    for (const h of hairs) for (const p of h) {
      const nb = this.nearest(p, 3); let ws = 0;
      const w = nb.map(([, d]) => { const x = 1 / (Math.sqrt(d) + 0.02); ws += x; return x; });
      // wysokość nad skórą wzdłuż średniej normalnej
      let n = [0, 0, 0]; nb.forEach(([i], k) => { const ni = this.n0(i); n = n.map((x, j) => x + ni[j] * w[k] / ws); });
      const nl = Math.hypot(...n); n = n.map(x => x / nl);
      let base = [0, 0, 0]; nb.forEach(([i], k) => { base = base.map((x, j) => x + P[3 * i + j] * w[k] / ws); });
      const height = (p[0] - base[0]) * n[0] + (p[1] - base[1]) * n[1] + (p[2] - base[2]) * n[2];
      hgt[q] = height;
      nb.forEach(([i], k) => {
        bind[3 * q + k] = i; bw[3 * q + k] = w[k] / ws;
        for (let j = 0; j < 3; j++) off[9 * q + 3 * k + j] = p[j] - height * n[j] - P[3 * i + j];
      });
      q++;
    }
    // geometria: wstążka 2 wierzchołki na punkt
    const g = new THREE.BufferGeometry();
    const vpos = new Float32Array(nPts * 2 * 3), idx = [];
    let v = 0; this.starts = [];
    for (const h of hairs) {
      this.starts.push([v, h.length]);
      for (let s = 0; s < h.length - 1; s++) { const a = 2 * (v + s); idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      v += h.length;
    }
    g.setAttribute('position', new THREE.BufferAttribute(vpos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
    Object.assign(this, { bind, bw, off, hgt, nPts, cur: new Float32Array(nPts * 3) });
    this.setColor(this.params.color);
    if (!this.model.update()) this.update();
  }

  setColor(name) {
    const c = BROW_COLORS[name] || BROW_COLORS['Ciemnobrązowe']; this.params.color = name;
    this.mat.color.setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace);
  }

  // przelicz położenie włosków z aktualnej skóry
  update() {
    if (!this.nPts) return;
    const Pc = this.model.P, Nc = this.model.Nrm, { bind, bw, off, hgt, cur } = this;
    for (let q = 0; q < this.nPts; q++) {
      let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < 3; k++) {
        const i = bind[3 * q + k], w = bw[3 * q + k];
        x += (Pc[3 * i] + off[9 * q + 3 * k]) * w; y += (Pc[3 * i + 1] + off[9 * q + 3 * k + 1]) * w; z += (Pc[3 * i + 2] + off[9 * q + 3 * k + 2]) * w;
        nx += Nc[3 * i] * w; ny += Nc[3 * i + 1] * w; nz += Nc[3 * i + 2] * w;
      }
      const nl = Math.hypot(nx, ny, nz) || 1, h = hgt[q];
      cur[3 * q] = x + nx / nl * h; cur[3 * q + 1] = y + ny / nl * h; cur[3 * q + 2] = z + nz / nl * h;
    }
    // wstążki: szerokość w płaszczyźnie skóry (prostopadle do włoska), zwężenie do końca
    const pa = this.mesh.geometry.attributes.position.array;
    for (const [s0, n] of this.starts) {
      for (let s = 0; s < n; s++) {
        const q = s0 + s, a = Math.max(s0, q - 1), b = Math.min(s0 + n - 1, q + 1);
        const dx = cur[3 * b] - cur[3 * a], dy = cur[3 * b + 1] - cur[3 * a + 1], dz = cur[3 * b + 2] - cur[3 * a + 2];
        // normalna skóry w punkcie ~ normalna wiązania
        const i0 = bind[3 * q]; const nx = Nc[3 * i0], ny = Nc[3 * i0 + 1], nz = Nc[3 * i0 + 2];
        let bx = dy * nz - dz * ny, by = dz * nx - dx * nz, bz = dx * ny - dy * nx; const bl = Math.hypot(bx, by, bz) || 1;
        const w = 0.0095 * (1 - 0.75 * s / (n - 1)); bx *= w / bl; by *= w / bl; bz *= w / bl;
        pa[6 * q] = cur[3 * q] - bx; pa[6 * q + 1] = cur[3 * q + 1] - by; pa[6 * q + 2] = cur[3 * q + 2] - bz;
        pa[6 * q + 3] = cur[3 * q] + bx; pa[6 * q + 4] = cur[3 * q + 1] + by; pa[6 * q + 5] = cur[3 * q + 2] + bz;
      }
    }
    const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  }

  // punkty korzeni (do przyciemnienia skóry pod brwią)
  roots() { const r = []; for (const [s0] of this.starts) r.push([this.cur[3 * s0], this.cur[3 * s0 + 1], this.cur[3 * s0 + 2]]); return r; }
}
