#!/bin/sh
set -eu

cd "$(dirname "$0")/.."

normalize_frame() {
  src="$1"
  out="$2"
  scale="$3"
  grade="${4:-null}"

  crop=$(ffmpeg -hide_banner -loglevel info -i "$src" -vf alphaextract,bbox -frames:v 1 -f null - 2>&1 \
    | sed -n 's/.*crop=\([0-9][0-9]*:[0-9][0-9]*:[0-9][0-9]*:[0-9][0-9]*\).*/\1/p' \
    | tail -n 1)

  if [ -z "$crop" ]; then
    echo "No alpha bounding box found for $src" >&2
    return 1
  fi

  ffmpeg -hide_banner -loglevel error -y -i "$src" \
    -vf "crop=$crop,scale=trunc(iw*$scale/2)*2:trunc(ih*$scale/2)*2,$grade,pad=160:120:(ow-iw)/2:120-ih:color=0x00000000,format=rgba" \
    "$out"
}

normalize_frame_to_height() {
  src="$1"
  out="$2"
  target_height="$3"
  grade="${4:-null}"

  crop=$(ffmpeg -hide_banner -loglevel info -i "$src" -vf alphaextract,bbox -frames:v 1 -f null - 2>&1 \
    | sed -n 's/.*crop=\([0-9][0-9]*:[0-9][0-9]*:[0-9][0-9]*:[0-9][0-9]*\).*/\1/p' \
    | tail -n 1)

  if [ -z "$crop" ]; then
    echo "No alpha bounding box found for $src" >&2
    return 1
  fi

  crop_height=$(printf '%s\n' "$crop" | cut -d: -f2)
  scale=$(awk "BEGIN { printf \"%.6f\", $target_height / $crop_height }")

  ffmpeg -hide_banner -loglevel error -y -i "$src" \
    -vf "crop=$crop,scale=trunc(iw*$scale/2)*2:trunc(ih*$scale/2)*2,$grade,pad=160:120:(ow-iw)/2:120-ih:color=0x00000000,format=rgba" \
    "$out"
}

mkdir -p graphics/normalized/walk1 graphics/normalized/pause1 graphics/normalized/peck

for src in graphics/walk1/*.png; do
  normalize_frame_to_height "$src" "graphics/normalized/walk1/$(basename "$src")" 106
done

for src in graphics/pause1/*.png; do
  normalize_frame "$src" "graphics/normalized/pause1/$(basename "$src")" 0.49
done

for src in \
  graphics/peck/peck_0001.png \
  graphics/peck/peck_0023.png \
  graphics/peck/peck_0027.png \
  graphics/peck/peck_0032.png \
  graphics/peck/peck_0049.png
do
  normalize_frame "$src" "graphics/normalized/peck/$(basename "$src")" 1.0 "colorchannelmixer=rr=0.64:gg=0.64:bb=0.64:aa=1,eq=contrast=1.10:saturation=0.80"
done
