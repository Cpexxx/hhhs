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
model.onUpdate.push(() => brows.update());
viewer.onFrame.push(() => model.update());
model.update();
brows.generate();
const skin = new SkinColor(model, rig, mats);
skin.setBrowRoots(brows.rootsN); skin.apply();

const measures = makeMeasures(ict, rig.landmarks);
const modeNames = nameModes(ict, rig.landmarks, 30);
const ui = new UI({ root: document.getElementById('ui'), model, rig, viewer, mats, measures, highlight, brows, skin, modeNames });
document.getElementById('loading').remove();
window.app = { THREE, viewer, model, ict, mats, mesh, rig, ui, measures, brows, skin, modeNames };
window.__ready = true;
