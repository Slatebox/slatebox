#!/bin/sh
# The fonts a server image draws pictures and PDFs with, past Slatebox's own (docs/export.md): one folder of
# files, the same for Cloud (web/Dockerfile) and self-host (self-host/Dockerfile). Runs in a build stage on
# Alpine 3.24: apk checks each package's signature, and only the files named here go on to the image
# (58.7 MB; the packages hold some 300 MB more: serif, condensed and fixed-width faces).
#
#   sh collect.sh OUTPUT_DIRECTORY
#
# A file a newer package no longer has stops the build. All are under the SIL Open Font License 1.1: OFL.txt.
set -eu
out=${1:?Usage: collect.sh OUTPUT_DIRECTORY}
scripts='Arabic Hebrew Thai Devanagari Bengali Tamil Telugu Gujarati Gurmukhi Kannada Malayalam Sinhala Khmer Lao Myanmar Armenian Georgian Ethiopic'

packages='font-noto font-noto-cjk font-noto-emoji font-noto-symbols font-noto-math'
for script in $scripts; do packages="$packages font-noto-$(echo "$script" | tr '[:upper:]' '[:lower:]')"; done
# shellcheck disable=SC2086
apk --no-cache add $packages

mkdir -p "$out"
from=/usr/share/fonts/noto
# Latin, Greek and all of Cyrillic; then each script, regular and bold.
for name in NotoSans $(for script in $scripts; do echo "NotoSans$script"; done) NotoSansSymbols; do
  cp "$from/$name-Regular.ttf" "$from/$name-Bold.ttf" "$out/"
done
# Chinese, Japanese and Korean (each language's own forms are in the one file), emoji, more signs.
cp "$from/NotoSansCJK-Regular.ttc" "$from/NotoSansCJK-Bold.ttc" "$from/NotoColorEmoji.ttf" \
   "$from/NotoSansSymbols2-Regular.ttf" "$from/NotoSansMath-Regular.ttf" "$out/"
cp "$(dirname "$0")/OFL.txt" "$out/"
chmod 0644 "$out"/*
ls -l "$out"
