// Kolor skóry: odcień bazowy (preset) × mnożnik regionalny per wierzchołek (atrybut color).
// Etap przejściowy przed shaderem skóry z etapu 3 – ale regiony (usta, oczy, rumień) zostaną.
import * as THREE from 'three';
import { geodesic } from '../mesh/topology.js';
import { bell } from '../head/fields.js';
import { toneColor, TONE_PRESETS } from './skin.js';

export const SKIN_TONES = Object.fromEntries(Object.entries(TONE_PRESETS).map(([n, [m, u]]) => [n, '#' + toneColor(m, u).getHexString()]));
export const SKIN_DEFAULT = { tone: 'Jasna', melanin: 0.14, undertone: 0, redness: 1, lips: 1, eyes: 1, mottle: 1,
  pores: 1, wrinkles: 1, sss: 1, freckles: 0, moles: 0, capil: 1, even: 1, moleSeed: 7 };

export class SkinColor {
  constructor(model, rig, mats) {
    Object.assign(this, { model, rig, mats });
    const ict = model.ict, P = ict.base, S = ict.parts.headNeck[1] + 1, F = rig.fields;
    this.S = S; this.params = { ...SKIN_DEFAULT };
    const E = rig.eyes.L, C = E.c;
    // --- czerwień warg: geodezja od szpary ust (wierzchołki twarzy sąsiadujące z jamą ust) ---
    // wewnętrzny brzeg warg = wierzchołki twarzy sąsiadujące z jamą ust
    const adjAll = model.adjAll, ms = ict.parts.mouthSocket, seeds = new Set();
    for (let i = 0; i <= ict.parts.face[1]; i++) {
      for (let e = adjAll.start[i]; e < adjAll.start[i + 1]; e++) { const u = adjAll.nb[e]; if (u >= ms[0] && u <= ms[1]) { seeds.add(i); break; } }
    }
    const D = geodesic(model.adjSkin, P, [...seeds], 3);
    this.lipSeeds = seeds.size;
    const lm = ict.lm68, absx = i => Math.abs(P[3 * i]);
    // wysokość czerwieni (geodezyjnie) w funkcji |x| z konturu warg
    const prof = ids => ids.map(k => [absx(lm[k]), D[lm[k]]]).sort((a, b) => a[0] - b[0]);
    const upP = prof([51, 52, 53, 54]), loP = prof([57, 56, 55, 54]);
    
    const interp = (pr, x) => { if (x <= pr[0][0]) return pr[0][1]; for (let k = 1; k < pr.length; k++) if (x <= pr[k][0]) { const t = (x - pr[k - 1][0]) / Math.max(1e-4, pr[k][0] - pr[k - 1][0]); return pr[k - 1][1] * (1 - t) + pr[k][1] * t; } return 0; };
    const lipW = new Float32Array(S), lipIn = new Float32Array(S), roll = new Float32Array(S);
    const xc = absx(lm[54]) + 0.15;
    for (let i = 0; i < S; i++) {
      if (D[i] > 2.5) continue;
      const x = Math.abs(P[3 * i]); if (x > xc + 0.3) continue;
      const H = (F.upper[i] > 0.5 ? interp(upP, x) : interp(loP, x)) * (x > xc - 0.35 ? Math.max(0, (xc - x) / 0.35) : 1) + 0.02;
      lipW[i] = 1 - smooth(H - 0.035, H + 0.035, D[i]);
      lipIn[i] = 1 - smooth(0, H * 0.7, D[i]);                     // ciemniej przy szparze (wilgotna część)
      roll[i] = Math.exp(-(((D[i] - H - 0.06) / 0.05) ** 2)) * (x < xc - 0.2 ? 1 : 0); // jasny brzeg czerwieni
    }
    // wygładzenie granic (rozdzielczość siatki dawała schodki)
    const lap = (W, it) => { const A = model.adjSkin, T = new Float32Array(S); for (let k = 0; k < it; k++) { T.set(W); for (let i = 0; i < S; i++) { const a = A.start[i], b = A.start[i + 1]; if (b === a) continue; let m = 0; for (let e = a; e < b; e++) m += T[A.nb[e]]; W[i] = 0.5 * T[i] + 0.5 * m / (b - a); } } };
    lap(lipW, 3); lap(lipIn, 2); lap(roll, 1);
    const ellS = (c, r, o) => F.ell(c, r, { sym: true, ...o });
    this.fields = {
      lip: lipW, lipIn, roll,
      under: F.max(ellS([C[0] - 0.15, C[1] - 1.0, C[2] + 0.75], [1.5, 0.55, 0.9]), ellS([C[0] - 0.8, C[1] - 0.95, C[2] + 0.8], [0.8, 0.5, 0.6])),
      lid: ellS([C[0], C[1] + 0.45, C[2] + 1.1], [1.45, 0.45, 0.9]),
      canthus: ellS([ict.base[3 * lm[42]] - 0.15, ict.base[3 * lm[42] + 1], ict.base[3 * lm[42] + 2]], [0.35, 0.3, 0.35]),
      cheek: ellS([4.0, 1.2, 8.8], [1.9, 1.6, 2.0]),
      nose: F.max(F.ell([0, 0.1, 12.6], [1.2, 1.1, 1.2]), ellS([1.55, -0.55, 10.5], [0.75, 0.7, 0.8])),
      ear: F.max(F.ear(), F.ear()),
      chin: F.ell([0, -6.4, 10.8], [1.6, 1.0, 1.2]),
      brow: new Float32Array(S),
      nostril: new Float32Array(S),
    };
    // wnętrze nozdrzy: pod skrzydełkami, normalna skierowana w dół/do środka
    { const Nn = model.Nrm, nf = this.fields.nostril;
      for (let i = 0; i <= ict.parts.face[1]; i++) {
        const x = Math.abs(P[3 * i]), y = P[3 * i + 1], z = P[3 * i + 2];
        if (x > 1.7 || y > 0.2 || y < -1.4 || z < 9.6 || z > 12.2) continue;
        const ny = Nn[3 * i + 1], nx = Nn[3 * i] * Math.sign(P[3 * i] || 1);
        const inward = Math.max(-ny, -nx * 0.8, 0);
        nf[i] = Math.min(1, Math.max(0, (inward - 0.35) / 0.4)) * (y < -0.2 ? 1 : 0.6);
      }
      lap(nf, 1);
    }
    // plamkowanie: szum o niskiej częstotliwości w 3D (stały)
    this.noise = new Float32Array(S);
    for (let i = 0; i < S; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
      this.noise[i] = 0.5 * Math.sin(x * 2.1 + y * 1.3) * Math.sin(y * 1.7 - z * 2.3) + 0.3 * Math.sin(x * 5.3 - z * 4.1 + y * 0.7) * Math.sin(y * 6.1 + x * 2.9) + 0.2 * Math.sin(z * 11 + x * 7) * Math.sin(y * 9.5);
    }
    this.attr = new THREE.BufferAttribute(new Float32Array(ict.R * 3).fill(1), 3);
    model.geometry.setAttribute('color', this.attr);
    mats.skin.vertexColors = true; mats.skin.needsUpdate = true;
  }

