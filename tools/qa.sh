#!/bin/zsh
# QA pass before a final render: a fast draft (1 sample/frame) with shot labels and red flag markers, then
#   out/qa/<Comp>/report.txt  shots, motion-blur samples, flags (people: src/qa/people.js; props and camera: src/qa/props.js; light: qa.mjs). The same flag in several shots of a set is printed once
#   out/qa/<Comp>/shots.png   contact sheet: the middle frame of every shot
#   out/qa/<Comp>/flags.png   every flagged frame (first 48), ringed in red
# Usage: tools/qa.sh <CompositionId> [frames, e.g. 0-900]
set -e
id=$1 d=out/qa/$1; mkdir -p $d
npx remotion render $id $d/draft.mp4 --props='{"mb":1,"qa":1}' --scale=0.5 ${2:+--frames=$2} --log=verbose > $d/log.txt 2>&1 || { tail -30 $d/log.txt; exit 1; }
node ${0:A:h}/qa.mjs $d ${${2:-0}%%-*}
sheet() { [ -s $d/$1.sel ] || return 0; local n=$(( $(tr -cd '+' < $d/$1.sel | wc -c) + 1 ))
  ffmpeg -v error -y -i $d/draft.mp4 -vf "select='$(cat $d/$1.sel)',scale=270:480,tile=8x$(( (n + 7) / 8 )):padding=4" -frames:v 1 -fps_mode vfr $d/$1.png; }
sheet shots; sheet flags; rm -f $d/*.sel $d/log.txt
cat $d/report.txt; ls $d
