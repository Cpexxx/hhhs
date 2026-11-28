// Pola wag (0..1 na wierzchołkach skóry) do budowy kontrolek. Wszystko na siatce neutralnej.
import { geodesic, smoothstep } from '../mesh/topology.js';

// profil C2: 1 do „inner", potem (1-t²)³ do zera przy d = 1 (bez schodka na brzegu pola)
export const bell = (d, inner = 0) => { if (d <= inner) return 1; const t = (d - inner) / (1 - inner); return t >= 1 ? 0 : (1 - t * t) ** 3; };

export class Fields {
  constructor(ict, adjSkin) {
    this.ict = ict; this.adj = adjSkin;
    this.S = ict.parts.headNeck[1] + 1;           // liczba wierzchołków skóry (0..S-1)
    const P = this.P = ict.base;
    // gładka miara „strony": s = clamp(x/0.4) (lustrzane kontrolki bez rozdarcia na środku)
    // podział góra/dół ust (geodezyjnie: usta są przerwą w siatce skóry)
    const up = [50, 51, 52, 49, 53].map(k => ict.lm68[k]), lo = [56, 57, 58, 55, 59].map(k => ict.lm68[k]);
    const Du = geodesic(adjSkin, P, up, 30), Dl = geodesic(adjSkin, P, lo, 30);
    this.lower = new Float32Array(this.S); this.upper = new Float32Array(this.S);
    for (let i = 0; i < this.S; i++) {
      const t = smoothstep(-0.6, 0.6, (Du[i] - Dl[i]));
      this.lower[i] = t; this.upper[i] = 1 - t;
    }
    // korzeń ucha: nieuszne wierzchołki sąsiadujące z uchem (do sztywnego przenoszenia ucha)
    const root = { L: [], R: [] };
    for (let v = 0; v < this.S; v++) if (ict.isEar[v]) {
      for (let e = adjSkin.start[v]; e < adjSkin.start[v + 1]; e++) {
        const u = adjSkin.nb[e]; if (!ict.isEar[u]) (P[3 * u] > 0 ? root.L : root.R).push(u);
      }
    }
    this.earRoot = { L: [...new Set(root.L)], R: [...new Set(root.R)] };
  }

  x(i) { return this.P[3 * i]; } y(i) { return this.P[3 * i + 1]; } z(i) { return this.P[3 * i + 2]; }
  side(i) { return Math.max(-1, Math.min(1, this.P[3 * i] / 0.4)); }

  // najbliższy wierzchołek skóry do punktu (opcjonalnie tylko ucho / bez ucha)
  snap(c, ear = false) {
    const P = this.P; let b = -1, bd = Infinity;
    for (let i = 0; i < this.S; i++) {
      if (!!this.ict.isEar[i] !== ear) continue;
      const d = (P[3 * i] - c[0]) ** 2 + (P[3 * i + 1] - c[1]) ** 2 + (P[3 * i + 2] - c[2]) ** 2;
      if (d < bd) { bd = d; b = i; }
    }
    return [P[3 * b], P[3 * b + 1], P[3 * b + 2]];
  }

  // elipsoida: 1 wewnątrz (r_norm < inner), łagodnie do 0 przy r_norm = 1. sym: także lustro x.
  // Środek przyciągany do skóry (snap), żeby pole zawsze trafiało w powierzchnię.
  ell(c, r, { inner = 0, sym = false, snap = true, ear = false } = {}) {
    const cc = snap ? this.snap(c, ear) : c;
    const W = new Float32Array(this.S), P = this.P;
    const one = (cx) => {
      for (let i = 0; i < this.S; i++) {
        const dx = (P[3 * i] - cx) / r[0], dy = (P[3 * i + 1] - cc[1]) / r[1], dz = (P[3 * i + 2] - cc[2]) / r[2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 1) W[i] = Math.max(W[i], bell(d, inner));
      }
    };
    one(cc[0]); if (sym) one(-cc[0]);
    return W;
  }

  geo(seeds, r1, r0 = 0) {
    const D = geodesic(this.adj, this.P, seeds, r1 * 1.05), W = new Float32Array(this.S);
    for (let i = 0; i < this.S; i++) W[i] = D[i] < r1 ? smoothstep(r1, r0, D[i]) : 0;
    return W;
  }

  map(fn) { const W = new Float32Array(this.S); for (let i = 0; i < this.S; i++) W[i] = fn(i); return W; }
  mul(...Ws) { return this.map(i => Ws.reduce((a, W) => a * (typeof W === 'function' ? W(i) : W[i]), 1)); }
  max(...Ws) { return this.map(i => Math.max(...Ws.map(W => W[i]))); }
  ear() { return this.map(i => this.ict.isEar[i]); }
  noEar(W) { return this.map(i => this.ict.isEar[i] ? 0 : W[i]); }
  ys(a, b) { return this.map(i => smoothstep(a, b, this.y(i))); }
  zs(a, b) { return this.map(i => smoothstep(a, b, this.z(i))); }
  xs(a, b) { return this.map(i => smoothstep(a, b, Math.abs(this.x(i)))); }
}
