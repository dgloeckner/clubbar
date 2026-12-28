#!/usr/bin/env bash
#
# walkthrough-clip.sh — what `scripts/walkthrough-clip.sh` writes, and what it
# refuses to write.
#
# The builder turns a directory of stills and a manifest into one README clip
# (`<id>.mp4` and `<id>.gif`). Three of its claims are easy to break without
# anything looking wrong, so they are held here:
#
#   1. The caption sits in a band *below* the picture. It used to be drawn onto
#      the picture, where on the terminal it covered the cart total.
#   2. Building one clip touches no other clip.
#   3. A clip over its size budget is not written at all — the answer to a clip
#      that grew is one still fewer, not a larger repository.
#
# The stills are generated here with ffmpeg, so nothing needs the stack, a
# browser or Flutter.
#
# Usage: scripts/test/walkthrough-clip.sh      (exit 0 = all cases pass)
# Requirements: ffmpeg, ffprobe, jq

set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
BUILDER="$HERE/../walkthrough-clip.sh"

FAILURES=0
pass() { printf '[ OK ]  %s\n' "$1"; }
fail() { FAILURES=$((FAILURES + 1)); printf '[FAIL]  %s\n' "$1"; }

for tool in ffmpeg ffprobe jq; do
  command -v "$tool" >/dev/null 2>&1 || { echo "missing required tool: $tool" >&2; exit 2; }
done

TMP_BASE="${TMPDIR:-/tmp}"
TMP_BASE="${TMP_BASE%/}"
SANDBOX="$(mktemp -d "$TMP_BASE/clubbar-walkthrough-test.XXXXXX")"
# TempTree's rule from CLAUDE.md, in shell: delete only the directory this run
# created under the system temp directory.
cleanup() {
  case "$SANDBOX" in
    "$TMP_BASE"/clubbar-walkthrough-test.*) rm -rf "$SANDBOX" ;;
    *) echo "refusing to clean up '$SANDBOX'" >&2 ;;
  esac
}
trap cleanup EXIT

W=640
H=400

# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

# make_stills DIR SIZE CAPTION...  — one flat-coloured still per caption, each
# with a darker bar along its bottom edge. The bar is where a caption used to
# be drawn, so it is the region the band test compares — and it is dark so
# that white text on it cannot pass for the picture.
make_stills() {
  local dir="$1" size="$2"
  shift 2
  mkdir -p "$dir"
  local colours=(0x203040 0x402030 0x304020 0x203848)
  local i=0 entries="" caption file
  for caption in "$@"; do
    i=$((i + 1))
    file="screenshot-$(printf '%03d' "$i").png"
    ffmpeg -v error -y -f lavfi \
      -i "color=c=${colours[$(((i - 1) % 4))]}:s=${size}" \
      -vf "drawbox=x=0:y=ih-60:w=iw:h=60:color=0x101820:t=fill" \
      -frames:v 1 "$dir/$file"
    entries+="$(jq -n --argjson index "$i" --arg file "$file" --arg subtitle "$caption" \
      '{index: $index, file: $file, subtitle: $subtitle}'),"
  done
  printf '{"screenshots": [%s]}\n' "${entries%,}" > "$dir/manifest.json"
}

# run_builder ARGS...  — runs the builder, leaving its exit code in $RC and its
# combined output in $OUT_TEXT.
run_builder() {
  OUT_TEXT="$(bash "$BUILDER" "$@" 2>&1)"
  RC=$?
}

