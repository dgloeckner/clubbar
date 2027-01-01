#!/usr/bin/env bash
#
# walkthrough-clip.sh — one README clip from a directory of stills
#
# Reads `manifest.json` and the PNGs it names, and writes `<id>.mp4` and
# `<id>.gif`: each still held for a few seconds, crossfaded into the next, with
# its caption in a band below the picture.
#
# This is the half both walkthroughs share. `build-walkthrough-slideshow.sh`
# (admin, Playwright) and `build-terminal-walkthrough.sh` (terminal, Flutter)
# capture the stills and call this once per clip.
#
# Usage:
#   scripts/walkthrough-clip.sh --id a1 --from e2etests/walkthrough-screenshots/a1
#
# Options:
#   --id ID          clip id: lower-case letters, digits and hyphens (required)
#   --from DIR       directory holding manifest.json and its stills (required)
#   --out DIR        where the clip goes (default: docs/media/walkthroughs)
#   --hold SEC       seconds each still is shown (default: 3)
#   --fade SEC       crossfade between stills (default: 0.5)
#   --gif-width PX   GIF width; never scaled up (default: 960)
#   --gif-fps N      GIF frame rate (default: 4)
#   --budget-kb N    largest GIF allowed, in kB; 0 switches the check off
#                    (default: 2048, and 3072 for the hero clips a1 and t1)
#
# Exit codes: 0 built · 1 refused the input · 2 a tool is missing ·
#             3 the GIF is over its budget · 4 ffmpeg failed
#
# Three rules, each held by scripts/test/walkthrough-clip.sh:
#
#   - The caption is never drawn on the picture. It used to be, and on the
#     terminal it covered the cart total.
#   - Only `<id>.mp4` and `<id>.gif` are written, and only once both exist and
#     the GIF is within budget. A refused or over-budget build leaves the
#     output directory as it found it.
#   - A manifest that names a still which is not there is an error, not a
#     warning: a clip with a scene missing looks finished.
#
# Requirements: ffmpeg (with drawtext), ffprobe, jq

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# The clips the README shows first get more room; every other clip is one of
# several and has to stay small.
HERO_CLIPS=" a1 t1 "
BUDGET_KB_DEFAULT=2048
BUDGET_KB_HERO=3072

# One line of caption. At the caption's font size this is about three quarters
# of the frame's width; anything longer is two sentences.
MAX_CAPTION_CHARS=64

BAND_COLOUR="0x0b1220"

# The caption is set in the typeface the terminal ships, from this repository,
# so a clip looks the same whichever machine built it. ffmpeg's own default is
# whatever fontconfig finds first, which differs between a Mac and a runner.
CAPTION_FONT="$PROJECT_ROOT/terminal-frontend/assets/fonts/Barlow-Medium.ttf"

CLIP_ID=""
FROM_DIR=""
OUT_DIR="$PROJECT_ROOT/docs/media/walkthroughs"
HOLD_SEC="3"
FADE_SEC="0.5"
GIF_WIDTH="960"
GIF_FPS="4"
BUDGET_KB=""

RED='\033[0;31m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m'

log() { echo -e "${BLUE}[clip]${NC} $*"; }
ok()  { echo -e "${GREEN}[clip]${NC} $*"; }
err() { echo -e "${RED}[clip]${NC} $*" >&2; }

refuse() { err "$*"; exit 1; }

# ---------- Arguments ----------

need_value() {
  [[ $# -ge 2 ]] || refuse "$1 needs a value"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --id)        need_value "$@"; CLIP_ID="$2";   shift 2 ;;
    --from)      need_value "$@"; FROM_DIR="$2";  shift 2 ;;
    --out)       need_value "$@"; OUT_DIR="$2";   shift 2 ;;
    --hold)      need_value "$@"; HOLD_SEC="$2";  shift 2 ;;
    --fade)      need_value "$@"; FADE_SEC="$2";  shift 2 ;;
    --gif-width) need_value "$@"; GIF_WIDTH="$2"; shift 2 ;;
    --gif-fps)   need_value "$@"; GIF_FPS="$2";   shift 2 ;;
    --budget-kb) need_value "$@"; BUDGET_KB="$2"; shift 2 ;;
    *) refuse "Unknown option: $1" ;;
  esac
