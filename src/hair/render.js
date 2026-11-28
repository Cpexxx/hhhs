// Render pasm: wstążki zwrócone do kamery (rozwijane w vertex shaderze), szerokość min. ~1 px z alfą = pokrycie
// (alpha-to-coverage przy MSAA, bez sortowania), cieniowanie: rozproszone owinięte + dwa płaty połysku
// przesunięte wzdłuż włosa (R biały, TRT w kolorze włosa), samocieniowanie warstw, kolor z melanin, siwizna.
import * as THREE from 'three';

// kolor włosa z eumelaniny/feomelaniny (pochłanianie, d'Eon / Marschner) -> albedo liniowe
// skalibrowane wizualnie: eumelanina przyciemnia (lekko mocniej niebieski), feomelanina dodaje rudość
export function hairColor(eu, pheo) {
  const base = [0.36, 0.28, 0.18], ke = [0.5, 0.58, 0.7], kp = [0.04, 0.3, 0.7];
  return base.map((b, i) => b * Math.exp(-eu * ke[i] - pheo * kp[i]));
}
export const HAIR_COLORS = {
  'Czarne': [8, 0.1], 'Bardzo ciemny brąz': [6, 0.2], 'Ciemny brąz': [4.6, 0.3], 'Brąz': [3.4, 0.35], 'Jasny brąz': [2.4, 0.4],
  'Ciemny blond': [1.5, 0.4], 'Blond': [0.75, 0.3], 'Platynowy blond': [0.1, 0.05], 'Rudy': [0.9, 2.2], 'Kasztanowy': [3.0, 1.5],
};

