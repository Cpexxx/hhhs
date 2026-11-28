// Budowa delt kontrolek + powiązanie części nieskórnych (gałki, rzęsy, zęby, jamy) ze skórą.
import { Fields } from './fields.js';
import { findLandmarks } from './landmarks.js';
import { controlDefs } from './controls.js';
import { vertexNormals } from '../mesh/topology.js';

// dopasowanie sfery metodą najmniejszych kwadratów (gałka oczna)
export function fitSphere(P, a, b) {
  // x^2+y^2+z^2 = 2ax+2by+2cz+d
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], B = [0, 0, 0, 0];
  for (let i = a; i <= b; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], r = [2 * x, 2 * y, 2 * z, 1], t = x * x + y * y + z * z;
    for (let j = 0; j < 4; j++) { B[j] += r[j] * t; for (let k = 0; k < 4; k++) A[j][k] += r[j] * r[k]; }
  }
  // Gauss
  for (let c = 0; c < 4; c++) {
    let m = c; for (let r = c + 1; r < 4; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    [A[c], A[m]] = [A[m], A[c]]; [B[c], B[m]] = [B[m], B[c]];
    for (let r = 0; r < 4; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; }
  }
  const s = B.map((v, i) => v / A[i][i]);
  const c = [s[0], s[1], s[2]]; return { c, r: Math.sqrt(s[3] + c[0] ** 2 + c[1] ** 2 + c[2] ** 2) };
}

