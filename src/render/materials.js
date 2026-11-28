// Materiały (etap 1: porządne PBR; etap 3: shader skóry z SSS, mapy porów, oczy z refrakcją).
import * as THREE from 'three';
import { makeEyeMaterials } from './eyes.js';

export function makeMaterials(ict) {
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xc99a7e, roughness: 0.52, metalness: 0,
    sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffd6c4),
    specularIntensity: 0.45,
  });
  const inner = new THREE.MeshStandardMaterial({ color: 0x5a2420, roughness: 0.6 });
  const teeth = new THREE.MeshPhysicalMaterial({ color: 0xe8e0cc, roughness: 0.25 });
  const eye = makeEyeMaterials();
  const { sclera, iris, lashes, occlusion } = eye;
  const fluid = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, roughness: 0.02, depthWrite: false });
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  const byName = {
    M_Face: skin, M_BackHead: skin, M_GumsTongue: inner, M_Teeth: teeth,
    M_ScleraLeft: sclera, M_ScleraRight: sclera, M_IrisLeft: iris, M_IrisRight: iris,
    M_LacrimalFluid: fluid, M_EyeBlend: hidden, M_EyeOcclusion: occlusion, M_EyeLashes: lashes,
  };
  return { list: ict.groups.map(g => byName[g.mat] || skin), skin, eye };
}
