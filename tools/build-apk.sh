#!/bin/sh
# Builds the Android app. Needs a JDK, aapt, zipalign, apksigner and dalvik-exchange (all in Debian and Ubuntu).
#   ANDROID_JAR  the Android 11 (API 30) platform jar
#   KEYSTORE     the signing key, kept OUT of this repository. KEYPASS_FILE holds its password.
# Use the same key every time, or the tablet refuses to install over the old app.
set -eu
cd "$(dirname "$0")/.."; out=${1:-dashboard.apk}; w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
version=$(sed -n 's/.*"version": *"\([0-9.]*\)".*/\1/p' package.json); code=$(sed -n 's/.*"versionCode": *\([0-9]*\).*/\1/p' package.json)
node tools/build-sw.mjs; mkdir -p "$w/assets/site" "$w/res" "$w/classes"; cp -r android/res/. "$w/res"; cp icons/icon-512.png "$w/res/drawable/picture.png"
node -e 'const fs=require("fs"),l=JSON.parse(fs.readFileSync("update.json"));for(const f of ["update.json",...Object.keys(l.files)]){const t=process.argv[1]+"/"+f;fs.mkdirSync(require("path").dirname(t),{recursive:true});fs.copyFileSync(f,t)}' "$w/assets/site"
javac -nowarn -Xlint:-options --release 8 -cp "$ANDROID_JAR" -d "$w/classes" android/src/io/github/v33/dashboard/*.java
dalvik-exchange --dex --min-sdk-version=26 --output="$w/classes.dex" "$w/classes"
aapt package -f -M android/AndroidManifest.xml -S "$w/res" -A "$w/assets" -I "$ANDROID_JAR" --min-sdk-version 30 --target-sdk-version 30 --version-code "$code" --version-name "$version" -F "$w/raw.apk"
(cd "$w" && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 "$w/raw.apk" "$w/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "file:$KEYPASS_FILE" --min-sdk-version 30 --out "$out" "$w/aligned.apk"; rm -f "$out.idsig"
apksigner verify --min-sdk-version 30 "$out" && ls -l "$out"
