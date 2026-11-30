#!/bin/zsh
# Render a composition, then re-encode to HEVC CRF 20 (~5x smaller, same look; the film grain is what bloats the raw file).
# Usage: tools/render.sh <CompositionId> <out.mp4>    -> keeps only <out.mp4> (HEVC); raw render goes to a temp file
set -e
id=$1 out=$2 raw=${2:r}.raw.mp4
npx remotion render $id $raw --log=error
ffmpeg -y -v error -i $raw -c:v libx265 -preset medium -crf 20 -tag:v hvc1 -x265-params log-level=error -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k $out
rm $raw; ls -la $out
