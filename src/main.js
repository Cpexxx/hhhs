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
import { EYE_U } from './render/eyes.js';
import * as photo0 from './photo/fit.js';
import { detectProfile } from './photo/profile.js';
import * as ptex from './photo/texture.js';
const photo = { ...photo0, detectProfile, ...ptex };
import { HairSystem } from './hair/hair.js';

const viewer = new Viewer(document.getElementById('view'));
const ict = await loadICT();
const model = new HeadModel(ict);
const t0 = performance.now();
const rig = buildRig(model);
for (const [id, d] of rig.deltas) model.register(id, d);
// źrenica (kształt ICT PupilDilate, tylko wierzchołki tęczówek): +1 rozszerzona, ujemne zwężona
if (ict.pupil) {
  const idx = [], dd = [], N = ict.N, sc = ict.meta.pupilScale;
  [['irisL', 0], ['irisR', 1]].forEach(([part, k]) => { const [a, b] = ict.parts[part]; for (let v = a; v <= b; v++) { const o = (k * N + v) * 3; const x = ict.pupil[o] * sc[k], y = ict.pupil[o + 1] * sc[k], z = ict.pupil[o + 2] * sc[k]; if (x || y || z) { idx.push(v); dd.push(x, y, z); } } });
  model.register('pupil', { idx: Uint32Array.from(idx), d: Float32Array.from(dd) });
  rig.defs.push({ cat: 'eyes', id: 'pupil', label: 'Wielkość źrenicy', unit: '', min: -0.6, max: 0.6, ops: [], hint: 'Ujemne = zwężona (jasne światło), dodatnie = rozszerzona.' });
  model.set('pupil', -0.35);
}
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
  if (Math.abs(hlTarget - hlCur) > 0.002) viewer.invalidate();
  hlCur += (hlTarget - hlCur) * 0.2;
  const sh = mats.skin.userData.sh; if (sh) sh.uniforms.uHL.value = hlCur;
});

const mesh = new THREE.Mesh(model.geometry, mats.list);
mesh.receiveShadow = true; mesh.castShadow = false;
// cienie rzuca tylko skóra (i zęby) – przezroczyste warstwy oka (okluzja, film łzowy, rogówka) nie mogą rzucać cienia
{ const none = new THREE.MeshBasicMaterial({ visible: false }), ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const caster = new THREE.Mesh(model.geometry, ict.groups.map(g => ['M_Face', 'M_BackHead', 'M_Teeth', 'M_GumsTongue'].includes(g.mat) ? ghost : none));
  caster.castShadow = true; caster.receiveShadow = false; caster.renderOrder = -1; viewer.scene.add(caster); }
viewer.scene.add(mesh);
const brows = new Brows(model);
viewer.scene.add(brows.mesh);
const cavity = new Cavity(model);
model.onUpdate.push(() => { brows.update(); cavity.update(); });
viewer.onFrame.push(() => model.update());
model.onUpdate.push(() => viewer.invalidate());
// szczyt rogówki (oś oka stała – oczy przesuwają się sztywno)
{ const apex = (a, b) => { let best = a, bz = -1e9; for (let v = a; v <= a + 769; v++) if (ict.base[3 * v + 2] > bz) { bz = ict.base[3 * v + 2]; best = v; } return best; };
  const iL = apex(ict.parts.eyeballL[0]), iR = apex(ict.parts.eyeballR[0]);
  const upd = () => { const P = model.P; EYE_U.uApexL.value.set(P[3 * iL], P[3 * iL + 1], P[3 * iL + 2]); EYE_U.uApexR.value.set(P[3 * iR], P[3 * iR + 1], P[3 * iR + 2]); };
  model.onUpdate.push(upd); }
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
  uPhotoTex: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uPhotoMix: { value: 0 }, uPhotoFill: { value: new THREE.Color(1, 1, 1) }, uSkinBase: { value: new THREE.Color(1, 1, 1) },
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
window.app = { THREE, viewer, model, ict, mats, mesh, rig, ui, measures, brows, skin, modeNames, skinU, hair, photo };
// tekstura skóry zapisana w poprzedniej sesji
try { const t = JSON.parse(localStorage.getItem('hhhs.photoTex') || 'null'); if (t && t.png) await ui.loadPhotoTexturePng(t.png, t.fill); } catch (e) { console.warn('tekstura', e); }
window.__ready = true;
