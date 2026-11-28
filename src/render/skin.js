// Realistyczna skóra (etap 3): detal proceduralny w shaderze liczony we współrzędnych neutralnej siatki (mm) –
// bez szwów UV, w dowolnej rozdzielczości, idzie za deformacjami. Pory, mikrostruktura, zmarszczki wieku,
// zróżnicowanie albedo (plamki, naczynka, piegi, pieprzyki, plamy starcze), chropowatość regionów,
// imitacja rozpraszania podpowierzchniowego (osobne normalne per kanał + owinięte światło) i prześwit uszu.
import * as THREE from 'three';

// --- kolor skóry z melaniny i podtonu ---
const TONE_ANCHORS = ['#f3d6c6', '#e9c0a6', '#d9a988', '#c48f6b', '#a97751', '#8b5b3b', '#63412b', '#40291b'];
export function toneColor(m, u) {
  const t = Math.min(0.9999, Math.max(0, m)) * (TONE_ANCHORS.length - 1), k = Math.floor(t), f = t - k;
  const a = new THREE.Color(TONE_ANCHORS[k]), b = new THREE.Color(TONE_ANCHORS[k + 1]);
  const c = a.lerp(b, f); // liniowo
  if (u > 0) { c.g *= 1 + 0.035 * u; c.b *= 1 - 0.16 * u; } else { c.g *= 1 + 0.07 * u; c.b *= 1 + 0.02 * u; c.r *= 1 - 0.01 * u; }
  return c;
}
export const TONE_PRESETS = {
  'Bardzo jasna': [0.0, -0.3], 'Jasna': [0.14, 0], 'Jasna oliwkowa': [0.28, 0.6], 'Średnia': [0.42, 0.2],
  'Oliwkowa': [0.55, 0.8], 'Śniada': [0.68, 0.3], 'Ciemna': [0.84, 0.1], 'Bardzo ciemna': [0.97, 0],
};

