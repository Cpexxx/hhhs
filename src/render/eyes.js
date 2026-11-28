// Oczy: proceduralna tęczówka, twardówka z żyłkami, rogówka (przezroczysta część twardówki w UV),
// rzęsy (paski z alfą), cień okluzji przy powiekach. Układ UV jak w ICT-FaceKit / UE Digital Human.
import * as THREE from 'three';

const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// ---- tęczówka: generowana per piksel we współrzędnych biegunowych UV siatki ICT ----
// W UV tęczówki ICT: brzeg źrenicy ~ r 0.205, rąbek (limbus) ~ r 0.465, środek = tunel źrenicy (geometria).
const IR0 = 0.205, IR1 = 0.465;
function hash2(x, y) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise2(x, y, px = 0) { // px > 0: okresowe w x (kąt)
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = i => px ? ((i % px) + px) % px : i;
  const a = hash2(w(xi), yi), b = hash2(w(xi + 1), yi), c = hash2(w(xi), yi + 1), d = hash2(w(xi + 1), yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
// base: kolor zrębu (liniowy 0..1), inner: kolor strefy przyźrenicznej (np. złota obwódka w zielonych/niebieskich)
export function irisTexture({ base = [0.16, 0.08, 0.035], inner = null, size = 1024, seed = 1 } = {}) {
  const c = canvas(size), g = c.getContext('2d'), img = g.createImageData(size, size), D = img.data;
  const lum = base[0] * 0.3 + base[1] * 0.59 + base[2] * 0.11;
  const light = lum > 0.25;                         // jasne oczy (niebieskie/szare/zielone): włókna jaśniejsze, kontrast większy
  const inn = inner || (light ? [base[0] * 1.15 + 0.05, base[1] * 1.05 + 0.02, base[2] * 0.75] : base.map(v => v * 0.62));
  const S = seed * 131;
  const toS = v => Math.round(255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2));
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size - 0.5, y = (j + 0.5) / size - 0.5, r = Math.hypot(x, y), th = Math.atan2(y, x) / (2 * Math.PI) + 0.5;
    const t = (r - IR0) / (IR1 - IR0);               // 0 brzeg źrenicy .. 1 rąbek
    let col;
    if (t < -0.05) col = [0.012, 0.01, 0.01];        // źrenica (i tak geometria)
    else {
      // kryza (collarette) – falisty pierścień oddzielający strefę źrenicy od rzęskowej
      const coll = 0.3 + 0.05 * vnoise2(th * 18, S, 18) + 0.025 * vnoise2(th * 47, S + 3, 47);
      // włókna promieniste (beleczki): szum o wysokiej częstotliwości w kącie, niskiej w promieniu, z wypaczeniem
      const warp = 0.012 * vnoise2(th * 9, t * 3 + S, 9);
      const f1 = vnoise2((th + warp) * 260, t * 2.2 + S, 260), f2 = vnoise2((th - warp) * 520, t * 4 + S + 7, 520), f3 = vnoise2(th * 90, t * 1.5 + S + 11, 90);
      let fib = 0.55 * f1 + 0.3 * f2 + 0.25 * f3;
      // krypty (ciemne zagłębienia) po obu stronach kryzy
      const cr = vnoise2(th * 34, t * 5 + S + 20, 34) * 0.6 + vnoise2(th * 70, t * 9 + S + 21, 70) * 0.4;
      const crypt = sm(0.25, 0.55, cr) * (1 - sm(0.15, 0.1, Math.abs(t - coll - 0.12))) * sm(0.1, 0.2, t) * (1 - sm(0.7, 0.85, t));
      // bruzdy skurczowe (koncentryczne, przerywane) w strefie rzęskowej
      let fur = 0;
      for (const rr of [0.62, 0.74, 0.86]) fur += Math.exp(-(((t - rr - 0.015 * vnoise2(th * 25, rr * 10 + S, 25)) / 0.012) ** 2)) * sm(-0.1, 0.4, vnoise2(th * 11, rr * 7 + S, 11));
      // mieszanie kolorów stref
      const kIn = 1 - sm(coll - 0.04, coll + 0.05, t);
      col = base.map((v, k) => v * (1 - kIn) + inn[k] * kIn);
      // włókna: jasne beleczki i ciemne przerwy
      const fibAmp = light ? 0.7 : 0.55;
      col = col.map((v, k) => v * (1 + fib * fibAmp * (light ? 1.15 : 1)) + (light ? Math.max(0, fib) * 0.05 : 0));
      // kryza jaśniejsza i wyraźniejsza
      const cw = Math.exp(-(((t - coll) / 0.035) ** 2));
      col = col.map((v, k) => v * (1 + cw * (light ? 0.4 : 0.22)));
      col = col.map(v => v * (1 - 0.55 * crypt) * (1 - 0.35 * fur));
      // obwódka przyźreniczna (ciemny brzeg pigmentu)
      const ruff = 1 - sm(0.0, 0.035, t);
      col = col.map((v, k) => v * (1 - 0.5 * ruff));
      // pierścień rąbka – ciemny, miękki
      const limb = sm(0.78, 1.02, t);
      col = col.map(v => v * (1 - 0.82 * limb));
      // drobne plamki pigmentu
      const nv = hash2(i + S, j);
      if (nv > 0.9985 && t > 0.15 && t < 0.85) col = col.map((v, k) => v * 0.5 + [0.12, 0.06, 0.02][k] * 0.5);
    }
    const o = 4 * (j * size + i); D[o] = toS(col[0]); D[o + 1] = toS(col[1]); D[o + 2] = toS(col[2]); D[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}

function scleraTexture(size = 1024) {
  // UV twardówki: środek = szczyt rogówki, rąbek ~ r 0.118, kąciki oka widoczne do ~ r 0.25
  const c = canvas(size), g = c.getContext('2d'), cx = size / 2;
  const gr = g.createRadialGradient(cx, cx, 0, cx, cx, cx);
  gr.addColorStop(0, '#f1eee9'); gr.addColorStop(0.24, '#efebe5'); gr.addColorStop(0.32, '#e9e2da');
  gr.addColorStop(0.42, '#e2d3c8'); gr.addColorStop(0.54, '#d8bcae'); gr.addColorStop(0.7, '#c49b8e'); gr.addColorStop(1, '#a87c72');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  // delikatne plamy (nierówna biel)
  for (let i = 0; i < 260; i++) {
    const a = rnd() * 6.283, r = cx * (0.26 + rnd() * 0.5), s = size * (0.01 + rnd() * 0.03);
    g.fillStyle = `rgba(${200 + rnd() * 30 | 0},${160 + rnd() * 30 | 0},${140 + rnd() * 30 | 0},${0.03 + rnd() * 0.05})`;
    g.beginPath(); g.arc(cx + Math.cos(a) * r, cx + Math.sin(a) * r, s, 0, 6.283); g.fill();
  }
  // naczynia spojówki: od brzegu ku rąbkowi, rozgałęziające się, cieńsze i jaśniejsze bliżej rogówki
  const vessel = (a, r, w, alpha, depth) => {
    g.lineCap = 'round';
    let x = cx + Math.cos(a) * r, y = cx + Math.sin(a) * r, dir = a + Math.PI + (rnd() - 0.5) * 0.6;
    const end = cx * (0.25 + rnd() * 0.12);
    for (let k = 0; k < 120 && r > end; k++) {
      const step = size * 0.006; dir += (rnd() - 0.5) * 0.45;
      const nx = x + Math.cos(dir) * step, ny = y + Math.sin(dir) * step;
      const rr = Math.hypot(nx - cx, ny - cx); if (rr > r + step * 0.3) dir += (Math.atan2(cx - y, cx - x) - dir) * 0.3;
      const k2 = Math.min(1, (rr / cx - 0.25) / 0.4);
      g.strokeStyle = `rgba(${150 + rnd() * 40 | 0},${28 + rnd() * 20 | 0},${30 + rnd() * 18 | 0},${alpha * (0.35 + 0.65 * k2)})`;
      g.lineWidth = w * (0.4 + 0.6 * k2);
      g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      x = nx; y = ny; r = rr;
      if (depth < 2 && rnd() < 0.05) vessel(Math.atan2(y - cx, x - cx), r, w * 0.65, alpha * 0.8, depth + 1);
    }
  };
  for (let i = 0; i < 46; i++) vessel(rnd() * 6.283, cx * (0.75 + rnd() * 0.2), size * (0.0018 + rnd() * 0.0022), 0.2 + rnd() * 0.3, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// rzęsy: w ICT każdy pasek ma U w kaflu UDIM (u=6.5..7 / 6.0..6.5 dla oczu), V w 6 pasmach (3 górne, 3 dolne
// warstwy). Korzeń przy górnej krawędzi pasma (większe v), koniec przy dolnej. Rysujemy obie połówki U.
const LASH_BANDS = [[0.014, 0.154], [0.18, 0.32], [0.346, 0.486], [0.516, 0.656], [0.682, 0.822], [0.848, 0.988]];
function lashTexture(w = 2048, h = 1024) {
  const c = canvas(w, h), g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
  LASH_BANDS.forEach(([v0, v1], bi) => {
    const upper = bi >= 3, layer = bi % 3;
    const yRoot = (1 - v1) * h, H = (v1 - v0) * h;
    const count = upper ? [130, 100, 70][layer] : [90, 60, 0][layer];
    // kępki: końce sąsiednich rzęs zbiegają się
    let clumpX = 0, clumpLeft = 0;
    for (let i = 0; i < count; i++) {
      const u = 0.012 + (i + rnd() * 0.9) / count * 0.976, x = u * w;
      const half = (u % 0.5) / 0.5, mid = Math.sin(half * Math.PI);
      const len = H * (upper ? (0.32 + 0.66 * Math.pow(mid, 0.7)) : (0.22 + 0.45 * mid)) * (0.72 + rnd() * 0.32);
      if (clumpLeft <= 0) { clumpX = x + (rnd() - 0.5) * w * 0.006; clumpLeft = 2 + (rnd() * 3 | 0); } clumpLeft--;
      const tipX = x + (clumpX - x) * 0.6 + (rnd() - 0.5) * w * 0.002 + (upper ? (half - 0.5) * w * 0.006 : 0);
      const a = 0.75 + rnd() * 0.25;
      let px = x, py = yRoot; const n = 10;
      for (let k = 1; k <= n; k++) {
        const t = k / n, nx = x + (tipX - x) * t * t, ny = yRoot + len * t;
        g.strokeStyle = `rgba(255,255,255,${a * (1 - 0.3 * t)})`;
        g.lineWidth = Math.max(1.1, (upper ? 5.2 : 3.4) * Math.pow(1 - t, 0.8) + 0.8);
        g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny;
      }
    }
  });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// materiał „tylko odbicie": rozproszone × alfa + pełne odbicie (rogówka, film łzowy)
function specularOverlay(sh) {
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <opaque_fragment>', `
      vec3 dPart = totalDiffuse + totalEmissiveRadiance;
      vec3 sPart = max(outgoingLight - dPart, vec3(0.0));
      gl_FragColor = vec4(dPart * diffuseColor.a + sPart, diffuseColor.a);`)
    .replace('#include <premultiplied_alpha_fragment>', '');
}

// jednolite oczy: uniformy wspólne (oś oka, szczyt rogówki – aktualizowane po deformacji)
export const EYE_U = {
  uApexL: { value: new THREE.Vector3(3.24, 3.61, 9.65) }, uApexR: { value: new THREE.Vector3(-3.24, 3.61, 9.65) },
  uAxisL: { value: new THREE.Vector3(0.036, -0.005, 0.999).normalize() }, uAxisR: { value: new THREE.Vector3(-0.036, -0.005, 0.999).normalize() },
  uCornea: { value: 1 }, uLimbus: { value: 1 },
};

export function makeEyeMaterials() {
  const irisMap = irisTexture();
  // --- tęczówka: załamanie w rogówce (n = 1.376) przesuwa i powiększa obraz tęczówki zależnie od kąta patrzenia ---
  const iris = new THREE.MeshPhysicalMaterial({ map: irisMap, roughness: 0.62, specularIntensity: 0.3 });
  iris.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, EYE_U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWp; uniform vec3 uApexL, uApexR, uAxisL, uAxisR; uniform float uCornea;`)
      .replace('#include <map_fragment>', `
      vec2 irisUv = vMapUv; float irisShade = 1.0;
      {
        bool L = vWp.x > 0.0; vec3 A = L ? uAxisL : uAxisR, C = L ? uApexL : uApexR;
        vec3 d = vWp - C; float ax = dot(d, A); vec3 lat = d - A * ax; float r = length(lat);
        float h = max(0.0, -0.6 * r * r - ax);                 // grubość komory przedniej nad punktem
        vec3 V = normalize(cameraPosition - vWp);
        float ci = clamp(dot(V, A), 0.08, 1.0), si = sqrt(1.0 - ci * ci), st = si / 1.376, ct = sqrt(1.0 - st * st);
        vec3 Vt = V - A * dot(V, A); vec3 dir = si > 1e-4 ? Vt / si : vec3(0.0);
        vec3 off = dir * h * (si / ci - st / ct) * uCornea;
        vec3 dp1 = dFdx(vWp), dp2 = dFdy(vWp); vec2 du1 = dFdx(vMapUv), du2 = dFdy(vMapUv);
        float a11 = dot(dp1, dp1), a12 = dot(dp1, dp2), a22 = dot(dp2, dp2), det = a11 * a22 - a12 * a12;
        if (det > 1e-14) { vec2 b = vec2(dot(off, dp1), dot(off, dp2)); vec2 c = vec2(a22 * b.x - a12 * b.y, a11 * b.y - a12 * b.x) / det; irisUv += du1 * c.x + du2 * c.y; }
        // cień rąbka twardówki na brzegu tęczówki i lekkie przyciemnienie pod kątem
        irisShade = mix(0.55, 1.0, 1.0 - smoothstep(0.5, 0.63, r)) * mix(0.8, 1.0, ci);
      }
      vec4 sampledDiffuseColor = texture2D(map, irisUv);
      diffuseColor *= sampledDiffuseColor; diffuseColor.rgb *= irisShade;`);
  };
  iris.customProgramCacheKey = () => 'iris2';
  // --- twardówka + rogówka: rogówka przezroczysta, ale z pełnym odbiciem (refleksy świateł), miękki rąbek ---
  const sclera = new THREE.MeshPhysicalMaterial({ map: scleraTexture(), roughness: 0.32, specularIntensity: 0.45, clearcoat: 1, clearcoatRoughness: 0.025, transparent: true, premultipliedAlpha: true, envMapIntensity: 0.75 });
  sclera.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, EYE_U);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLimbus;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      float cr = length(vMapUv - vec2(0.5));
      float cornea = 1.0 - smoothstep(0.106, 0.117, cr);
      // rąbek: szarobrązowy, miękki pas na granicy rogówki (widoczny przez przezroczysty brzeg)
      float limb = exp(-pow((cr - 0.119) / 0.0065, 2.0)) * uLimbus;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.29, 0.27) * diffuseColor.rgb, limb * 0.75);
      diffuseColor.a *= 1.0 - cornea;`);
    specularOverlay(sh);
  };
  sclera.customProgramCacheKey = () => 'sclera2';
  // --- film łzowy przy dolnej powiece: tylko odbicie ---
  const fluid = new THREE.MeshPhysicalMaterial({ color: 0xffd8d0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, premultipliedAlpha: true, opacity: 0.08, depthWrite: false, envMapIntensity: 1.5 });
  fluid.onBeforeCompile = sh => specularOverlay(sh);
  fluid.customProgramCacheKey = () => 'fluid2';
  // --- rzęsy: losowe pokrycie (alpha hash) – akumulacja daje miękkie, cienkie włoski ---
  const lashes = new THREE.MeshLambertMaterial({ alphaMap: lashTexture(), alphaHash: true, side: THREE.DoubleSide, color: 0x0a0705 });
  // --- okluzja: cień powieki górnej na gałce (v = 1 górna linia), mniejszy przy dolnej, kąciki ---
  const occlusion = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false });
  occlusion.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvU = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        float top = 1.0 - smoothstep(0.0, 0.42, 1.0 - vU.y);
        float bot = 1.0 - smoothstep(0.0, 0.16, vU.y);
        float side = (1.0 - smoothstep(0.0, 0.14, vU.x)) + (1.0 - smoothstep(0.0, 0.1, 1.0 - vU.x));
        float a = clamp(0.72 * top * top + 0.35 * bot + 0.45 * side, 0.0, 0.85);
        gl_FragColor = vec4(0.04, 0.02, 0.015, a);`);
  };
  occlusion.customProgramCacheKey = () => 'occl2';
  return { iris, irisMap, sclera, lashes, occlusion, fluid };
}
