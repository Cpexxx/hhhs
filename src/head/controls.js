// Kontrolki anatomiczne. Każda: pole wag (gdzie działa) + przesunięcie na 1 jednostkę (mm / ° / %).
// Układ: cm, +x = lewa strona postaci, y w górę, z do przodu. Wartości lustrzane przez s = znak x.
// Zakresy w realnych jednostkach – pokrywają zmienność populacyjną z zapasem (normy Farkasa itp.).
//
// op.fn(i, s, p) -> [dx,dy,dz] na jednostkę, mnożone przez w[i]. p = pozycja neutralna [x,y,z].

const MM = 0.1;          // 1 mm w cm
const DEG = Math.PI / 180;

export const CATEGORIES = [
  ['skull', 'Czaszka'], ['forehead', 'Czoło i brwi'], ['eyes', 'Oczy'], ['nose', 'Nos'],
  ['cheeks', 'Policzki'], ['maxilla', 'Szczęka'], ['mouth', 'Usta'], ['jaw', 'Żuchwa i broda'],
  ['ears', 'Uszy'], ['neck', 'Szyja'], ['tissue', 'Tkanki i wiek'],
];

// pomocnicze operacje
const T = (dx, dy, dz) => () => [dx, dy, dz];                                  // przesunięcie
const LAT = (k, dy = 0, dz = 0) => (i, s) => [s * k, dy, dz];                  // na boki (lustrzane)
const SCX = (k, cx = 0) => (i, s, p) => [(p[0] - s * cx) * k, 0, 0];           // skala x wokół osi (lustrzanej)
const SCY = (k, cy) => (i, s, p) => [0, (p[1] - cy) * k, 0];
const SC = (k, c) => (i, s, p) => [(p[0] - s * c[0]) * k, (p[1] - c[1]) * k, (p[2] - c[2]) * k];
// obrót (zlinearyzowany) wokół osi przez punkt c; oś lustrzana dla obrotów wokół y i z
const ROTX = (k, c) => (i, s, p) => { const dy = p[1] - c[1], dz = p[2] - c[2]; return [0, -dz * k, dy * k]; };
const ROTZ = (k, c) => (i, s, p) => { const dx = p[0] - s * c[0], dy = p[1] - c[1]; return [-dy * k * s, dx * k * s, 0]; };
const ROTY = (k, c) => (i, s, p) => { const dx = p[0] - s * c[0], dz = p[2] - c[2]; return [-dz * k * s, 0, dx * k * s]; };