// --- maski regionów jako atrybuty (neutralne, więc jadą z deformacją) ---
export function skinAttributes(model, rig, skinColor) {
  const ict = model.ict, F = rig.fields, S = F.S, P = ict.base, C = rig.eyes.L.c, L = rig.L;
  const sk = new Float32Array(S * 4), wr = new Float32Array(S * 4), wr2 = new Float32Array(S * 4);
  const e = (c, r, o) => F.ell(c, r, { sym: true, ...o });
  const poreF = F.max(F.ell([0, 1.5, 11.5], [2.2, 3.2, 2.6], { inner: 0.3 }), e([3.6, 0.6, 9.4], [2.4, 2.0, 2.2], { inner: 0.2 }), F.ell([0, 7.5, 9.5], [3.0, 2.0, 3.0]));
  const oilF = F.max(F.ell([0, 7.0, 10.0], [3.0, 2.6, 3.0], { inner: 0.2 }), F.ell([0, 1.5, 11.5], [1.6, 3.4, 2.4], { inner: 0.3 }), F.ell([0, -6.3, 10.8], [1.6, 1.1, 1.3]));
  const thinF = F.max(F.ear(), e([1.5, -0.9, 10.4], [0.6, 0.45, 0.6]));
  const lid = e([C[0], C[1] + 0.45, C[2] + 1.0], [1.5, 0.5, 1.0]);
  const fore = F.mul(F.ell([0, 8.6, 9.0], [5.0, 2.6, 4.0], { inner: 0.35 }), F.zs(4, 8));
  const glab = F.ell([0, 5.7, 10.8], [1.3, 1.1, 1.1], { inner: 0.2 });
  const crow = e([L.ex[0] + 0.9, L.ex[1], L.ex[2] - 0.8], [1.5, 1.4, 1.6], { inner: 0.15 });
  const under = e([C[0], C[1] - 1.15, C[2] + 0.8], [1.6, 0.6, 1.0]);
  const neck = F.mul(F.ys(-7.5, -10.5), F.ys(-18, -15), F.zs(-1, 4));
  const peri = F.mul(F.ell([0, -1.95, 11.5], [1.7, 0.45, 0.8]), F.map(i => 1 - (skinColor.fields.lip[i] || 0)));
  const freck = F.mul(F.ell([0, 2.2, 10.0], [6.0, 4.2, 5.0], { inner: 0.3 }), F.zs(5, 8));
  const capil = F.max(e([1.7, -0.3, 10.4], [0.9, 0.9, 0.9]), e([3.6, 0.8, 9.6], [1.5, 1.2, 1.4]));
  for (let i = 0; i < S; i++) {
    const ear = ict.isEar[i];
    sk[4 * i] = Math.min(1, 0.3 + 0.7 * poreF[i]) * (ear ? 0.4 : 1) * (1 - 0.8 * (skinColor.fields.lip[i] || 0));
    sk[4 * i + 1] = oilF[i];
    sk[4 * i + 2] = skinColor.fields.lip[i] || 0;
    sk[4 * i + 3] = Math.max(thinF[i], 0.35 * lid[i]);
    wr[4 * i] = fore[i]; wr[4 * i + 1] = glab[i]; wr[4 * i + 2] = crow[i]; wr[4 * i + 3] = under[i];
    wr2[4 * i] = neck[i]; wr2[4 * i + 1] = peri[i]; wr2[4 * i + 2] = freck[i]; wr2[4 * i + 3] = capil[i];
  }
  // na render-wierzchołki
  const R = ict.R, rm = ict.rmap;
  const toR = (src, n) => { const a = new Float32Array(R * n); for (let r = 0; r < R; r++) { const b = rm[r]; if (b >= S) continue; for (let j = 0; j < n; j++) a[n * r + j] = src[n * b + j]; } return a; };
  const pos0 = new Float32Array(R * 3); for (let r = 0; r < R; r++) { const b = rm[r]; pos0[3 * r] = P[3 * b]; pos0[3 * r + 1] = P[3 * b + 1]; pos0[3 * r + 2] = P[3 * b + 2]; }
  const g = model.geometry;
  g.setAttribute('pos0', new THREE.BufferAttribute(pos0, 3));
  g.setAttribute('sk', new THREE.BufferAttribute(toR(sk, 4), 4));
  g.setAttribute('wr', new THREE.BufferAttribute(toR(wr, 4), 4));
  g.setAttribute('wr2', new THREE.BufferAttribute(toR(wr2, 4), 4));
  g.setAttribute('scalp', new THREE.BufferAttribute(new Float32Array(R * 2), 2));   // gęstość i długość włosów (fryzura)
}

const GLSL_NOISE = /* glsl */`
vec3 hash33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float hash13(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash13(i), b = hash13(i + vec3(1,0,0)), c = hash13(i + vec3(0,1,0)), d = hash13(i + vec3(1,1,0));
  float e = hash13(i + vec3(0,0,1)), g = hash13(i + vec3(1,0,1)), h = hash13(i + vec3(0,1,1)), k = hash13(i + vec3(1,1,1));
  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y), mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z) * 2.0 - 1.0; }
float fbm(vec3 p){ return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.07 + 7.1) + 0.15 * vnoise(p * 4.11 + 3.3); }
// Worley F1 (odległość do najbliższego punktu) + losowa wartość komórki
vec2 worley(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 8.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 o = vec3(x, y, z), r = o + hash33(i + o) - f; float q = dot(r, r);
    if (q < d) { d = q; id = hash13(i + o + 17.0); } }
  return vec2(sqrt(d), id); }
float valley(float d, float w){ return exp(-(d * d) / (w * w)); }
`;