video_height() { ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$1"; }
video_width()  { ffprobe -v error -select_streams v:0 -show_entries stream=width  -of csv=p=0 "$1"; }
duration()     { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"; }

# ---------------------------------------------------------------------------
# 1. One clip in, exactly two files out, nothing else touched
# ---------------------------------------------------------------------------

STILLS="$SANDBOX/stills"
OUT="$SANDBOX/out"
make_stills "$STILLS" "${W}x${H}" "Scan your card" "Pick a drink" "Paid: that's it"
mkdir -p "$OUT"
printf 'another clip\n' > "$OUT/other.gif"
printf 'another clip\n' > "$OUT/other.mp4"

run_builder --id a1 --from "$STILLS" --out "$OUT" --hold 1 --fade 0.2

if [[ $RC -eq 0 ]]; then pass "builds a clip from a manifest"; else fail "builder exited $RC: $OUT_TEXT"; fi

LISTING="$(cd "$OUT" && ls | sort | tr '\n' ' ')"
if [[ "$LISTING" == "a1.gif a1.mp4 other.gif other.mp4 " ]]; then
  pass "writes exactly <id>.gif and <id>.mp4"
else
  fail "output directory holds: $LISTING"
fi

if [[ "$(cat "$OUT/other.gif")" == "another clip" && "$(cat "$OUT/other.mp4")" == "another clip" ]]; then
  pass "leaves other clips untouched"
else
  fail "another clip's files were modified"
fi

if [[ -f "$OUT/a1.mp4" ]]; then
  # Three stills held one second each: the crossfades overlap, they do not add.
  DUR="$(duration "$OUT/a1.mp4")"
  if awk -v d="$DUR" 'BEGIN { exit !(d > 2.8 && d < 3.2) }'; then
    pass "runs for stills × hold (${DUR}s)"
  else
    fail "expected about 3s, got ${DUR}s"
  fi
fi

# ---------------------------------------------------------------------------
# 2. The caption is below the picture, not on it
# ---------------------------------------------------------------------------

if [[ -f "$OUT/a1.mp4" ]]; then
  OUT_H="$(video_height "$OUT/a1.mp4")"
  BAND=$((OUT_H - H))
  if [[ "$(video_width "$OUT/a1.mp4")" -eq $W && $BAND -ge 24 ]]; then
    pass "adds a caption band below the picture (${BAND}px)"
  else
    fail "expected ${W}px wide and taller than ${H}px, got $(video_width "$OUT/a1.mp4")x${OUT_H}"
  fi

  # A frame from the middle of the first still's hold, before any crossfade.
  ffmpeg -v error -y -ss 0.5 -i "$OUT/a1.mp4" -frames:v 1 "$SANDBOX/frame.png"

  # The picture's bottom 100 rows are where the caption used to be burned in.
  # Against the source still they must be the same picture: flat colour through
  # x264 is far above 35 dB, white text on it is far below.
  PSNR="$(ffmpeg -hide_banner -i "$SANDBOX/frame.png" -i "$STILLS/screenshot-001.png" \
    -lavfi "[0:v]crop=${W}:100:0:$((H - 100))[a];[1:v]crop=${W}:100:0:$((H - 100))[b];[a][b]psnr" \
    -f null - 2>&1 | sed -n 's/.*average:\([0-9.inf]*\).*/\1/p' | tail -1)"
  if [[ "$PSNR" == "inf" ]] || awk -v p="$PSNR" 'BEGIN { exit !(p + 0 > 35) }'; then
    pass "leaves the picture's bottom edge as captured (PSNR $PSNR dB)"
  else
    fail "the picture's bottom edge differs from the source (PSNR '$PSNR' dB)"
  fi

  # And the caption did go somewhere: the band holds bright pixels.
  YMAX="$(ffmpeg -hide_banner -i "$SANDBOX/frame.png" \
    -vf "crop=${W}:${BAND}:0:${H},signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-" \
    -f null - 2>/dev/null | sed -n 's/.*YMAX=\([0-9]*\).*/\1/p' | tail -1)"
  if [[ -n "$YMAX" && "$YMAX" -gt 180 ]]; then
    pass "draws the caption inside the band"
  else
    fail "no caption found in the band (max luma '${YMAX:-none}')"
  fi
fi

if [[ -f "$OUT/a1.gif" ]]; then
  GIF_W="$(video_width "$OUT/a1.gif")"
  if [[ "$GIF_W" -eq $W ]]; then
    pass "does not upscale a GIF narrower than the default width"
  else
    fail "GIF is ${GIF_W}px wide, the stills are ${W}px"
  fi
fi

run_builder --id a1 --from "$STILLS" --out "$OUT" --hold 1 --fade 0.2 --gif-width 320
if [[ $RC -eq 0 && "$(video_width "$OUT/a1.gif")" -eq 320 ]]; then
  pass "scales the GIF down to --gif-width, and rebuilds over an existing clip"
else
  fail "--gif-width 320 gave rc=$RC, width $(video_width "$OUT/a1.gif" 2>/dev/null)"
fi

# ---------------------------------------------------------------------------
# 3. A clip over its budget is not written
# ---------------------------------------------------------------------------

BEFORE="$(cksum < "$OUT/a1.gif")"
run_builder --id a1 --from "$STILLS" --out "$OUT" --hold 1 --fade 0.2 --budget-kb 1
if [[ $RC -eq 3 ]]; then pass "exits 3 when the GIF is over budget"; else fail "expected exit 3, got $RC"; fi
if [[ "$OUT_TEXT" == *"a1.gif"* && "$OUT_TEXT" == *"budget"* ]]; then
  pass "names the file and the budget"
else
  fail "over-budget message does not name a1.gif: $OUT_TEXT"
fi
if [[ "$(cksum < "$OUT/a1.gif")" == "$BEFORE" ]]; then
  pass "keeps the previous clip when the new one is over budget"
else
  fail "an over-budget build replaced the clip"
fi

FRESH="$SANDBOX/fresh-out"
mkdir -p "$FRESH"
run_builder --id b2 --from "$STILLS" --out "$FRESH" --hold 1 --fade 0.2 --budget-kb 1
if [[ $RC -eq 3 && -z "$(ls -A "$FRESH")" ]]; then
  pass "writes nothing for a new clip that is over budget"
else
  fail "rc=$RC, output directory holds: $(ls -A "$FRESH" | tr '\n' ' ')"
fi

run_builder --id a1 --from "$STILLS" --out "$FRESH" --hold 1 --fade 0.2 --budget-kb 0
if [[ $RC -eq 0 && -f "$FRESH/a1.gif" ]]; then
  pass "--budget-kb 0 switches the budget off"
else
  fail "--budget-kb 0 gave rc=$RC"
fi

# ---------------------------------------------------------------------------
# 4. Input it refuses
# ---------------------------------------------------------------------------

REFUSED="$SANDBOX/refused-out"
mkdir -p "$REFUSED"

for bad_id in "../a1" "A1" "a 1" ""; do
  run_builder --id "$bad_id" --from "$STILLS" --out "$REFUSED"
  if [[ $RC -eq 1 && -z "$(ls -A "$REFUSED")" ]]; then
    pass "refuses the clip id '$bad_id'"
  else
    fail "clip id '$bad_id' gave rc=$RC"
  fi
done

run_builder --id a1 --from "$SANDBOX/does-not-exist" --out "$REFUSED"
if [[ $RC -eq 1 && "$OUT_TEXT" == *"manifest"* ]]; then
  pass "refuses a directory with no manifest"
else
  fail "missing manifest gave rc=$RC: $OUT_TEXT"
fi

EMPTY="$SANDBOX/empty"
mkdir -p "$EMPTY"
printf '{"screenshots": []}\n' > "$EMPTY/manifest.json"
run_builder --id a1 --from "$EMPTY" --out "$REFUSED"
if [[ $RC -eq 1 ]]; then pass "refuses an empty manifest"; else fail "empty manifest gave rc=$RC"; fi

# A still named in the manifest and not on disk used to be skipped with a
# warning, which shipped a clip with a scene missing.
MISSING="$SANDBOX/missing"
make_stills "$MISSING" "${W}x${H}" "One" "Two"
rm "$MISSING/screenshot-002.png"
run_builder --id a1 --from "$MISSING" --out "$REFUSED"
if [[ $RC -eq 1 && "$OUT_TEXT" == *"screenshot-002.png"* ]]; then
  pass "refuses a manifest naming a still that is not there"
else
  fail "missing still gave rc=$RC: $OUT_TEXT"
fi

LONG="$SANDBOX/long"
make_stills "$LONG" "${W}x${H}" "Fine" \
  "This caption is a whole paragraph and would run off both edges of the frame if it were drawn"
run_builder --id a1 --from "$LONG" --out "$REFUSED"
if [[ $RC -eq 1 && "$OUT_TEXT" == *"screenshot-002.png"* ]]; then
  pass "refuses a caption too long for one line"
else
  fail "long caption gave rc=$RC: $OUT_TEXT"
fi

MIXED="$SANDBOX/mixed"
make_stills "$MIXED" "${W}x${H}" "One" "Two"
ffmpeg -v error -y -f lavfi -i "color=c=0x203040:s=800x400" -frames:v 1 "$MIXED/screenshot-002.png"
run_builder --id a1 --from "$MIXED" --out "$REFUSED"
if [[ $RC -eq 1 && "$OUT_TEXT" == *"screenshot-002.png"* ]]; then
  pass "refuses stills of different sizes"
else
  fail "mixed sizes gave rc=$RC: $OUT_TEXT"
fi

if [[ -z "$(ls -A "$REFUSED")" ]]; then
  pass "a refused build writes nothing"
else
  fail "refused builds left: $(ls -A "$REFUSED" | tr '\n' ' ')"
fi

# A caption is text, not a filter expression: quotes, colons, percent signs and
# backslashes must come out as typed rather than break the build.
AWKWARD="$SANDBOX/awkward"
make_stills "$AWKWARD" "${W}x${H}" "It's 50% off: \"Pils\" \\ 0,5 l" "Next, please"
run_builder --id a1 --from "$AWKWARD" --out "$SANDBOX/awkward-out" --hold 1 --fade 0.2
if [[ $RC -eq 0 && -f "$SANDBOX/awkward-out/a1.mp4" ]]; then
  pass "takes quotes, colons, percent signs and backslashes in a caption"
else
  fail "awkward caption gave rc=$RC: $OUT_TEXT"
fi

# A caption is drawn to its last character, whatever its bytes. ffmpeg 6.1 —
# what Ubuntu 24.04 ships — cuts one character off the end of a line for every
# byte its UTF-8 runs longer than its character count, without a word: "…own
# language" came out as "…own langua" in the first clips recorded on Linux.
#
# Two captions that differ only in their umlauts take the same room, so their
# ink is equally wide. With the cut, the six W would be gone from the first.
caption_ink_width() {
  local dir="$1" out="$2"
  run_builder --id a1 --from "$dir" --out "$out" --hold 1 --fade 0.2
  [[ $RC -eq 0 ]] || return 1
  # Every column of the band squeezed into one pixel, which is above zero
  # where the column holds any bright pixel; the ink runs from the first such
  # column to the last.
  ffmpeg -v error -ss 0.5 -i "$out/a1.mp4" -frames:v 1 \
    -vf "crop=${W}:$(($(video_height "$out/a1.mp4") - H)):0:${H},format=gray,lutyuv=y='gte(val,128)*255',scale=${W}:1:flags=area" \
    -f rawvideo -pix_fmt gray - | od -An -v -tu1 | awk '
      { for (i = 1; i <= NF; i++) { n++; if ($i > 0) { if (!first) first = n; last = n } } }
      END { if (first) print last - first + 1 }'
}

make_stills "$SANDBOX/umlaut" "${W}x${H}" "Ä Ö Ü ä ö ü … WWWWWW"
make_stills "$SANDBOX/plain"  "${W}x${H}" "A O U a o u . WWWWWW"
UMLAUT_W="$(caption_ink_width "$SANDBOX/umlaut" "$SANDBOX/umlaut-out")"
PLAIN_W="$(caption_ink_width "$SANDBOX/plain" "$SANDBOX/plain-out")"
if [[ -n "$UMLAUT_W" && -n "$PLAIN_W" ]] \
  && awk -v u="$UMLAUT_W" -v p="$PLAIN_W" 'BEGIN { d = u - p; exit !(d > -16 && d < 16) }'; then
  pass "draws a caption with umlauts to its last character (${UMLAUT_W}px, plain ${PLAIN_W}px)"
else
  fail "a caption with umlauts is ${UMLAUT_W:-?}px wide, the same caption without is ${PLAIN_W:-?}px"
fi

# ---------------------------------------------------------------------------

echo ""
if [[ $FAILURES -eq 0 ]]; then
  echo "All walkthrough-clip cases passed."
  exit 0
fi
echo "$FAILURES case(s) failed."
exit 1
