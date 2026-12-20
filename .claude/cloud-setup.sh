#!/bin/bash
#
# The Claude Code cloud environment setup for this repository.
#
# The environment dialog at claude.ai/code holds only a few lines that run this
# file from the checkout, so there is no second copy to keep in sync — see
# docs/agents/cloud-environment.md, which gives those lines and explains when
# the environment cache rebuilds. An environment without them runs nothing.
#
# Contract this script has to honour:
#   - Always exit 0. A non-zero exit fails the whole session start, so every
#     step is best-effort and the verification is left to dev-setup.sh.
#   - Finish in roughly five minutes, or the cache does not build and every
#     session pays the cost again.
#   - Runs as root on Ubuntu 24.04, before Claude Code launches. $CLAUDE_PROJECT_DIR
#     is not guaranteed to be set this early, so the checkout is located rather
#     than assumed.
#
# Deliberately NOT here:
#   - A `vendor/` release bundle, or any other way around Composer. Its dist
#     archives are reachable while this script runs and refused once the
#     session is up (#696 item 3, #1079), so this is the place to install; the
#     Composer step below still asks before it does, and scripts/dev-setup.sh
#     installs on demand where this script declined to or never ran.
#   - `docker compose up`. The stack costs 30-90s and a lot of RAM that most
#     sessions never need; scripts/ensure-docker.sh starts only the daemon, and
#     scripts/dev-setup.sh brings the stack up when a session actually wants it.

set -uo pipefail

log() { echo "[cloud-setup] $*"; }

# ---------------------------------------------------------------------------
# PHP 8.3 with bcmath, from the Ubuntu archive
# ---------------------------------------------------------------------------
# Validator.php's IBAN checksum calls bcmod(): without bcmath the backend suite
# errors out (10 errors, all SEPA/Validator). No image has shipped it:
#
#   - Earlier images ship PHP 8.4 from the ondrej/sury PPA, and `php8.4-bcmath`
#     is only ever available from that same PPA — which the egress policy
#     answers 403 for. bcmath can never be added to that 8.4.
#   - The image seen on 2026-12-20 (#1079) ships PHP 8.3.6 from the Ubuntu
#     archive as both `php` and `php8.3`, with no PPA configured — and still
#     no bcmath.
#
# The install below covers both, and `php8.3` is the name that works on either.
#
# PHP *8.3* is a different matter: php8.3-cli and php8.3-bcmath are both in
# archive.ubuntu.com, which is allowed. 8.3 is also what the project targets
# (backend/composer.json pins the platform to 8.3.30), so this is the right
# runtime rather than a workaround.
#
# Where the PPA is configured, the pin is what makes it resolvable (where it is
# not, the pin is inert). Without it every php8.3-* dependency
# resolves to the PPA's 8.3.30 and apt gives up with "held broken packages",
# because php8.3-common cannot be satisfied from two origins at once. Pinning
# the unreachable PPA to -1 removes it from consideration entirely; nothing is
# lost, since it cannot be fetched anyway. Installed 8.4 packages stay put —
# priority -1 blocks installing, not keeping.
cat > /etc/apt/preferences.d/99-clubbar-no-sury <<'PIN' || true
# The ondrej/sury PPA is 403 behind the session egress policy. Pinning it out
# lets php8.3-* resolve from archive.ubuntu.com instead of failing to resolve
# at all. See docs/agents/cloud-environment.md.
Package: *
Pin: origin ppa.launchpadcontent.net
Pin-Priority: -1
PIN

# Non-zero here is expected: apt still reports the unreachable PPA lists.
apt-get update -qq || true

# Where `php` is 8.4 it stays 8.4; this installs an 8.3 alongside it, invoked
# as `php8.3`. Where `php` already is 8.3, this adds the missing extensions.
apt-get install -y -qq --no-install-recommends \
    php8.3-cli php8.3-bcmath php8.3-mbstring php8.3-xml \
    php8.3-curl php8.3-mysql php8.3-sqlite3 php8.3-intl php8.3-zip || true

if php8.3 -m 2>/dev/null | grep -qx bcmath; then
    log "php8.3 with bcmath is available."
else
    log "WARNING: php8.3/bcmath not available; backend tests will error in SEPA paths."
fi

# pdo_sqlite is not optional for the *unit* suite: 29 tests build their fixture
# in `sqlite::memory:` precisely so they need no stack and no `database` host.
# Without the driver they error with "could not find driver" — 29 red entries in
# repositories and domain classes, which reads as a broken data layer rather
# than a missing package, and pushes the next agent off the fast path and back
# into the container. Same trap as bcmath, so it gets the same one-line guard.
if php8.3 -r 'exit(in_array("sqlite", PDO::getAvailableDrivers()) ? 0 : 1);' 2>/dev/null; then
    log "php8.3 with pdo_sqlite is available."
else
    log "WARNING: php8.3/pdo_sqlite not available; the in-memory unit tests will error with 'could not find driver'."
fi

# ---------------------------------------------------------------------------
# Backend dependencies
# ---------------------------------------------------------------------------
# Done here so it lands in the environment cache and a session starts with a
# populated vendor/ — and because here is where it is cheap. While this script
# runs, Composer's dist archives download (27 MB, seconds). Once the session is
# up, its GitHub proxy is repository-scoped and answers 403 for the release
# archives of every repository the session does not have attached (#1079).
#
# Composer does not stop at a refusal: it falls back to `git clone --mirror`
# per package, which succeeds and costs about five minutes, 7.5 GB in vendor/
# (every package with its full history) and another 6.9 GB of mirror cache.
# Should the archives ever be refused here too, that would blow the five-minute
# budget and put 14 GB into the snapshot every session starts from.
#
# So ask first: fetch one dist URL straight out of the lockfile. Anything but
# 200 skips the install, and scripts/dev-setup.sh does it when a session
# actually needs the backend.
dists_reachable() {
    local url code
    url=$(grep -m1 -o 'https://api.github.com/repos/[^"]*zipball/[^"]*' "$1/backend/composer.lock" 2>/dev/null) || return 1
    code=$(curl -sS -L -o /dev/null -m 30 -w '%{http_code}' "$url" 2>/dev/null) || return 1
    [ "$code" = "200" ]
}

repo=""
for candidate in "${CLAUDE_PROJECT_DIR:-}" /home/user/clubbar "$(dirname "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")")"; do
    if [ -n "$candidate" ] && [ -f "$candidate/backend/composer.json" ]; then
        repo="$candidate"
        break
    fi
done

if [ -n "$repo" ]; then
    log "Repository at $repo"
    if dists_reachable "$repo"; then
        ( cd "$repo/backend" && COMPOSER_ALLOW_SUPERUSER=1 composer install --no-interaction --prefer-dist ) || true
    else
        log "WARNING: Composer dist archives are not reachable from here; skipped composer install."
        log "         scripts/dev-setup.sh installs from source on demand (about 5 minutes, 14 GB)."
    fi

    # The backend container runs as uid 1000 and a fresh clone is owned by root;
    # without this, mandate uploads answer 500. CI has the same step.
    chmod 777 "$repo/backend/logs" "$repo/backend/storage" 2>/dev/null || true
else
    log "WARNING: could not locate the checkout; skipped composer install."
fi

log "Done."
exit 0
