// Oczy: proceduralna tęczówka, twardówka z żyłkami, rogówka (przezroczysta część twardówki w UV),
// rzęsy (paski z alfą), cień okluzji przy powiekach. Układ UV jak w ICT-FaceKit / UE Digital Human.
import * as THREE from 'three';

const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// kolor tęczówki: [r,g,b] 0..1 bazowy + drugi kolor przy źrenicy (heterochromia centralna)
export function irisTexture({ base = [0.32, 0.2, 0.11], inner = null, limbus = 0.85, size = 1024 } = {}) {
  const c = canvas(size), g = c.getContext('2d'), cx = size / 2, R = size / 2;
  const col = (k, a = 1) => `rgba(${k.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',')},${a})`;
  const mul = (k, m) => k.map(v => v * m);
  const inn = inner || mul(base, 1.25);
  // tło: gradient promieniowy (zewn. ciemniej, kryza jaśniej)
  const gr = g.createRadialGradient(cx, cx, 0, cx, cx, R);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.16, col(mul(inn, 0.6)));
  gr.addColorStop(0.3, col(inn)); gr.addColorStop(0.42, col(mul(base, 1.1)));
  gr.addColorStop(0.78, col(base)); gr.addColorStop(0.9, col(mul(base, 0.7)));
  gr.addColorStop(0.97, col(mul(base, 0.25 * (2 - limbus)))); gr.addColorStop(1, col(mul(base, 0.15)));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  // włókna promieniste (stroma)
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 2600; i++) {
    const a = rnd() * Math.PI * 2, r0 = R * (0.17 + rnd() * 0.25), r1 = R * (0.55 + rnd() * 0.4);
    const light = rnd() < 0.55, k = light ? mul(base, 1.4 + rnd() * 0.6) : mul(base, 0.35 + rnd() * 0.3);
    g.strokeStyle = col(k, 0.05 + rnd() * 0.12); g.lineWidth = size * (0.0015 + rnd() * 0.004);
    const wob = (rnd() - 0.5) * 0.12;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cx + Math.sin(a) * r0);
    g.quadraticCurveTo(cx + Math.cos(a + wob) * (r0 + r1) / 2, cx + Math.sin(a + wob) * (r0 + r1) / 2, cx + Math.cos(a + wob * 2) * r1, cx + Math.sin(a + wob * 2) * r1);
    g.stroke();
  }
  // krypty (ciemne plamki) i kryza (collarette) – nieregularny pierścień
  for (let i = 0; i < 160; i++) {
    const a = rnd() * Math.PI * 2, r = R * (0.36 + rnd() * 0.45), s = size * (0.006 + rnd() * 0.016);
    g.fillStyle = col(mul(base, 0.3), 0.18 + rnd() * 0.25);
    g.beginPath(); g.ellipse(cx + Math.cos(a) * r, cx + Math.sin(a) * r, s * 0.5, s, a, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = col(mul(inn, 1.5), 0.35); g.lineWidth = size * 0.012;
  g.beginPath();
  for (let i = 0; i <= 120; i++) {
    const a = i / 120 * Math.PI * 2, r = R * (0.33 + 0.025 * Math.sin(a * 9 + 1) + 0.015 * Math.sin(a * 23));
    i ? g.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r) : g.moveTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r);
  }
  g.stroke();
  // źrenica + brzeg pigmentowy
  g.fillStyle = '#020202'; g.beginPath(); g.arc(cx, cx, R * 0.165, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(40,20,10,.8)'; g.lineWidth = size * 0.008; g.beginPath(); g.arc(cx, cx, R * 0.17, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function scleraTexture(size = 1024) {
  const c = canvas(size), g = c.getContext('2d'), cx = size / 2;
  const gr = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
  gr.addColorStop(0, '#f2eee8'); gr.addColorStop(0.3, '#eee8e0'); gr.addColorStop(0.6, '#e6d6cc'); gr.addColorStop(1, '#c9a69a');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  // żyłki od brzegu ku rogówce
  for (let i = 0; i < 70; i++) {
    let a = rnd() * Math.PI * 2, r = cx * (0.95 - rnd() * 0.1);
    g.strokeStyle = `rgba(${150 + rnd() * 50 | 0},${30 + rnd() * 30 | 0},${30 + rnd() * 20 | 0},${0.08 + rnd() * 0.22})`;
    g.lineWidth = size * (0.001 + rnd() * 0.002);
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r);
    const end = cx * (0.25 + rnd() * 0.3);
    while (r > end) { r -= size * 0.01; a += (rnd() - 0.5) * 0.08; g.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// rzęsy: w ICT każdy pasek ma U w kaflu UDIM (u=6.5..7 / 6.0..6.5 dla oczu), V w 6 pasmach (3 górne, 3 dolne
// warstwy). Korzeń przy górnej krawędzi pasma (większe v), koniec przy dolnej. Rysujemy obie połówki U.
const LASH_BANDS = [[0.014, 0.154], [0.18, 0.32], [0.346, 0.486], [0.516, 0.656], [0.682, 0.822], [0.848, 0.988]];
function lashTexture(w = 1024, h = 512) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
  LASH_BANDS.forEach(([v0, v1], bi) => {
    const upper = bi >= 3, layer = bi % 3;
    const yRoot = (1 - v1) * h, H = (v1 - v0) * h;
    const count = upper ? [90, 70, 50][layer] : [60, 40, 0][layer];
    for (let i = 0; i < count; i++) {
      const u = 0.01 + rnd() * 0.98, x = u * w;
      // środek powieki dłuższe rzęsy, kąciki krótsze
      const mid = Math.sin(((u % 0.5) / 0.5) * Math.PI);
      const len = H * (upper ? (0.35 + 0.6 * mid) : (0.18 + 0.3 * mid)) * (0.7 + rnd() * 0.3);
      const bend = (rnd() - 0.5) * w * 0.004;
      g.strokeStyle = `rgba(255,255,255,${0.8 + rnd() * 0.2})`;
      let px = x, py = yRoot; const n = 7;
      for (let k = 1; k <= n; k++) {
        const t = k / n, nx = x + bend * t * t, ny = yRoot + len * t;
        g.lineWidth = Math.max(1.2, (upper ? 3.6 : 2.6) * (1 - t * 0.7));
        g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny;
      }
    }
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function makeEyeMaterials() {
  const irisMap = irisTexture();
  const iris = new THREE.MeshPhysicalMaterial({ map: irisMap, roughness: 0.55 });
  // twardówka + rogówka: rogówka (uv r < ~0.11) przezroczysta i błyszcząca
  const sclera = new THREE.MeshPhysicalMaterial({ map: scleraTexture(), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true });
  sclera.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float cr = length(vMapUv - vec2(0.5));
      float cornea = 1.0 - smoothstep(0.095, 0.118, cr);
      diffuseColor.a *= 1.0 - cornea * 0.985;`);
  };
  sclera.customProgramCacheKey = () => 'sclera1';
  const lashes = new THREE.MeshLambertMaterial({ alphaMap: lashTexture(), alphaTest: 0.12, alphaToCoverage: true, side: THREE.DoubleSide, color: 0x0b0806 }) // bez połysku: przy ostrym kącie Fresnel bielił paski;
  // okluzja: ciemny, miękki pas przy linii powiek (v = 0.5), zanika w górę/dół i na końcach
  const occlusion = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false });
  occlusion.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvU = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        float dv = abs(vU.y - 0.5) * 2.0;
        float a = 0.55 * (1.0 - smoothstep(0.0, 0.85, dv)) * smoothstep(0.0, 0.12, vU.x) * smoothstep(0.0, 0.12, 1.0 - vU.x);
        gl_FragColor = vec4(0.03, 0.015, 0.01, a);`);
  };
  occlusion.customProgramCacheKey = () => 'occl1';
  return { iris, irisMap, sclera, lashes, occlusion };
}
