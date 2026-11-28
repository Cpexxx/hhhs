// Środowisko studyjne do PMREM: ciemne otoczenie + softboxy (klucz, wypełnienie, kontra, odbicie od podłogi).
// Daje kierunkowe światło otoczenia (kontrast zamiast „płaskiej" RoomEnvironment) i ładne odbicia na skórze i oczach.
import * as THREE from 'three';

export function studioScene(preset = 'studio') {
  const s = new THREE.Scene();
  const bg = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: 0x0c0d10, side: THREE.BackSide }));
  s.add(bg);
  const box = (w, h, pos, color, intensity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  const P = {
    studio:   [[14, 18, [22, 16, 26], 0xfff2e6, 5.0], [10, 16, [-28, 4, 18], 0xe8eeff, 1.2], [8, 20, [-12, 14, -30], 0xdfe8ff, 3.0], [30, 10, [0, -30, 10], 0xffe8d8, 0.45]],
    soft:     [[24, 24, [18, 12, 30], 0xffffff, 3.0], [20, 20, [-26, 6, 22], 0xffffff, 2.0], [10, 16, [0, 20, -30], 0xffffff, 1.5], [30, 10, [0, -30, 10], 0xffffff, 0.6]],
    dramatic: [[8, 12, [28, 18, 16], 0xffe2c8, 7.0], [6, 20, [-20, 10, -28], 0xbfd4ff, 4.0], [30, 10, [0, -30, 10], 0x806050, 0.2]],
    daylight: [[60, 30, [0, 40, 0], 0xcfe0ff, 1.6], [20, 20, [30, 20, 20], 0xfff4e0, 4.0], [40, 10, [0, -30, 10], 0xb0a090, 0.7]],
  }[preset] || [];
  for (const b of P) box(...b);
  return s;
}
