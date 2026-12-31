#!/usr/bin/env bash
#
# build-walkthrough-slideshow.sh — Admin Panel walkthrough clips: capture stills → build clips
#
# Each spec in e2etests/tests/walkthrough/ is one clip. `<id>.spec.ts` captures
# its stills into e2etests/walkthrough-screenshots/<id>/, and
# scripts/walkthrough-clip.sh turns them into docs/media/walkthroughs/<id>.{gif,mp4}.
#
# Usage:
#   ./scripts/build-walkthrough-slideshow.sh                  # reset → capture every clip → build every clip
#   ./scripts/build-walkthrough-slideshow.sh a1 a2            # only the clips a1 and a2
#   ./scripts/build-walkthrough-slideshow.sh --video-only     # skip capture, build from the stills already there
#   ./scripts/build-walkthrough-slideshow.sh --no-reset       # skip the DB reset, capture + build
#   ./scripts/build-walkthrough-slideshow.sh --hold 4         # hold each still for 4 seconds (default: 3)
#   ./scripts/build-walkthrough-slideshow.sh --fade 0.8       # crossfade duration in seconds (default: 0.5)
#   ./scripts/build-walkthrough-slideshow.sh --gif-width 800  # narrower GIFs (default: 960)
#   ./scripts/build-walkthrough-slideshow.sh --budget-kb 0    # build a clip that is over its size budget
#
# The reset wipes the database of the stack on localhost:8080. It is the
# default because a clip has to start from known data; pass --no-reset when
# that stack holds something you want to keep.
#
# Requirements: ffmpeg, jq, node/npx, and the stack from scripts/dev-setup.sh --with-frontend

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
E2E_DIR="$PROJECT_ROOT/e2etests"
SCREENSHOTS_DIR="$E2E_DIR/walkthrough-screenshots"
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

log()  { echo -e "${BLUE}[slideshow]${NC} $*"; }
ok()   { echo -e "${GREEN}[slideshow]${NC} $*"; }
warn() { echo -e "${YELLOW}[slideshow]${NC} $*"; }
err()  { echo -e "${RED}[slideshow]${NC} $*" >&2; }

# ---------- Preflight checks ----------

check_deps() {
  local missing=()
  command -v ffmpeg >/dev/null 2>&1 || missing+=(ffmpeg)
  command -v jq    >/dev/null 2>&1 || missing+=(jq)
  command -v npx   >/dev/null 2>&1 || missing+=(npx)

  if [[ ${#missing[@]} -gt 0 ]]; then
    err "Missing required tools: ${missing[*]}"
    err "Install with: brew install ${missing[*]}"
    exit 1
  fi
}

# ---------- Step 1: Reset database ----------

reset_db() {
  log "Resetting database..."
  "$PROJECT_ROOT/scripts/reset-db.sh"
  ok "Database reset complete."
}

# ---------- Step 2: Run the walkthrough specs to capture stills ----------

run_walkthrough() {
  log "Running walkthrough specs (capturing stills)..."

  local specs=()
  if [[ ${#CLIPS[@]} -eq 0 ]]; then
    # Every clip is being re-captured, so no still of a clip that has since
    # been renamed or removed may survive to be built.
    rm -rf "$SCREENSHOTS_DIR"
  else
    local clip
    for clip in "${CLIPS[@]}"; do
      if [[ ! -f "$E2E_DIR/tests/walkthrough/$clip.spec.ts" ]]; then
        err "No spec for clip '$clip' (expected e2etests/tests/walkthrough/$clip.spec.ts)."
        exit 1
      fi
      rm -rf "${SCREENSHOTS_DIR:?}/$clip"
      specs+=("tests/walkthrough/$clip.spec.ts")
    done
  fi

  cd "$E2E_DIR"
  npx playwright test --project=walkthrough-screenshots --workers=1 ${specs[@]+"${specs[@]}"}
  cd "$PROJECT_ROOT"
}

# ---------- Step 3: Build one clip per captured directory ----------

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
    err "The walkthrough specs may not have captured anything."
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
  local no_reset=false

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --video-only) video_only=true; shift ;;
      --no-reset)   no_reset=true; shift ;;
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
    if [[ "$no_reset" == false ]]; then
      reset_db
    fi
    run_walkthrough
  fi

  build_clips

  ok "Done!"
}

main "$@"
