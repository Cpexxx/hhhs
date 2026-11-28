// Sąsiedztwo, odległości geodezyjne, normalne – na wierzchołkach bazowych (bez rozcięć UV).

export function buildAdjacency(N, quads, tris, keep = null) {
  const sets = Array.from({ length: N }, () => new Set());
  const add = (a, b) => {
    if (keep && (!keep(a) || !keep(b))) return;
    sets[a].add(b); sets[b].add(a);
  };
  for (let i = 0; i < quads.length; i += 4) {
    const a = quads[i], b = quads[i + 1], c = quads[i + 2], d = quads[i + 3];
    add(a, b); add(b, c); add(c, d); add(d, a);
  }
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], c = tris[i + 2];
    add(a, b); add(b, c); add(c, a);
  }
  // CSR
  const start = new Uint32Array(N + 1);
  for (let v = 0; v < N; v++) start[v + 1] = start[v] + sets[v].size;
  const nb = new Uint32Array(start[N]);
  for (let v = 0; v < N; v++) { let k = start[v]; for (const u of sets[v]) nb[k++] = u; }
  return { start, nb };
}

// Kopiec binarny dla Dijkstry
class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v, top = v[0], last = k.length - 1;
    const lk = k[last], lv = v[last]; k.pop(); v.pop();
    if (last > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= last) break;
        if (c + 1 < last && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
  get size() { return this.k.length; }
}

// Odległość geodezyjna (po krawędziach) od zbioru źródeł; maxD ucina wyszukiwanie.
// seeds: tablica indeksów albo [[indeks, odległość początkowa], ...]
export function geodesic(adj, P, seeds, maxD = Infinity) {
  const N = adj.start.length - 1;
  const D = new Float64Array(N).fill(Infinity); // float64: przy float32 zaokrąglenie dawało key > D[v] i gubiło wierzchołki
  const h = new Heap();
  for (const s of seeds) {
    const [i, d0] = Array.isArray(s) ? s : [s, 0];
    if (d0 < D[i]) { D[i] = d0; h.push(d0, i); }
  }
  while (h.size) {
    const key = h.k[0]; const v = h.pop();
    if (key > D[v]) continue;
    if (key > maxD) break;
    const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2];
    for (let e = adj.start[v]; e < adj.start[v + 1]; e++) {
      const u = adj.nb[e];
      const dx = P[3 * u] - x, dy = P[3 * u + 1] - y, dz = P[3 * u + 2] - z;
      const nd = key + Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (nd < D[u]) { D[u] = nd; h.push(nd, u); }
    }
  }
  return Float32Array.from(D);
}

export function vertexNormals(N, P, quads, tris, out = new Float32Array(N * 3)) {
  out.fill(0);
  const acc = (a, b, c) => {
    const ax = P[3 * b] - P[3 * a], ay = P[3 * b + 1] - P[3 * a + 1], az = P[3 * b + 2] - P[3 * a + 2];
    const bx = P[3 * c] - P[3 * a], by = P[3 * c + 1] - P[3 * a + 1], bz = P[3 * c + 2] - P[3 * a + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    for (const i of [a, b, c]) { out[3 * i] += nx; out[3 * i + 1] += ny; out[3 * i + 2] += nz; }
  };
  for (let i = 0; i < quads.length; i += 4) {
    acc(quads[i], quads[i + 1], quads[i + 2]); acc(quads[i], quads[i + 2], quads[i + 3]);
  }
  for (let i = 0; i < tris.length; i += 3) acc(tris[i], tris[i + 1], tris[i + 2]);
  for (let i = 0; i < N; i++) {
    const x = out[3 * i], y = out[3 * i + 1], z = out[3 * i + 2];
    const l = Math.hypot(x, y, z) || 1; out[3 * i] = x / l; out[3 * i + 1] = y / l; out[3 * i + 2] = z / l;
  }
  return out;
}

export const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
