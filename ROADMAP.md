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
- [x] Oczy (runda 6): refrakcja rogówki, tęczówka per piksel (kryza, krypty, bruzdy, rąbek), refleksy, film łzowy, cień powiek, źrenica, rzęsy.
- [x] Presety światła: studio PMREM z softboxami (runda 3), okluzja z wklęsłości zamiast SSAO.
- [ ] TAA / ostrzejsza okluzja kontaktowa (opcjonalnie, jeśli będzie potrzeba).

## Etap 4. Fryzury cz. 1
- [x] Linia włosów (runda 4): Norwood 1–7, wysokość czoła, zakola, cypel wdowi, baczki, kark, łysina na koronie.
- [x] Kierunek czesania (6 trybów), pasma (~44 tys.) po powierzchni głowy, zlepianie, fale, quiff/pompadour.
- [x] Render: wstążki na GPU, 2 przesunięte płaty połysku (R/TRT), kolor z melanin + siwizna, samocieniowanie warstw.
- [x] Fade w numerach nasadki, undercut, mieszki i cień na skórze głowy; 14 presetów.
- [x] Włosy rzucają cień (runda 6), ziarno usunięte akumulacją progresywną.
- [ ] Lepsze długie zaczesane (slick back ma mało objętości).
- [ ] Gęstsza siatka tyłu głowy (łysina z bliska).

## Runda 7 (2026-11-28) – fryzury z trendów 2025/2026
- [x] 29 nowych presetów na podstawie artykułów (FashionBeans, Behindthechair, Ape to Gentleman, Latest-Hairstyles,
      The Fashionisto; strony czytane przez wyszukiwarkę – bezpośredni dostęp zablokowany w sieci środowiska).
- [x] Nowe mechanizmy: burst fade (wokół ucha), drop fade, blurry fade, faux hawk (pręga), high-top (płaski wierzch),
      presety z narzuconym kolorem (platyna) z powrotem do koloru użytkownika, grupy presetów w UI.

## Etap 5. Fryzury cz. 2 + zdjęcie
- [x] Dłuższe (runda 5): curtains, flow, długie proste/falowane, man bun, mullet; skręt 1–4C, afro (+ z fadem), twisty, dready, cornrows.
- [ ] 360 waves, warkocze luźne, długie dready do pasa; włosy rzucające cień; szybsza symulacja (Web Worker).
- [x] Dopasowanie ze zdjęcia (runda 8): MediaPipe → pozycja + PCA + kontrolki, kolor skóry; siła i naturalność.
- [x] Drugie zdjęcie z profilu (runda 9): linia profilu z segmentacji, ICP, wspólne dopasowanie.
- [ ] Ręczne dopracowanie na zdjęciach użytkownika (analiza przez porównanie renderów) – w toku rozmowy.
- [ ] Ewentualnie sieć 3DMM (MICA/DECA, onnxruntime-web).

## Etap 6. UI, zapis, wydajność
- [ ] Miniatury zapisanych twarzy, porównanie A/B, eksport PNG/GLB, 60 fps przy obracaniu, tryb kart dla słabszego GPU.

## Rundy
- Runda 1 (2026-11-28): etap 1 + większość etapu 2.
