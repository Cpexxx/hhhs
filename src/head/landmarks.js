// Punkty antropometryczne (nazwy jak u Farkasa) wyznaczane na siatce. Zwracają INDEKSY wierzchołków,
// więc po deformacji te same indeksy dają aktualne położenie (pomiary na żywo).
// Układ: x w lewo postaci (+x = lewa strona postaci), y w górę, z do przodu; cm.

export function findLandmarks(ict, P = ict.base) {
  const N = ict.parts.headNeck[1] + 1; // tylko skóra
  const lm = ict.lm68;
  const X = i => P[3 * i], Y = i => P[3 * i + 1], Z = i => P[3 * i + 2];
  const pick = (filter, score) => {
    let best = -1, bs = -Infinity;
    for (let i = 0; i < N; i++) if (filter(i)) { const s = score(i); if (s > bs) { bs = s; best = i; } }
    return best;
  };
  const mid = i => Math.abs(X(i)) < 0.02;
  const ear = i => ict.isEar[i] === 1, noEar = i => !ict.isEar[i];
  const near = (x, y, z) => pick(() => true, i => -((X(i) - x) ** 2 + (Y(i) - y) ** 2 + (Z(i) - z) ** 2));
  const L = {};
  // linia środkowa
  L.g = pick(i => mid(i) && Y(i) > 4.8 && Y(i) < 7.5, i => Z(i));                       // glabella
  L.n = pick(i => mid(i) && Z(i) > 6 && Y(i) > 2.5 && Y(i) < Y(L.g), i => -Z(i));                     // nasion
  L.prn = pick(i => mid(i) && Y(i) > -1 && Y(i) < 2.5, i => Z(i));                        // pronasale
  L.sn = lm[33];                                                                           // subnasale
  L.ls = lm[51]; L.sto = lm[62]; L.li = lm[57];                                           // wargi
  L.sl = pick(i => mid(i) && Z(i) > 6 && Y(i) < Y(L.li) && Y(i) > -6.5, i => -Z(i));                  // sublabiale
  L.pg = pick(i => mid(i) && Y(i) < Y(L.sl) - 0.5 && Y(i) > -8.5 && Z(i) > 7, i => Z(i));       // pogonion
  L.me = pick(i => mid(i) && Z(i) > 8 && Y(i) < -5, i => -Y(i));             // menton
  L.v = pick(mid, i => Y(i));                                                              // vertex
  L.op = pick(i => mid(i) && Y(i) > 2, i => -Z(i));                                       // opisthocranion
  L.tr = pick(i => mid(i) && Z(i) > 0 && Y(i) > 7, i => -Math.abs(Y(i) - (Y(L.g) + 5.6))); // trichion (umowne)
  // strona lewa (+x); prawa = lustro
  L.en = lm[42]; L.ex = lm[45];                                                            // kąciki oka
  L.ps = lm[43]; L.pi = lm[47];                                                            // powieka górna/dolna
  L.ch = lm[54];                                                                           // cheilion
  L.al = near(1.75, -0.45, 10.4);         // alare
  L.zy = pick(i => noEar(i) && X(i) > 0 && Y(i) > 1.0 && Y(i) < 3.6 && Z(i) > 2 && Z(i) < 7.5, i => X(i)); // zygion
  L.eu = pick(i => noEar(i) && X(i) > 0 && Y(i) > 4, i => X(i));                                      // eurion
  L.ft = near(4.6, 7.6, 8.6); // frontotemporale (przybl.)
  L.go = near(5.9, -4.0, 2.4);                                                             // gonion (miękkotkankowy)
  L.t = pick(i => ear(i) && X(i) > 0 && Y(i) > 1 && Y(i) < 3, i => Z(i) - X(i) * 0.5);                                                               // tragion
  L.sci = pick(i => X(i) > 2 && X(i) < 4.5 && Y(i) > 5.3 && Y(i) < 7.5 && Z(i) > 7, i => Z(i) + Y(i) * 0.3); // superciliare
  L.or = pick(i => X(i) > 2.5 && X(i) < 3.6 && Y(i) > 1.2 && Y(i) < 2.8 && Z(i) > 8, i => -Y(i) * 0.0 + Z(i) * 0.2 - Math.abs(Y(i) - 2.1)); // orbitale (przybl.)
  // ucho: najbardziej boczny punkt ucha, płatek (najniższy)
  L.earTop = pick(i => ear(i) && X(i) > 0, i => Y(i));
  L.earLobe = pick(i => ear(i) && X(i) > 0, i => -Y(i));
  L.earBack = pick(i => ear(i) && X(i) > 0, i => -Z(i));
  L.earOut = pick(i => ear(i) && X(i) > 0, i => X(i));
  return L;
}

export function mirrorMap(ict, P = ict.base) {
  // dla każdego wierzchołka – indeks wierzchołka lustrzanego (x -> -x)
  const N = ict.N, cell = 0.25, H = new Map();
  const key = (x, y, z) => `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`;
  for (let i = 0; i < N; i++) {
    const k = key(P[3 * i], P[3 * i + 1], P[3 * i + 2]);
    let a = H.get(k); if (!a) H.set(k, a = []); a.push(i);
  }
  const M = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const x = -P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    let best = i, bd = Infinity;
    const cx = Math.round(x / cell), cy = Math.round(y / cell), cz = Math.round(z / cell);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const L = H.get(`${cx + a},${cy + b},${cz + c}`); if (!L) continue;
      for (const j of L) {
        const d = (P[3 * j] - x) ** 2 + (P[3 * j + 1] - y) ** 2 + (P[3 * j + 2] - z) ** 2;
        if (d < bd) { bd = d; best = j; }
      }
    }
    M[i] = best;
  }
  return M;
}

// prawa strona punktu lewej strony
export const R = (M, i) => M[i];
