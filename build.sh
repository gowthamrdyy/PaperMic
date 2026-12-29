#!/bin/bash
set -eu
app="Padutha Theyaga.app"
test ! -e "$app"
s="$app/Contents/Resources/Studio"
r="$s/.runtime"
mkdir -p "$app/Contents/MacOS" "$r"
cp Info.plist "$app/Contents/"
cp Studio.icns "$app/Contents/Resources/"
cp -R Studio/public Studio/*.py Studio/models.json "$s/"
cp -R Studio/thirdparty "$r/"
uv python install 3.12
root="$(uv python find --managed-python 3.12)"
cp -R "$(dirname "$(dirname "$(realpath "$root")")")" "$r/venv"
uv pip install --target "$r/venv/lib/python3.12/site-packages" --python "$root" -r requirements.txt
cp "$r"/venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-* "$r/ffmpeg"
chmod +x "$r/ffmpeg"
uv python install 3.10
indic="$(uv python find --managed-python 3.10)"
cp -R "$(dirname "$(dirname "$(realpath "$indic")")")" "$r/indic"
uv pip install --target "$r/indic/lib/python3.10/site-packages" --python "$indic" -r indic-requirements.txt
swiftc -parse-as-library -swift-version 5 -target arm64-apple-macosx14.0 Studio/Launcher.swift -o "$app/Contents/MacOS/Studio"
codesign --force --sign - --timestamp=none "$app"
