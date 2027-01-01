#!/usr/bin/env bash
#
# build-terminal-walkthrough.sh — Terminal walkthrough clips: Flutter test → stills → clips
#
# terminal-frontend/test/walkthrough/walkthrough_test.dart holds one test per
# clip. It runs in the ordinary unit suite, where it only asserts; run from
# here it also writes each clip's stills into
# terminal-frontend/walkthrough-screenshots/<id>/, and
# scripts/walkthrough-clip.sh turns them into docs/media/walkthroughs/<id>.{gif,mp4}.
#
# Usage:
#   ./scripts/build-terminal-walkthrough.sh                  # capture every clip → build every clip
#   ./scripts/build-terminal-walkthrough.sh t1 t3            # capture every clip, build only t1 and t3
#   ./scripts/build-terminal-walkthrough.sh --video-only     # skip capture, build from the stills already there
#   ./scripts/build-terminal-walkthrough.sh --hold 4         # hold each still for 4 seconds (default: 3)
#   ./scripts/build-terminal-walkthrough.sh --fade 0.8       # crossfade duration in seconds (default: 0.5)
#   ./scripts/build-terminal-walkthrough.sh --gif-width 800  # narrower GIFs (default: 960)
#   ./scripts/build-terminal-walkthrough.sh --budget-kb 0    # build a clip that is over its size budget
#
# Requirements: ffmpeg, jq, and the Flutter version build.yaml pins
#
# The capture is a plain `flutter test`: the app is rendered off screen at the
# terminal's 1280x800, with the fonts it ships. It needs no window, no display
# server and no desktop toolchain — it used to be an integration test on the
# macOS or Linux desktop device, which a machine without Xcode, or a runner
# without a display, could not run at all.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TERMINAL_DIR="$PROJECT_ROOT/terminal-frontend"
SCREENSHOTS_DIR="$TERMINAL_DIR/walkthrough-screenshots"
CLIP_BUILDER="$SCRIPT_DIR/walkthrough-clip.sh"

# Passed through to walkthrough-clip.sh, which owns the defaults.
CLIP_ARGS=()
# The clips asked for on the command line; empty means every clip.
CLIPS=()

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log()  { echo -e "${BLUE}[terminal-walkthrough]${NC} $*"; }
ok()   { echo -e "${GREEN}[terminal-walkthrough]${NC} $*"; }
warn() { echo -e "${YELLOW}[terminal-walkthrough]${NC} $*"; }
err()  { echo -e "${RED}[terminal-walkthrough]${NC} $*" >&2; }

# ---------- Preflight checks ----------

check_deps() {
  local missing=()
  command -v ffmpeg  >/dev/null 2>&1 || missing+=(ffmpeg)
  command -v jq      >/dev/null 2>&1 || missing+=(jq)
  command -v flutter >/dev/null 2>&1 || missing+=(flutter)

  if [[ ${#missing[@]} -gt 0 ]]; then
    err "Missing required tools: ${missing[*]}"
    err "Install with: brew install ${missing[*]}"
    exit 1
  fi
}

# ---------- Step 1: Run the walkthrough test to capture stills ----------

run_walkthrough() {
  log "Running the terminal walkthrough test (capturing stills)..."

  # Every clip is re-captured, so no still of a clip that has since been
  # renamed or removed may survive to be built. A fixed name under this
  # checkout.
  rm -rf "$SCREENSHOTS_DIR"

  cd "$TERMINAL_DIR"
  WALKTHROUGH_SCREENSHOTS="$SCREENSHOTS_DIR" flutter test test/walkthrough/
  cd "$PROJECT_ROOT"
}

# ---------- Step 2: Build one clip per captured directory ----------

# The clips to build: the ones named on the command line, else every directory
# the capture left a manifest in.
clips_to_build() {
  if [[ ${#CLIPS[@]} -gt 0 ]]; then
    printf '%s\n' "${CLIPS[@]}"
    return
  fi
  local manifest
  for manifest in "$SCREENSHOTS_DIR"/*/manifest.json; do
    [[ -f "$manifest" ]] && basename "$(dirname "$manifest")"
  done
}

build_clips() {
  local clips=()
  local clip
  while IFS= read -r clip; do
    [[ -n "$clip" ]] && clips+=("$clip")
  done < <(clips_to_build)

  if [[ ${#clips[@]} -eq 0 ]]; then
    err "No stills found under $SCREENSHOTS_DIR."
    err "The walkthrough test may not have captured anything."
    exit 1
  fi

  # Build every clip before reporting, so one clip over budget does not hide
  # the state of the others.
  local failed=()
  for clip in "${clips[@]}"; do
    if ! "$CLIP_BUILDER" --id "$clip" --from "$SCREENSHOTS_DIR/$clip" ${CLIP_ARGS[@]+"${CLIP_ARGS[@]}"}; then
      failed+=("$clip")
    fi
  done

  if [[ ${#failed[@]} -gt 0 ]]; then
    err "Not built: ${failed[*]}"
    exit 1
  fi

  ok "Built ${#clips[@]} clip(s): ${clips[*]}"
}

# ---------- Main ----------

main() {
  check_deps

  local video_only=false

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --video-only) video_only=true; shift ;;
      --hold|--fade|--gif-width|--gif-fps|--budget-kb)
        if [[ $# -lt 2 ]]; then err "$1 needs a value"; exit 1; fi
        CLIP_ARGS+=("$1" "$2"); shift 2 ;;
      -*) err "Unknown option: $1"; exit 1 ;;
      *)
        # A clip id becomes a directory name that is deleted and rebuilt, so
        # it is a name and nothing else.
        if [[ ! "$1" =~ ^[a-z][a-z0-9-]*$ ]]; then
          err "'$1' is not a clip id (lower-case letters, digits and hyphens)."
          exit 1
        fi
        CLIPS+=("$1"); shift ;;
    esac
  done

  if [[ "$video_only" == false ]]; then
    run_walkthrough
  fi

  build_clips

  ok "Done!"
}

main "$@"
