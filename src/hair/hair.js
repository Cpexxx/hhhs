// System fryzury: parametry, presety, generowanie (z opóźnieniem przy przeciąganiu), skóra głowy pod włosami.
import { generateHair, hairRefs } from './strands.js';
import { HairMesh, HAIR_COLORS } from './render.js';
import { HeadField, densityAt, zoneLength } from './scalp.js';

export const HAIR_DEFAULT = {
  style: 'Crop teksturowany', seed: 12345,
  norwood: 1, hairline: 0, temples: 0, widow: 0, sideburns: 0, napeH: 0, density: 1,
  top: 4, fringe: 3.5, sides: 1.0, back: 1.0, napeL: 0.6, topLine: 46,
  fade: 'mid', fadeMin: 0.15, fadeShift: 0, undercut: false,
  comb: 'forward', part: 0.6, lift: 0.3, volume: 0.5, texture: 0.45, wave: 0, stiff: 0.5, clump: 0.5, thick: 1,
  color: 'Ciemny brąz', eu: 4.6, pheo: 0.3, grey: 0, shine: 1,
  curl: 0, curlSize: 1, frizz: 0.3, afro: false, rope: '', ropeR: 1, rows: 0, gravity: 1, hold: 0.6,
};

// presety (tylko różnice względem domyślnych)
export const HAIR_STYLES = {
  'Łysy (ogolony)': { density: 0 },
  'Buzz cut #1': { top: 0.3, fringe: 0.3, sides: 0.3, back: 0.3, napeL: 0.3, fade: 'none', comb: 'natural', texture: 0.2, clump: 0.1, volume: 0.1 },
  'Buzz cut #3': { top: 1.0, fringe: 1.0, sides: 0.8, back: 0.8, napeL: 0.6, fade: 'none', comb: 'natural', texture: 0.3, clump: 0.15, volume: 0.15 },
  'Crew cut': { top: 2.2, fringe: 1.8, sides: 0.6, back: 0.6, napeL: 0.3, fade: 'low', comb: 'forward', texture: 0.4, clump: 0.3, volume: 0.25 },
  'Ivy League': { top: 3.5, fringe: 3.8, sides: 0.6, back: 0.6, napeL: 0.3, fade: 'low', comb: 'side', part: 0.6, texture: 0.25, clump: 0.5, lift: 0.4 },
  'French crop': { top: 3.5, fringe: 3.5, sides: 0.6, back: 0.6, napeL: 0.3, fade: 'mid', comb: 'forward', texture: 0.35, clump: 0.55, volume: 0.3, lift: 0.1 },
  'Crop teksturowany': { top: 4, fringe: 3.5, sides: 0.45, back: 0.45, napeL: 0.2, fade: 'high', comb: 'forward', texture: 0.7, clump: 0.6, volume: 0.6, lift: 0.4 },
  'Caesar': { top: 2.5, fringe: 2.5, sides: 1.0, back: 1.0, napeL: 0.6, fade: 'none', comb: 'forward', texture: 0.2, clump: 0.4, volume: 0.25, lift: 0 },
  'Side part (klasyczny)': { top: 6, fringe: 7, sides: 1.6, back: 1.6, napeL: 0.8, fade: 'taper', comb: 'side', part: 0.6, texture: 0.15, clump: 0.6, volume: 0.6, lift: 0.5, stiff: 0.4 },
  'Slick back': { top: 9, fringe: 10, sides: 1.0, back: 1.2, napeL: 0.6, fade: 'mid', comb: 'back', texture: 0.1, clump: 0.75, volume: 0.35, lift: 0.2, stiff: 0.3, shine: 1.8 },
  'Quiff': { top: 7, fringe: 9, sides: 0.6, back: 0.8, napeL: 0.3, fade: 'mid', comb: 'up', texture: 0.35, clump: 0.6, volume: 0.7, lift: 0.8, stiff: 0.7 },
  'Pompadour': { top: 9, fringe: 11, sides: 0.8, back: 1.0, napeL: 0.4, fade: 'low', comb: 'up', texture: 0.1, clump: 0.7, volume: 0.8, lift: 1.0, stiff: 0.6, shine: 1.6 },
  'Undercut': { top: 9, fringe: 10, sides: 0.3, back: 0.3, napeL: 0.3, fade: 'none', undercut: true, comb: 'back', texture: 0.2, clump: 0.7, volume: 0.5, lift: 0.4, topLine: 50 },
  'Curtains (środkowy przedziałek)': { top: 13, fringe: 14, sides: 11, back: 10, napeL: 7, fade: 'none', comb: 'middle', texture: 0.3, clump: 0.65, volume: 0.45, lift: 0.15, stiff: 0.35, topLine: 40 },
  'Flow (do tyłu, za uszy)': { top: 13, fringe: 14, sides: 12, back: 14, napeL: 12, fade: 'none', comb: 'back', texture: 0.3, clump: 0.6, volume: 0.6, lift: 0.3, stiff: 0.3, curl: 0.18, frizz: 0.2 },
  'Długie proste': { top: 30, fringe: 30, sides: 30, back: 32, napeL: 30, fade: 'none', comb: 'middle', texture: 0.2, clump: 0.7, volume: 0.35, lift: 0.1, stiff: 0.25, topLine: 36, hold: 0.4 },
  'Długie falowane': { top: 28, fringe: 28, sides: 28, back: 30, napeL: 28, fade: 'none', comb: 'side', part: 0.5, texture: 0.35, clump: 0.65, volume: 0.6, curl: 0.3, frizz: 0.15, stiff: 0.25, topLine: 36, hold: 0.4 },
  'Mullet': { top: 4, fringe: 5, sides: 0.6, back: 16, napeL: 18, fade: 'none', comb: 'forward', texture: 0.5, clump: 0.6, volume: 0.5, curl: 0.15 },
  'Man bun': { top: 22, fringe: 22, sides: 22, back: 22, napeL: 20, fade: 'none', comb: 'bun', texture: 0.15, clump: 0.97, volume: 0.15, stiff: 0.2 },
  'Loki (średnie)': { top: 10, fringe: 9, sides: 7, back: 8, napeL: 6, fade: 'none', comb: 'natural', texture: 0.4, clump: 0.75, volume: 0.8, curl: 0.62, curlSize: 1, frizz: 0.4, stiff: 0.6 },
  'Afro': { top: 9, fringe: 9, sides: 9, back: 9, napeL: 6, fade: 'none', afro: true, comb: 'natural', texture: 0.6, clump: 0.55, volume: 1.0, curl: 0.95, curlSize: 0.8, frizz: 1.0 },
  'Afro z fadem': { top: 6, fringe: 6, sides: 2, back: 2, napeL: 1, fade: 'mid', afro: true, comb: 'natural', texture: 0.6, clump: 0.55, volume: 1.0, curl: 0.95, curlSize: 0.8, frizz: 1.0 },
  'Twisty': { top: 9, fringe: 8, sides: 7, back: 8, napeL: 6, fade: 'none', rope: 'twists', ropeR: 1, comb: 'natural', texture: 0.2, volume: 0.6, stiff: 0.6, hold: 0.8 },
  'Dready': { top: 26, fringe: 24, sides: 24, back: 28, napeL: 24, fade: 'none', rope: 'dreads', ropeR: 1, comb: 'natural', texture: 0.2, volume: 0.4, stiff: 0.3, hold: 0.4 },
  'Cornrows': { top: 8, fringe: 8, sides: 8, back: 6, napeL: 6, fade: 'none', rows: 9, comb: 'back', texture: 0.1, clump: 0, volume: 0.1 },
  'Krótkie naturalne': { top: 5, fringe: 5, sides: 2.5, back: 2.5, napeL: 1.5, fade: 'none', comb: 'natural', texture: 0.5, clump: 0.55, volume: 0.5, lift: 0.2 },
};

