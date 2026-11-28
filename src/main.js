import * as THREE from 'three';
import { loadICT } from './asset.js';
import { Viewer } from './render/viewer.js';
import { HeadModel } from './head/model.js';
import { makeMaterials } from './render/materials.js';
import { buildRig } from './head/rig.js';
import { makeMeasures } from './head/measure.js';
import { UI } from './ui/ui.js';
import { Brows } from './render/brows.js';
import { SkinColor } from './render/skincolor.js';
import { nameModes } from './head/modes.js';
import { skinAttributes, patchSkin } from './render/skin.js';
import { Cavity } from './render/cavity.js';
import { HairSystem } from './hair/hair.js';

const viewer = new Viewer(document.getElementById('view'));
const ict = await loadICT();
const model = new HeadModel(ict);
const t0 = performance.now();
const rig = buildRig(model);
for (const [id, d] of rig.deltas) model.register(id, d);
console.log('rig', Math.round(performance.now() - t0), 'ms', rig.deltas.size, 'kontrolek');
const mats = makeMaterials(ict);

// podświetlenie regionu kontrolki (najechanie na suwak): atrybut hl na render-wierzchołkach
const hl = new THREE.BufferAttribute(new Float32Array(ict.R), 1);
model.geometry.setAttribute('hl', hl);
mats.skin.onBeforeCompile = sh => {
  sh.uniforms.uHL = { value: 0 }; mats.skin.userData.sh = sh;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float hl;\nvarying float vHL;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHL = hl;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHL;\nuniform float uHL;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.55, 0.15), vHL * uHL * 0.55);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.9, 0.45, 0.1) * vHL * uHL * 0.12;');
};
let hlTarget = 0, hlCur = 0;
function highlight(id) {
  if (!id) { hlTarget = 0; return; }
  const D = rig.deltas.get(id); if (!D) return;
  const w = new Float32Array(ict.N); let mx = 0;
  for (let j = 0; j < D.idx.length; j++) { const m = Math.hypot(D.d[3 * j], D.d[3 * j + 1], D.d[3 * j + 2]); w[D.idx[j]] = m; mx = Math.max(mx, m); }
  const a = hl.array; for (let r = 0; r < ict.R; r++) { const b = ict.rmap[r]; a[r] = b <= ict.parts.headNeck[1] ? Math.pow(w[b] / (mx || 1), 0.6) : 0; }
  hl.needsUpdate = true; hlTarget = 1;
}
viewer.onFrame.push(() => {
  hlCur += (hlTarget - hlCur) * 0.2;
  const sh = mats.skin.userData.sh; if (sh) sh.uniforms.uHL.value = hlCur;
});

const mesh = new THREE.Mesh(model.geometry, mats.list);
mesh.castShadow = mesh.receiveShadow = true;
viewer.scene.add(mesh);
const brows = new Brows(model);
viewer.scene.add(brows.mesh);
const cavity = new Cavity(model);
model.onUpdate.push(() => { brows.update(); cavity.update(); });
viewer.onFrame.push(() => model.update());
model.update();
brows.generate();
const skin = new SkinColor(model, rig, mats);
skin.setBrowRoots(brows.rootsN); skin.apply();
// realistyczna skóra: maski regionów + shader
skinAttributes(model, rig, skin);
const L = rig.L, E = rig.eyes.L.c;
const skinU = {
  uAge: { value: 0 }, uPore: { value: 1 }, uWrinkle: { value: 1 }, uSSS: { value: 1 }, uFreckle: { value: 0 }, uAgeSpots: { value: 0 },
  uMicro: { value: 1 }, uCapil: { value: 1 }, uEven: { value: 1 },
  uExL: { value: new THREE.Vector3(Math.abs(L.ex[0]) * 10, L.ex[1] * 10, L.ex[2] * 10) },
  uEyeC: { value: new THREE.Vector3(Math.abs(E[0]) * 10, E[1] * 10, E[2] * 10) },
  uMoles: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uHairCol: { value: new THREE.Vector3(0.05, 0.03, 0.02) },
};
patchSkin(mats.skin, skinU);
// pieprzyki: losowe miejsca na twarzy/szyi (neutralne, mm)
skin.moles = (count, seed) => {
  let s = seed * 9301 + 49297; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const P = ict.base, cand = [];
  for (let i = 0; i <= ict.parts.face[1]; i += 3) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; if (!ict.isEar[i] && z > 5 && y > -9 && y < 9 && Math.hypot(x - 3.2 * Math.sign(x), y - 3.5) > 1.6 && !(Math.abs(x) < 2.6 && y < -1.8 && y > -4.8)) cand.push(i); }
  skinU.uMoles.value.forEach((m, k) => { if (k >= count) { m.set(0, 0, 0, 0); return; } const i = cand[Math.floor(R() * cand.length)]; m.set(P[3 * i] * 10, P[3 * i + 1] * 10, P[3 * i + 2] * 10, 0.6 + R() * 1.1); });
};

const measures = makeMeasures(ict, rig.landmarks);
const modeNames = nameModes(ict, rig.landmarks, 30);
skin.moles(0, 7);
const hair = new HairSystem({ model, rig, viewer, skinU });
hair.generate();
cavity.extra = skin.fields.nostril; cavity.update();
const ui = new UI({ root: document.getElementById('ui'), model, rig, viewer, mats, measures, highlight, brows, skin, modeNames, skinU, hair });
document.getElementById('loading').remove();
window.app = { THREE, viewer, model, ict, mats, mesh, rig, ui, measures, brows, skin, modeNames, skinU, hair };
window.__ready = true;
