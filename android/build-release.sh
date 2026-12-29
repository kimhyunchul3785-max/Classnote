#!/usr/bin/env bash
# Sign the release APK. Gradle builds it from this directory, or pass the unsigned APK that the
# "Android app" GitHub workflow produced when this machine cannot download Google's Maven packages.
set -euo pipefail
if [[ $# != 1 && $# != 2 ]]; then
  echo 'Usage: ANDROID_HOME=... ANDROID_SIGNING_KEY=... ANDROID_SIGNING_CERT=... ./build-release.sh output.apk [unsigned.apk]' >&2
  exit 2
fi
: "${ANDROID_HOME:?Set ANDROID_HOME to a Platform 35 SDK with Build Tools 35.0.0}"
: "${ANDROID_SIGNING_KEY:?Set ANDROID_SIGNING_KEY to a PKCS#8 PEM key}"
: "${ANDROID_SIGNING_CERT:?Set ANDROID_SIGNING_CERT to the matching X.509 certificate}"
project_dir="$(cd "$(dirname "$0")" && pwd)"
sdk_tools="$ANDROID_HOME/build-tools/35.0.0"
umask 077
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
if [[ $# == 2 ]]; then
  cp "$2" "$tmp/unsigned.apk"
else
  (cd "$project_dir" && gradle --console=plain assembleRelease)
  cp "$project_dir/app/build/outputs/apk/release/app-release-unsigned.apk" "$tmp/unsigned.apk"
fi

"$sdk_tools/zipalign" -f 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"
openssl pkcs8 -topk8 -nocrypt -in "$ANDROID_SIGNING_KEY" -outform DER -out "$tmp/signing.pk8"
"$sdk_tools/apksigner" sign --key "$tmp/signing.pk8" --cert "$ANDROID_SIGNING_CERT" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false --out "$tmp/signed.apk" "$tmp/aligned.apk"
"$sdk_tools/apksigner" verify --verbose --print-certs "$tmp/signed.apk"
"$sdk_tools/zipalign" -c 4 "$tmp/signed.apk"
mkdir -p "$(dirname "$1")"
install -m 0644 "$tmp/signed.apk" "$1"
