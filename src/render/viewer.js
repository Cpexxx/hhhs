// Scena, kamera „jak w kreatorze postaci", światło studyjne.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { studioScene } from './studio.js';


export const LIGHTS = {
  studio: { key: [0.75, 2.6], fill: 0.12, rim: 1.0, env: 0.9, keyColor: 0xfff1e6, rimColor: 0xdfe8ff },
  soft: { key: [0.6, 1.6], fill: 0.3, rim: 0.5, env: 1.0, keyColor: 0xffffff, rimColor: 0xffffff },
  dramatic: { key: [1.3, 3.6], fill: 0.0, rim: 1.8, env: 0.7, keyColor: 0xffe2c8, rimColor: 0xbfd4ff },
  daylight: { key: [0.4, 2.2], fill: 0.2, rim: 0.6, env: 1.0, keyColor: 0xfff8f0, rimColor: 0xffffff },
};

export class Viewer {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x0d0f12);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.envs = {};

    // jednostki: cm. Głowa ok. 25 cm.
    const c = this.camera = new THREE.PerspectiveCamera(24, 1, 1, 2000);
    c.position.set(0, 2, 95);
    const oc = this.controls = new OrbitControls(c, canvas);
    oc.target.set(0, 1, 0);
    oc.enableDamping = true; oc.dampingFactor = 0.08;
    oc.minDistance = 10; oc.maxDistance = 220; oc.enablePan = false;
    oc.minPolarAngle = 0.35; oc.maxPolarAngle = 2.3;

    this.rig = new THREE.Group(); s.add(this.rig);
    const key = this.key = new THREE.DirectionalLight(0xfff1e6, 3.2);
    key.position.set(45, 55, 70); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 10, far: 250 });
    key.shadow.bias = -0.0006; key.shadow.normalBias = 0.18; key.shadow.radius = 4;
    const fill = this.fill = new THREE.DirectionalLight(0xe8eeff, 0.55); fill.position.set(-70, 10, 45);
    const rim = this.rim = new THREE.DirectionalLight(0xdfe8ff, 1.4); rim.position.set(-30, 40, -80);
    const rim2 = this.rim2 = new THREE.DirectionalLight(0xffeedd, 0.8); rim2.position.set(50, 20, -60);
    this.rig.add(key, fill, rim, rim2);
    this.setLight('studio');

    // podłoga-cień niewidoczna, tylko gradient tła (vignette w CSS)
    this.tween = null;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.onFrame = [];
    this.initAccum();
    // zmiana czegokolwiek w interfejsie = obraz od nowa (akumulacja startuje od zera)
    for (const ev of ['input', 'change', 'click', 'keydown']) window.addEventListener(ev, () => this.invalidate(), true);
    const loop = () => {
      requestAnimationFrame(loop);
      this.step();
      for (const f of this.onFrame) f();
      oc.update();
      this.renderFrame();
    };
    loop();
  }

  setShift(px) { this.shiftX = px; this.resize(); }

  // ---------- akumulacja progresywna: gdy nic się nie zmienia, kolejne klatki z przesunięciem subpikselowym i innym
  // ziarnem (włosy) są uśredniane – gładkie włosy, rzęsy i krawędzie (jakość kosztem pracy GPU w bezczynności) ----------
  initAccum() {
    this.accN = 0; this.accMax = 64; this.dirty = true; this.seed = 0;
    const mk = (samples) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: samples > 0 });
    this.rtFrame = mk(4); this.rtA = mk(0); this.rtB = mk(0);
    const quad = (fs, u) => { const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: fs, depthTest: false, depthWrite: false }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; const sc = new THREE.Scene(); sc.add(q); return { m, sc }; };
    this.blend = quad('uniform sampler2D tNew, tPrev; uniform float w; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tNew, vUv), w); }', { tNew: { value: null }, tPrev: { value: null }, w: { value: 1 } });
    this.blend.m.toneMapped = false;
    this.show = quad('uniform sampler2D tAcc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tAcc, vUv);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', { tAcc: { value: null } });
    this.qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.lastCam = new Float64Array(32);
  }
  invalidate() { this.dirty = true; }
  camChanged() {
    const a = this.camera.matrixWorld.elements, b = this.camera.projectionMatrix.elements, L = this.lastCam; let ch = false;
    for (let i = 0; i < 16; i++) { if (Math.abs(L[i] - a[i]) > 1e-6) { ch = true; L[i] = a[i]; } if (Math.abs(L[16 + i] - b[i]) > 1e-9 && !this._jit) { ch = true; L[16 + i] = b[i]; } }
    return ch;
  }
  renderFrame() {
    const r = this.renderer, c = this.camera;
    this.camera.updateMatrixWorld();
    if (this.camChanged() || this.dirty || this.tween) { this.accN = 0; this.dirty = false; }
    if (this.accN >= this.accMax) return;                    // obraz zbieżny – nic nie rysujemy
    const n = this.accN, el = r.domElement, w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight, pr = r.getPixelRatio();
    // przesunięcie subpikselowe (Halton 2,3) – pierwsza klatka bez
    const hal = (i, b) => { let f = 1, x = 0; while (i > 0) { f /= b; x += f * (i % b); i = Math.floor(i / b); } return x; };
    const jx = n ? (hal(n, 2) - 0.5) / pr : 0, jy = n ? (hal(n, 3) - 0.5) / pr : 0;
    this._jit = true; c.setViewOffset(w, h, (this.shiftX || 0) + jx, jy, w, h); c.updateProjectionMatrix();
    this.seed = n;
    for (const f of this.onSeed || []) f(n);
    r.setRenderTarget(this.rtFrame); r.render(this.scene, c);
    // mieszanie
    const src = n % 2 ? this.rtA : this.rtB, dst = n % 2 ? this.rtB : this.rtA;
    this.blend.m.uniforms.tNew.value = this.rtFrame.texture; this.blend.m.uniforms.tPrev.value = src.texture; this.blend.m.uniforms.w.value = 1 / (n + 1);
    r.setRenderTarget(dst); r.render(this.blend.sc, this.qcam);
    r.setRenderTarget(null); this.show.m.uniforms.tAcc.value = dst.texture; r.render(this.show.sc, this.qcam);
    // przywrócenie projekcji bez przesunięcia (do porównania zmian kamery)
    if (this.shiftX) c.setViewOffset(w, h, this.shiftX, 0, w, h); else c.clearViewOffset(); c.updateProjectionMatrix(); this._jit = false;
    this.accN++;
  }
  // QA / zrzuty: dojdź do zbieżności synchronicznie
  converge(n = 32) {
    this.camera.updateMatrixWorld();
    if (this.dirty || this.camChanged()) { this.accN = 0; this.dirty = true; }   // nowy stan = od zera (inaczej zostawał stary obraz)
    for (let i = 0; i < n && this.accN < this.accMax; i++) { for (const f of this.onFrame) f(); this.renderFrame(); }
  }

  setLight(name) {
    const L = LIGHTS[name] || LIGHTS.studio;
    this.key.intensity = L.key[1]; this.key.color.set(L.keyColor);
    const a = L.key[0]; this.key.position.set(70 * Math.sin(a), 55, 70 * Math.cos(a));
    this.fill.intensity = L.fill; this.rim.intensity = L.rim; this.rim.color.set(L.rimColor);
    this.rim2.intensity = L.rim * 0.55;
    if (!this.envs[name]) this.envs[name] = this.pmrem.fromScene(studioScene(name), 0.02).texture;
    this.scene.environment = this.envs[name];
    this.scene.environmentIntensity = L.env;
    this.invalidate();
  }

  resize() {
    const el = this.renderer.domElement, w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // środek kadru przesunięty tak, by głowa stała w wolnym miejscu między panelami (lewe menu / prawy panel)
    const sx = this.shiftX || 0;
    if (sx) this.camera.setViewOffset(w, h, sx, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (this.rtFrame) { const pr = this.renderer.getPixelRatio(); for (const t of [this.rtFrame, this.rtA, this.rtB]) t.setSize(Math.round(w * pr), Math.round(h * pr)); this.invalidate(); }
  }

  // płynne przejście kamery do regionu: target [x,y,z], dystans, kąt (azymut, wysokość)
  focus(target, dist, az = 0, el = 0.05, ms = 650) {
    const c = this.camera, oc = this.controls;
    const t1 = new THREE.Vector3(...target);
    const p1 = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(t1);
    this.tween = { t0: performance.now(), ms, a: { p: c.position.clone(), t: oc.target.clone() }, b: { p: p1, t: t1 } };
  }

  setView(target, dist, az = 0, el = 0.05) {
    const t = new THREE.Vector3(...target);
    this.camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist).add(t);
    this.controls.target.copy(t); this.tween = null; this.controls.update();
  }

  step() {
    const tw = this.tween; if (!tw) return;
    let k = Math.min(1, (performance.now() - tw.t0) / tw.ms); k = k * k * (3 - 2 * k);
    // interpolacja sferyczna wokół celu – kamera nie przelatuje przez głowę
    const ta = tw.a.t, tb = tw.b.t, t = ta.clone().lerp(tb, k);
    const va = tw.a.p.clone().sub(ta), vb = tw.b.p.clone().sub(tb);
    const ra = va.length(), rb = vb.length();
    const q = new THREE.Quaternion().setFromUnitVectors(va.clone().normalize(), vb.clone().normalize());
    const qk = new THREE.Quaternion().slerp(q, k);
    const v = va.normalize().applyQuaternion(qk).multiplyScalar(ra + (rb - ra) * k);
    this.camera.position.copy(t).add(v); this.controls.target.copy(t);
    if (k >= 1) this.tween = null;
  }
}