  // przyciemnienie skóry pod brwiami (gęstość korzeni)
  setBrowRoots(roots) {
    const P = this.model.ict.base, W = this.fields.brow; W.fill(0);
    for (let i = 0; i < this.S; i++) {
      const y = P[3 * i + 1]; if (y < 4 || y > 8.5) continue;
      const x = P[3 * i], z = P[3 * i + 2]; let s = 0;
      for (const r of roots) { const d2 = (r[0] - x) ** 2 + (r[1] - y) ** 2 + (r[2] - z) ** 2; if (d2 < 0.09) s += 1 - d2 / 0.09; }
      W[i] = Math.min(1, s / 10);
    }
  }

  apply(params = this.params) {
    Object.assign(this.params, params);
    const p = this.params, f = this.fields, ict = this.model.ict;
    this.mats.skin.color.copy(toneColor(p.melanin, p.undertone));
    const tint = new Float32Array(this.S * 3);
    const mul = (i, w, c) => { if (w <= 0) return; for (let j = 0; j < 3; j++) tint[3 * i + j] *= 1 + (c[j] - 1) * w; };
    for (let i = 0; i < this.S; i++) {
      tint[3 * i] = tint[3 * i + 1] = tint[3 * i + 2] = 1;
      const n = this.noise[i] * 0.035 * p.mottle;
      tint[3 * i] *= 1 + n * 0.6; tint[3 * i + 1] *= 1 + n; tint[3 * i + 2] *= 1 + n;
      mul(i, f.cheek[i] * 0.8 * p.redness, [1.0, 0.83, 0.83]);
      mul(i, f.nose[i] * 0.75 * p.redness, [1.0, 0.82, 0.81]);
      mul(i, f.ear[i] * 0.6 * p.redness, [1.0, 0.83, 0.81]);
      mul(i, f.chin[i] * 0.25 * p.redness, [1.0, 0.92, 0.9]);
      mul(i, f.under[i] * 0.7 * p.eyes, [0.84, 0.76, 0.82]);
      mul(i, f.lid[i] * 0.55 * p.eyes, [0.88, 0.78, 0.78]);
      mul(i, f.canthus[i] * 0.8, [1.0, 0.72, 0.72]);
      mul(i, f.brow[i] * 0.35, [0.85, 0.82, 0.8]);
      mul(i, f.nostril[i], [0.4, 0.26, 0.24]);
      mul(i, f.roll[i] * 0.5, [1.05, 1.04, 1.03]);
      mul(i, f.lip[i] * Math.min(1.4, p.lips), [0.8, 0.47, 0.5]);
      mul(i, f.lipIn[i] * 0.45 * p.lips, [0.82, 0.64, 0.68]);
    }
    const a = this.attr.array, rm = ict.rmap;
    for (let r = 0; r < ict.R; r++) {
      const b = rm[r]; if (b >= this.S) continue;
      a[3 * r] = tint[3 * b]; a[3 * r + 1] = tint[3 * b + 1]; a[3 * r + 2] = tint[3 * b + 2];
    }
    this.attr.needsUpdate = true;
  }
}

function smooth(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
export { bell };