export function buildRig(model) {
  const { ict } = model, P = ict.base, N = ict.N, pr = ict.parts;
  const F = new Fields(ict, model.adjSkin);
  const Li = findLandmarks(ict);
  const pos = i => [P[3 * i], P[3 * i + 1], P[3 * i + 2]];
  const L = Object.fromEntries(Object.entries(Li).map(([k, i]) => [k, pos(i)]));
  // gałka: twardówka bez wybrzuszenia rogówki – bierzemy tylne 70% wierzchołków (sfera)
  const eyeL = fitSphere(P, pr.eyeballL[0], pr.eyeballL[0] + 500), eyeR = fitSphere(P, pr.eyeballR[0], pr.eyeballR[0] + 500);
  const E = eyeL.c[0] > 0 ? eyeL : eyeR;
  const nrm = vertexNormals(N, P, ict.quads, ict.tris);
  const defs = controlDefs(F, L, E);
  const S = F.S;

  // --- powiązania części nieskórnych ---
  // K najbliższych wierzchołków skóry (twarz, bez ucha), wagi odwrotnie do odległości
  const faceIdx = []; for (let i = 0; i <= pr.face[1]; i++) if (!ict.isEar[i]) faceIdx.push(i);
  const knn = (v, K = 4) => {
    const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2], best = [];
    for (const i of faceIdx) {
      const d = (P[3 * i] - x) ** 2 + (P[3 * i + 1] - y) ** 2 + (P[3 * i + 2] - z) ** 2;
      if (best.length < K || d < best[best.length - 1][1]) { best.push([i, d]); best.sort((a, b) => a[1] - b[1]); if (best.length > K) best.pop(); }
    }
    let ws = 0; const out = best.map(([i, d]) => { const w = 1 / (Math.sqrt(d) + 0.02); ws += w; return [i, w]; });
    return out.map(([i, w]) => [i, w / ws]);
  };
  const bind = []; // [v, [[i,w],...]]
  for (const p of ['mouthSocket', 'eyeSocketL', 'eyeSocketR', 'lacrimalL', 'lacrimalR', 'eyeBlendL', 'eyeBlendR', 'occlusionL', 'occlusionR', 'lashesL', 'lashesR'])
    for (let v = pr[p][0]; v <= pr[p][1]; v++) bind.push([v, knn(v, p.startsWith('lashes') ? 2 : 4)]);
  // gałki: sztywne – średnia delta skóry wokół szpary (pierścień do 0.5 cm od powierzchni gałki)
  const ring = e => { const r = []; for (let i = 0; i <= pr.face[1]; i++) { const d = Math.hypot(P[3 * i] - e.c[0], P[3 * i + 1] - e.c[1], P[3 * i + 2] - e.c[2]); if (d < e.r + 0.5) r.push(i); } return r; };
  const rigid = [
    { verts: [pr.eyeballL[0], pr.eyeballL[1]], src: ring(eyeL) },
    { verts: [pr.eyeballR[0], pr.eyeballR[1]], src: ring(eyeR) },
  ];
  // zęby i dziąsła: górne za wargą górną/rynienką, dolne za brodą
  // źródła: sama czerwień warg (zęby mają zostać za wargami, nie za brodą czy nosem)
  const upSrc = [], loSrc = [];
  const lipU = [49, 50, 51, 52, 53, 61, 62, 63].map(k => ict.lm68[k]), lipL = [55, 56, 57, 58, 59, 65, 66, 67].map(k => ict.lm68[k]);
  const nearAny = (i, L, r) => L.some(j => Math.hypot(P[3 * i] - P[3 * j], P[3 * i + 1] - P[3 * j + 1], P[3 * i + 2] - P[3 * j + 2]) < r);
  for (let i = 0; i <= pr.face[1]; i++) { if (nearAny(i, lipU, 0.45)) upSrc.push(i); else if (nearAny(i, lipL, 0.45)) loSrc.push(i); }
  const sto = P[3 * Li.sto + 1];
  const teethUp = [], teethLo = [];
  for (let v = pr.gums[0]; v <= pr.teeth[1]; v++) (P[3 * v + 1] > sto - 0.05 ? teethUp : teethLo).push(v);
  rigid.push({ list: teethUp, src: upSrc }, { list: teethLo, src: loSrc });

  // wygładzanie Laplace'a samego pola przesunięć po skórze (bez uszu – jadą sztywno): usuwa fałdy na brzegach pól
  const adj = model.adjSkin, tmp = new Float32Array(N * 3);
  const smoothDelta = (acc, it) => {
    for (let k = 0; k < it; k++) {
      tmp.set(acc);
      for (let i = 0; i < S; i++) {
        if (ict.isEar[i]) continue;
        const a = adj.start[i], b = adj.start[i + 1]; if (b === a) continue;
        let x = 0, y = 0, z = 0;
        for (let e = a; e < b; e++) { const u = adj.nb[e]; x += tmp[3 * u]; y += tmp[3 * u + 1]; z += tmp[3 * u + 2]; }
        const n = b - a;
        acc[3 * i] = 0.5 * tmp[3 * i] + 0.5 * x / n; acc[3 * i + 1] = 0.5 * tmp[3 * i + 1] + 0.5 * y / n; acc[3 * i + 2] = 0.5 * tmp[3 * i + 2] + 0.5 * z / n;
      }
    }
  };

  // --- delty ---
  const deltas = new Map();
  for (const d of defs) {
    const acc = new Float32Array(N * 3); let any = false;
    for (const op of d.ops) {
      let w = op.w;
      if (!d.ear) { // ucho jedzie sztywno z korzeniem
        const avg = side => { const r = F.earRoot[side]; let s = 0; for (const i of r) s += w[i]; return s / r.length; };
        const aL = avg('L'), aR = avg('R');
        if (aL || aR) { w = Float32Array.from(w); for (let i = 0; i < S; i++) if (ict.isEar[i]) w[i] = P[3 * i] > 0 ? aL : aR; }
      }
      for (let i = 0; i < S; i++) {
        const wi = w[i]; if (!wi) continue;
        const p = pos(i), s = F.side(i);
        const t = op.fn === 'normal' ? [nrm[3 * i] * 0.1, nrm[3 * i + 1] * 0.1, nrm[3 * i + 2] * 0.1] : op.fn(i, s, p);
        acc[3 * i] += t[0] * wi; acc[3 * i + 1] += t[1] * wi; acc[3 * i + 2] += t[2] * wi; any = true;
      }
    }
    if (!any) continue;
    smoothDelta(acc, d.smooth ?? 6);
    for (const [v, nb] of bind) { let x = 0, y = 0, z = 0; for (const [i, w] of nb) { x += acc[3 * i] * w; y += acc[3 * i + 1] * w; z += acc[3 * i + 2] * w; } acc[3 * v] = x; acc[3 * v + 1] = y; acc[3 * v + 2] = z; }
    for (const r of rigid) {
      let x = 0, y = 0, z = 0; for (const i of r.src) { x += acc[3 * i]; y += acc[3 * i + 1]; z += acc[3 * i + 2]; }
      const n = r.src.length || 1; x /= n; y /= n; z /= n;
      const put = v => { acc[3 * v] = x; acc[3 * v + 1] = y; acc[3 * v + 2] = z; };
      if (r.verts) for (let v = r.verts[0]; v <= r.verts[1]; v++) put(v); else r.list.forEach(put);
    }
    // rzadko
    const idx = []; for (let i = 0; i < N; i++) if (acc[3 * i] || acc[3 * i + 1] || acc[3 * i + 2]) idx.push(i);
    const dd = new Float32Array(idx.length * 3); idx.forEach((i, j) => { dd[3 * j] = acc[3 * i]; dd[3 * j + 1] = acc[3 * i + 1]; dd[3 * j + 2] = acc[3 * i + 2]; });
    deltas.set(d.id, { idx: Uint32Array.from(idx), d: dd });
  }

  // --- złożone: męskość (suma innych kontrolek – dymorfizm płciowy twarzy) ---
  const MASC = { brow_ridge: 4, glabella: 2, forehead_slope: 4, brow_height: -1.5, bigonial: 7, chin_h: 3, chin_w: 3, chin_square: 2,
    jaw_line: 2, gonial: -3, nose_length: 3, alar_w: 3, radix: 1, ul_h: -1, ll_h: -0.6, lips_vol: -8, adams: 4, neck_w: 10,
    malar_fat: -1, buccal: -1.5, cheek_proj: 1, fissure_h: -0.4, upper_lid: 0.6 };
  {
    const acc = new Float32Array(N * 3);
    for (const [id, k] of Object.entries(MASC)) { const D = deltas.get(id); if (!D) continue; for (let j = 0; j < D.idx.length; j++) { const i = 3 * D.idx[j]; acc[i] += D.d[3 * j] * k; acc[i + 1] += D.d[3 * j + 1] * k; acc[i + 2] += D.d[3 * j + 2] * k; } }
    const idx = []; for (let i = 0; i < N; i++) if (acc[3 * i] || acc[3 * i + 1] || acc[3 * i + 2]) idx.push(i);
    const dd = new Float32Array(idx.length * 3); idx.forEach((i, j) => { dd[3 * j] = acc[3 * i]; dd[3 * j + 1] = acc[3 * i + 1]; dd[3 * j + 2] = acc[3 * i + 2]; });
    deltas.set('masc', { idx: Uint32Array.from(idx), d: dd });
    defs.unshift({ cat: 'genetics', id: 'masc', label: 'Męskość rysów', unit: '', min: -0.5, max: 2, ops: [], hint: 'Dymorfizm: łuki brwiowe, szersza żuchwa, wyższa broda, większy nos, cieńsze wargi, jabłko Adama.' });
  }

  // --- powieki ślizgają się po gałce: wierzchołki brzegu powiek trzymają neutralną odległość od środka gałki ---
  const lidSets = [eyeL, eyeR].map((e, k) => {
    const part = k ? pr.eyeballR : pr.eyeballL, list = [];
    for (let i = 0; i <= pr.face[1]; i++) {
      const d = Math.hypot(P[3 * i] - e.c[0], P[3 * i + 1] - e.c[1], P[3 * i + 2] - e.c[2]);
      if (d < e.r + 0.28) list.push(i);
    }
    return { part, list, center0: e.c };
  });
  // odniesienie: pozycje po samej tożsamości (Pid) – PCA daje wiarygodne powieki, kontrolki nie mogą wbić ich w gałkę
  // usta zamknięte (bez mimiki): zęby i dziąsła 3 mm w głąb, żeby żadna kombinacja nie wypchnęła ich przez wargi
  model.post.push(Pc => { for (let v = pr.gums[0]; v <= pr.teeth[1]; v++) Pc[3 * v + 2] -= 0.3; });
  model.post.push((Pc, m) => {
    const Pi = m.Pid;
    for (const s of lidSets) {
      // środek gałki: neutralny + przesunięcie gałki (tożsamość) i osobno z kontrolkami
      let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, n = 0;
      for (let v = s.part[0]; v <= s.part[1]; v += 7) {
        ax += Pi[3 * v] - P[3 * v]; ay += Pi[3 * v + 1] - P[3 * v + 1]; az += Pi[3 * v + 2] - P[3 * v + 2];
        bx += Pc[3 * v] - P[3 * v]; by += Pc[3 * v + 1] - P[3 * v + 1]; bz += Pc[3 * v + 2] - P[3 * v + 2]; n++;
      }
      const c0 = s.center0;
      const ix = c0[0] + ax / n, iy = c0[1] + ay / n, iz = c0[2] + az / n;
      const cx = c0[0] + bx / n, cy = c0[1] + by / n, cz = c0[2] + bz / n;
      for (const i of s.list) {
        const d0 = Math.hypot(Pi[3 * i] - ix, Pi[3 * i + 1] - iy, Pi[3 * i + 2] - iz);
        const dx = Pc[3 * i] - cx, dy = Pc[3 * i + 1] - cy, dz = Pc[3 * i + 2] - cz, d = Math.hypot(dx, dy, dz);
        if (d < d0 - 1e-4) { const k = d0 / d; Pc[3 * i] = cx + dx * k; Pc[3 * i + 1] = cy + dy * k; Pc[3 * i + 2] = cz + dz * k; }
      }
    }
  });

  return { defs, deltas, landmarks: Li, L, eyes: { L: eyeL, R: eyeR }, fields: F };
}