const VS = /* glsl */`
attribute vec3 tang; attribute vec3 attr; // attr: x = strona (±1), y = v (0 korzeń..1 koniec), z = losowa
attribute vec2 extra;                      // x = głębokość w objętości (0 wierzch..1 przy skórze), y = siwy (0/1)
uniform float uWidth, uPx;                 // szerokość włosa (cm), rozmiar piksela na 1 cm odległości
varying vec3 vT; varying vec3 vW; varying float vV; varying float vRnd; varying float vCov; varying float vDepth; varying float vGrey;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 T = normalize(mat3(modelMatrix) * tang);
  vec3 V = normalize(cameraPosition - wp.xyz);
  vec3 S = normalize(cross(T, V));
  float dist = length(cameraPosition - wp.xyz);
  float w = uWidth * mix(1.0, 0.35, attr.y * attr.y);
#ifdef SHADOWPASS
  // mapa cieni: włos poszerzony do ~1 teksela, gęstość cienia przez losowe pokrycie (uśrednia się w akumulacji)
  float cov = clamp(w / 0.035, 0.0, 1.0) * 0.8; float wDraw = 0.035;
#else
  float px = w / (uPx * dist);               // szerokość w pikselach
  float cov = clamp(px / 0.7, 0.0, 1.0);      // pokrycie dla cieńszych niż piksel
  float wDraw = w / max(cov, 1e-3);
#endif
  wp.xyz += S * attr.x * 0.5 * wDraw;
  vT = T; vW = wp.xyz; vV = attr.y; vRnd = attr.z; vCov = cov * (1.0 - smoothstep(0.75, 1.0, attr.y) * 0.6); vDepth = extra.x; vGrey = extra.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;

const FS = /* glsl */`
uniform vec3 uColor; uniform vec3 uKeyDir, uKeyCol, uRimDir, uRimCol, uFillDir, uFillCol, uAmbTop, uAmbBot;
uniform float uSpec, uShift, uRough, uSeed, uTipAmt; uniform vec3 uTipCol;
varying vec3 vT; varying vec3 vW; varying float vV; varying float vRnd; varying float vCov; varying float vDepth; varying float vGrey;
#include <common>
#include <logdepthbuf_pars_fragment>
float kk(vec3 T, vec3 H, float e) { float th = dot(T, H); return pow(max(0.0, sqrt(max(0.0, 1.0 - th * th))), e); }
vec3 shade(vec3 L, vec3 C, vec3 T, vec3 V, vec3 base) {
  // rozproszone (Kajiya): sin(T,L), owinięte
  float tl = dot(T, L); float diff = sqrt(max(0.0, 1.0 - tl * tl)) * 0.75 + 0.25;
  vec3 H = normalize(L + V);
  // przybliżona „normalna" włosa: od kamery w płaszczyźnie prostopadłej do T
  vec3 N = normalize(V - T * dot(T, V));
  vec3 T1 = normalize(T + N * (uShift + 0.08 * (vRnd - 0.5)));
  vec3 T2 = normalize(T - N * (uShift * 1.6));
  float e1 = mix(260.0, 60.0, uRough), e2 = mix(70.0, 18.0, uRough);
  float R = kk(T1, H, e1);
  float TRT = kk(T2, H, e2) * (0.55 + 0.9 * fract(vRnd * 13.7));
  vec3 spec = uSpec * (vec3(R) * 0.28 * (0.6 + 0.4 * base / max(0.001, max(base.r, max(base.g, base.b)))) + TRT * base * 2.6 + TRT * 0.02);
  return C * (diff * base + spec * smoothstep(-0.25, 0.2, dot(N, L) + 0.3)) * RECIPROCAL_PI;   // jak w three: światło / π
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 T = normalize(vT), V = normalize(cameraPosition - vW);
  vec3 base = uColor * (0.82 + 0.36 * vRnd);
  base = mix(base, vec3(0.62, 0.6, 0.57) * (0.85 + 0.3 * vRnd), vGrey);
  base *= mix(0.78, 1.08, vV);                       // korzeń ciemniej, końce jaśniej
  base = mix(base, uTipCol * (0.85 + 0.3 * vRnd), smoothstep(0.15, 0.95, vV) * uTipAmt);   // rozjaśnione końce (słońce, balayage)
  float occ = mix(1.0, 0.28, vDepth);                // samocieniowanie warstw (wnętrze ciemniejsze)
  occ *= mix(0.55, 1.0, smoothstep(0.0, 0.25, vV));  // przy skórze ciemniej
  vec3 c = shade(uKeyDir, uKeyCol, T, V, base) * occ;
  c += shade(uRimDir, uRimCol, T, V, base) * mix(occ, 1.0, 0.5);
  c += shade(uFillDir, uFillCol, T, V, base) * occ * 0.8;
  c += base * mix(uAmbBot, uAmbTop, 0.75) * occ;
  // pokrycie stochastyczne: włos cieńszy niż piksel rysowany w losowych pikselach (ziarno per włos),
  // dzięki czemu nakładające się włosy sumują się poprawnie (alpha-to-coverage dawało każdemu ten sam wzór)
  if (vCov < 0.999) { float n = fract(sin(dot(gl_FragCoord.xy + vRnd * 917.0 + uSeed * vec2(37.1, 91.7), vec2(12.9898, 78.233))) * 43758.5453); if (n > vCov) discard; }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class HairMesh {
  constructor(viewer) {
    this.viewer = viewer;
    this.uniforms = {
      uWidth: { value: 0.0075 }, uPx: { value: 0.001 }, uColor: { value: new THREE.Color(0.05, 0.03, 0.02) },
      uKeyDir: { value: new THREE.Vector3() }, uKeyCol: { value: new THREE.Color() }, uRimDir: { value: new THREE.Vector3() }, uRimCol: { value: new THREE.Color() },
      uFillDir: { value: new THREE.Vector3() }, uFillCol: { value: new THREE.Color() },
      uAmbTop: { value: new THREE.Color(0.18, 0.18, 0.2) }, uAmbBot: { value: new THREE.Color(0.06, 0.05, 0.05) },
      uSpec: { value: 1 }, uShift: { value: 0.12 }, uRough: { value: 0.45 }, uSeed: { value: 0 }, uTipAmt: { value: 0 }, uTipCol: { value: new THREE.Color(0.5, 0.4, 0.25) },
    };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.uniforms, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    // cień rzucany przez włosy (na czoło, uszy, kark): ta sama geometria rozwijana do światła
    this.depthMat = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: this.uniforms, defines: { SHADOWPASS: 1 }, side: THREE.DoubleSide,
      fragmentShader: `uniform float uSeed; varying float vRnd; varying float vCov;
        void main(){ float n = fract(sin(dot(gl_FragCoord.xy + vRnd * 517.0 + uSeed * vec2(19.3, 71.9), vec2(12.9898, 78.233))) * 43758.5453); if (n > vCov) discard; gl_FragColor = vec4(1.0); }` });
    this.mesh.customDepthMaterial = this.depthMat; this.mesh.castShadow = true;
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    viewer.onFrame.push(() => this.syncLights());
    (viewer.onSeed = viewer.onSeed || []).push(n => { this.uniforms.uSeed.value = n; });
  }

  syncLights() {
    const v = this.viewer, U = this.uniforms, cam = v.camera, r = v.renderer;
    const h = r.domElement.clientHeight || 800;
    U.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / (h * r.getPixelRatio());
    const set = (l, d, c, k = 1) => { d.value.copy(l.position).normalize(); c.value.copy(l.color).multiplyScalar(l.intensity * k); };
    set(v.key, U.uKeyDir, U.uKeyCol, 0.85); set(v.rim, U.uRimDir, U.uRimCol, 0.8); set(v.fill, U.uFillDir, U.uFillCol, 1);
    const e = v.scene.environmentIntensity || 0.8; U.uAmbTop.value.setRGB(0.22 * e, 0.22 * e, 0.24 * e); U.uAmbBot.value.setRGB(0.07 * e, 0.06 * e, 0.06 * e);
  }

  setColor(eu, pheo, tipAmt = 0, tipEu = eu * 0.35) { const c = hairColor(eu, pheo); this.uniforms.uColor.value.setRGB(c[0], c[1], c[2]); const t = hairColor(tipEu, pheo * 0.9); this.uniforms.uTipCol.value.setRGB(t[0], t[1], t[2]); this.uniforms.uTipAmt.value = tipAmt; }

  // strands: [{pts, root:{tri,bw,p}, rnd, L}]; depthOf(pts,k) -> 0..1
  build(strands, model, { grey = 0, thick = 1, depthOf } = {}) {
    let nPts = 0; for (const s of strands) nPts += s.pts.length / 3;
    const nV = nPts * 2;
    const pos = new Float32Array(nV * 3), tang = new Float32Array(nV * 3), attr = new Float32Array(nV * 3), extra = new Float32Array(nV * 2);
    const idx = new Uint32Array((nPts - strands.length) * 6);
    let v = 0, ii = 0;
    this.base = new Float32Array(nV * 3); this.owner = new Uint32Array(nV);
    const roots = [];
    strands.forEach((s, si) => {
      const n = s.pts.length / 3, g = Math.random() < grey ? 1 : 0;
      roots.push(s.root);
      for (let k = 0; k < n; k++) {
        const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
        let tx = s.pts[3 * b] - s.pts[3 * a], ty = s.pts[3 * b + 1] - s.pts[3 * a + 1], tz = s.pts[3 * b + 2] - s.pts[3 * a + 2];
        const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        const dep = depthOf ? depthOf(s, k) : 0;
        for (const side of [-1, 1]) {
          pos[3 * v] = s.pts[3 * k]; pos[3 * v + 1] = s.pts[3 * k + 1]; pos[3 * v + 2] = s.pts[3 * k + 2];
          tang[3 * v] = tx; tang[3 * v + 1] = ty; tang[3 * v + 2] = tz;
          attr[3 * v] = side; attr[3 * v + 1] = k / (n - 1); attr[3 * v + 2] = s.rnd;
          extra[2 * v] = dep; extra[2 * v + 1] = g;
          this.owner[v] = si; v++;
        }
        if (k < n - 1) { const q = v - 2; idx[ii++] = q; idx[ii++] = q + 1; idx[ii++] = q + 2; idx[ii++] = q + 1; idx[ii++] = q + 3; idx[ii++] = q + 2; }
      }
    });
    this.base.set(pos);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tang', new THREE.BufferAttribute(tang, 3));
    g.setAttribute('attr', new THREE.BufferAttribute(attr, 3));
    g.setAttribute('extra', new THREE.BufferAttribute(extra, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
    this.uniforms.uWidth.value = 0.016 * thick;   // grubiej niż prawdziwy włos (~0.07 mm): mniej pasm, ta sama gęstość wizualna
    // korzenie: pozycja przy generowaniu (do przesuwania przy deformacji)
    this.roots = roots; this.root0 = roots.map(r => r.p.slice());
    this.mesh.visible = strands.length > 0;
    this.model = model;
    this.viewer.invalidate();
  }

  // deformacja głowy po wygenerowaniu: każdy włos przesuwa się z korzeniem
  follow() {
    if (!this.roots || !this.roots.length) return;
    const P = this.model.P, d = new Float32Array(this.roots.length * 3);
    this.roots.forEach((r, i) => {
      const [a, b, c] = r.tri, w = r.bw;
      for (let j = 0; j < 3; j++) d[3 * i + j] = w[0] * P[3 * a + j] + w[1] * P[3 * b + j] + w[2] * P[3 * c + j] - this.root0[i][j];
    });
    const pos = this.mesh.geometry.attributes.position, A = pos.array, B = this.base, O = this.owner;
    for (let v = 0; v < O.length; v++) { const o = 3 * O[v]; A[3 * v] = B[3 * v] + d[o]; A[3 * v + 1] = B[3 * v + 1] + d[o + 1]; A[3 * v + 2] = B[3 * v + 2] + d[o + 2]; }
    pos.needsUpdate = true;
    this.viewer.invalidate();
  }
}
