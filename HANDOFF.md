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
src/render/viewer.js        akumulacja progresywna (jitter Halton + ziarno włosów, do 64 klatek gdy nic się nie zmienia;
                            invalidate() przy każdej zmianie; converge(n) w QA), scena, światła (presety), kamera z płynnym fokusem, przesunięcie kadru (setShift)
src/render/materials.js     materiały wg grup ICT (skóra tymczasowa – etap 3)
src/render/eyes.js          tęczówka per piksel (UV ICT: źrenica r 0.205, rąbek r 0.465), załamanie w rogówce (EYE_U: oś,
                            szczyt), twardówka z naczyniami, rąbek, rogówka/film łzowy „tylko odbicie” (premultiplied),
                            okluzja powiek (v=1 górna), rzęsy alphaHash
src/render/brows.js         brwi z włosków (wstążki), generowane na neutralnej siatce, punkty przypięte do 3 wierzchołków
                            (przesunięcie styczne + wysokość wzdłuż normalnej); parametry kształtu i kolor
src/render/skincolor.js     odcień skóry (preset) × mnożnik regionalny per wierzchołek: czerwień warg (geodezja od szpary
                            ust, profil z konturu warg), cienie pod oczami, powieki, rumień, ucho, cień pod brwiami, plamki
src/render/skin.js          ★ SKÓRA: maski regionów (atrybuty pos0/sk/wr/wr2), shader: pory (Worley), mikrostruktura,
                            zmarszczki wieku, bump geometryczny (dFdx na pozycji widoku), SSS (normalne per kanał + owinięcie),
                            prześwit uszu, albedo (plamki, naczynka, piegi, pieprzyki, plamy starcze), chropowatość; toneColor
src/render/cavity.js        okluzja z wklęsłości siatki (2 skale) na wierzchołkach, co aktualizację; extra = nozdrza
src/render/studio.js        środowisko PMREM: ciemne studio + softboxy (presety światła)
src/hair/scalp.js           ★ FRYZURY: HeadField (promień głowy na kierunek, bez uszu; środek przy uszach), linia włosów
                            (punkty kontrolne w azymucie z landmarków: skroń thT, baczek thSb, ucho thEF/thEB), Norwood,
                            gęstość, strefy długości + fade + undercut, kierunek czesania, numery nasadek (GUARDS)
src/hair/strands.js         generator: korzenie na trójkątach skóry, marsz po powierzchni na wysokości warstwy, quiff,
                            fale, zlepianie do prowadnic; kark (ph < -48°) prosto wzdłuż normalnej
src/hair/render.js          wstążki do kamery w shaderze, pokrycie stochastyczne (cienkie włosy), Kajiya + 2 płaty
                            połysku, samocieniowanie warstw, kolor z eu/feomelaniny (skalibrowany), siwizna; follow()
src/hair/long.js            długie/kręcone: kolidery (głowa z HeadField, uszy – wypychanie w bok tylko po swojej stronie,
                            szyja, barki – wypychanie w górę), simulate (Verlet + FTL, hold do kształtu, wygładzanie,
                            pętle -> powrót do spoczynku), applyCurl (helisa wspólna dla kosmyka), childFrom (kosmyki/liny),
                            afroPath, bunPath2 (kok), cornrowPath (rzędy jak równoleżniki wokół osi x)
src/hair/hair.js            HairSystem: parametry, presety (HAIR_STYLES), generowanie z opóźnieniem, skóra głowy (scalp)
src/photo/fit.js            ZE ZDJĘCIA: MediaPipe Face Landmarker (lokalnie: public/mediapipe), tabela mpmap.json
                            (468 punktów -> wierzchołek ICT + rms), Procrustes (skala ustalona) + ważone LSQ z ridge na
                            PCA (K=50) i kontrolkach FIT_CATS, mimika ze zdjęcia odejmowana (ARKit), skinFromPhoto
src/photo/profile.js        PROFIL: segmentacja MediaPipe selfie_multiclass (skóra twarzy vs włosy) -> krawędź po stronie nosa;
                            w fitFace: sylwetka modelu z boku, start od czubka nosa i brody, ICP krzywej, reszty z
          automatyczne nazwy cech PCA (największa znormalizowana zmiana ~27 pomiarów, sign = kierunek)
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
- viewer.converge() musi wyzerować akumulację przy zmianie kamery – inaczej toDataURL zwracał POPRZEDNI kadr
  (przez to pierwsza kalibracja MediaPipe miała błąd 3 cm zamiast 2 mm).
- Dopasowanie ze zdjęcia: MediaPipe silnie uśrednia rysy (różnica punktów między różnymi twarzami ~2,5 mm),
  głębia praktycznie nieobserwowalna – test tools/qa/test_fit_photo.mjs: poprawa widoku z przodu, 3D ≈ bez poprawy.
  Lepsza droga: sieć regresji 3DMM (np. MICA/DECA przez onnxruntime-web) + przeniesienie FLAME -> ICT.