export function patchSkin(mat, uniforms) {
  mat.customProgramCacheKey = () => 'skin3';
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 pos0; attribute vec4 sk; attribute vec4 wr; attribute vec4 wr2; attribute float cav; attribute vec2 scalp;
varying vec3 vP0; varying vec4 vSk; varying vec4 vWr; varying vec4 vWr2; varying float vAO; varying vec2 vScalp; varying vec2 vUv0;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vP0 = pos0 * 10.0; vSk = sk; vWr = wr; vWr2 = wr2; vAO = cav; vScalp = scalp; vUv0 = uv;`);
    const lp = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
      `{ // SSS: czerwony kanał z gładką normalną i mocniej owinięty, niebieski z pełnym detalem
        vec3 Ld = directLight.direction;
        vec3 nR = normalize(mix(gNs, geometryNormal, 0.2)), nG = normalize(mix(gNs, geometryNormal, 0.6));
        vec3 nl = vec3(dot(nR, Ld), dot(nG, Ld), dot(geometryNormal, Ld));
        vec3 w = uSSS * vec3(0.2, 0.07, 0.03);   // mocniejsze owinięcie dawało czerwony pas na granicy cienia
        vec3 wrapD = clamp((nl + w) / (1.0 + w), 0.0, 1.0);
        float back = pow(clamp(dot(geometryViewDir, -Ld), 0.0, 1.0), 3.0) * gThin * uSSS;
        vec3 trans = back * vec3(1.0, 0.28, 0.12) * 0.9;
        reflectedLight.directDiffuse += (wrapD + trans) * directLight.color * diffuseBRDF * ( 1.0 - F );
      }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vP0; varying vec4 vSk; varying vec4 vWr; varying vec4 vWr2; varying float vAO; varying vec2 vScalp;
uniform vec3 uHairCol; uniform sampler2D uPhotoTex; uniform float uPhotoMix; uniform vec3 uPhotoFill, uSkinBase; varying vec2 vUv0;
uniform float uAge, uPore, uWrinkle, uSSS, uFreckle, uAgeSpots, uMicro, uCapil, uEven;
uniform vec3 uExL, uEyeC; uniform vec4 uMoles[8];
vec3 gNs; float gThin; float gCav; float gPore;
${GLSL_NOISE}
// wysokość mikroreliefu w mm (ujemne = zagłębienie); gCav = wnęki (do przyciemnienia), gPore = pory
float skinHeight(vec3 p, float fw) {
  float h = 0.0;
  // pory: komórki 0.55–0.9 mm, gęstsze i większe na nosie/policzkach
  float cs = mix(0.95, 0.62, vSk.x);
  vec2 wp = worley(p / cs);
  float pr = mix(0.24, 0.36, vSk.x) * (0.7 + 0.6 * wp.y);
  float pore = 1.0 - smoothstep(0.0, pr, wp.x);
  float aP = uPore * vSk.x * (1.0 - smoothstep(0.12 * cs, 0.45 * cs, fw));
  gPore = pore * aP;
  h -= pore * 0.13 * aP;
  // mikrostruktura: drobna siateczka bruzdek skóry
  float aM = uMicro * (1.0 - smoothstep(0.08, 0.35, fw)) * (1.0 - 0.7 * vSk.z);
  float m1 = abs(vnoise(p * vec3(1.6, 0.9, 1.6))), m2 = abs(vnoise(p.zyx * vec3(0.9, 1.7, 1.3) + 5.0));
  h -= (valley(m1, 0.14) + valley(m2, 0.14)) * 0.028 * aM;
  // zmarszczki wieku
  float A = uAge * uWrinkle; float cav = 0.0;
  if (A > 0.001) {
    float aW = 1.0 - smoothstep(0.6, 2.5, fw);
    // czoło: poziome, nieregularne, przerywane
    if (vWr.x > 0.01) { float v = (p.y + 3.0 * fbm(p * 0.035)) / 8.0; float d = abs(fract(v) - 0.5) * 8.0;
      float seg = smoothstep(-0.25, 0.35, vnoise(vec3(p.x * 0.07, floor(v), 1.0)));
      cav += valley(d, 0.45) * seg * vWr.x * smoothstep(0.0, 0.5, A) * 1.2; }
    // lwia zmarszczka: pionowe przy |x| ~ 4 mm
    if (vWr.y > 0.01) { float d = abs(abs(p.x + 0.8 * fbm(p * 0.1)) - 4.0); cav += valley(d, 0.55) * vWr.y * smoothstep(0.15, 0.7, A) * 1.4; }
    // kurze łapki: promieniście od kącika oka
    if (vWr.z > 0.01) { vec3 ex = vec3(sign(p.x) * uExL.x, uExL.y, uExL.z); vec3 q = p - ex;
      float lat = length(q.xz), ang = atan(q.y, lat);
      float t = ang * 4.2 + 0.6 * fbm(p * 0.12); float d = abs(fract(t) - 0.5) * 4.0;
      cav += valley(d, 0.55) * vWr.z * smoothstep(0.1, 0.6, A) * smoothstep(3.0, 7.0, length(q)) * 0.75; }
    // pod oczami: łuki
    if (vWr.w > 0.01) { vec3 c = vec3(sign(p.x) * uEyeC.x, uEyeC.y, uEyeC.z); float rr = length(p - c);
      float d = abs(fract((rr + 1.5 * fbm(p * 0.15)) / 2.4) - 0.5) * 2.4; cav += valley(d, 0.42) * vWr.w * smoothstep(0.2, 0.8, A) * 0.7; }
    // szyja: poziome pierścienie
    if (vWr2.x > 0.01) { float v = (p.y + 6.0 * fbm(p * 0.025)) / 16.0; float d = abs(fract(v) - 0.5) * 16.0;
      float seg = smoothstep(-0.1, 0.5, vnoise(vec3(p.x * 0.04, floor(v), 3.0)));
      cav += valley(d, 1.1) * seg * vWr2.x * smoothstep(0.35, 1.0, A) * 0.6; }
    // nad wargą: pionowe zmarszczki
    if (vWr2.y > 0.01) { float d = abs(fract((p.x + 0.6 * fbm(p * 0.3)) / 2.3) - 0.5) * 2.3; cav += valley(d, 0.22) * vWr2.y * smoothstep(0.55, 1.0, A); }
    cav *= aW;
    h -= cav * 0.22;
  }
  // pieprzyki lekko wypukłe
  for (int i = 0; i < 8; i++) { vec4 m = uMoles[i]; if (m.w <= 0.0) continue; vec3 c = vec3(m.x, m.y, m.z); float d = length(p - c);
    h += 0.05 * (1.0 - smoothstep(m.w * 0.5, m.w, d)); }
  gCav = clamp(cav, 0.0, 1.5);
  return h;
}`)
      .replace('#include <lights_physical_pars_fragment>', lp)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  gNs = normal; gThin = vSk.w;
  {
    vec3 dpx = dFdx(vP0), dpy = dFdy(vP0);
    float fw = max(length(dpx), length(dpy));   // mm na piksel
    float h = skinHeight(vP0, fw) * 0.1;       // mm -> cm (jednostki sceny)
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 R1 = cross(sy, normal), R2 = cross(normal, sx);
    float det = dot(sx, R1) * faceDirection;
    vec3 grad = sign(det) * (dFdx(h) * R1 + dFdy(h) * R2);
    normal = normalize(abs(det) * normal - grad);
  }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  // tekstura ze zdjęć (atlas: twarz u 0..1, tył głowy u 1..2) – zastępuje kolor bazowy i regionalny tam, gdzie są dane
  if (uPhotoMix > 0.0) { vec4 pt = texture2D(uPhotoTex, vec2(vUv0.x * 0.5, vUv0.y));
    // poza danymi ze zdjęć: średni kolor tekstury z zachowaniem regionalnych odcieni (usta, rumień, cienie)
    vec3 fillC = uPhotoFill * diffuseColor.rgb / max(uSkinBase, vec3(1e-3));
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(fillC, pt.rgb, pt.a), uPhotoMix); }
  {
    vec3 p = vP0; float fw = length(fwidth(p));
    // nierówny koloryt: plamy melaniny w kilku skalach
    float n = 0.045 * fbm(p * 0.045) + 0.022 * fbm(p * 0.25 + 3.0) + 0.012 * vnoise(p * 1.7) * (1.0 - smoothstep(0.3, 1.0, fw));
    diffuseColor.rgb *= 1.0 + n * uEven * vec3(0.8, 1.0, 1.15);
    // naczynka
    if (vWr2.w > 0.01) { float v = valley(abs(fbm(p * 0.45)), 0.035) * vWr2.w * uCapil; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 0.55, 0.55), v * 0.55); }
    // piegi
    if (uFreckle > 0.0 && vWr2.z > 0.01) { vec2 w = worley(p / 2.6); float s = (1.0 - smoothstep(0.12, 0.32, w.x + 0.15 * vnoise(p))) * step(0.45, w.y);
      diffuseColor.rgb *= 1.0 - s * vWr2.z * uFreckle * vec3(0.18, 0.28, 0.36); }
    // plamy starcze
    if (uAgeSpots > 0.0) { vec2 w = worley(p / 14.0); float s = (1.0 - smoothstep(0.08, 0.22, w.x)) * step(0.7, w.y) * smoothstep(5.0, 9.0, p.y + 20.0);
      diffuseColor.rgb *= 1.0 - s * uAgeSpots * vec3(0.16, 0.24, 0.32); }
    // pieprzyki
    for (int i = 0; i < 8; i++) { vec4 m = uMoles[i]; if (m.w <= 0.0) continue; float d = length(p - m.xyz);
      float s = 1.0 - smoothstep(m.w * 0.55, m.w, d); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.085, 0.05) * (0.8 + 0.4 * hash13(m.xyz)), s * 0.9); }
    // skóra głowy pod włosami: szarawy cień odrostu, mieszki/zarost przy krótkich cięciach, cień pod dłuższymi
    if (vScalp.x > 0.01) {
      float hd = vScalp.x, hl = vScalp.y;
      vec2 wf = worley(p / 0.42);
      float dots = (1.0 - smoothstep(0.1, 0.32, wf.x)) * step(0.25, wf.y);
      float shortK = 1.0 - smoothstep(0.08, 0.9, hl);
      float far = smoothstep(0.08, 0.3, fw);           // z daleka: kropki uśrednione do koloru
      vec3 shade = mix(diffuseColor.rgb, uHairCol, 0.55);
      diffuseColor.rgb = mix(diffuseColor.rgb, shade, hd * mix(dots * 0.9, 0.42, far) * (0.35 + 0.65 * shortK));
      diffuseColor.rgb *= 1.0 - hd * 0.5 * smoothstep(0.25, 2.0, hl);
    }
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = roughnessFactor * (1.0 - 0.28 * vSk.y - 0.25 * vSk.z) + 0.04 * uAge;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  // okluzja z wklęsłości: światło otoczenia mocno, bezpośrednie lekko (zakamarki), odbicia otoczenia
  float ao2 = vAO * vAO;
  reflectedLight.indirectDiffuse *= ao2;
  reflectedLight.indirectSpecular *= mix(1.0, ao2, 0.9);
  reflectedLight.directDiffuse *= mix(1.0, vAO, 0.55);
  reflectedLight.directSpecular *= mix(1.0, ao2, 0.7);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
  // wnęki porów i zmarszczek: ciemniej i mniej odbić (mikrookluzja)
  material.diffuseColor *= 1.0 - 0.12 * gCav - 0.1 * gPore;
  material.diffuseContribution *= 1.0 - 0.12 * gCav - 0.1 * gPore;
  material.specularColor *= 1.0 - 0.5 * gCav - 0.5 * gPore;
  #ifdef USE_CLEARCOAT
    material.clearcoat *= 0.35 + 0.9 * vSk.y + 0.8 * vSk.z;
  #endif`);
  };
  mat.needsUpdate = true;
}
