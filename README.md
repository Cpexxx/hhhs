# HHHS – kreator głowy

Kreator męskiej głowy w stylu ekranu tworzenia postaci: czaszka, twarz (anatomicznie, w mm i stopniach),
wiek, a w kolejnych etapach realistyczna skóra, fryzury i dopasowanie ze zdjęcia.

## Uruchomienie (lokalnie)
```bash
npm install
npm start          # buduje i otwiera aplikację desktopową (Electron)
```
albo w przeglądarce (szybsze przy pracy nad kodem):
```bash
npm run dev        # http://localhost:5173
```
Wymagana karta graficzna z WebGL2.

## Licencje
- Kod: własny.
- Model twarzy: [ICT-FaceKit](https://github.com/USC-ICT/ICT-FaceKit) (MIT, USC Institute for Creative Technologies),
  przetworzony do `public/assets/ict.bin` przez `tools/build_ict.py`. Licencja w `third_party/ICT-FaceKit/`.
- three.js (MIT).
