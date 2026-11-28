// Okluzja otoczenia na wierzchołkach z wklęsłości siatki (dwie skale): wierzchołek głębiej niż wygładzone otoczenie
// = zakamarek (oczodół, nozdrze, kącik ust, za uchem). Liczone na bieżącej siatce przy każdej zmianie (kilka ms).
import * as THREE from 'three';

export class Cavity {
  constructor(model) {
    this.model = model; const ict = model.ict;
    this.S = ict.parts.headNeck[1] + 1;
    this.A = new Float32Array(this.S * 3); this.B = new Float32Array(this.S * 3);
    this.ao = new Float32Array(this.S);
    this.attr = new THREE.BufferAttribute(new Float32Array(ict.R).fill(1), 1);
    model.geometry.setAttribute('cav', this.attr);
  }
  smooth(src, it) {
    const adj = this.model.adjSkin, S = this.S; let a = this.A, b = this.B;
    a.set(src.subarray(0, S * 3));
    for (let k = 0; k < it; k++) {
      for (let i = 0; i < S; i++) {
        const s0 = adj.start[i], s1 = adj.start[i + 1]; if (s1 === s0) { b[3 * i] = a[3 * i]; b[3 * i + 1] = a[3 * i + 1]; b[3 * i + 2] = a[3 * i + 2]; continue; }
        let x = 0, y = 0, z = 0; for (let e = s0; e < s1; e++) { const u = adj.nb[e]; x += a[3 * u]; y += a[3 * u + 1]; z += a[3 * u + 2]; }
        const n = s1 - s0; b[3 * i] = x / n; b[3 * i + 1] = y / n; b[3 * i + 2] = z / n;
      }
      [a, b] = [b, a];
    }
    return a;
  }
  update() {
    const P = this.model.P, Nn = this.model.Nrm, S = this.S, ao = this.ao;
    ao.fill(1);
    for (const [it, k, scale] of [[6, 0.9, 0.3], [30, 0.6, 0.9]]) {
      const M = this.smooth(P, it);
      for (let i = 0; i < S; i++) {
        const d = (P[3 * i] - M[3 * i]) * Nn[3 * i] + (P[3 * i + 1] - M[3 * i + 1]) * Nn[3 * i + 1] + (P[3 * i + 2] - M[3 * i + 2]) * Nn[3 * i + 2];
        if (d < 0) ao[i] *= 1 - k * Math.min(1, -d / scale);
      }
    }
    if (this.extra) for (let i = 0; i < S; i++) ao[i] *= 1 - 0.85 * this.extra[i];   // np. wnętrze nozdrzy
    const a = this.attr.array, rm = this.model.ict.rmap;
    for (let r = 0; r < a.length; r++) { const b = rm[r]; a[r] = b < S ? ao[b] : 1; }
    this.attr.needsUpdate = true;
  }
}
