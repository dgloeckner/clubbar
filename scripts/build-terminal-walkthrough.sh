#!/usr/bin/env bash
#
# build-terminal-walkthrough.sh — Terminal walkthrough clips: Flutter integration test → stills → clips
#
# integration_test/walkthrough_test.dart captures each clip's stills into
# terminal-frontend/walkthrough-screenshots/<id>/, and scripts/walkthrough-clip.sh
# turns them into docs/media/walkthroughs/<id>.{gif,mp4}.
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
# Requirements: ffmpeg, jq, flutter (+ xvfb-run on Linux without a display)
#
# Runs on the macOS desktop device on a Mac and on the Linux desktop device
# elsewhere — on Linux under xvfb-run when there is no $DISPLAY, which is how a
# cloud session or CI runner has to do it.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TERMINAL_DIR="$PROJECT_ROOT/terminal-frontend"
# macOS sandboxes the Flutter app — screenshots land in the container.
# Bundle ID from macos/Runner/Configs/AppInfo.xcconfig: PRODUCT_BUNDLE_IDENTIFIER = de.clubbar.clubbarTerminal
MACOS_CONTAINER="$HOME/Library/Containers/de.clubbar.clubbarTerminal/Data/walkthrough-screenshots"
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
  if [[ "$(uname -s)" == "Linux" && -z "${DISPLAY:-}" ]]; then
    command -v xvfb-run >/dev/null 2>&1 || missing+=(xvfb)
  fi

  if [[ ${#missing[@]} -gt 0 ]]; then
    err "Missing required tools: ${missing[*]}"
    err "Install with: brew install ${missing[*]}"
    exit 1
  fi
}

# ---------- Step 1: Run Flutter integration test to capture screenshots ----------

run_walkthrough() {
  log "Running terminal walkthrough integration test..."

  # Every clip is re-captured, so no still of a clip that has since been
  # renamed or removed may survive to be built. Both paths are fixed names
  # under this checkout and the app's own sandbox container.
  rm -rf "$SCREENSHOTS_DIR"
  if [[ "$(uname -s)" == "Darwin" ]]; then
    rm -rf "$MACOS_CONTAINER"
  fi

  cd "$TERMINAL_DIR"
  if [[ "$(uname -s)" == "Darwin" ]]; then
    flutter test integration_test/walkthrough_test.dart --device-id macos
  elif [[ -n "${DISPLAY:-}" ]]; then
    flutter test integration_test/walkthrough_test.dart --device-id linux
  else
    xvfb-run -a -s "-screen 0 1920x1080x24" \
      flutter test integration_test/walkthrough_test.dart --device-id linux
  fi
  cd "$PROJECT_ROOT"

  if [[ "$(uname -s)" == "Darwin" ]]; then
    # Copy screenshots from macOS sandbox container to project tree
    if [[ ! -d "$MACOS_CONTAINER" ]]; then
      err "Screenshots not found at $MACOS_CONTAINER"
      err "The walkthrough test may not have produced screenshots."
      exit 1
    fi

    cp -r "$MACOS_CONTAINER" "$SCREENSHOTS_DIR"
    log "Copied screenshots from macOS container to $SCREENSHOTS_DIR"
  fi
  # On Linux the app is not sandboxed: the test's relative path already is
  # $SCREENSHOTS_DIR.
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
