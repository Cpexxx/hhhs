# HHHS – przekazanie (handoff)

## Czym jest
Lokalna aplikacja (Electron, też przeglądarka przez `npm run dev`) do tworzenia męskiej głowy jak w grze:
twarz i czaszka anatomicznie, wiek; dalej skóra HD, fryzury, dopasowanie ze zdjęcia (patrz ROADMAP.md).

## Struktura
```
index.html, src/main.js     start: ładowanie modelu, rig, materiały, podświetlanie regionu, UI
src/asset.js                ładowanie ict.bin/json; baseUV, maska ucha (isEar z wypustek UV twarzy)
src/mesh/topology.js        sąsiedztwo CSR, geodezja (Dijkstra), normalne, smoothstep
src/head/model.js           HeadModel: baza + PCA (cache Pid) + delty kontrolek + post (zęby, powieki) → geometria
src/head/landmarks.js       punkty antropometryczne (indeksy wierzchołków), mirrorMap
src/head/fields.js          pola wag: ell (elipsoida C2, środek przyciągany do skóry), geo, upper/lower (wargi), earRoot
src/head/controls.js        DEFINICJE KONTROLEK (kategorie, zakresy, pola, operacje T/LAT/SC/ROT*)
src/head/rig.js             delty: pole → przesunięcie/jednostkę, uszy sztywne, wygładzanie Laplace'a delt,
                            powiązania części (rzęsy/okluzja/jamy: KNN; gałki i zęby: sztywno), męskość, powieki na gałce
src/head/measure.js         pomiary na żywo vs średnia modelu bazowego
src/render/viewer.js        scena, światła (presety), kamera z płynnym fokusem, przesunięcie kadru (setShift)
src/render/materials.js     materiały wg grup ICT (skóra tymczasowa – etap 3)
src/render/eyes.js          tęczówka/twardówka/rzęsy proceduralnie, rogówka w shaderze, okluzja
src/ui/ui.js, src/style.css UI w stylu kreatora postaci
electron/main.cjs           okno + protokół app:// (fetch nie działa na file://)
tools/build_ict.py          ICT-FaceKit → public/assets/ict.bin (python3 + numpy)
tools/qa/                   shot.mjs (spec ze zrzutami), sweep.mjs (kontrolki min/0/max), sheet.py, montage.py
```

## Model ICT – fakty
- cm, +x = lewa strona postaci, y w górę, z do przodu; siatka symetryczna (x=0 środek).
- 26719 wierzchołków bazowych, 28911 render (rozcięcia UV, `rmap`). Grupy materiałów jak w ICT (M_Face…).
- Części (zakresy wierzchołków) w `ict.json → parts` (z README ICT). Skóra = face + headNeck (0..11247).
- Uszy należą do `face` (wypustki UV u<0.095 / u>0.905, v 0.43–0.70).
- Tryby tożsamości: identityNNN.obj − neutral, int16 + skala; współczynniki w σ (rozkład N(0,1)).
- Rzęsy: U w kaflu UDIM (6.0–7.0), 6 pasm V (3 górne, 3 dolne warstwy), korzeń przy większym v.
- Twardówka zawiera rogówkę (UV środek 0.5, promień ~0.1) – przezroczysta w shaderze; tęczówka pod nią.
- 68 landmarków multi-PIE w `landmarks68`.

## Kontrolki – jak dodać
W `controls.js`: `add(kat, id, etykieta, jednostka, min, max, [{ w: pole, fn: op }], {hint, ear, smooth})`.
Pola: `F.ell([x,y,z], [rx,ry,rz], {sym, inner})` (środek lewej strony; sym = lustro), `F.mul/max`, `F.upper/lower`,
`F.ys/zs` (progi). Operacje na 1 jednostkę: `T`, `LAT` (na boki), `SCX/SCY/SC` (skala wokół punktu), `ROTX/ROTY/ROTZ`.
Rig sam: przenosi uszy sztywno (chyba że `ear:true`), wygładza deltę (6 iteracji), wiąże gałki/rzęsy/zęby.
Po zmianie: `node tools/qa/sweep.mjs .qa/sweep <kategoria>` i `python3 tools/qa/sheet.py .qa/sweep <kat> out.png`.

## QA w chmurze
- `node tools/qa/shot.mjs spec.mjs outdir` – spec: `{W,H,shots:[{name, setup:'kod JS', cam:[az,el,dist,tx,ty,tz]}]}`;
  `QA_LOG=1` przekazuje console.log strony. Playwright jest globalny w kontenerze (createRequire).
- Zbudowana wersja: `npx vite build && npx vite preview` i to samo przez Playwright.
- Pobranie ICT do przebudowy assetu: `git clone --depth 1 https://github.com/USC-ICT/ICT-FaceKit`.

## Pułapki
- Wygładzanie delt pomija uszy; pole ucha ma geodezyjne wygaszenie 2 cm (inaczej ucho się odrywa).
- Elipsoidy z plateau (`inner`) i małe promienie dają fałdy – stosuj szerokie pola.
- Normy pomiarów to średnia modelu, nie tabele Farkasa (landmarki na siatce ≠ definicje pomiarowe).
- PCA czasem rozchyla usta (skany); zęby są cofnięte o 3 mm w post.

## Historia
- Runda 1 (2026-11-28): plan, wybór ICT-FaceKit, etap 1 i większość 2. Zrzuty QA w `.qa/` (nie w repo).
