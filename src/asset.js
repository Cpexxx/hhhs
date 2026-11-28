// Ładowanie modelu ICT-FaceKit (public/assets/ict.bin + ict.json, generowane przez tools/build_ict.py).

export async function loadICT(base = './assets/') {
  const [meta, buf] = await Promise.all([
    fetch(base + 'ict.json').then(r => r.json()),
    fetch(base + 'ict.bin').then(r => r.arrayBuffer()),
  ]);
  const o = meta.offsets;
  const f32 = n => new Float32Array(buf, o[n][0], o[n][1]);
  const u32 = n => new Uint32Array(buf, o[n][0], o[n][1]);
  const i16 = n => new Int16Array(buf, o[n][0], o[n][1]);
  const ict = {
    meta,
    N: meta.N, R: meta.R, K: meta.K, E: meta.E,
    base: f32('base'), rmap: u32('rmap'), uv: f32('uv'), index: u32('index'),
    quads: u32('quads'), tris: u32('tris'),
    ident: i16('ident'), expr: i16('expr'), pupil: o.pupil ? i16('pupil') : null,
    parts: meta.parts, groups: meta.groups, lm68: meta.landmarks68,
  };
  // UV dla wierzchołka bazowego (pierwszy render-wierzchołek)
  ict.baseUV = new Float32Array(meta.N * 2).fill(-1);
  for (let r = 0; r < meta.R; r++) { const b = ict.rmap[r]; if (ict.baseUV[2 * b] < 0) { ict.baseUV[2 * b] = ict.uv[2 * r]; ict.baseUV[2 * b + 1] = ict.uv[2 * r + 1]; } }
  // ucho: wypustki UV twarzy po bokach
  ict.isEar = new Uint8Array(meta.N);
  for (let v = 0; v <= meta.parts.face[1]; v++) {
    const u = ict.baseUV[2 * v], w = ict.baseUV[2 * v + 1];
    if ((u < 0.095 || u > 0.905) && w > 0.43 && w < 0.70) ict.isEar[v] = 1;
  }
  ict.inPart = (v, p) => v >= meta.parts[p][0] && v <= meta.parts[p][1];
  return ict;
}
