#!/bin/sh
# Fetches the projects we learn from into reference/ (not in git, never imported or run).
cd "$(dirname "$0")/.." && mkdir -p reference && cd reference || exit 1
get() {
	[ -d "$1" ] && return
	git init -q "$1" && git -C "$1" fetch -q --depth 1 "https://github.com/$2" "$3" && git -C "$1" checkout -q FETCH_HEAD
	rm -rf "$1/.claude" # their agent skills are not ours
}
get handhold Ozbrett/handhold 270b74ee4d5c64f8e7d7ac19aea760115d3aba59
get 25th-procedural-hands iam25th1/25th-procedural-hands 94d3beba200a57cf221cea6c80a0a216bf5bab24
get momentum facebookresearch/momentum 6c48e2ccf5318741893255edd67c4b65f1bf8a0e
