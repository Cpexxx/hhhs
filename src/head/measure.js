// Pomiary antropometryczne na żywo (cm). Punkty jak u Farkasa, ale wyznaczone na siatce (miękkie tkanki),
// więc porównujemy ze średnią modelu bazowego (średnia ze skanów ICT), a nie z tabelami z literatury.
import { mirrorMap } from './landmarks.js';

export function makeMeasures(ict, Li) {
  const M = mirrorMap(ict);
  const r = i => M[i];
  const d = (P, a, b) => Math.hypot(P[3 * a] - P[3 * b], P[3 * a + 1] - P[3 * b + 1], P[3 * a + 2] - P[3 * b + 2]);
  const dy = (P, a, b) => Math.abs(P[3 * a + 1] - P[3 * b + 1]);
  const items = [
    ['Długość głowy (g–op)', P => d(P, Li.g, Li.op), 19.7],
    ['Szerokość głowy (eu–eu)', P => d(P, Li.eu, r(Li.eu)), 15.5],
    ['Szerokość twarzy (zy–zy)', P => d(P, Li.zy, r(Li.zy)), 13.9],
    ['Szerokość żuchwy (go–go)', P => d(P, Li.go, r(Li.go)), 11.0],
    ['Wysokość twarzy (n–me)', P => d(P, Li.n, Li.me), 12.1],
    ['Górna część (n–sto)', P => dy(P, Li.n, Li.sto), 7.6],
    ['Dolna część (sn–me)', P => d(P, Li.sn, Li.me), 7.2],
    ['Długość nosa (n–sn)', P => d(P, Li.n, Li.sn), 5.3],
    ['Wysunięcie nosa (sn–prn)', P => d(P, Li.sn, Li.prn), 2.0],
    ['Szerokość nosa (al–al)', P => d(P, Li.al, r(Li.al)), 3.5],
    ['Rozstaw oczu (en–en)', P => d(P, Li.en, r(Li.en)), 3.3],
    ['Szpara powiekowa (ex–en)', P => d(P, Li.ex, Li.en), 3.1],
    ['Szerokość ust (ch–ch)', P => d(P, Li.ch, r(Li.ch)), 5.4],
    ['Rynienka (sn–ls)', P => dy(P, Li.sn, Li.ls), 1.5],
    ['Długość ucha', P => d(P, Li.earTop, Li.earLobe), 6.3],
  ];
  const index = [
    ['Wskaźnik głowowy', v => 100 * v[1] / v[0], 79, 'eu–eu / g–op'],
    ['Wskaźnik twarzowy', v => 100 * v[4] / v[2], 88, 'n–me / zy–zy'],
    ['Żuchwa / twarz', v => 100 * v[3] / v[2], 79, 'go–go / zy–zy'],
  ];
  const v0 = items.map(([, f]) => f(ict.base));
  return P => {
    const v = items.map(([, f]) => f(P));
    return {
      rows: items.map(([n], i) => ({ name: n, value: v[i] * 10, norm: v0[i] * 10, unit: 'mm' })),
      idx: index.map(([n, f, , desc]) => ({ name: n, value: f(v), norm: f(v0), desc })),
    };
  };
}
