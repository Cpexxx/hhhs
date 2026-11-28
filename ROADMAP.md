# Plan rozwoju

Plan zatwierdzony 2026-11-28. Decyzje użytkownika: aplikacja lokalna (Electron), jest GPU, wszystkie licencje
dopuszczone, dopasowanie ze zdjęcia TAK, zarost NIE, wiek od razu, mimika na razie NIE, tylko mężczyźni.
Po każdym etapie: rendery przed/po do oceny użytkownika.

## Etap 1. Fundament – ZROBIONE (runda 1, 2026-11-28)
- [x] Projekt: Vite + three.js 0.187 (WebGL2) + Electron 45 (protokół app://, sandbox, contextIsolation).
- [x] Baza: ICT-FaceKit (MIT) zamiast MakeHuman – skany Light Stage, 100 cech tożsamości (PCA), oczy w stylu UE Digital
      Human, rzęsy, zęby; 53 blendshape'y ARKit zapisane na etap zdjęcia.
- [x] Pipeline `tools/build_ict.py` → `public/assets/ict.bin` (26 MB, int16).
- [x] Landmarki antropometryczne (g, n, prn, sn, ls, sto, li, sl, pg, me, en, ex, al, ch, zy, go, eu, t, ucho…).
- [x] Harness QA: `tools/qa/shot.mjs`, `sweep.mjs` (każda kontrolka min/0/max), `sheet.py`, `montage.py`.
- [x] Oczy: rogówka przezroczysta, proceduralna tęczówka (7 kolorów), twardówka z żyłkami, rzęsy z alfą, okluzja.

## Etap 2. Czaszka i tkanki – W WIĘKSZOŚCI ZROBIONE (runda 1)
- [x] ~90 kontrolek w 11 kategoriach, jednostki mm/°/%, pola wag (elipsoidy C2 + geodezja), wygładzanie delt.
- [x] Podział warg geodezyjny, uszy sztywne z łagodnym korzeniem, gałki sztywne, powieki ślizgają się po gałce.
- [x] Wiek 18–80 (geometria: opadanie tkanek, worki, chomiki, wargi, skronie, uszy).
- [x] Męskość rysów (złożony suwak), losowanie z PCA, cofnij/ponów, kod twarzy, pomiary na żywo.
- [ ] Asymetria L/P (osobne suwaki stron dla wybranych kontrolek).
- [ ] Detektor przenikania (powieki/gałka, wargi/zęby) i automatyczny sweep losowych kombinacji z progiem.
- [ ] Gęstsza siatka tyłu głowy (podział Catmulla-Clarka skalpu – potrzebne pod łysinę i fryzury).

## Runda 2 (2026-11-28) – prośby użytkownika
- [x] Brwi z włosków: gęstość, grubość, łuk, długość, ogon, odstęp, długość włosków, niesforność, 7 kolorów.
- [x] Rzęsy widoczne (mipmapy kasowały cienkie włoski; biały Fresnel na paskach).
- [x] Kolor: odcień skóry (8), czerwień warg z granicą, cienie pod oczami, powieki, rumień policzków/nosa/uszu, plamki.
- [x] Cechy PCA nazwane automatycznie z pomiarów (np. „Wargi: cienkie ↔ pełne”), podpowiedź z cechami pobocznymi.

## Etap 3. Skóra i oczy (HD)
- [x] Shader skóry (runda 3): imitacja SSS (normalne per kanał, owinięcie, prześwit uszu), dwa płaty odbicia, pory i
      mikrostruktura proceduralnie w 3D (bez tekstur i szwów), chropowatość regionów.
- [x] Kolor z melaniny i podtonu (8 presetów), regiony, naczynka, nierówny koloryt.
- [x] Zmarszczki wieku (czoło, lwia, kurze łapki, pod oczami, szyja, nad wargą), piegi, pieprzyki, plamy starcze.
- [ ] Blizny, trądzik/przebarwienia (opcjonalnie).
- [x] Brwi jako włosy (runda 2; do etapu 4: wspólny shader z fryzurami).
- [ ] Oczy: refrakcja rogówki, głębia tęczówki, wilgoć, lepsze rzęsy (pasma).
- [x] Presety światła: studio PMREM z softboxami (runda 3), okluzja z wklęsłości zamiast SSAO.
- [ ] TAA / ostrzejsza okluzja kontaktowa (opcjonalnie, jeśli będzie potrzeba).

## Etap 4. Fryzury cz. 1
- [ ] Skalp: krzywa linii włosów, Norwood 1–7, cypel wdowi, zakola, baczki, mapa gęstości, przerzedzenie korony.
- [ ] Pole kierunku czesania, prowadnice (symulacja, kolizje z głową/uszami), interpolacja do 50–120 tys. pasm.
- [ ] Render: wstążki na GPU, Marschner (R/TT/TRT), kolor z eu/feomelaniny + siwizna, deep opacity, dithering+TAA.
- [ ] Fade w numerach nasadki (#0–#8), mikro-pasma + mieszki na skórze; buzz, crew, crop, side part, slick back, quiff, pompadour.

## Etap 5. Fryzury cz. 2 + zdjęcie
- [ ] Dłuższe: curtains, flow, long, man bun, mullet; skręt 1A–4C: afro, twisty, dready, cornrows, 360 waves.
- [ ] Dopasowanie ze zdjęcia: MediaPipe Face Landmarker (478 pkt) → kamera + PCA + kontrolki; opcjonalnie tekstura z foto.

## Etap 6. UI, zapis, wydajność
- [ ] Miniatury zapisanych twarzy, porównanie A/B, eksport PNG/GLB, 60 fps przy obracaniu, tryb kart dla słabszego GPU.

## Rundy
- Runda 1 (2026-11-28): etap 1 + większość etapu 2.
