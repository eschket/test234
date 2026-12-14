# Jetski Racer (Android)

3D-Jetski-Rennspiel: 4 Level, 4 KI-Gegner, Tricks (Backflip, 360 Spin, Barrel Roll), Power-ups (Turbo, Schild, Schockwelle, Mega-Sprung), Punkte und Sterne.

**APK:** `dist/JetskiRacer.apk` → aufs Handy kopieren und installieren („Installation aus unbekannten Quellen“ erlauben).

## Technik
- Grafik: Three.js (WebGL) in einer schlanken Android-WebView-App, alles offline.
- Realistische Optik: HDR-Himmel als Hintergrund und Umgebungslicht (Spiegelungen auf Lack und Wasser), FFT-Ozean-Normalmap, Küstenschaum, echte Schatten, Bloom.
- Inseln mit Sand-/Gras-/Fels-Texturen, echte 3D-Modelle (Bäume, Felsen, Seezeichen, Schiffe), für Handys vereinfacht und komprimiert (meshopt, WebP).
- Außerhalb der Bojen-Fahrrinne starker Wasserwiderstand (kein Abkürzen).
- Grafik-Schalter „Schnell“: ohne Schatten/Bloom, niedrigere Auflösung; ruckelt es, stellt das Spiel einmalig automatisch um.
- Wellen: Tiefwasser-Wellen mit echter Dispersion (ω = √(g·k)); dieselbe Funktion steuert Optik (Shader) und Physik.
- Physik: Auftrieb (Feder/Dämpfer), Wasserwiderstand linear + quadratisch, seitliche Rumpfführung, Hangabtrieb auf Wellen, Lenkung nur mit Schub (wie beim echten Jetski), ballistische Flugphase.

## Steuerung
Gas automatisch · ◀ ▶ lenken (oder Neigen) · BOOST · ITEM · BREMSE · in der Luft FLIP / SPIN / ROLLE – Trick vor der Landung beenden, sonst Sturz.
Tastatur (Browser): Pfeile/WASD, Leertaste = Boost, E = Item, 1/2/3 = Tricks, P = Pause.

## Bauen
```
npm install
./build-apk.sh      # braucht: android-sdk-build-tools android-sdk-platform-23 dalvik-exchange apksigner zipalign aapt
```
Im Browser testen: `web/index.html` öffnen (nach `npx esbuild src/main.js --bundle --format=iife --outfile=web/game.js`).

## Quellen
Himmel (HDRI), Texturen und 3D-Modelle: [Poly Haven](https://polyhaven.com) – CC0 (gemeinfrei).
