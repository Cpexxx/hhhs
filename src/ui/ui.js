// Interfejs w stylu ekranu tworzenia postaci: kategorie po lewej, suwaki po prawej, kamera do regionu.
import { CATEGORIES } from '../head/controls.js';
import { irisTexture } from '../render/eyes.js';
import { BROW_COLORS, BROW_DEFAULT } from '../render/brows.js';
import { SKIN_DEFAULT } from '../render/skincolor.js';
import { TONE_PRESETS, toneColor } from '../render/skin.js';
import { HAIR_STYLES, HAIR_DEFAULT } from '../hair/hair.js';
import { HAIR_COLORS, hairColor } from '../hair/render.js';
import { guardName } from '../hair/scalp.js';

const FOCUS = {
  genetics: [[0, 1.5, 2], 98, 0.35, 0.08], skull: [[0, 2.5, 0], 95, 1.0, 0.22], forehead: [[0, 5.5, 8], 58, 0.45, 0.12],
  eyes: [[1.2, 3.6, 9], 36, 0.3, 0.04], nose: [[0, 1.2, 11], 44, 0.8, 0.03], cheeks: [[0, 1, 7], 64, 0.5, 0.05],
  maxilla: [[0, -0.5, 9], 60, 1.15, 0.02], mouth: [[0, -3.3, 10.5], 38, 0.35, 0.02], jaw: [[0, -4, 5], 86, 0.8, -0.04],
  ears: [[6.5, 1.5, 0], 44, 1.55, 0.08], neck: [[0, -6, 2], 92, 0.9, 0.0], tissue: [[0, 0, 5], 74, 0.45, 0.04],
  skin: [[0, 1.5, 2], 70, 0.4, 0.06], hair: [[0, 5, 0], 90, 0.75, 0.2], hairline: [[0, 7, 4], 62, 0.55, 0.3], haircolor: [[0, 6, 1], 70, 0.6, 0.2], photo: [[0, 1.5, 2], 98, 0, 0.05],
};

const IRIS = {
  'Ciemnobrązowe': [0.07, 0.035, 0.018], 'Brązowe': [0.16, 0.08, 0.035], 'Piwne': [0.24, 0.16, 0.06],
  'Zielone': [0.16, 0.24, 0.12], 'Szaroniebieskie': [0.3, 0.37, 0.4], 'Niebieskie': [0.2, 0.33, 0.52], 'Szare': [0.34, 0.36, 0.37], 'Ciemnoszaroniebieskie': [0.085, 0.105, 0.115],
};

