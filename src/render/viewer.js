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
    const loop = () => {
      requestAnimationFrame(loop);
      this.step();
      for (const f of this.onFrame) f();
      oc.update();
      r.render(s, c);
    };
    loop();
  }

  setShift(px) { this.shiftX = px; this.resize(); }

  setLight(name) {
    const L = LIGHTS[name] || LIGHTS.studio;
    this.key.intensity = L.key[1]; this.key.color.set(L.keyColor);
    const a = L.key[0]; this.key.position.set(70 * Math.sin(a), 55, 70 * Math.cos(a));
    this.fill.intensity = L.fill; this.rim.intensity = L.rim; this.rim.color.set(L.rimColor);
    this.rim2.intensity = L.rim * 0.55;
    if (!this.envs[name]) this.envs[name] = this.pmrem.fromScene(studioScene(name), 0.02).texture;
    this.scene.environment = this.envs[name];
    this.scene.environmentIntensity = L.env;
  }

  resize() {
    const el = this.renderer.domElement, w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // środek kadru przesunięty tak, by głowa stała w wolnym miejscu między panelami (lewe menu / prawy panel)
    const sx = this.shiftX || 0;
    if (sx) this.camera.setViewOffset(w, h, sx, 0, w, h); else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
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
