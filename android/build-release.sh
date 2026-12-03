#!/usr/bin/env bash
# Build the framework-only Android app using the official SDK, without a Gradle dependency download.
set -euo pipefail
if [[ $# != 1 ]]; then
  echo 'Usage: ANDROID_HOME=... ANDROID_SIGNING_KEY=... ANDROID_SIGNING_CERT=... ./build-release.sh output.apk' >&2
  exit 2
fi
: "${ANDROID_HOME:?Set ANDROID_HOME to a Platform 35 SDK with Build Tools 35.0.0}"
: "${ANDROID_SIGNING_KEY:?Set ANDROID_SIGNING_KEY to a PKCS#8 PEM key}"
: "${ANDROID_SIGNING_CERT:?Set ANDROID_SIGNING_CERT to the matching X.509 certificate}"
project_dir="$(cd "$(dirname "$0")" && pwd)"
sdk_tools="$ANDROID_HOME/build-tools/35.0.0"
platform_jar="$ANDROID_HOME/platforms/android-35/android.jar"
src="$project_dir/app/src/main"
umask 077
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/gen" "$tmp/classes" "$tmp/dex"

# The Android Gradle plugin normally injects these manifest attributes from the build configuration.
python3 - "$project_dir/app/build.gradle" "$src/AndroidManifest.xml" "$tmp/AndroidManifest.xml" <<'PY'
from pathlib import Path
import re, sys
from xml.etree import ElementTree as ET
settings, manifest, output = map(Path, sys.argv[1:])
config = settings.read_text()
def value(name):
    return re.search(r'^\s*' + name + r"\s+['\"]?([\w.]+)", config, re.M)[1]
android = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', android)
doc = ET.parse(manifest)
root = doc.getroot()
root.set('package', value('applicationId'))
root.set('{%s}versionCode' % android, value('versionCode'))
root.set('{%s}versionName' % android, value('versionName'))
sdk = ET.Element('uses-sdk')
sdk.set('{%s}minSdkVersion' % android, value('minSdk'))
sdk.set('{%s}targetSdkVersion' % android, value('targetSdk'))
root.insert(0, sdk)
doc.write(output, encoding='utf-8', xml_declaration=True)
PY

"$sdk_tools/aapt2" compile --dir "$src/res" -o "$tmp/resources.zip"
asset_args=()
if [[ -d "$src/assets" ]]; then
  asset_args=(-A "$src/assets")
fi
"$sdk_tools/aapt2" link -I "$platform_jar" --manifest "$tmp/AndroidManifest.xml" \
  --java "$tmp/gen" "${asset_args[@]}" -o "$tmp/unsigned.apk" "$tmp/resources.zip"

shopt -s globstar nullglob
sources=("$src"/java/**/*.java "$tmp"/gen/**/*.java)
java -m jdk.compiler/com.sun.tools.javac.Main -encoding UTF-8 -source 8 -target 8 \
  -Xlint:-options -bootclasspath "$sdk_tools/core-lambda-stubs.jar:$platform_jar" -d "$tmp/classes" "${sources[@]}"
java -m jdk.jartool/sun.tools.jar.Main -cf "$tmp/classes.jar" -C "$tmp/classes" .
"$sdk_tools/d8" --release --min-api 24 --lib "$platform_jar" --output "$tmp/dex" "$tmp/classes.jar"
python3 - "$tmp/unsigned.apk" "$tmp/dex" <<'PY'
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import sys
with ZipFile(sys.argv[1], 'a') as apk:
    for item in sorted(Path(sys.argv[2]).glob('classes*.dex')):
        apk.write(item, item.name, compress_type=ZIP_DEFLATED)
PY
"$sdk_tools/zipalign" -f 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"
openssl pkcs8 -topk8 -nocrypt -in "$ANDROID_SIGNING_KEY" -outform DER -out "$tmp/signing.pk8"
"$sdk_tools/apksigner" sign --key "$tmp/signing.pk8" --cert "$ANDROID_SIGNING_CERT" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false --out "$tmp/signed.apk" "$tmp/aligned.apk"
"$sdk_tools/apksigner" verify --verbose --print-certs "$tmp/signed.apk"
"$sdk_tools/zipalign" -c 4 "$tmp/signed.apk"
mkdir -p "$(dirname "$1")"
install -m 0644 "$tmp/signed.apk" "$1"