done

# The id becomes a file name in a tracked directory, so it is a name and
# nothing else — no path separators, no dots.
[[ "$CLIP_ID" =~ ^[a-z][a-z0-9-]*$ ]] \
  || refuse "Clip id '$CLIP_ID' must be lower-case letters, digits and hyphens, starting with a letter."

[[ -n "$FROM_DIR" ]] || refuse "--from is required."

is_number()  { [[ "$1" =~ ^[0-9]+(\.[0-9]+)?$ ]]; }
is_integer() { [[ "$1" =~ ^[0-9]+$ ]]; }

is_number "$HOLD_SEC"   || refuse "--hold must be a number of seconds, got '$HOLD_SEC'."
is_number "$FADE_SEC"   || refuse "--fade must be a number of seconds, got '$FADE_SEC'."
is_integer "$GIF_WIDTH" || refuse "--gif-width must be a whole number of pixels, got '$GIF_WIDTH'."
is_integer "$GIF_FPS"   || refuse "--gif-fps must be a whole number, got '$GIF_FPS'."
awk -v h="$HOLD_SEC" -v f="$FADE_SEC" 'BEGIN { exit !(h > 0 && f > 0 && f < h) }' \
  || refuse "--fade ($FADE_SEC) must be shorter than --hold ($HOLD_SEC), and both above zero."

if [[ -z "$BUDGET_KB" ]]; then
  if [[ "$HERO_CLIPS" == *" $CLIP_ID "* ]]; then
    BUDGET_KB="$BUDGET_KB_HERO"
  else
    BUDGET_KB="$BUDGET_KB_DEFAULT"
  fi
fi
is_integer "$BUDGET_KB" || refuse "--budget-kb must be a whole number of kB, got '$BUDGET_KB'."

for tool in ffmpeg ffprobe jq; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    err "Missing required tool: $tool"
    exit 2
  fi
done

[[ -f "$CAPTION_FONT" ]] || refuse "The caption font is missing: $CAPTION_FONT"

# ---------- The manifest and its stills ----------

MANIFEST="$FROM_DIR/manifest.json"
[[ -f "$MANIFEST" ]] || refuse "No manifest at $MANIFEST — was the capture run for '$CLIP_ID'?"

COUNT="$(jq '.screenshots | length' "$MANIFEST")"
[[ "$COUNT" -gt 0 ]] || refuse "The manifest at $MANIFEST lists no stills."

FROM_ABS="$(cd "$FROM_DIR" && pwd)"

STILLS=()
CAPTIONS=()
# How many bytes each caption's UTF-8 runs longer than its character count.
CAPTION_EXTRA_BYTES=()
WIDTH=""
HEIGHT=""