export function controlDefs(F, L, E) {
  // L: punkty (pozycje neutralne, lewa strona), E: oko {c, r}
  const C = E.c;
  const lid = F.ell([C[0], C[1] - 0.1, C[2] + 0.9], [2.1, 1.4, 1.5], { inner: 0.35, sym: true });
  const eyeReg = F.ell([C[0], C[1], C[2] + 0.8], [3.2, 2.7, 2.8], { inner: 0.4, sym: true });
  const front = (a, b) => F.zs(a, b);
  const neckFade = F.ys(-18.5, -11.5);
  const D = [];
  const add = (cat, id, label, unit, min, max, ops, extra = {}) => D.push({ cat, id, label, unit, min, max, ops, ...extra });

  // ---------------- CZASZKA ----------------
  add('skull', 'head_size', 'Wielkość głowy', '%', -8, 8, [{ w: F.map(() => 1), fn: SC(0.01, [0, 2, 1.5]) }], { ear: true, hint: 'Skala całej głowy.' });
  add('skull', 'skull_length', 'Długość głowy (g–op)', 'mm', -15, 15,
    [{ w: F.mul(F.zs(3.5, -8.7), F.ys(-9, 0)), fn: T(0, 0, -MM) }], { hint: 'Przesuwa potylicę; norma u mężczyzn ok. 19,5 cm.' });
  add('skull', 'skull_width', 'Szerokość głowy (eu–eu)', 'mm', -15, 15,
    [{ w: F.mul(F.ys(-2, 4), F.zs(9.5, 5.5)), fn: (i, s, p) => [p[0] / 7.9 * 0.5 * MM, 0, 0] }], { hint: 'Kości ciemieniowe i skroniowe; twarz bez zmian.' });
  add('skull', 'vault_height', 'Wysokość sklepienia', 'mm', -15, 15,
    [{ w: F.ys(5.5, 14.5), fn: T(0, MM, 0) }]);
  add('skull', 'occiput', 'Potylica (płaska ↔ wypukła)', 'mm', -10, 12,
    [{ w: F.ell([0, 4.5, -8.7], [6.5, 5, 5], { inner: 0.1 }), fn: T(0, 0, -MM) }]);
  add('skull', 'crown', 'Szczyt głowy (przód ↔ tył)', 'mm', -10, 10,
    [{ w: F.ell([0, 14.5, 0], [8, 4, 8], { inner: 0.1 }), fn: T(0, 0, -MM) }]);
  add('skull', 'temples', 'Skronie (wklęsłe ↔ pełne)', 'mm', -6, 6,
    [{ w: F.ell([5.9, 6.4, 5.4], [2.0, 3.0, 3.2], { sym: true }), fn: LAT(MM) }]);

  // ---------------- CZOŁO I BRWI ----------------
  add('forehead', 'forehead_height', 'Wysokość czoła', 'mm', -15, 20,
    [{ w: F.mul(F.ys(5.6, 10.5), F.zs(-3, 6)), fn: T(0, MM, 0) }], { hint: 'Kość czołowa ponad łukami brwiowymi. Linię włosów ustawisz w zakładce Linia włosów.' });
  add('forehead', 'forehead_slope', 'Pochylenie czoła', '°', -12, 15,
    [{ w: F.mul(F.ys(5.4, 9.0), F.zs(-5, 9), F.ys(15.5, 11)), fn: ROTX(-DEG, [0, 5.8, 10.6]) }], { hint: 'Dodatnie = czoło cofnięte (pochyłe).' });
  add('forehead', 'brow_ridge', 'Łuki brwiowe (wał nadoczodołowy)', 'mm', -4, 8,
    [{ w: F.ell([0, 6.0, 10.5], [5.0, 1.5, 2.2], { inner: 0.3 }), fn: T(0, 0.15 * MM, MM) }]);
  add('forehead', 'glabella', 'Gładzizna (między brwiami)', 'mm', -4, 6,
    [{ w: F.ell([0, 5.6, 10.8], [1.1, 0.9, 1.2]), fn: T(0, 0, MM) }]);
  add('forehead', 'frontal_boss', 'Guzy czołowe', 'mm', -5, 6,
    [{ w: F.ell([3.0, 9.2, 9.0], [3.0, 2.8, 3.0], { sym: true }), fn: LAT(0.3 * MM, 0.2 * MM, MM) }]);
  add('forehead', 'forehead_width', 'Szerokość czoła', 'mm', -12, 12,
    [{ w: F.ell([4.8, 8.0, 7.4], [3.0, 3.6, 3.8], { sym: true }), fn: LAT(0.5 * MM) }]);
  add('forehead', 'brow_height', 'Brwi: wysokość', 'mm', -6, 6,
    [{ w: F.ell([3.0, 6.0, 9.9], [2.6, 0.95, 1.6], { sym: true }), fn: T(0, MM, 0) }]);
  add('forehead', 'brow_tilt', 'Brwi: nachylenie', '°', -15, 15,
    [{ w: F.ell([3.2, 6.0, 9.8], [2.5, 1.0, 1.6], { sym: true }), fn: ROTZ(DEG, [1.2, 6.0, 10.4]) }], { hint: 'Dodatnie = zewnętrzny koniec wyżej.' });
  add('forehead', 'brow_proj', 'Brwi: wysunięcie zewn. części', 'mm', -4, 4,
    [{ w: F.ell([4.4, 5.7, 8.8], [1.3, 1.0, 1.3], { sym: true }), fn: T(0, 0, MM) }]);

  // ---------------- OCZY ----------------
  add('eyes', 'eye_spacing', 'Rozstaw oczu (en–en)', 'mm', -8, 10,
    [{ w: eyeReg, fn: LAT(0.5 * MM) }], { hint: 'Odległość między wewnętrznymi kącikami; norma ok. 33 mm.' });
  add('eyes', 'eye_height', 'Wysokość oczu', 'mm', -4, 4, [{ w: eyeReg, fn: T(0, MM, 0) }]);
  add('eyes', 'eye_depth', 'Osadzenie (głębokie ↔ wysunięte)', 'mm', -4, 4, [{ w: lid, fn: T(0, 0, MM) }]);
  add('eyes', 'canthal_tilt', 'Nachylenie szpary (kąt kącików)', '°', -10, 12,
    [{ w: lid, fn: ROTZ(DEG, C) }], { hint: 'Dodatnie = zewnętrzny kącik wyżej (positive canthal tilt).' });
  add('eyes', 'fissure_w', 'Szerokość szpary (ex–en)', 'mm', -5, 5,
    [{ w: lid, fn: SCX(MM / 2.62, C[0]) }], { hint: 'Norma ok. 30 mm. Gałka oczna zostaje tej samej wielkości.' });
  add('eyes', 'fissure_h', 'Otwarcie oka (wysokość szpary)', 'mm', -3.5, 3,
    [{ w: lid, fn: SCY(MM / 0.87, C[1] - 0.05) }]);
  add('eyes', 'upper_lid', 'Powieka górna (odsłonięta ↔ opadająca)', 'mm', -3, 4,
    [{ w: F.ell([C[0], C[1] + 0.75, C[2] + 1.0], [1.8, 0.5, 1.1], { sym: true }), fn: T(0, -MM, 0.35 * MM) }], { hint: 'Fałd skóry nad powieką: dodatnie = oko „zakryte" (hooded).' });
  add('eyes', 'lid_crease', 'Załamanie powieki (wysokość)', 'mm', -3, 4,
    [{ w: F.ell([C[0], C[1] + 0.55, C[2] + 1.1], [1.5, 0.35, 0.9], { sym: true }), fn: T(0, MM, -0.4 * MM) }]);
  add('eyes', 'epicanthus', 'Fałd nakątny (epicanthus)', '', 0, 10,
    [{ w: F.ell([L.en[0] + 0.25, L.en[1] + 0.3, L.en[2] + 0.1], [0.75, 0.45, 0.6], { sym: true }), fn: LAT(-0.04 * MM, -0.07 * MM, 0.03 * MM) },
     { w: F.ell([C[0] - 0.3, C[1] + 0.6, C[2] + 1.0], [1.3, 0.5, 0.9], { sym: true }), fn: T(0, -0.05 * MM, 0.06 * MM) }]);
  add('eyes', 'eye_bags', 'Worki pod oczami', 'mm', -2, 5,
    [{ w: F.ell([C[0], C[1] - 1.05, C[2] + 0.7], [1.4, 0.45, 0.8], { sym: true }), fn: T(0, -0.2 * MM, MM) }]);
  add('eyes', 'tear_trough', 'Dolina łez', 'mm', -3, 3,
    [{ w: F.ell([C[0] - 0.7, C[1] - 1.35, C[2] + 0.8], [1.0, 0.4, 0.6], { sym: true }), fn: T(0, 0, -MM) }]);
  add('eyes', 'inner_corner', 'Kącik wewnętrzny (wysokość)', 'mm', -3, 3,
    [{ w: F.ell(L.en, [0.6, 0.45, 0.6], { sym: true }), fn: T(0, MM, 0) }]);
  add('eyes', 'outer_corner', 'Kącik zewnętrzny (wysokość)', 'mm', -3, 3,
    [{ w: F.ell(L.ex, [0.7, 0.5, 0.7], { sym: true }), fn: T(0, MM, 0) }]);

  // ---------------- NOS ----------------
  const noseM = F.mul(F.ell([0, 1.3, 11.4], [2.3, 3.4, 2.7], { inner: 0.35 }), front(8.8, 10.0));
  add('nose', 'nose_length', 'Długość nosa (n–sn)', 'mm', -8, 10,
    [{ w: F.mul(noseM, F.ys(3.9, 0.6)), fn: T(0, -MM, 0) }], { hint: 'Norma u mężczyzn ok. 53 mm.' });
  add('nose', 'nose_proj', 'Wysunięcie czubka (prn)', 'mm', -6, 8,
    [{ w: F.mul(F.ell([0, 0.2, 12.8], [1.9, 2.3, 2.2], { inner: 0.2 }), front(9.5, 10.5)), fn: T(0, 0, MM) }]);
  add('nose', 'dorsum', 'Grzbiet (siodełkowy ↔ garb)', 'mm', -4, 5,
    [{ w: F.ell([0, 2.1, 12.0], [0.95, 1.25, 1.1], { inner: 0.1 }), fn: T(0, 0, MM) }]);
  add('nose', 'radix', 'Nasada nosa (głęboka ↔ wysoka)', 'mm', -4, 5,
    [{ w: F.ell([0, 3.9, 10.7], [1.1, 1.0, 1.0], { inner: 0.1 }), fn: T(0, 0, MM) }]);
  add('nose', 'radix_height', 'Nasada: wysokość (nasion)', 'mm', -5, 5,
    [{ w: F.ell([0, 4.1, 10.6], [1.3, 1.3, 1.2], { inner: 0.1 }), fn: T(0, MM, 0) }]);
  add('nose', 'bridge_w', 'Szerokość grzbietu', 'mm', -5, 6,
    [{ w: F.mul(F.ell([0, 2.4, 11.4], [1.7, 1.9, 1.7], { inner: 0.2 }), front(9.4, 10.4)), fn: SCX(MM / 1.6) }]);
  add('nose', 'alar_w', 'Szerokość skrzydełek (al–al)', 'mm', -6, 10,
    [{ w: F.ell([1.55, -0.5, 10.5], [1.05, 0.95, 1.05], { sym: true }), fn: LAT(0.5 * MM) }], { hint: 'Norma u mężczyzn ok. 35 mm.' });
  add('nose', 'alar_flare', 'Rozchylenie nozdrzy', 'mm', -3, 4,
    [{ w: F.ell([1.45, -0.95, 10.6], [0.8, 0.55, 0.8], { sym: true }), fn: LAT(0.5 * MM, 0, -0.2 * MM) }]);
  add('nose', 'tip_rot', 'Czubek: opadający ↔ zadarty', '°', -15, 20,
    [{ w: F.mul(F.ell([0, -0.3, 12.3], [1.5, 1.4, 1.7], { inner: 0.2 }), front(10, 11)), fn: ROTX(DEG, [0, 0.6, 11.0]) }], { hint: 'Kąt nosowo-wargowy: dodatnie = zadarty.' });
  add('nose', 'tip_size', 'Czubek: wielkość (bulwiasty)', '%', -25, 35,
    [{ w: F.ell([0, 0.1, 12.6], [1.15, 1.1, 1.1], { inner: 0.2 }), fn: SC(0.01, [0, 0.1, 12.2]) }]);
  add('nose', 'tip_w', 'Czubek: szerokość', 'mm', -4, 5,
    [{ w: F.ell([0, 0.1, 12.6], [1.2, 1.0, 1.0], { inner: 0.2 }), fn: SCX(MM / 1.4) }]);
  add('nose', 'columella', 'Kolumienka (ukryta ↔ widoczna)', 'mm', -2, 3,
    [{ w: F.ell([0, -0.95, 11.7], [0.55, 0.4, 0.7]), fn: T(0, -MM, 0) }]);
  add('nose', 'nostril_h', 'Skrzydełka: wysokość osadzenia', 'mm', -3, 3,
    [{ w: F.ell([1.6, -0.6, 10.3], [0.9, 0.8, 0.9], { sym: true }), fn: T(0, MM, 0) }]);

  // ---------------- POLICZKI ----------------
  add('cheeks', 'bizyg', 'Szerokość kości policzkowych (zy–zy)', 'mm', -12, 12,
    [{ w: F.ell([6.7, 2.6, 4.6], [1.7, 1.8, 3.0], { sym: true, inner: 0.15 }), fn: LAT(0.5 * MM) }], { hint: 'Szerokość dwujarzmowa; norma ok. 14 cm (miękkie tkanki).' });
  add('cheeks', 'cheek_proj', 'Kości policzkowe: wysunięcie', 'mm', -5, 7,
    [{ w: F.ell([4.8, 2.2, 8.1], [1.7, 1.2, 1.5], { sym: true }), fn: LAT(0.3 * MM, 0.1 * MM, MM) }]);
  add('cheeks', 'cheek_height', 'Kości policzkowe: wysokość', 'mm', -6, 6,
    [{ w: F.ell([5.5, 2.4, 6.8], [2.0, 1.4, 2.3], { sym: true }), fn: T(0, MM, 0) }]);
  add('cheeks', 'malar_fat', 'Poduszka jarzmowa (pełność pod okiem)', 'mm', -3, 6,
    [{ w: F.ell([3.7, 0.7, 9.6], [1.6, 1.4, 1.4], { sym: true }), fn: LAT(0.2 * MM, 0, MM) }], { hint: 'Jak „siedzą" policzki: z wiekiem opada.' });
  add('cheeks', 'buccal', 'Policzki: zapadnięte ↔ pełne', 'mm', -6, 8,
    [{ w: F.ell([5.2, -1.8, 7.2], [1.7, 1.9, 2.3], { sym: true }), fn: LAT(0.8 * MM, 0, 0.45 * MM) }]);
  add('cheeks', 'submalar', 'Dół podjarzmowy (cień pod kością)', 'mm', -4, 4,
    [{ w: F.ell([5.0, 0.2, 7.6], [1.3, 0.9, 1.6], { sym: true }), fn: LAT(-0.6 * MM, 0, -0.6 * MM) }]);
  add('cheeks', 'nasolabial', 'Bruzda nosowo-wargowa', 'mm', -2, 4,
    [{ w: F.ell([2.35, -1.7, 10.7], [0.45, 1.3, 0.6], { sym: true }), fn: T(0, 0, -MM) },
     { w: F.ell([3.0, -1.4, 10.0], [0.7, 1.4, 0.8], { sym: true }), fn: T(0, 0, 0.5 * MM) }]);

  // ---------------- SZCZĘKA (MAXILLA) ----------------
  add('maxilla', 'midface_proj', 'Wysunięcie szczęki (środkowa część twarzy)', 'mm', -8, 8,
    [{ w: F.mul(F.ell([0, -1.4, 10.6], [3.8, 2.6, 3.2], { inner: 0.25 }), F.upper), fn: T(0, 0, MM) }], { hint: 'Szczęka cofnięta (retruzja) ↔ wysunięta; zabiera nasadę nosa i wargę górną.' });
  add('maxilla', 'midface_h', 'Wysokość środkowej części twarzy', 'mm', -8, 10,
    [{ w: F.mul(F.ys(3.0, 0.2), neckFade), fn: T(0, -MM, 0) }], { hint: 'Wszystko poniżej oczu w dół: dłuższa twarz.' });
  add('maxilla', 'maxilla_w', 'Szerokość szczęki', 'mm', -8, 8,
    [{ w: F.ell([3.4, -1.6, 9.6], [2.0, 2.0, 2.3], { sym: true }), fn: LAT(0.5 * MM) }]);
  add('maxilla', 'paranasal', 'Okolica przynosowa (płaska ↔ pełna)', 'mm', -4, 4,
    [{ w: F.ell([2.3, -0.3, 10.4], [1.0, 1.0, 1.0], { sym: true }), fn: T(0, 0, MM) }]);

  // ---------------- USTA ----------------
  const mouthM = F.ell([0, -3.4, 11.1], [3.4, 1.7, 1.7], { inner: 0.3 });
  add('mouth', 'mouth_w', 'Szerokość ust (ch–ch)', 'mm', -10, 12,
    [{ w: mouthM, fn: SCX(0.5 * MM / 2.53) }], { hint: 'Norma u mężczyzn ok. 54 mm.' });
  add('mouth', 'ul_h', 'Warga górna: czerwień (cienka ↔ pełna)', 'mm', -4, 5,
    [{ w: F.mul(F.ell([0, -2.65, 11.7], [2.4, 0.5, 0.9]), F.upper), fn: T(0, MM, 0.35 * MM) }]);
  add('mouth', 'll_h', 'Warga dolna: czerwień (cienka ↔ pełna)', 'mm', -4, 5,
    [{ w: F.mul(F.ell([0, -4.15, 11.5], [2.3, 0.55, 0.9]), F.lower), fn: T(0, -MM, 0.35 * MM) }]);
  add('mouth', 'lip_proj', 'Wysunięcie warg', 'mm', -5, 5,
    [{ w: F.ell([0, -3.3, 11.4], [2.6, 1.6, 1.2], { inner: 0.2 }), fn: T(0, 0, MM) }]);
  add('mouth', 'ul_proj', 'Warga górna: wysunięcie', 'mm', -4, 4,
    [{ w: F.mul(F.ell([0, -2.8, 11.6], [2.4, 0.9, 1.0]), F.upper), fn: T(0, 0, MM) }]);
  add('mouth', 'll_proj', 'Warga dolna: wysunięcie', 'mm', -4, 4,
    [{ w: F.mul(F.ell([0, -4.0, 11.4], [2.3, 0.9, 1.0]), F.lower), fn: T(0, 0, MM) }]);
  add('mouth', 'cupid', 'Łuk Kupidyna', 'mm', -1.5, 2.5,
    [{ w: F.mul(F.ell([0.62, -2.45, 11.75], [0.38, 0.32, 0.6], { sym: true }), F.upper), fn: T(0, MM, 0) },
     { w: F.mul(F.ell([0, -2.5, 11.85], [0.28, 0.3, 0.6]), F.upper), fn: T(0, -0.6 * MM, 0) }]);
  add('mouth', 'philtrum_len', 'Długość rynienki (sn–ls)', 'mm', -5, 8,
    [{ w: F.mul(F.ys(-1.0, -2.25), F.zs(-2, 6), neckFade), fn: T(0, -MM, 0) }], { hint: 'Usta i wszystko poniżej w dół; norma ok. 15 mm.' });
  add('mouth', 'philtrum_depth', 'Rynienka: głębokość', 'mm', -1.5, 2,
    [{ w: F.mul(F.ell([0, -1.85, 11.65], [0.32, 0.55, 0.4]), F.upper), fn: T(0, 0, -MM) },
     { w: F.mul(F.ell([0.38, -1.85, 11.6], [0.2, 0.55, 0.4], { sym: true }), F.upper), fn: T(0, 0, 0.6 * MM) }]);
  add('mouth', 'corners', 'Kąciki ust (w dół ↔ w górę)', 'mm', -3, 3,
    [{ w: F.ell(L.ch, [0.65, 0.55, 0.65], { sym: true }), fn: T(0, MM, 0) }]);
  add('mouth', 'lips_vol', 'Objętość warg', '%', -30, 40,
    [{ w: F.ell([0, -3.4, 11.4], [2.5, 1.2, 1.0], { inner: 0.3 }), fn: (i, s, p) => [0, (p[1] + 3.35) * 0.006, 0.004] }]);

  // ---------------- ŻUCHWA I BRODA ----------------
  const lowerFront = F.mul(F.lower, F.zs(-1.5, 6), neckFade);
  add('jaw', 'bigonial', 'Szerokość żuchwy (go–go)', 'mm', -15, 15,
    [{ w: F.ell([5.9, -4.4, 3.0], [2.1, 2.6, 3.1], { sym: true, inner: 0.15 }), fn: LAT(0.5 * MM) }], { hint: 'Szerokość międzykątowa; norma ok. 11 cm (miękkie tkanki).' });
  add('jaw', 'gonial', 'Kąt żuchwy (ostry ↔ rozwarty)', '°', -12, 12,
    [{ w: F.ell([5.9, -4.6, 2.4], [1.7, 1.9, 1.9], { sym: true }), fn: T(0, 0.055 * MM * 10, 0.055 * MM * 10) }], { hint: 'Ujemne = kwadratowy, wyraźny kąt; dodatnie = łagodny, zaokrąglony.' });
  add('jaw', 'ramus', 'Wysokość gałęzi żuchwy', 'mm', -8, 10,
    [{ w: F.ell([5.9, -4.8, 2.6], [2.1, 1.8, 2.6], { sym: true, inner: 0.15 }), fn: T(0, -MM, 0) }]);
  add('jaw', 'mand_proj', 'Wysunięcie żuchwy (cofnięta ↔ przodozgryz)', 'mm', -8, 10,
    [{ w: F.mul(lowerFront, F.ys(-2.9, -4.6)), fn: T(0, 0, MM) }]);
  add('jaw', 'lower_face_h', 'Wysokość dolnej części twarzy (sto–me)', 'mm', -8, 10,
    [{ w: F.mul(F.lower, F.ys(-3.6, -7.2), neckFade), fn: T(0, -MM, 0) }]);
  add('jaw', 'jaw_line', 'Linia żuchwy (miękka ↔ wyrazista)', 'mm', -3, 4,
    [{ w: F.ell([4.4, -7.3, 6.0], [3.0, 1.0, 2.6], { sym: true }), fn: T(0, 0.6 * MM, -0.6 * MM) },
     { w: F.ell([4.8, -5.9, 6.6], [2.6, 0.8, 2.2], { sym: true }), fn: LAT(0.3 * MM, 0, 0.2 * MM) }]);
  add('jaw', 'chin_proj', 'Broda: wysunięcie (pg)', 'mm', -8, 10,
    [{ w: F.ell([0, -6.3, 10.9], [2.3, 1.7, 1.7], { inner: 0.2 }), fn: T(0, 0, MM) }]);
  add('jaw', 'chin_h', 'Broda: wysokość', 'mm', -6, 8,
    [{ w: F.mul(F.ell([0, -7.2, 9.8], [2.6, 1.6, 2.2], { inner: 0.2 }), F.lower), fn: T(0, -MM, 0) }]);
  add('jaw', 'chin_w', 'Broda: szerokość', 'mm', -8, 10,
    [{ w: F.ell([1.6, -6.7, 10.2], [1.4, 1.6, 1.8], { sym: true }), fn: LAT(0.5 * MM) }]);
  add('jaw', 'chin_square', 'Broda: zaokrąglona ↔ kwadratowa', 'mm', -3, 4,
    [{ w: F.ell([1.9, -7.2, 9.6], [0.9, 0.9, 1.1], { sym: true }), fn: LAT(0.5 * MM, -0.3 * MM, 0.4 * MM) }]);
  add('jaw', 'chin_cleft', 'Broda: dołek', 'mm', 0, 3,
    [{ w: F.ell([0, -6.5, 11.0], [0.3, 0.9, 0.5]), fn: T(0, 0, -MM) }]);
  add('jaw', 'mentolabial', 'Bruzda bródkowo-wargowa', 'mm', -3, 3,
    [{ w: F.ell([0, -5.3, 10.95], [1.5, 0.5, 0.8]), fn: T(0, 0, -MM) }]);

  // ---------------- USZY ----------------
  // ucho = 1, wokół korzenia łagodne wygaszenie (geodezyjnie 2 cm), żeby skóra przy uchu szła za nim
  const earVerts = []; for (let i = 0; i < F.S; i++) if (F.ict.isEar[i]) earVerts.push(i);
  const ear = F.max(F.ear(), F.geo(earVerts, 2.0));
  const er = [7.0, 1.0, 0.6];
  add('ears', 'ear_size', 'Wielkość uszu', '%', -20, 25, [{ w: ear, fn: SC(0.01, er) }], { ear: true });
  add('ears', 'ear_prot', 'Odstawanie uszu', '°', -10, 25, [{ w: ear, fn: ROTY(-DEG, [6.9, 0, 0.9]) }], { ear: true });
  add('ears', 'ear_height', 'Wysokość uszu', 'mm', -10, 10, [{ w: ear, fn: T(0, MM, 0) }], { ear: true });
  add('ears', 'ear_pos', 'Uszy: przód ↔ tył', 'mm', -8, 8, [{ w: ear, fn: T(0, 0, -MM) }], { ear: true });
  add('ears', 'ear_rot', 'Nachylenie uszu', '°', -15, 15, [{ w: ear, fn: ROTX(DEG, er) }], { ear: true });
  add('ears', 'ear_lobe', 'Płatek (mały ↔ duży)', 'mm', -4, 6,
    [{ w: F.mul(F.ear(), F.ys(-0.3, -2.3)), fn: T(0, -MM, 0) }], { ear: true });
  add('ears', 'ear_w', 'Szerokość małżowiny', '%', -20, 25,
    [{ w: ear, fn: (i, s, p) => [0, 0, (p[2] - er[2]) * 0.01] }], { ear: true });

  // ---------------- SZYJA ----------------
  add('neck', 'neck_w', 'Grubość szyi', 'mm', -20, 25,
    [{ w: F.mul(F.ys(-7.5, -11), F.ys(-19.5, -17.5)), fn: (i, s, p) => [p[0] / 6 * 0.5 * MM, 0, (p[2] + 0.5) / 6 * 0.5 * MM] }]);
  add('neck', 'adams', 'Jabłko Adama', 'mm', -3, 6,
    [{ w: F.ell([0, -11.8, 6.5], [1.0, 1.3, 1.2], { inner: 0.1 }), fn: T(0, 0, MM) }]);
  add('neck', 'neck_slope', 'Pochylenie szyi', '°', -10, 10,
    [{ w: F.ys(-8, -19), fn: ROTX(DEG, [0, -8, 0]) }]);

  // ---------------- TKANKI I WIEK ----------------
  add('tissue', 'face_fat', 'Tkanka tłuszczowa twarzy', 'mm', -4, 10,
    [{ w: F.max(F.ell([4.6, -2.5, 7.5], [2.6, 3.0, 3.2], { sym: true, inner: 0.2 }), F.ell([0, -9.0, 6.0], [4.0, 2.0, 3.0], { inner: 0.2 })), fn: 'normal' }]);
  add('tissue', 'submental', 'Podbródek (drugi podbródek)', 'mm', -3, 12,
    [{ w: F.ell([0, -9.2, 6.6], [3.2, 1.5, 2.3], { inner: 0.2 }), fn: T(0, -0.6 * MM, 0.5 * MM) }]);
  add('tissue', 'jowls', 'Chomiki (opadnięte policzki)', 'mm', 0, 8,
    [{ w: F.ell([4.3, -6.0, 7.6], [1.4, 1.2, 1.4], { sym: true }), fn: LAT(0.3 * MM, -0.6 * MM, 0.2 * MM) }]);
  // wiek: kompozyt zmian starczych (ustawiany suwakiem Wiek: 0 przy 25 l., 1 przy 80 l.)
  add('tissue', 'age_geo', 'Wiek – geometria', '', 0, 1, [
    { w: F.ell([4.0, 5.9, 9.4], [1.6, 0.8, 1.5], { sym: true }), fn: T(0, -3 * MM, 0) },                       // opadanie brwi (bocznie)
    { w: F.ell([C[0] + 0.3, C[1] + 0.7, C[2] + 1.0], [1.6, 0.45, 1.0], { sym: true }), fn: T(0, -1.6 * MM, 0.4 * MM) }, // nawis powieki
    { w: F.ell([C[0] - 0.6, C[1] - 1.35, C[2] + 0.8], [1.1, 0.4, 0.6], { sym: true }), fn: T(0, 0, -1.6 * MM) },  // dolina łez
    { w: F.ell([C[0], C[1] - 1.05, C[2] + 0.7], [1.3, 0.4, 0.7], { sym: true }), fn: T(0, -0.3 * MM, 1.4 * MM) }, // worki
    { w: F.ell([3.8, 0.8, 9.5], [1.6, 1.3, 1.4], { sym: true }), fn: T(0, -4 * MM, -1.2 * MM) },                  // opadanie poduszki jarzmowej
    { w: F.ell([3.0, -1.6, 10.2], [0.8, 1.5, 0.9], { sym: true }), fn: T(0, -0.8 * MM, 1.4 * MM) },               // wał nosowo-wargowy
    { w: F.ell([4.3, -6.0, 7.6], [1.5, 1.3, 1.5], { sym: true }), fn: LAT(1.2 * MM, -3.5 * MM, 0.8 * MM) },       // chomiki
    { w: F.ell([5.8, 6.3, 5.4], [1.4, 2.0, 2.0], { sym: true }), fn: LAT(-1.5 * MM) },                            // zapadnięte skronie
    { w: F.ell([0, -0.2, 12.4], [1.4, 1.4, 1.6], { inner: 0.2 }), fn: T(0, -2.0 * MM, 0.5 * MM) },                // opadający czubek nosa
    { w: F.mul(F.ell([0, -2.65, 11.7], [2.4, 0.5, 0.9]), F.upper), fn: T(0, -1.0 * MM, -0.8 * MM) },              // cieńsza warga górna
    { w: F.mul(F.ell([0, -4.15, 11.5], [2.3, 0.5, 0.9]), F.lower), fn: T(0, 0.6 * MM, -0.5 * MM) },               // cieńsza warga dolna
    { w: F.ell(L.ch, [0.6, 0.5, 0.6], { sym: true }), fn: T(0, -1.2 * MM, 0) },                                     // kąciki w dół
    { w: F.ell([0, -9.2, 6.4], [3.4, 1.6, 2.4], { inner: 0.2 }), fn: T(0, -2.5 * MM, 1.5 * MM) },                // wiotki podbródek
    { w: F.mul(F.ear(), F.ys(1, -2.3)), fn: T(0, -3 * MM, 0) },                                                         // dłuższe uszy (płatki)
  ], { hidden: true, ear: true });

  return D;
}
