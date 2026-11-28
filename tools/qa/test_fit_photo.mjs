// Test dopasowania ze zdjęcia na syntetycznych twarzach (znana prawda): błąd punktów po ponownej detekcji / błąd 3D (mm).
const st = `const a=window.app, v=a.viewer, m=a.model, F=a.photo; document.getElementById('ui').style.display='none'; v.setShift(0);
a.hair.style('Łysy (ogolony)'); a.hair.generate(); const S=m.ict.parts.face[1];
const MP = (await import('/src/photo/mpmap.json')).default; const near=new Uint8Array(m.ict.N); const cps=MP.map(([v])=>[m.ict.base[3*v],m.ict.base[3*v+1],m.ict.base[3*v+2]]);
for (let i=0;i<=S;i++){ const B=m.ict.base; for (const c of cps) if ((B[3*i]-c[0])**2+(B[3*i+1]-c[1])**2+(B[3*i+2]-c[2])**2 < 0.64) { near[i]=1; break; } }
const shoot = async () => { v.setView([0,1.5,4],70,0.15,0.05); v.accMax=1; v.invalidate(); v.converge(1); const img=new Image(); img.src=v.renderer.domElement.toDataURL(); await img.decode(); return F.detectFace(img); };
const out=[];
for (const seed of [4242, 31337, 777, 1234]) {
  Math.random = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(seed); a.ui.randomize(1.0); m.update();
  const gt = Float32Array.from(m.P), d0 = await shoot();
  const cmp = d => { const X=d.pts.slice(0,468), T=d0.pts.slice(0,468); const {s,R,t}=F.similarity(X,T,X.map(()=>1)); let e=0; X.forEach((x,k)=>{ const y=[0,1].map(r=>s*(R[r][0]*x[0]+R[r][1]*x[1]+R[r][2]*x[2])+t[r]); e+=Math.hypot(y[0]-T[k][0],y[1]-T[k][1]); }); const eyeW=Math.hypot(T[33][0]-T[263][0],T[33][1]-T[263][1]); return e/468/eyeW*90; };
  const al = () => { const idx=[]; for (let i=0;i<=S;i+=2) if(near[i]) idx.push(i); const X=idx.map(i=>[m.P[3*i],m.P[3*i+1],m.P[3*i+2]]), T=idx.map(i=>[gt[3*i],gt[3*i+1],gt[3*i+2]]); const {s:sc,R,t}=F.similarity(X,T,idx.map(()=>1)); let e=0; X.forEach((x,k)=>{ const y=[0,1,2].map(r=>sc*(R[r][0]*x[0]+R[r][1]*x[1]+R[r][2]*x[2])+t[r]); e+=(y[0]-T[k][0])**2+(y[1]-T[k][1])**2+(y[2]-T[k][2])**2; }); return Math.sqrt(e/idx.length)*10; };
  const row=[seed];
  m.ident.fill(0); m.identDirty=true; for (const k in m.values) m.values[k]=0; m.dirty=true; m.update(); row.push('N '+cmp(await shoot()).toFixed(2)+'/'+al().toFixed(2));
  for (const [nm,o] of [['d',{}],['r.3',{reg:0.3}]]) {
    m.ident.fill(0); m.identDirty=true; for (const k in m.values) m.values[k]=0; m.dirty=true; F.fitFace(m,a.rig,d0,o); m.update();
    const id0=Float32Array.from(m.ident), v0={...m.values};
    for (const g of [1, 1.6, 2.4]) { for (let k=0;k<id0.length;k++) m.ident[k]=id0[k]*g; for (const k in v0) m.values[k]=v0[k]*g; m.identDirty=true; m.dirty=true; m.update(); row.push(nm+'x'+g+' '+cmp(await shoot()).toFixed(2)+'/'+al().toFixed(2)); }
  }
  out.push(row.join('  '));
}
console.log('G\\n' + out.join('\\n'));
`;
export default { W: 400, H: 480, shots: [{ name: 'x', setup: st + "window.__conv=1;" }] };