export class HairSystem {
  constructor({ model, rig, viewer, skinU }) {
    Object.assign(this, { model, rig, viewer, skinU });
    this.mesh = new HairMesh(viewer);
    viewer.scene.add(this.mesh.mesh);
    this.params = { ...HAIR_DEFAULT, ...HAIR_STYLES[HAIR_DEFAULT.style] };
    this.count = 44000;
    this.counts = { long: 30000, curl: 16000, rope: 22000, rows: 18000 };
    model.onUpdate.push(() => { this.mesh.follow(); this.schedule(700); });
  }
  set(p) {
    Object.assign(this.params, p);
    // sam kolor/połysk: bez przebudowy
    if (Object.keys(p).every(k => ['eu', 'pheo', 'color', 'shine'].includes(k))) { const H = this.params; this.mesh.setColor(H.eu, H.pheo); this.mesh.uniforms.uSpec.value = H.shine; this.updateScalpColor(); return; }
    this.schedule(120);
  }
  updateScalpColor() { const c = this.mesh.uniforms.uColor.value; this.skinU.uHairCol.value.set(c.r, c.g, c.b); }
  style(name) { this.params = { ...HAIR_DEFAULT, ...HAIR_STYLES[name], style: name, color: this.params.color, eu: this.params.eu, pheo: this.params.pheo, grey: this.params.grey, norwood: this.params.norwood, hairline: this.params.hairline }; this.schedule(10); }
  schedule(ms) { clearTimeout(this._t); this._t = setTimeout(() => this.generate(), ms); }

