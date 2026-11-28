// Model głowy: baza ICT + tożsamość (PCA ze skanów) + kontrolki anatomiczne (delty liniowe) + wiek.
// Wszystko liczone na wierzchołkach bazowych (N), potem kopiowane do render-wierzchołków (rmap).
import * as THREE from 'three';
import { buildAdjacency, vertexNormals } from '../mesh/topology.js';

export class HeadModel {
  constructor(ict) {
    this.ict = ict;
    const N = this.N = ict.N;
    this.P = new Float32Array(ict.base);         // aktualne pozycje
    this.Nrm = new Float32Array(N * 3);
    this.ident = new Float32Array(ict.K);        // współczynniki PCA (σ)
    this.values = {};                            // id kontrolki -> wartość
    this.deltas = new Map();                     // id -> {idx:Uint32Array, d:Float32Array} (na 1 jednostkę)
    this.post = [];                              // funkcje (P) po deformacji (np. powieki na gałce)
    this.onUpdate = [];                          // np. brwi – przeliczane zawsze razem z siatką
    // skóra = twarz + głowa/szyja (tu liczymy regiony i geodezję)
    const { parts } = ict;
    this.isSkin = v => v <= parts.headNeck[1];
    this.adjSkin = buildAdjacency(N, ict.quads, ict.tris, this.isSkin);
    this.adjAll = buildAdjacency(N, ict.quads, ict.tris);
    // trójkąty/czworokąty skóry do normalnych (gałki i reszta też, bo normalne liczone globalnie)
    this.geometry = this.makeGeometry();
    this.dirty = true;
  }

  makeGeometry() {
    const { ict } = this;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ict.R * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ict.R * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ict.uv), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(ict.index), 1));
    ict.groups.forEach((gr, i) => g.addGroup(gr.start, gr.count, i));
    return g;
  }

  setIdent(k, v) { this.ident[k] = v; this.dirty = true; this.identDirty = true; }
  set(id, v) { this.values[id] = v; this.dirty = true; }
  get(id) { return this.values[id] ?? 0; }

  register(id, delta) { this.deltas.set(id, delta); }

  evaluate() {
    const { ict, N, P } = this;
    const K = ict.K, I = ict.ident, S = ict.meta.identScale, n3 = N * 3;
    // tożsamość: 100 trybów int16 * skala (liczone tylko gdy zmienione – wynik w Pid)
    if (!this.Pid || this.identDirty !== false) {
      P.set(ict.base);
      for (let k = 0; k < K; k++) {
        const w = this.ident[k]; if (!w) continue;
        const s = w * S[k], o = k * n3;
        for (let i = 0; i < n3; i++) P[i] += I[o + i] * s;
      }
      if (!this.Pid) this.Pid = new Float32Array(n3);
      this.Pid.set(P); this.identDirty = false;
    } else P.set(this.Pid);
    for (const [id, D] of this.deltas) {
      const w = this.values[id]; if (!w) continue;
      const idx = D.idx, d = D.d;
      for (let j = 0; j < idx.length; j++) {
        const i = 3 * idx[j];
        P[i] += d[3 * j] * w; P[i + 1] += d[3 * j + 1] * w; P[i + 2] += d[3 * j + 2] * w;
      }
    }
    for (const f of this.post) f(P, this);
    return P;
  }

  update() {
    if (!this.dirty) return false;
    this.dirty = false;
    const P = this.evaluate();
    vertexNormals(this.N, P, this.ict.quads, this.ict.tris, this.Nrm);
    const g = this.geometry, rm = this.ict.rmap;
    const pa = g.attributes.position.array, na = g.attributes.normal.array, Nr = this.Nrm;
    for (let r = 0; r < rm.length; r++) {
      const b = 3 * rm[r];
      pa[3 * r] = P[b]; pa[3 * r + 1] = P[b + 1]; pa[3 * r + 2] = P[b + 2];
      na[3 * r] = Nr[b]; na[3 * r + 1] = Nr[b + 1]; na[3 * r + 2] = Nr[b + 2];
    }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    g.computeBoundingSphere();
    for (const f of this.onUpdate) f(this);
    return true;
  }

  vec(i, P = this.P) { return [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; }
}
