#!/usr/bin/env bash
# Baut die Jetski-Racer APK ohne Gradle (WebView-Huelle + gebuendeltes Three.js-Spiel).
# Benoetigt (Ubuntu): android-sdk-build-tools android-sdk-platform-23 dalvik-exchange apksigner zipalign aapt
set -euo pipefail
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk
JAR=$SDK/platforms/android-23/android.jar
OUT=build
rm -rf "$OUT" && mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/assets" dist

# 1) Web-Spiel buendeln
npx esbuild src/main.js --bundle --minify --format=iife --target=es2019 --outfile=web/game.js
cp -r web/index.html web/game.js web/thumbs web/sky web/tex web/models "$OUT/assets/"

# 2) Ressourcen + R.java
aapt package -f -m -J "$OUT/gen" -M android/AndroidManifest.xml -S android/res -I "$JAR"

# 3) Java kompilieren und dexen
javac -source 8 -target 8 -nowarn -bootclasspath "$JAR" -d "$OUT/classes" \
  -Xlint:-options $(find android/src "$OUT/gen" -name '*.java')
dalvik-exchange --dex --output="$OUT/classes.dex" "$OUT/classes"

# 4) APK packen (resources.arsc unkomprimiert fuer targetSdk >= 30)
aapt package -f -0 arsc -0 glb -0 jpg -0 png -M android/AndroidManifest.xml -S android/res -A "$OUT/assets" -I "$JAR" -F "$OUT/unsigned.apk"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

# 5) Signieren (Debug-Schluessel, wird bei Bedarf erzeugt)
KS=android/debug.keystore
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias jetski \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Jetski Racer" >/dev/null 2>&1
fi
apksigner sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --ks-key-alias jetski \
  --out dist/JetskiRacer.apk "$OUT/aligned.apk"
apksigner verify --verbose dist/JetskiRacer.apk | head -4
ls -la dist/JetskiRacer.apk