  generate() {
    clearTimeout(this._t);
    const H = this.params, t0 = performance.now();
    const Li = this.rig.landmarks;
    const maxL = Math.max(H.top, H.fringe, H.sides, H.back, H.napeL);
    const count = H.rows > 0 ? this.counts.rows : H.rope ? this.counts.rope : (H.curl > 0.5 || H.afro) ? this.counts.curl : maxL > 6 ? this.counts.long : this.count;
    const { strands, hf, ref } = H.density > 0 ? generateHair(this.model, Li, H, { count }) : { strands: [], hf: null, ref: null };
    // głębokość w objętości: wysokość nad skórą względem lokalnego maksimum (siatka 1.5 cm po korzeniach)
    let depthOf = null;
    if (strands.length) {
      const cell = 1.5, mx = new Map(), key = p => `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`;
      const hs = strands.map(s => { const n = s.pts.length / 3, h = new Float32Array(n); for (let k = 0; k < n; k++) h[k] = hf.height([s.pts[3 * k], s.pts[3 * k + 1], s.pts[3 * k + 2]]); return h; });
      strands.forEach((s, i) => { const h = hs[i]; let m = 0; for (const x of h) m = Math.max(m, x); for (let k = 0; k < h.length; k++) { const q = [s.pts[3 * k], s.pts[3 * k + 1], s.pts[3 * k + 2]]; const kk = key(q); mx.set(kk, Math.max(mx.get(kk) || 0, h[k])); } });
      const di = new Map(strands.map((s, i) => [s, i]));
      depthOf = (s, k) => { const i = di.get(s), h = hs[i][k], q = [s.pts[3 * k], s.pts[3 * k + 1], s.pts[3 * k + 2]]; const m = mx.get(key(q)) || h; return m > 0.15 ? Math.min(1, Math.max(0, 1 - h / m)) : 0.2; };
    }
    this.mesh.build(strands, this.model, { grey: H.grey, thick: H.thick, depthOf });
    this.mesh.setColor(H.eu, H.pheo);
    this.mesh.uniforms.uSpec.value = H.shine; this.mesh.uniforms.uRough.value = Math.max(0, 0.6 - 0.2 * H.shine);
    this.updateScalp(hf, ref);
    this.lastMs = performance.now() - t0; this.lastCount = strands.length;
    if (this.onGenerated) this.onGenerated(this);
  }

  // skóra głowy: gęstość i długość włosów per wierzchołek (do cienia i mieszków w shaderze skóry)
  updateScalp(hf, ref) {
    const m = this.model, ict = m.ict, P = m.P, S = ict.parts.headNeck[1] + 1, H = this.params;
    if (!hf) { hf = new HeadField(m, this.rig.landmarks); hf.build(); }
    if (!ref) ref = hairRefs(m, this.rig.landmarks, hf);
    const g = m.geometry; let a = g.attributes.scalp;
    const vals = new Float32Array(S * 2);
    for (let i = 0; i < S; i++) {
      const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]]; if (p[1] < ref.nape - 3) continue;
      const [th, ph] = hf.angles(...p);
      const { d, above } = densityAt(p, th, ph, H, ref, ict.isEar[i]);
      if (d <= 0.001) continue;
      const { L } = zoneLength(p, th, ph, above, H, ref);
      vals[2 * i] = Math.min(1, d); vals[2 * i + 1] = L;
    }
    const arr = a.array, rm = ict.rmap;
    for (let r = 0; r < ict.R; r++) { const b = rm[r]; if (b < S) { arr[2 * r] = vals[2 * b]; arr[2 * r + 1] = vals[2 * b + 1]; } }
    a.needsUpdate = true;
    const c = this.mesh.uniforms.uColor.value; this.skinU.uHairCol.value.set(c.r, c.g, c.b);
  }
}
export { HAIR_COLORS };