const fmt = (v, unit) => `${v > 0 ? '+' : ''}${Math.abs(v) < 10 && v % 1 ? v.toFixed(1) : Math.round(v)}${unit ? ' ' + unit : ''}`;
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export class UI {
  constructor({ root, model, rig, viewer, mats, measures, highlight, brows, skin, modeNames, skinU, hair }) {
    Object.assign(this, { root, model, rig, viewer, mats, measures, highlight, brows, skin, modeNames, skinU, hair });
    this.state = { age: 25, iris: 'Brązowe', light: 'studio', sigma: 0.8, brow: { ...BROW_DEFAULT }, skin: { ...SKIN_DEFAULT } };
    this.model.set('masc', 1);
    this.undo = []; this.redo = [];
    this.build();
    // głowa w wolnym środku: przesunięcie o połowę różnicy szerokości paneli
    viewer.setShift((340 + 16 - 172 - 16) / 2);
    this.select('genetics');
    this.pushUndo();
  }

  // ---------- stan ----------
  snapshot() {
    return JSON.stringify({ v: 1, hair: this.hair.params, ident: Array.from(this.model.ident, x => +x.toFixed(3)), values: Object.fromEntries(Object.entries(this.model.values).filter(([, x]) => x).map(([k, x]) => [k, +x.toFixed(2)])), ...this.state });
  }
  restore(json) {
    const s = typeof json === 'string' ? JSON.parse(json) : json;
    this.model.ident.fill(0); (s.ident || []).forEach((x, k) => { this.model.ident[k] = x; });
    this.model.identDirty = true;
    for (const k in this.model.values) this.model.values[k] = 0;
    this.model.values.masc = 1; this.model.values.pupil = -0.35; // domyślne (kod może nadpisać)
    Object.assign(this.model.values, s.values || {});
    Object.assign(this.state, { age: s.age ?? 25, iris: s.iris || 'Brązowe', light: s.light || 'studio', sigma: s.sigma ?? 0.8,
      brow: { ...BROW_DEFAULT, ...(s.brow || {}) }, skin: { ...SKIN_DEFAULT, ...(s.skin || {}) } });
    this.applyAge(); this.applyIris(); this.viewer.setLight(this.state.light); this.applyBrows(); this.applySkin();
    if (s.hair) { this.hair.params = { ...this.hair.params, ...s.hair }; this.hair.schedule(10); }
    this.model.dirty = true; this.refresh();
  }
  pushUndo() { const s = this.snapshot(); if (this.undo[this.undo.length - 1] !== s) { this.undo.push(s); this.redo.length = 0; if (this.undo.length > 200) this.undo.shift(); } }
  doUndo() { if (this.undo.length < 2) return; this.redo.push(this.undo.pop()); this.restore(this.undo[this.undo.length - 1]); }
  doRedo() { const s = this.redo.pop(); if (!s) return; this.undo.push(s); this.restore(s); }
  code() { return 'HHHS1.' + btoa(unescape(encodeURIComponent(this.snapshot()))); }
  fromCode(c) { const t = c.trim().replace(/^HHHS1\./, ''); this.restore(decodeURIComponent(escape(atob(t)))); this.pushUndo(); }

  applyAge(full = true) {
    const a = this.state.age, f = Math.max(0, (a - 25) / 55);
    if (this.skinU) { this.skinU.uAge.value = Math.min(1, Math.max(0, (a - 22) / 56)); this.skinU.uAgeSpots.value = Math.max(0, (a - 48) / 30) * (this.state.skin.ageSpots ?? 1); }
    if (!full) return;
    this.model.set('age_geo', Math.pow(f, 1.25) * (a > 25 ? 1 : 0));
    if (a < 25) this.model.set('age_geo', 0);
  }
  applyBrows() { this.brows.generate(this.state.brow); this.skin.setBrowRoots(this.brows.rootsN); this.skin.apply(this.state.skin); }
  applySkin() {
    const K = this.state.skin, U = this.skinU; this.skin.apply(K); U.uSkinBase && U.uSkinBase.value.copy(this.mats.skin.color);
    U.uPore.value = K.pores; U.uMicro.value = K.pores; U.uWrinkle.value = K.wrinkles; U.uSSS.value = K.sss;
    U.uFreckle.value = K.freckles; U.uCapil.value = K.capil; U.uEven.value = K.mottle;
    this.skin.moles(Math.round(K.moles), K.moleSeed);
    this.applyAge(false);
  }
  swatches(p, entries, cur, onPick, css) {
    const wrap = el('div', 'swatches');
    for (const [n, c] of entries) {
      const s = el('button', 'sw' + (cur() === n ? ' on' : '')); s.title = n; s.style.background = css(c);
      s.onclick = () => { onPick(n); wrap.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === s)); this.pushUndo(); };
      wrap.appendChild(s);
    }
    p.appendChild(wrap);
  }

  applyIris() {
    const m = this.mats.eye.iris; const old = m.map;
    m.map = irisTexture({ base: IRIS[this.state.iris] || IRIS['Brązowe'] }); m.needsUpdate = true; old && old.dispose();
  }

  randomize(sigma = this.state.sigma) {
    const g = () => { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    for (let k = 0; k < this.model.ict.K; k++) this.model.ident[k] = k < 60 ? g() * sigma : 0;
    this.model.identDirty = true;
    for (const d of this.rig.defs) {
      if (d.hidden || d.id === 'head_size' || d.id === 'masc' || d.id === 'pupil') { continue; }
      const span = (d.max - d.min) / 2;
      this.model.values[d.id] = Math.random() < 0.45 ? +(g() * span * 0.18 * sigma).toFixed(2) : 0;
      this.model.values[d.id] = Math.max(d.min, Math.min(d.max, this.model.values[d.id]));
    }
    this.model.dirty = true; this.refresh(); this.pushUndo();
  }

  // ---------- budowa ----------
  build() {
    const r = this.root; r.innerHTML = '';
    const top = el('header', 'top');
    top.innerHTML = `<div class="brand">HHHS<span>kreator głowy</span></div>`;
    const tools = el('div', 'tools');
    const btn = (label, fn, title = '') => { const b = el('button', 'tbtn', label); b.title = title; b.onclick = fn; tools.appendChild(b); return b; };
    btn('↶', () => this.doUndo(), 'Cofnij (Ctrl+Z)'); btn('↷', () => this.doRedo(), 'Ponów (Ctrl+Y)');
    btn('Losuj', () => this.randomize(), 'Losowa twarz z modelu ze skanów');
    btn('Reset', () => { this.restore({ v: 1 }); this.pushUndo(); }, 'Twarz bazowa');
    btn('Kod', () => this.showCode(), 'Zapisz lub wczytaj kod twarzy');
    const views = el('div', 'views');
    [['Przód', 0, 0.05], ['¾', 0.6, 0.06], ['Profil', Math.PI / 2, 0.03], ['Tył', Math.PI, 0.2]].forEach(([n, az, e]) => {
      const b = el('button', 'tbtn sm', n); b.onclick = () => this.viewer.focus([0, 1.5, 1.5], 98, az, e); views.appendChild(b);
    });
    const light = el('select', 'light');
    [['studio', 'Studio'], ['soft', 'Miękkie'], ['dramatic', 'Dramatyczne'], ['daylight', 'Dzienne']].forEach(([v, n]) => light.appendChild(new Option(n, v)));
    light.onchange = () => { this.state.light = light.value; this.viewer.setLight(light.value); this.pushUndo(); };
    this.lightSel = light;
    top.append(tools, views, light);

    const nav = el('nav', 'cats');
    const cats = [['genetics', 'Genetyka'], ...CATEGORIES, ['skin', 'Skóra'], ['hairline', 'Linia włosów'], ['hair', 'Fryzura'], ['haircolor', 'Kolor włosów'], ['photo', 'Ze zdjęcia']];
    this.catBtns = {};
    for (const [id, name, soon] of cats) {
      const b = el('button', 'cat' + (soon ? ' soon' : ''), `<span>${name}</span>${soon ? `<em>${soon}</em>` : ''}`);
      b.onclick = () => this.select(id); nav.appendChild(b); this.catBtns[id] = b;
    }
    const panel = this.panel = el('aside', 'panel');
    const meas = this.measEl = el('section', 'meas');
    const measBtn = el('button', 'meas-toggle', 'Pomiary');
    measBtn.onclick = () => { meas.classList.toggle('open'); this.updateMeasures(); };
    r.append(top, nav, panel, meas, measBtn);

    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this.doUndo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) { e.preventDefault(); this.doRedo(); }
    });
    this.viewer.onFrame.push(() => { if (this._measDirty && meas.classList.contains('open')) { this._measDirty = false; this.updateMeasures(); } });
  }

  select(cat) {
    this.cat = cat;
    for (const [id, b] of Object.entries(this.catBtns)) b.classList.toggle('on', id === cat);
    const f = FOCUS[cat]; if (f) this.viewer.focus(...f);
    const p = this.panel; p.innerHTML = '';
    const title = [...CATEGORIES, ['genetics', 'Genetyka'], ['skin', 'Skóra'], ['hairline', 'Linia włosów'], ['hair', 'Fryzura'], ['haircolor', 'Kolor włosów'], ['photo', 'Ze zdjęcia']].find(c => c[0] === cat)[1];
    p.appendChild(el('h2', null, title));
    this.sliders = [];
    if (cat === 'genetics') return this.buildGenetics(p);
    if (cat === 'skin') return this.buildSkin(p);
    if (cat === 'hair') return this.buildHair(p);
    if (cat === 'hairline') return this.buildHairline(p);
    if (cat === 'haircolor') return this.buildHairColor(p);
    if (cat === 'photo') return this.buildPhoto(p);
    if (false) {
      const t = { hair: 'Silnik fryzur: linia włosów (Norwood), fade w numerach nasadki, pasma z cieniowaniem Marschnera – etap 4–5.', photo: 'Dopasowanie twarzy ze zdjęcia (MediaPipe, 478 punktów) – etap 5.' }[cat];
      p.appendChild(el('p', 'soon-note', t)); return;
    }
    if (cat === 'tissue') this.buildAge(p);
    if (cat === 'eyes') this.buildIris(p);
    if (cat === 'forehead') { this.buildBrows(p); p.appendChild(el('h3', null, 'Kości i tkanki')); }
    for (const d of this.rig.defs.filter(d => d.cat === cat && !d.hidden)) this.addSlider(p, d);
  }

  addSlider(p, d, opt = {}) {
    const row = el('div', 'row');
    const get = opt.get || (() => this.model.get(d.id)), set = opt.set || (v => this.model.set(d.id, v));
    const step = opt.step || ((d.max - d.min) > 30 ? 0.5 : 0.1);
    row.innerHTML = `<div class="lab"><span class="name">${d.label}</span><span class="val"></span><button class="rst" title="Wyzeruj">↺</button></div>
      <input type="range" min="${d.min}" max="${d.max}" step="${step}">`;
    if (d.hint) row.title = d.hint;
    const inp = row.querySelector('input'), val = row.querySelector('.val');
    const show = () => { const v = get(); inp.value = v; val.textContent = opt.fmt ? opt.fmt(v) : fmt(v, d.unit); row.classList.toggle('mod', Math.abs(v - (opt.zero ?? 0)) > 1e-6); const k = (v - d.min) / (d.max - d.min) * 100; inp.style.setProperty('--k', k + '%'); };
    inp.oninput = () => { set(+inp.value); show(); this._measDirty = true; };
    inp.onchange = () => this.pushUndo();
    row.querySelector('.rst').onclick = () => { set(opt.zero ?? 0); show(); this.pushUndo(); this._measDirty = true; };
    if (!opt.noHL) {
      row.onmouseenter = () => this.highlight(d.id); row.onmouseleave = () => this.highlight(null);
    }
    show(); this.sliders.push(show); p.appendChild(row); return row;
  }

  buildGenetics(p) {
    p.appendChild(el('p', 'note', 'Twarz bazowa i losowanie pochodzą ze statystycznego modelu skanów prawdziwych twarzy (ICT-FaceKit, 100 cech). Suwaki anatomiczne w kolejnych zakładkach działają na tym.'));
    const b = el('button', 'big', 'Losuj twarz'); b.onclick = () => this.randomize(); p.appendChild(b);
    const masc = this.rig.defs.find(d => d.id === 'masc');
    this.addSlider(p, masc, { step: 0.05, fmt: v => v.toFixed(2), zero: 0 });
    this.addSlider(p, { label: 'Zmienność losowania', min: 0.2, max: 2, unit: 'σ' }, { get: () => this.state.sigma, set: v => { this.state.sigma = v; }, step: 0.05, fmt: v => v.toFixed(2) + ' σ', zero: 0.8, noHL: true });
    p.appendChild(el('h3', null, 'Cechy modelu (główne składowe)'));
    p.appendChild(el('p', 'note', 'Każda cecha zmienia wiele rzeczy naraz (tak różnią się prawdziwe twarze). Nazwa mówi, co zmienia się najmocniej; reszta w podpowiedzi po najechaniu.'));
    for (let k = 0; k < this.modeNames.length; k++) {
      const m = this.modeNames[k];
      this.addSlider(p, { label: m.label, min: -3, max: 3, unit: 'σ', hint: m.hint }, {
        get: () => this.model.ident[k] * m.sign, set: v => this.model.setIdent(k, v * m.sign), step: 0.05, fmt: v => (v > 0 ? '+' : '') + v.toFixed(2) + ' σ', noHL: true,
      });
    }
  }

  buildBrows(p) {
    const B = this.state.brow, set = (k, v) => { B[k] = v; clearTimeout(this._bt); this._bt = setTimeout(() => this.applyBrows(), 60); };
    p.appendChild(el('h3', null, 'Brwi – włoski'));
    this.swatches(p, Object.entries(BROW_COLORS), () => B.color, n => { B.color = n; this.brows.setColor(n); },
      c => `rgb(${c.map(v => Math.round(Math.pow(v, 1 / 2.2) * 255)).join(',')})`);
    const S = (label, k, min, max, zero, hint) => this.addSlider(p, { label, min, max, hint }, { get: () => B[k], set: v => set(k, v), step: 0.02, fmt: v => v.toFixed(2), zero, noHL: true });
    S('Gęstość', 'density', 0.2, 2, 1); S('Grubość (wysokość)', 'thickness', 0.4, 1.8, 1); S('Łuk', 'arch', -1, 1.5, 0, 'Prosta ↔ wysoko łukowata');
    S('Długość', 'length', 0.6, 1.25, 1); S('Ogon (zwężenie)', 'tail', 0.3, 2, 1); S('Odstęp między brwiami', 'gap', -1, 2, 0, 'Ujemne = zrośnięte');
    S('Długość włosków', 'hairLen', 0.5, 1.8, 1); S('Niesforność', 'messy', 0, 1.5, 0.3);
  }

  buildSkin(p) {
    const K = this.state.skin, set = (k, v) => { K[k] = v; this.applySkin(); };
    p.appendChild(el('p', 'note', 'Kolor liczony z melaniny i podtonu. Detal skóry (pory, zmarszczki, przeświecanie) liczy shader w czasie rzeczywistym.'));
    p.appendChild(el('h3', null, 'Odcień skóry'));
    this.swatches(p, Object.entries(TONE_PRESETS), () => K.tone, n => { K.tone = n; [K.melanin, K.undertone] = TONE_PRESETS[n]; this.applySkin(); this.select('skin'); },
      ([m, u]) => '#' + toneColor(m, u).getHexString());
    const S = (label, k, min, max, zero, hint, f) => this.addSlider(p, { label, min, max, hint }, { get: () => K[k], set: v => set(k, v), step: (max - min) / 200, fmt: f || (v => Math.round(v * 100) + '%'), zero, noHL: true });
    S('Melanina (jasna ↔ ciemna)', 'melanin', 0, 1, 0.14, 'Ilość barwnika: od skóry bardzo jasnej do bardzo ciemnej');
    S('Podton (różowy ↔ oliwkowy)', 'undertone', -1, 1, 0, '', v => (v > 0 ? '+' : '') + v.toFixed(2));
    p.appendChild(el('h3', null, 'Barwa regionów'));
    S('Kolor ust', 'lips', 0, 1.4, 1, 'Nasycenie czerwieni warg'); S('Cienie pod oczami', 'eyes', 0, 2, 1, 'Worki, dolina łez, powieki');
    S('Zaczerwienienie (policzki, nos, uszy)', 'redness', 0, 2, 1); S('Naczynka', 'capil', 0, 2, 1); S('Nierówny koloryt', 'mottle', 0, 2.5, 1);
    p.appendChild(el('h3', null, 'Struktura'));
    S('Pory i mikrostruktura', 'pores', 0, 2, 1); S('Zmarszczki (siła przy danym wieku)', 'wrinkles', 0, 2, 1, 'Wiek ustawisz w zakładce Tkanki i wiek');
    S('Przeświecanie (rozpraszanie podpowierzchniowe)', 'sss', 0, 2, 1, 'Miękkie, czerwonawe przejście w cień i prześwit uszu pod światło');
    p.appendChild(el('h3', null, 'Znamiona'));
    S('Piegi', 'freckles', 0, 1.5, 0);
    S('Pieprzyki', 'moles', 0, 8, 0, '', v => String(Math.round(v)));
    S('Rozmieszczenie pieprzyków', 'moleSeed', 1, 50, 7, '', v => '#' + Math.round(v));
  }

  // ---------- fryzura ----------
  hairSlider(p, label, k, min, max, fmtF, hint, step) {
    const H = this.hair.params;
    return this.addSlider(p, { label, min, max, hint }, { get: () => H[k], set: v => { this.hair.set({ [k]: v }); }, step: step || (max - min) / 100, fmt: fmtF || (v => v.toFixed(2)), zero: ({ ...HAIR_DEFAULT, ...(HAIR_STYLES[H.style] || {}) })[k], noHL: true });
  }
  chips(p, items, cur, pick) {
    const w = el('div', 'chips');
    for (const [v, n] of items) { const b = el('button', 'chip' + (cur() === v ? ' on' : ''), n); b.onclick = () => { pick(v); w.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); this.pushUndo(); }; w.appendChild(b); }
    p.appendChild(w);
  }
  buildHair(p) {
    const H = this.hair.params;
    // gotowe fryzury w grupach (automatycznie wg parametrów)
    const grp = { 'Krótkie': [], 'Średnie i długie': [], 'Kręcone, afro, liny, warkocze': [] };
    for (const [n, S] of Object.entries(HAIR_STYLES)) {
      const L = Math.max(S.top ?? 0, S.fringe ?? 0, S.sides ?? 0, S.back ?? 0, S.napeL ?? 0);
      (S.afro || S.rope || S.rows || (S.curl ?? 0) > 0.5 ? grp['Kręcone, afro, liny, warkocze'] : L > 7 ? grp['Średnie i długie'] : grp['Krótkie']).push(n);
    }
    for (const [g, names] of Object.entries(grp)) {
      p.appendChild(el('h3', null, `${g} (${names.length})`));
      this.chips(p, names.map(n => [n, n]), () => H.style, n => { this.hair.style(n); setTimeout(() => this.select('hair'), 30); });
    }
    const cm = v => v < 3 ? guardName(v) : `${v.toFixed(1)} cm`;
    p.appendChild(el('h3', null, 'Długość'));
    this.hairSlider(p, 'Góra', 'top', 0.1, 14, cm); this.hairSlider(p, 'Grzywka', 'fringe', 0.1, 16, cm);
    this.hairSlider(p, 'Boki', 'sides', 0.05, 6, cm, 'Do 2,5 cm pokazuje numer nasadki maszynki'); this.hairSlider(p, 'Tył', 'back', 0.05, 6, cm); this.hairSlider(p, 'Kark', 'napeL', 0.05, 4, cm);
    p.appendChild(el('h3', null, 'Fade / przejście'));
    this.chips(p, [['none', 'Brak'], ['taper', 'Taper'], ['low', 'Low'], ['mid', 'Mid'], ['high', 'High'], ['skin', 'Skin (do skóry)'], ['drop', 'Drop'], ['burst', 'Burst (wokół ucha)'], ['blurry', 'Blurry']], () => H.fade, v => this.hair.set({ fade: v }));
    this.hairSlider(p, 'Najkrótsze (start fade)', 'fadeMin', 0.02, 1.0, cm); this.hairSlider(p, 'Wysokość przejścia', 'fadeShift', -2, 3, v => (v > 0 ? '+' : '') + v.toFixed(1) + ' cm');
    this.chips(p, [[false, 'Płynnie z górą'], [true, 'Undercut (odcięte)']], () => H.undercut, v => this.hair.set({ undercut: v }));
    this.hairSlider(p, 'Faux hawk (szerokość pręgi)', 'hawk', 0, 4, v => v < 0.05 ? 'wył.' : v.toFixed(1) + ' cm');
    this.hairSlider(p, 'Linia góra/boki', 'topLine', 36, 60, v => v.toFixed(0) + '°', 'Gdzie zaczyna się długa góra');
    p.appendChild(el('h3', null, 'Układanie'));
    this.chips(p, [['forward', 'Do przodu'], ['back', 'Do tyłu'], ['side', 'Na bok'], ['middle', 'Środkowy przedziałek'], ['up', 'Do góry (quiff)'], ['natural', 'Naturalnie'], ['messy', 'Roztrzepane'], ['flow', 'Grzywka + boki do tyłu'], ['bun', 'Kok']], () => H.comb, v => this.hair.set({ comb: v }));
    this.hairSlider(p, 'Przedziałek (prawy ↔ lewy)', 'part', -1, 1, v => v > 0.05 ? 'lewy' : v < -0.05 ? 'prawy' : 'środek');
    this.hairSlider(p, 'Uniesienie', 'lift', 0, 1.2); this.hairSlider(p, 'Objętość', 'volume', 0, 1.2); this.hairSlider(p, 'Tekstura (nieład)', 'texture', 0, 1.2);
    this.hairSlider(p, 'Fala (krótkie)', 'wave', 0, 1.2, null, 'Delikatna fala dla krótkich fryzur; skręt dłuższych – niżej'); this.hairSlider(p, 'Sztywność', 'stiff', 0, 1); this.hairSlider(p, 'Zlepianie w kosmyki', 'clump', 0, 1);
    p.appendChild(el('h3', null, 'Skręt i forma'));
    const ctype = v => v < 0.05 ? '1 (proste)' : v < 0.15 ? '2A' : v < 0.25 ? '2B' : v < 0.4 ? '2C' : v < 0.52 ? '3A' : v < 0.64 ? '3B' : v < 0.76 ? '3C' : v < 0.85 ? '4A' : v < 0.93 ? '4B' : '4C';
    this.hairSlider(p, 'Typ skrętu', 'curl', 0, 1, ctype, '1 proste · 2 fale · 3 loki · 4 sprężynki');
    this.hairSlider(p, 'Wielkość skrętu', 'curlSize', 0.4, 1.8); this.hairSlider(p, 'Frizz (puszenie)', 'frizz', 0, 1.5);
    this.chips(p, [[false, 'Zwykłe'], [true, 'Afro (obwiednia)']], () => H.afro, v => this.hair.set({ afro: v }));
    this.chips(p, [['', 'Bez lin'], ['twists', 'Twisty'], ['dreads', 'Dready']], () => H.rope, v => this.hair.set({ rope: v }));
    this.hairSlider(p, 'Grubość lin', 'ropeR', 0.5, 2);
    this.hairSlider(p, 'High-top: płaski wierzch', 'flatTop', 0, 9, v => v < 0.05 ? 'wył.' : v.toFixed(1) + ' cm');
    this.hairSlider(p, 'Cornrows: liczba rzędów', 'rows', 0, 16, v => v < 1 ? 'wył.' : String(Math.round(v)), null, 1);
    this.hairSlider(p, 'Grawitacja', 'gravity', 0, 2); this.hairSlider(p, 'Trzymanie kształtu (produkt)', 'hold', 0, 1);
    p.appendChild(el('h3', null, 'Włos'));
    this.hairSlider(p, 'Gęstość', 'density', 0, 1.5); this.hairSlider(p, 'Grubość włosa', 'thick', 0.5, 1.8); this.hairSlider(p, 'Połysk (produkt)', 'shine', 0.2, 2.2);
    const info = el('p', 'note'); const upd = () => { info.textContent = `${this.hair.lastCount || 0} włosów · ${Math.round(this.hair.lastMs || 0)} ms`; }; upd(); this.hair.onGenerated = upd; p.appendChild(info);
  }
  buildHairline(p) {
    p.appendChild(el('p', 'note', 'Linia włosów i łysienie. Skala Norwooda: 1 = pełna linia, 2–3 = zakola, 4–5 = łysina na czubku, 6–7 = łysina typu podkowa.'));
    const nw = v => { const n = Math.round(v * 2) / 2; return 'Norwood ' + n + (n >= 4 ? ' (korona)' : ''); };
    this.hairSlider(p, 'Łysienie (skala Norwooda)', 'norwood', 1, 7, nw, null, 0.05);
    this.hairSlider(p, 'Wysokość linii czoła', 'hairline', -1.5, 3, v => (v > 0 ? '+' : '') + v.toFixed(1) + ' cm');
    this.hairSlider(p, 'Zakola (dodatkowo)', 'temples', -1, 3, v => (v > 0 ? '+' : '') + v.toFixed(1) + ' cm');
    this.hairSlider(p, 'Cypel wdowi', 'widow', 0, 1.2, v => Math.round(v * 100) + '%');
    this.hairSlider(p, 'Baczki (długość)', 'sideburns', -1.5, 2.5, v => (v > 0 ? '+' : '') + v.toFixed(1) + ' cm');
    this.hairSlider(p, 'Linia karku', 'napeH', -1.5, 2, v => (v > 0 ? '+' : '') + v.toFixed(1) + ' cm');
  }
  buildHairColor(p) {
    const H = this.hair.params;
    this.swatches(p, Object.entries(HAIR_COLORS), () => H.color, n => { const [e, ph] = HAIR_COLORS[n]; this.hair.set({ color: n, eu: e, pheo: ph }); this.select('haircolor'); },
      ([e, ph]) => `rgb(${hairColor(e, ph).map(v => Math.round(Math.pow(Math.min(1, v * 1.6), 1 / 2.2) * 255)).join(',')})`);
    this.hairSlider(p, 'Eumelanina (ciemność)', 'eu', 0, 9, v => v.toFixed(1)); this.hairSlider(p, 'Feomelanina (rudość)', 'pheo', 0, 3, v => v.toFixed(2));
    this.hairSlider(p, 'Siwizna', 'grey', 0, 1, v => Math.round(v * 100) + '%');
    p.appendChild(el('h3', null, 'Dwa odcienie'));
    this.hairSlider(p, 'Rozjaśnione końce', 'tips', 0, 1, v => Math.round(v * 100) + '%', 'Jaśniejsze końcówki (słońce, balayage)');
    this.hairSlider(p, 'Kolor końców (ciemność)', 'tipEu', 0, 6, v => v.toFixed(1));
    const b = el('button', 'big', 'Brwi w kolorze włosów'); b.onclick = () => { const c = hairColor(H.eu, H.pheo); this.brows.mat.color.setRGB(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8); }; p.appendChild(b);
  }

  // tekstura: dane RGBA bez premnożenia (wiersz 0 = dół), fill = średni kolor (liniowy)
  setPhotoTexture(data, W, H, fill) {
    const T = window.app.THREE, U = this.skinU;
    const tex = new T.DataTexture(data, W, H, T.RGBAFormat); tex.colorSpace = T.SRGBColorSpace; tex.magFilter = T.LinearFilter; tex.minFilter = T.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
    if (U.uPhotoTex.value && U.uPhotoTex.value.dispose) U.uPhotoTex.value.dispose();
    U.uPhotoTex.value = tex; U.uPhotoMix.value = 1; U.uPhotoFill.value.setRGB(fill[0], fill[1], fill[2]); U.uSkinBase.value.copy(this.mats.skin.color);
    this.photoTex = { data, W, H, fill };
    // PNG do zapisu: alfa w kanale A (bez premnożenia nie da się przez canvas – kodujemy kolor z alfą 255 i alfę osobno w dolnej połowie)
    const c = document.createElement('canvas'); c.width = W; c.height = H * 2; const g = c.getContext('2d'), img = g.createImageData(W, H * 2);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = ((H - 1 - y) * W + x) * 4, o = (y * W + x) * 4, o2 = ((y + H) * W + x) * 4;
      img.data[o] = data[s]; img.data[o + 1] = data[s + 1]; img.data[o + 2] = data[s + 2]; img.data[o + 3] = 255;
      img.data[o2] = img.data[o2 + 1] = img.data[o2 + 2] = data[s + 3]; img.data[o2 + 3] = 255; }
    g.putImageData(img, 0, 0);
    // średni kolor zapisany w pierwszym pikselu ostatniego wiersza (sRGB 8 bit wystarcza)
    this.photoTexPng = c.toDataURL('image/png'); this.photoTexFill = fill;
    try { localStorage.setItem('hhhs.photoTex', JSON.stringify({ png: this.photoTexPng, fill })); } catch {}
    this.viewer.invalidate();
  }
  async loadPhotoTexturePng(url, fill) {
    const img = new Image(); img.src = url; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight / 2, c = document.createElement('canvas'); c.width = W; c.height = H * 2; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H * 2).data, data = new Uint8Array(W * H * 4); let fr = 0, fg = 0, fb = 0, n = 0;
    const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, a = d[((y + H) * W + x) * 4], t = ((H - 1 - y) * W + x) * 4;
      data[t] = d[o]; data[t + 1] = d[o + 1]; data[t + 2] = d[o + 2]; data[t + 3] = a; if (a > 150) { fr += lin(d[o]); fg += lin(d[o + 1]); fb += lin(d[o + 2]); n++; } }
    this.setPhotoTexture(data, W, H, fill || [fr / Math.max(1, n), fg / Math.max(1, n), fb / Math.max(1, n)]);
  }

  buildPhoto(p) {
    const F = window.app.photo, st = this.photoState || (this.photoState = { gain: 1, reg: 1, skin: true });
    p.appendChild(el('p', 'note', 'Wczytaj zdjęcie na wprost (równe światło, neutralna mina, bez okularów) i najlepiej drugie dokładnie z boku. Z przodu: 478 punktów MediaPipe, z boku: linia profilu (czoło, nos, usta, broda). Wynik to przybliżenie – dopracuj suwakami.'));
    const inp = el('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
    const pick = el('button', 'big', '1. Zdjęcie z przodu'); pick.onclick = () => inp.click();
    const inp2 = el('input'); inp2.type = 'file'; inp2.accept = 'image/*'; inp2.style.display = 'none';
    const pick2 = el('button', 'big', '2. Zdjęcie z profilu (opcjonalnie)'); pick2.onclick = () => inp2.click();
    const inp3 = el('input'); inp3.type = 'file'; inp3.accept = 'image/*'; inp3.style.display = 'none';
    const pick3 = el('button', 'big', '3. Drugi profil (opcjonalnie, do tekstury)'); pick3.onclick = () => inp3.click();
    const cv = el('canvas', 'photo-prev'), cv2 = el('canvas', 'photo-prev'); const info = el('p', 'note', st.msg || '');
    p.append(pick, inp, cv, pick2, inp2, cv2, pick3, inp3, info);
    inp3.onchange = async () => { const f = inp3.files[0]; if (!f) return; const img = new Image(); img.src = URL.createObjectURL(f); await img.decode(); st.img3 = img;
      info.textContent = 'Szukam linii drugiego profilu…'; try { st.prof3 = await F.detectProfile(img); } catch (e) { st.prof3 = null; }
      info.textContent = st.prof3 ? (st.prof3.dir === (st.prof && st.prof.dir) ? 'Uwaga: oba profile są z tej samej strony.' : 'Drugi profil gotowy (używany przy teksturze).') : 'Nie znaleziono twarzy z profilu.'; };
    const draw = () => {
      if (!st.img) { cv.style.display = 'none'; return; }
      const W = 300, H = Math.round(W * st.img.naturalHeight / st.img.naturalWidth); cv.width = W; cv.height = H; cv.style.display = 'block';
      const g = cv.getContext('2d'); g.drawImage(st.img, 0, 0, W, H);
      if (st.det) { g.fillStyle = 'rgba(240,201,138,.9)'; for (const q of st.det.raw.slice(0, 468)) { g.fillRect(q.x * W - 0.8, q.y * H - 0.8, 1.6, 1.6); } }
      if (st.img2) {
        const W2 = 300, H2 = Math.round(W2 * st.img2.naturalHeight / st.img2.naturalWidth); cv2.width = W2; cv2.height = H2; cv2.style.display = 'block';
        const g2 = cv2.getContext('2d'); g2.drawImage(st.img2, 0, 0, W2, H2);
        if (st.prof) { const k = W2 / st.prof.W, d = st.prof.dir; g2.strokeStyle = 'rgba(240,201,138,.95)'; g2.lineWidth = 2; g2.beginPath(); let first = true;
          for (const [x, y] of st.prof.curve) { if (!isFinite(x)) continue; const px = (d > 0 ? x : st.prof.W - x) * k, py = -y * k; first ? g2.moveTo(px, py) : g2.lineTo(px, py); first = false; } g2.stroke(); }
      } else cv2.style.display = 'none';
    };
    const fit = () => {
      if (!st.det) return;
      const r = F.fitFace(this.model, this.rig, st.det, { reg: st.reg, profile: st.prof || null, profileWeight: 3 });
      st.id0 = Float32Array.from(this.model.ident); st.v0 = { ...this.model.values };
      applyGain();
      if (st.skin) { const sk = F.skinFromPhoto(st.img, st.det); Object.assign(this.state.skin, { melanin: sk.melanin, undertone: sk.undertone }); this.applySkin(); }
      st.msg = `Dopasowano: ${r.points} punktów, średni błąd ${r.err2d.toFixed(1)} mm (przód)` + (st.prof ? `, profil ${r.profErr.toFixed(1)} mm.` : '.'); info.textContent = st.msg; this.pushUndo();
    };
    const applyGain = () => {
      if (!st.id0) return; const g = st.gain;
      for (let k = 0; k < st.id0.length; k++) this.model.ident[k] = st.id0[k] * g;
      for (const k in st.v0) if (k !== 'pupil') this.model.values[k] = st.v0[k] * g;
      this.model.identDirty = true; this.model.dirty = true; this._measDirty = true;
    };
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const img = new Image(); img.src = URL.createObjectURL(f); await img.decode(); st.img = img; st.det = null; draw();
      info.textContent = 'Szukam twarzy… (pierwszy raz ładuje się model, kilka sekund)';
      try { st.det = await F.detectFace(img); } catch (e) { info.textContent = 'Błąd detekcji: ' + e.message; return; }
      if (!st.det) { info.textContent = 'Nie znaleziono twarzy na zdjęciu.'; return; }
      draw(); fit();
    };
    inp2.onchange = async () => {
      const f = inp2.files[0]; if (!f) return;
      const img = new Image(); img.src = URL.createObjectURL(f); await img.decode(); st.img2 = img; st.prof = null; draw();
      info.textContent = 'Szukam linii profilu…';
      try { st.prof = await F.detectProfile(img); } catch (e) { info.textContent = 'Błąd segmentacji: ' + e.message; return; }
      if (!st.prof) { info.textContent = 'Nie znaleziono twarzy z profilu.'; return; }
      draw(); if (st.det) fit(); else info.textContent = 'Profil gotowy – wczytaj jeszcze zdjęcie z przodu.';
    };
    draw();
    this.addSlider(p, { label: 'Siła dopasowania', min: 0, max: 1.6, hint: 'Mnożnik odchyleń od twarzy średniej. MediaPipe uśrednia rysy, więc lekkie wzmocnienie (1,2–1,4) bywa bliższe zdjęciu.' },
      { get: () => st.gain, set: v => { st.gain = v; applyGain(); }, step: 0.05, fmt: v => v.toFixed(2) + '×', zero: 1, noHL: true });
    this.addSlider(p, { label: 'Naturalność (regularyzacja)', min: 0.2, max: 5, hint: 'Większa = bliżej typowej twarzy, mniejsza = wierniej punktom (i ich błędom).' },
      { get: () => st.reg, set: v => { st.reg = v; clearTimeout(this._ft); this._ft = setTimeout(fit, 150); }, step: 0.05, fmt: v => v.toFixed(2), zero: 1, noHL: true });
    this.chips(p, [[true, 'Kolor skóry ze zdjęcia'], [false, 'Zostaw kolor skóry']], () => st.skin, v => { st.skin = v; });
    // --- tekstura skóry ze zdjęć ---
    p.appendChild(el('h3', null, 'Tekstura skóry ze zdjęć'));
    p.appendChild(el('p', 'note', 'Nakłada prawdziwą skórę ze zdjęć (koloryt, przebarwienia, zaczerwienienia) na model. Najpierw dopasuj kształt – tekstura liczy się dla bieżącej twarzy. Oświetlenie ze zdjęcia jest usuwane, średni kolor bierze się z odcienia w zakładce Skóra.'));
    const tb = el('button', 'big', 'Nałóż teksturę ze zdjęć'); p.appendChild(tb);
    const tinfo = el('p', 'note', this.photoTex ? 'Tekstura nałożona.' : ''); p.appendChild(tinfo);
    tb.onclick = async () => {
      if (!st.det) { tinfo.textContent = 'Najpierw wczytaj zdjęcie z przodu.'; return; }
      tinfo.textContent = 'Wypalanie tekstury… (kilka sekund)'; await new Promise(r => setTimeout(r, 30));
      try {
        const views = [{ img: st.img, cam: F.frontCamera(this.model, st.det), weight: 1 }];
        if (st.prof && st.img2) { const mt = F.profileMatch(this.model, this.rig, st.prof); if (mt) views.push({ img: st.img2, cam: F.profileCamera(st.prof, mt), weight: 0.8 }); }
        if (st.prof3 && st.img3) { const mt = F.profileMatch(this.model, this.rig, st.prof3); if (mt) views.push({ img: st.img3, cam: F.profileCamera(st.prof3, mt), weight: 0.8 }); }
        const tc = toneColor(this.state.skin.melanin, this.state.skin.undertone);
        const r = await F.bakeTexture(this.model, views, { size: 1024, target: [tc.r, tc.g, tc.b], keepHue: 0.35 });
        this.setPhotoTexture(r.data, r.W, r.H, r.fill);
        tinfo.textContent = `Gotowe (${views.length} ${views.length === 1 ? 'zdjęcie' : 'zdjęcia'}).`;
      } catch (e) { tinfo.textContent = 'Błąd: ' + e.message; }
    };
    this.addSlider(p, { label: 'Siła tekstury', min: 0, max: 1 }, { get: () => this.skinU.uPhotoMix.value, set: v => { this.skinU.uPhotoMix.value = v; this.viewer.invalidate(); }, step: 0.05, fmt: v => Math.round(v * 100) + '%', zero: this.photoTex ? 1 : 0, noHL: true });
    const ex = el('button', 'tbtn sm', 'Zapisz teksturę do pliku'), im = el('button', 'tbtn sm', 'Wczytaj teksturę z pliku'), clr = el('button', 'tbtn sm', 'Usuń teksturę');
    const row = el('div', 'chips'); row.append(ex, im, clr); p.appendChild(row);
    const fin = el('input'); fin.type = 'file'; fin.accept = 'image/png'; fin.style.display = 'none'; p.appendChild(fin);
    ex.onclick = () => { if (!this.photoTexPng) return; const a = document.createElement('a'); a.href = this.photoTexPng; a.download = 'tekstura-twarzy.png'; a.click(); };
    im.onclick = () => fin.click();
    fin.onchange = async () => { const f = fin.files[0]; if (!f) return; const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }); await this.loadPhotoTexturePng(url); tinfo.textContent = 'Tekstura wczytana.'; };
    clr.onclick = () => { this.skinU.uPhotoMix.value = 0; this.photoTex = null; this.photoTexPng = null; try { localStorage.removeItem('hhhs.photoTex'); } catch {} this.viewer.invalidate(); tinfo.textContent = 'Usunięto.'; };
  }

  buildAge(p) {
    this.addSlider(p, { label: 'Wiek', min: 18, max: 80, unit: 'lat', hint: 'Opadanie tkanek, cieńsze wargi, zapadnięte skronie, dłuższe uszy. Zmarszczki i siwienie dojdą w etapach skóry i włosów.' },
      { get: () => this.state.age, set: v => { this.state.age = v; this.applyAge(); }, step: 1, fmt: v => `${v} lat`, zero: 25, noHL: true });
  }

  buildIris(p) {
    const wrap = el('div', 'swatches');
    for (const [n, c] of Object.entries(IRIS)) {
      const s = el('button', 'sw' + (this.state.iris === n ? ' on' : '')); s.title = n;
      s.style.background = `radial-gradient(circle, #000 18%, rgb(${c.map(v => v * 330 | 0)}) 22%, rgb(${c.map(v => v * 200 | 0)}) 70%, #111 74%)`;
      s.onclick = () => { this.state.iris = n; this.applyIris(); wrap.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === s)); this.pushUndo(); };
      wrap.appendChild(s);
    }
    p.appendChild(el('h3', null, 'Kolor tęczówki')); p.appendChild(wrap); p.appendChild(el('h3', null, 'Kształt'));
  }

  refresh() { for (const s of this.sliders || []) s(); this.lightSel.value = this.state.light; this._measDirty = true; }

  updateMeasures() {
    const m = this.measures(this.model.P), e = this.measEl;
    const bar = (v, n) => { const d = (v - n) / n; return `<i style="left:${50 + Math.max(-1, Math.min(1, d * 5)) * 48}%"></i>`; };
    e.innerHTML = `<h3>Pomiary <small>szare = średnia ze skanów (model bazowy)</small></h3>` +
      m.rows.map(r => `<div class="m"><span>${r.name}</span><b>${r.value.toFixed(0)} mm</b><em>${r.norm.toFixed(0)}</em><span class="bar">${bar(r.value, r.norm)}</span></div>`).join('') +
      m.idx.map(r => `<div class="m idx"><span title="${r.desc}">${r.name}</span><b>${r.value.toFixed(1)}</b><em>${r.norm.toFixed(1)}</em><span class="bar">${bar(r.value, r.norm)}</span></div>`).join('');
  }

  showCode() {
    const d = el('div', 'modal');
    d.innerHTML = `<div class="box"><h3>Kod twarzy</h3><textarea spellcheck="false"></textarea>
      <div class="acts"><button class="tbtn" data-a="copy">Kopiuj</button><button class="tbtn" data-a="load">Wczytaj</button><button class="tbtn" data-a="save">Zapisz lokalnie</button><button class="tbtn" data-a="close">Zamknij</button></div>
      <div class="saved"></div></div>`;
    const ta = d.querySelector('textarea'); ta.value = this.code();
    const list = () => { let s = []; try { s = JSON.parse(localStorage.getItem('hhhs.saved') || '[]'); } catch {} return s; };
    const draw = () => {
      const s = list(), box = d.querySelector('.saved'); box.innerHTML = s.length ? '<h4>Zapisane</h4>' : '';
      s.forEach((x, i) => { const b = el('button', 'tbtn sm', x.name); b.onclick = () => { this.fromCode(x.code); ta.value = x.code; }; box.appendChild(b); });
    };
    d.onclick = e => {
      const a = e.target.dataset.a; if (!a && e.target !== d) return;
      if (a === 'copy') navigator.clipboard?.writeText(ta.value);
      if (a === 'load') try { this.fromCode(ta.value); } catch (err) { alert('Nieprawidłowy kod'); }
      if (a === 'save') { const s = list(); s.unshift({ name: new Date().toLocaleString('pl-PL'), code: this.code() }); try { localStorage.setItem('hhhs.saved', JSON.stringify(s.slice(0, 30))); } catch {} draw(); }
      if (a === 'close' || e.target === d) d.remove();
    };
    draw(); document.body.appendChild(d);
  }
}