- Electron: wasm MediaPipe ładowany przez app:// – nie testowane w chmurze (sprawdzić MIME application/wasm).
- Cienie rzuca osobna siatka `caster` (tylko skóra/zęby) – przezroczyste warstwy oka rzucały cień kształtu szpary na policzek.
- QA: shot.mjs ustawia accMax = window.__conv (domyślnie 8) i czeka na zbieżność; zrzut może trwać kilkadziesiąt s.
- Porównanie kamery w akumulacji w Float64 (Float32 ≠ float64 → reset co klatkę).
- Długie włosy: kolizje radialne z uszami/barkami odwracały pasma i zakleszczały je – patrz komentarze w long.js.
  Kontrola: skrypt liczący sumę kątów zgięcia pasma (>8 rad = pętla), cel 0.
- Włosy: alpha-to-coverage NIE sumuje cienkich włosów (ten sam wzór próbek) – stąd pokrycie stochastyczne w shaderze.
- Shader włosów: światło / π (jak three), inaczej 3× za jasno. AgX rozjaśnia ciemne tony – kolory kalibrowane renderem.
- Promienie z środka głowy są styczne do szyi – nie rzutuj włosów karku przez HeadField.
- Głowa ICT ma niskie sklepienie (gładzizna→szczyt ~8,5 cm): trichion = g.y + 4,4.
- Pierwsza klatka po starcie bywa bez mapy otoczenia (PMREM) – w QA czekaj chwilę albo rób 2 klatki.
- GTAO (EffectComposer) próbowane w rundzie 3: spłaszczało obraz i dawało bezużyteczny bufor AO w tej scenie (cm) –
  zastąpione okluzją z wklęsłości (cavity.js). Nie wracać bez powodu.
- Cienie: normalBias 0.18 (cm) – mniejsze dawało kropkowany „acne" w cieniu.
- Geodezja liczy w float64 (przy float32 zaokrąglenie gubiło wierzchołki – do rundy 2 pola upper/lower i ucha były ucięte).
- Rzęsy i inne cienkie pasy oglądane pod kątem: bez połysku (Lambert), inaczej Fresnel je bieli. Alfa: alphaToCoverage.
- Brwi aktualizuje `model.onUpdate` – nie wywołuj przeliczeń zależnych od siatki tylko z pętli klatek.
- Wnętrze ust nie ma AO: zęby celowo ciemne (inaczej świecą w szczelinie warg, PCA lekko rozchyla usta).
- Wygładzanie delt pomija uszy; pole ucha ma geodezyjne wygaszenie 2 cm (inaczej ucho się odrywa).
- Elipsoidy z plateau (`inner`) i małe promienie dają fałdy – stosuj szerokie pola.
- Normy pomiarów to średnia modelu, nie tabele Farkasa (landmarki na siatce ≠ definicje pomiarowe).
- PCA czasem rozchyla usta (skany); zęby są cofnięte o 3 mm w post.

## Historia
- Runda 10 (2026-11-28): dopasowanie do zdjęć użytkownika (optymalizacja przód+profil), tekstura skóry ze zdjęć, objętość i dwa odcienie włosów, czesanie flow.
- Runda 9 (2026-11-28): drugie zdjęcie (profil) w dopasowaniu; testy syntetyczne: profil poprawia nos/brodę, 3D ≈ neutralna.
- Runda 8 (2026-11-28): dopasowanie ze zdjęcia (MediaPipe, kalibracja 468 punktów, kolor skóry), naprawa converge().
- Runda 7 (2026-11-28): 29 fryzur z trendów 2025/26 (55 presetów razem), burst/drop/blurry fade, faux hawk, high-top.
- Runda 6 (2026-11-28): jakość – akumulacja progresywna, cień włosów, realistyczne oczy (refrakcja, tęczówka, refleksy, źrenica).
- Runda 5 (2026-11-28): długie (fizyka), skręt 1–4C, afro, twisty, dready, kok, cornrows, mullet, curtains, flow.
- Runda 4 (2026-11-28): fryzury cz. 1 – linia włosów/Norwood, 14 presetów, fade w nasadkach, pasma, kolor włosów.
- Runda 3 (2026-11-28): realistyczna skóra (shader), studio PMREM, okluzja z wklęsłości, melanina/podton, znamiona.
- Runda 2 (2026-11-28): brwi (włoski), naprawione rzęsy, kolor skóry i regionów, zakładka Skóra, nazwy cech PCA, błąd geodezji.
- Runda 1 (2026-11-28): plan, wybór ICT-FaceKit, etap 1 i większość 2. Zrzuty QA w `.qa/` (nie w repo).