for ((i = 0; i < COUNT; i++)); do
  file="$(jq -r ".screenshots[$i].file" "$MANIFEST")"
  caption="$(jq -r ".screenshots[$i].subtitle" "$MANIFEST")"
  still="$FROM_ABS/$file"

  [[ "$file" != */* && -f "$still" ]] \
    || refuse "The manifest names $file, which is not in $FROM_DIR."

  [[ -n "$caption" && "$caption" != "null" ]] \
    || refuse "$file has no caption."
  # Counted by jq, not by the shell: `${#caption}` is bytes or characters
  # depending on the locale, and a container usually has none.
  chars="$(jq ".screenshots[$i].subtitle | length" "$MANIFEST")"
  bytes="$(jq ".screenshots[$i].subtitle | utf8bytelength" "$MANIFEST")"
  [[ "$chars" -le $MAX_CAPTION_CHARS ]] \
    || refuse "The caption of $file is $chars characters; one line holds $MAX_CAPTION_CHARS: \"$caption\""
  [[ "$caption" != *$'\n'* ]] \
    || refuse "The caption of $file runs over more than one line; the band holds one."

  size="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x "$still")"
  if [[ -z "$WIDTH" ]]; then
    WIDTH="${size%x*}"
    HEIGHT="${size#*x}"
  elif [[ "$size" != "${WIDTH}x${HEIGHT}" ]]; then
    refuse "$file is $size, the stills before it are ${WIDTH}x${HEIGHT}. A clip is one viewport."
  fi

  STILLS+=("$still")
  CAPTIONS+=("$caption")
  CAPTION_EXTRA_BYTES+=("$((bytes - chars))")
done

# ---------- Geometry ----------

# libx264 needs even dimensions. Cropping from the top-left corner keeps every
# remaining pixel where the capture put it.
PIC_W=$((WIDTH - WIDTH % 2))
PIC_H=$((HEIGHT - HEIGHT % 2))

# The caption scales with the frame, so it reads the same once the README has
# scaled a 1920px admin capture and a 1280px terminal capture to one width.
FONT_SIZE="$(awk -v w="$PIC_W" 'BEGIN { f = int(w / 48 + 0.5); print (f < 12 ? 12 : f) }')"
BAND_H="$(awk -v f="$FONT_SIZE" 'BEGIN { b = int(f * 2.6 + 0.999); print b + b % 2 }')"
# A fixed baseline, so captions with and without descenders sit on one line
# from still to still instead of jumping by a pixel or two in the crossfade.
BASELINE="$(awk -v h="$PIC_H" -v b="$BAND_H" -v f="$FONT_SIZE" 'BEGIN { print int(h + b / 2 + f * 0.35 + 0.5) }')"

# ---------- Build ----------

TMP_BASE="${TMPDIR:-/tmp}"
TMP_BASE="${TMP_BASE%/}"
WORK="$(mktemp -d "$TMP_BASE/clubbar-walkthrough-clip.XXXXXX")"
# Delete only the directory this run created under the system temp directory.
cleanup() {
  case "$WORK" in
    "$TMP_BASE"/clubbar-walkthrough-clip.*) rm -rf "$WORK" ;;
    *) echo "refusing to clean up '$WORK'" >&2 ;;
  esac
}
trap cleanup EXIT

# Run inside the work directory so the caption files and the font are plain
# relative names in the filter graph — a path is not something to escape
# correctly.
cp "$CAPTION_FONT" "$WORK/caption-font.ttf"
cd "$WORK"

# ffmpeg 6.1 — what Ubuntu 24.04 ships — hands a line to the text shaper with
# its length in characters where the shaper wants bytes, so a line loses one
# character off its end for every byte its UTF-8 is longer: "…own language"
# is drawn as "…own langua", and nothing is logged. 7.0 counts correctly.
#
# Asked rather than read off a version number, since distributions backport:
# two texts that differ only in their last letter are drawn alike exactly
# when that letter is cut.
probe_text() {
  printf '%s' "$1" > probe.txt
  ffmpeg -v error -f lavfi -i "color=c=black:s=160x48" \
    -vf "drawtext=fontfile=caption-font.ttf:textfile=probe.txt:expansion=none:fontsize=24:fontcolor=white:x=4:y=8" \
    -frames:v 1 -f md5 - 2>/dev/null
}
CUTS_MULTIBYTE=0
if [[ "$(probe_text 'äMX')" == "$(probe_text 'äMY')" ]]; then
  CUTS_MULTIBYTE=1
fi

log "Clip '$CLIP_ID': $COUNT stills at ${WIDTH}x${HEIGHT}, hold ${HOLD_SEC}s, fade ${FADE_SEC}s"

# Every still but the last runs `fade` longer than it is held: that tail is
# what the next still fades in over, so the crossfades overlap rather than add
# and the clip runs for stills × hold.
INPUTS=()
FILTER=""
for ((i = 0; i < COUNT; i++)); do
  if ((i < COUNT - 1)); then
    still_sec="$(awk -v h="$HOLD_SEC" -v f="$FADE_SEC" 'BEGIN { print h + f }')"
  else
    still_sec="$HOLD_SEC"
  fi
  INPUTS+=(-loop 1 -framerate 30 -t "$still_sec" -i "${STILLS[$i]}")

  # The caption goes through a file and `expansion=none`: it is text, and must
  # not be read as a filter expression whatever punctuation it holds.
  printf '%s' "${CAPTIONS[$i]}" > "$WORK/caption-$i.txt"
  # Where ffmpeg cuts, give it exactly as many spaces to cut as it will take:
  # with them the line's character count equals the caption's byte count, so
  # the caption is drawn whole and none of the padding is.
  if ((CUTS_MULTIBYTE)); then
    printf '%*s' "${CAPTION_EXTRA_BYTES[$i]}" '' >> "$WORK/caption-$i.txt"
  fi

  FILTER+="[$i:v]crop=${PIC_W}:${PIC_H}:0:0,"
  FILTER+="pad=${PIC_W}:$((PIC_H + BAND_H)):0:0:color=${BAND_COLOUR},"
  FILTER+="drawtext=fontfile=caption-font.ttf:textfile=caption-$i.txt:expansion=none:fontsize=${FONT_SIZE}:fontcolor=white:"
  FILTER+="x=(w-text_w)/2:y=${BASELINE}-max_glyph_a,"
  FILTER+="format=yuv420p,setsar=1[s$i];"
done

if ((COUNT == 1)); then
  LAST="[s0]"
  FILTER="${FILTER%;}"
else
  prev="[s0]"
  for ((i = 1; i < COUNT; i++)); do
    offset="$(awk -v h="$HOLD_SEC" -v i="$i" 'BEGIN { print h * i }')"
    FILTER+="${prev}[s$i]xfade=transition=fade:duration=${FADE_SEC}:offset=${offset}[x$i];"
    prev="[x$i]"
  done
  LAST="$prev"
  FILTER="${FILTER%;}"
fi


if ! ffmpeg -v error -y "${INPUTS[@]}" \
  -filter_complex "$FILTER" -map "$LAST" \
  -c:v libx264 -preset medium -crf 20 -tune stillimage \
  -pix_fmt yuv420p -r 30 -movflags +faststart \
  "$WORK/$CLIP_ID.mp4"; then
  err "ffmpeg could not build $CLIP_ID.mp4."
  exit 4
fi

# One palette for the whole clip, from the frames that actually change.
if ! ffmpeg -v error -y -i "$WORK/$CLIP_ID.mp4" \
  -vf "fps=${GIF_FPS},scale='min(iw,${GIF_WIDTH})':-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
  -loop 0 "$WORK/$CLIP_ID.gif"; then
  err "ffmpeg could not build $CLIP_ID.gif."
  exit 4
fi

# ---------- Budget ----------

kb_of() { echo $((($(wc -c < "$1") + 1023) / 1024)); }

GIF_KB="$(kb_of "$WORK/$CLIP_ID.gif")"
MP4_KB="$(kb_of "$WORK/$CLIP_ID.mp4")"

if ((BUDGET_KB > 0 && GIF_KB > BUDGET_KB)); then
  err "$CLIP_ID.gif is ${GIF_KB} kB, over its budget of ${BUDGET_KB} kB — not written."
  err "Cut a still, or narrow the GIF with --gif-width (now ${GIF_WIDTH})."
  exit 3
fi

# ---------- Install ----------

mkdir -p "$OUT_DIR"
mv -f "$WORK/$CLIP_ID.mp4" "$OUT_DIR/$CLIP_ID.mp4"
mv -f "$WORK/$CLIP_ID.gif" "$OUT_DIR/$CLIP_ID.gif"

DURATION="$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT_DIR/$CLIP_ID.mp4")"

if ((BUDGET_KB > 0)); then
  BUDGET_NOTE="budget ${BUDGET_KB} kB"
else
  BUDGET_NOTE="no budget"
fi

ok "Clip '$CLIP_ID' built"
echo "   Stills:   $COUNT"
echo "   Duration: ${DURATION}s"
echo "   GIF:      ${GIF_KB} kB ($BUDGET_NOTE)  $OUT_DIR/$CLIP_ID.gif"
echo "   MP4:      ${MP4_KB} kB  $OUT_DIR/$CLIP_ID.mp4"
