// Kalibracja tabeli MediaPipe -> ICT (src/photo/mpmap.json): 8 twarzy × 4 widoki, dla każdego z 468 punktów
// wierzchołek o najmniejszym błędzie reprojekcji we wszystkich widokach. Uruchom:
//   QA_LOG=1 node tools/qa/shot.mjs tools/qa/calib_mediapipe.mjs .qa | grep MAP2 | sed "s/^\[page\] MAP2 //" > src/photo/mpmap.json
const st = `
const a=window.app, v=a.viewer, m=a.model; document.getElementById('ui').style.display='none'; v.setShift(0);
const F = a.photo; a.hair.style('Łysy (ogolony)'); a.hair.generate();
const ict = m.ict, S = ict.parts.face[1];
const cand = []; for (let i = 0; i <= S; i++) if (!ict.isEar[i] && ict.base[3*i+2] > 0) cand.push(i);
const nC = cand.length, views = [];
for (const sd of [0, 101, 202, 303, 404, 505, 606, 707]) {
  Math.random = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(sd * 7919 + 13);
  if (sd) a.ui.randomize(1.0); else { m.ident.fill(0); m.identDirty = true; for (const k in m.values) m.values[k] = 0; m.dirty = true; }
  m.update();
  for (const [az, el] of [[-0.4, 0.05], [0, 0.12], [0.4, 0.0], [0.15, -0.1]]) {
    v.setView([0, 1.5, 4], 65, az, el); v.accMax = 1; v.invalidate(); v.converge(1);
    const img = new Image(); img.src = v.renderer.domElement.toDataURL('image/png'); await img.decode();
    const det = await F.detectFace(img); if (!det) continue;
    const cam = v.camera, W = det.W, H = det.H, cp = cam.position, P = m.P, N = m.Nrm;
    const px = new Float32Array(nC * 2), vis = new Uint8Array(nC), q = new a.THREE.Vector3();
    cand.forEach((i, k) => { const vd = [cp.x - P[3*i], cp.y - P[3*i+1], cp.z - P[3*i+2]]; vis[k] = (vd[0]*N[3*i] + vd[1]*N[3*i+1] + vd[2]*N[3*i+2]) / Math.hypot(...vd) > 0.05 ? 1 : 0;
      q.set(P[3*i], P[3*i+1], P[3*i+2]).project(cam); px[2*k] = (q.x+1)/2*W; px[2*k+1] = -(1-q.y)/2*H; });
    // skala: px na cm (rozstaw kącików oczu)
    const eyeW = Math.hypot(det.pts[33][0]-det.pts[263][0], det.pts[33][1]-det.pts[263][1]);
    views.push({ px, vis, mp: det.pts.slice(0, 468).map(p => [p[0], p[1]]), k: 9.0 / eyeW });
    { const kk = cand.indexOf(ict.lm68[30]), ke = cand.indexOf(ict.lm68[36]); console.log('VIEW', sd, az, el, 'nose', Math.hypot(px[2*kk]-det.pts[4][0], px[2*kk+1]-det.pts[4][1]).toFixed(1), 'eye', Math.hypot(px[2*ke]-det.pts[33][0], px[2*ke+1]-det.pts[33][1]).toFixed(1), 'eyeW', eyeW.toFixed(0)); }
  }
}
console.log('views', views.length);
const out = [];
for (let mp = 0; mp < 468; mp++) {
  let best = -1, be = 1e18;
  for (let k = 0; k < nC; k++) {
    let e = 0, n = 0;
    for (const V of views) { const d = (V.px[2*k]-V.mp[mp][0])**2 + (V.px[2*k+1]-V.mp[mp][1])**2; e += d * V.k * V.k * (V.vis[k] ? 1 : 4); n++; }
    if (e < be) { be = e; best = k; }
  }
  out.push([cand[best], +Math.sqrt(be / views.length).toFixed(3)]);   // [wierzchołek, rms cm]
}
console.log('MAP2 ' + JSON.stringify(out));
`;
export default { W: 512, H: 640, shots: [ { name: 'cal', setup: st + "window.__conv=1;", cam: [0, 0.05, 65, 0, 1.5, 4] } ] };
