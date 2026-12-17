#!/bin/zsh
set -eu
cd "${0:A:h:h}"
build=$(mktemp -d "${TMPDIR:-/private/tmp}/prepos-launcher.XXXXXXXX")
contents="PrepOS.app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources" "$build/PrepOS.iconset"
cp macos/Info.plist "$contents/Info.plist"
for size in 16 32 128 256 512; do
  rsvg-convert -w "$size" -h "$size" icon.svg -o "$build/PrepOS.iconset/icon_${size}x${size}.png"
  rsvg-convert -w "$((size*2))" -h "$((size*2))" icon.svg -o "$build/PrepOS.iconset/icon_${size}x${size}@2x.png"
done
python3 - "$build/PrepOS.iconset" "$contents/Resources/PrepOS.icns" <<'PYICON'
from pathlib import Path
import struct, sys
src = Path(sys.argv[1])
entries = []
for i, size in enumerate((16, 32, 128, 256, 512)):
    for retina, tags in [(False, [b'icp4', b'icp5', b'ic07', b'ic08', b'ic09']),
                         (True, [b'ic11', b'ic12', b'ic13', b'ic14', b'ic10'])]:
        data = (src / (f'icon_{size}x{size}' + ('@2x' if retina else '') + '.png')).read_bytes()
        entries.append(struct.pack('>4sI', tags[i], len(data) + 8) + data)
body = b''.join(entries)
Path(sys.argv[2]).write_bytes(struct.pack('>4sI', b'icns', len(body)+8) + body)
PYICON
for arch in arm64 x86_64; do
  xcrun swiftc -module-cache-path "$build/cache" -target "${arch}-apple-macosx12.0" -O macos/Launcher.swift -o "$build/$arch"
done
xcrun lipo -create "$build/arm64" "$build/x86_64" -output "$contents/MacOS/PrepOS"
codesign --force --sign - PrepOS.app
codesign --verify --strict PrepOS.app
"$contents/MacOS/PrepOS" --check
