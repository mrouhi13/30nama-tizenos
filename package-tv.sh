#!/bin/sh
# ./package-tv.sh packages the app; ./package-tv.sh <tv-ip> also installs and opens it (Apps2Samsung signs it).
set -e
cd "$(dirname "$0")"
rm -f 30nama-tizenos.wgt
(cd tizen-app && zip -qr ../30nama-tizenos.wgt . -x 'tools/*' 'js/tmdb-token.js' 'js/dev-session.js' '*.example.js' README.md)
! unzip -l 30nama-tizenos.wgt | grep -E 'service/|takeover|snap\.js'
[ -z "$1" ] || ~/.local/opt/apps2samsung-cli/apps2samsung-cli install 30nama-tizenos.wgt --tv "$1" --samsung-cert --launch --plain
