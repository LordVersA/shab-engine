#!/bin/zsh
# Render a composition, then re-encode to HEVC CRF 20 (~5x smaller, same look; the film grain is what bloats the raw file).
# Usage: tools/render.sh <CompositionId> <out.mp4>    -> keeps only <out.mp4> (HEVC); raw parts go to a temp folder
# Long videos render in chunks of CHUNK frames (default 1200), each in a fresh browser: in one long run the WebGL
# picture went black after ~1800 frames. Audio renders once, whole, so the chunk joins can't click.
set -e
id=$1 out=$2 tmp=${2:r}.parts chunk=${CHUNK:-1200}
# QA gate: a final render needs out/qa/<id>/report.txt (tools/qa.sh) newer than every source file of the project. FORCE=1 skips it (test renders)
qa=out/qa/$id/report.txt
if [[ -z $FORCE ]]; then
  [[ -f $qa ]] || { echo "no QA for $id: run tools/qa.sh $id first (FORCE=1 to skip)"; exit 1; }
  newer=$(find -L . \( -name node_modules -o -name out -o -name assets -o -name public -o -name .git \) -prune -o -type f \( -name '*.js' -o -name '*.jsx' -o -name '*.mjs' -o -name '*.json' \) -newer $qa -print 2>/dev/null | head -3)
  [[ -z $newer ]] || { printf 'QA for %s is older than:\n%s\nre-run tools/qa.sh %s (FORCE=1 to skip)\n' $id "$newer" $id; exit 1; }
fi
n=$(npx remotion compositions 2>/dev/null | awk -v id=$id '$1 == id { print $4 }')
[[ -n $n ]] || { echo "no composition $id"; exit 1; }
rm -rf $tmp; mkdir -p $tmp
for ((a = 0; a < n; a += chunk)); do
  b=$(( a + chunk - 1 < n - 1 ? a + chunk - 1 : n - 1 ))
  echo "frames $a-$b of $n"
  npx remotion render $id $tmp/$a.mp4 --frames=$a-$b --muted --log=error
  echo "file '$a.mp4'" >> $tmp/list.txt
done
npx remotion render $id $tmp/audio.wav --codec=wav --log=error
ffmpeg -y -v error -f concat -safe 0 -i $tmp/list.txt -i $tmp/audio.wav -map 0:v -map 1:a -c:v libx265 -preset medium -crf 20 -tag:v hvc1 -x265-params log-level=error -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 192k -shortest $out
rm -rf $tmp; ls -la $out
