# The Claude Code cloud environment

Applies to Claude Code cloud sessions (`CLAUDE_CODE_REMOTE=true`) — the sessions
started from claude.ai/code, the mobile app or a GitHub Action, which run in an
ephemeral container rather than on a developer's machine. On a local machine
none of this applies.

The environment itself (network access level, environment variables, setup
script) is configured in a dialog at claude.ai/code and lives nowhere in git.
That is the problem this page exists to solve: the setup script is the one part
of the agent setup that cannot otherwise be diffed, reviewed or drift-checked —
the same failure class as a scheduled workflow nobody watches.

## The setup script

[`.claude/cloud-setup.sh`](../../.claude/cloud-setup.sh) is the setup script,
and it is the only copy. The environment dialog holds a few lines that run it
from the checkout:

```bash
#!/bin/bash
# Club Bar (dgloeckner/clubbar): run the repository's own reviewed setup script.
# It installs php8.3-bcmath and php8.3-sqlite3 from the Ubuntu archive and the
# backend's Composer packages. A session without that repository skips it.
if [ -f clubbar/.claude/cloud-setup.sh ]; then
    bash clubbar/.claude/cloud-setup.sh || true
fi
exit 0
```

The script used to be pasted into the dialog whole, which made two copies and
nothing to compare them: a change committed but not pasted had no effect on any
session, and no session could tell. With the lines above there is nothing to
re-paste. An edit to `.claude/cloud-setup.sh` takes effect the next time the
environment cache is rebuilt (below).

The dialog's script starts in the directory that holds the checkouts, not
inside one, which is why it names `clubbar/` — and why an environment shared
with other repositories is unaffected by it.

### An environment without those lines sets up nothing

The setup script belongs to the *environment*, and an account can have several.
One created without those lines runs no setup at all, and nothing says so: the
session starts normally and the first sign is a backend suite failing with
`Call to undefined function bcmod()`. That is how #1079 was found — the session
was on an environment whose setup script was empty, and the missing extension
read as a broken image.

How to tell, from inside a session:

```bash
ls /etc/apt/preferences.d/99-clubbar-no-sury   # written by the setup script
php8.3 -m | grep -x bcmath                     # installed by it
```

Neither there: the script did not run. `scripts/dev-setup.sh` says the same in
its verification pass. Two fixes, and they are not alternatives:

| For | Do |
|-----|----|
| The session you are in | `bash .claude/cloud-setup.sh` — seconds for the PHP packages. It is idempotent and always exits 0 |
| Every later session | Add the lines above as the environment's setup script. Saving rebuilds the cache, so the next session starts with the result |

Three constraints the script has to honour, all of them silent when broken:

| Constraint | What happens otherwise |
|------------|------------------------|
| Always exit 0 | A non-zero exit fails the whole session start |
| Finish in roughly five minutes | The cache does not build, and every session pays the cost again |
| Runs as root, before Claude Code launches | `$CLAUDE_PROJECT_DIR` may not be set yet, so the checkout is located rather than assumed |

## The environment cache

The environment is snapshotted after the setup script runs, and sessions start
from that snapshot. It rebuilds when the setup script or the allowed-hosts list
changes, and otherwise expires after roughly seven days.

Three consequences worth remembering:

- **The snapshot is a filesystem, not a process list.** Nothing that was
  *running* survives it — which is why `dockerd` is not up at session start and
  why `scripts/ensure-docker.sh` exists as a SessionStart hook rather than as a
  line in the setup script.
- **Setup steps are skipped once the cache exists.** A fix that has to apply to
  every session belongs in the repo (a hook, or `scripts/dev-setup.sh`), not in
  the setup script.
- **The snapshot holds the `vendor/` of the day it was built.** A lockfile that
  moved since then is caught up by `composer install` in the session — from
  source, for the packages that changed (see *Composer* below).

## PHP: why the suite runs on `php8.3`, not `php`

`Validator.php` calls `bcmod()` for the IBAN checksum, and **no session image
has shipped bcmath**, so without the setup script the backend suite errors out
in every SEPA path. What `php` means has changed between images:

| Image | `php` | `php8.3` | bcmath |
|-------|-------|----------|--------|
| Earlier | 8.4, from the ondrej/sury PPA | not installed | missing |
| Seen 2026-12-20 (#1079) | 8.3.6, from the Ubuntu archive; no PPA configured | the same binary | missing |

`php8.3` is the name that works on both once the setup script has run, and 8.3
is what the project targets anyway (`backend/composer.json` pins the platform to
8.3.30). `php8.3-cli` and `php8.3-bcmath` are both in `archive.ubuntu.com`,
which is allowed.

**So: run backend tests with `php8.3`.**

```bash
cd backend && php8.3 vendor/bin/phpunit -c phpunit.xml --testsuite Unit
```

This replaces "run them in the container" as the quickest path — no stack, no
Docker Hub, about 15 seconds for the unit suite. The container remains correct
and is still what you want for anything needing the database.

### On the 8.4 image, bcmath cannot be added to `php`

`php8.4-bcmath` exists only in the PPA that image installed PHP from, and the
egress policy answers **403** for `ppa.launchpadcontent.net`:

```
E: Failed to fetch https://ppa.launchpadcontent.net/ondrej/php/ubuntu/dists/noble/InRelease  403  Forbidden
```

Installing 8.3 beside it naively fails too, because the PPA also offers a newer
8.3 that cannot be fetched:

```
php8.3-bcmath:
  Candidate: 8.3.30-3+…+deb.sury.org+1        ← the PPA; 403
     8.3.6-0ubuntu0.24.04.10                  ← archive.ubuntu.com; fine
```

Every `php8.3-*` dependency resolves to the PPA's 8.3.30 and apt gives up:

```
php8.3-bcmath : Depends: php8.3-common (= 8.3.6-0ubuntu0.24.04.10)
                but 8.3.30-…+deb.sury.org+1 is to be installed
E: Unable to correct problems, you have held broken packages.
```

The setup script pins the unreachable PPA to `Pin-Priority: -1`, which removes it
from consideration and lets the archive versions resolve. Nothing is lost: those
packages could not be fetched anyway. The already-installed 8.4 stays exactly
where it is, and `php` still means 8.4 there. Where no PPA is configured the pin
matches nothing and changes nothing.

### `pdo_sqlite`, for the same reason

bcmath is not the only extension the fast path depends on. Twenty-nine unit
tests build their fixture in `sqlite::memory:` — that is precisely what lets
them run with no stack and no `database` host — so `php8.3-sqlite3` is
installed alongside it. It resolves from `archive.ubuntu.com`; no PPA is
involved.

Without it those tests error with `PDOException: could not find driver`, in
repositories and domain classes. That reads as a broken data layer rather than
as a missing package, and the tempting response — "run the suite in the
container instead" — trades the fast path away for something that was never the
problem. CI is unaffected: its runner has the driver.

Both extensions are checked at the end of the setup script, so the next
occurrence of either costs one line naming the package instead of a screenful of
stack traces:

```
[cloud-setup] php8.3 with bcmath is available.
[cloud-setup] php8.3 with pdo_sqlite is available.
```

### A local port may already be taken

The session holds **127.0.0.1:32859** (and the agent proxy on 44747), inside the
range `tests/Support/LocalWebServer.php` draws test-server ports from. It answers
**401 to every request**, which is worse than refusing: a helper that waits for
"something answers on this port" is satisfied by it, and the test then asserts
against a stranger. That surfaced once as

```
HttpProbeTest::test_it_reports_a_refusal_rather_than_treating_it_as_a_failure
Failed asserting that 401 is identical to 404.
```

— a security probe reading as broken when nothing was. `LocalWebServer` now binds
a candidate port itself before handing it to `php -S`, so a port somebody else
holds is excluded rather than mistaken for the server. Anything else in this repo
that opens a fixed local port should assume the same hazard.

## Composer: seconds in the setup script, minutes in a session

Composer's dist archives are GitHub release archives of repositories the
session does not have attached, and whether they download depends on *when* you
ask. Observed on 2026-12-20, same environment, same lockfile:

| | While the setup script runs | In the session |
|---|---|---|
| `api.github.com/repos/symfony/mailer` (metadata) | — | **403** |
| `api.github.com/repos/<owner>/<repo>/zipball/<ref>` (a dist URL from `composer.lock`) | **200** | **403** |
| `codeload.github.com/symfony/mailer/legacy.zip/v7.1.0` | — | **403** |
| `repo.packagist.org/p2/symfony/mailer.json` | — | **200** |
| `composer install` in `backend/` | seconds, 27 MB, no `.git` under `vendor/` | about five minutes, 7.5 GB |

The session's GitHub proxy is repository-scoped, and once the session is up
that scope covers release archives as well as API metadata. An earlier version
of this page said the archives were exempt and that the install takes three
seconds in a session; issue #696 item 3 had said the opposite. Both were
describing something real — it is the moment that differs.

**So the install belongs in the setup script**, which is where it is, and a
session on an environment that runs it starts with `backend/vendor` populated.
`.claude/cloud-setup.sh` fetches one dist URL out of the lockfile first and
installs only on a 200, so a refusal there costs a log line rather than the
cache.

### What a refused install looks like

Composer does not fail on the refusal. It falls back to `git clone --mirror`
for each package and finishes:

- about **five minutes** instead of seconds;
- **7.5 GB** in `backend/vendor` — 70 packages, each with its full history —
  and another **6.9 GB** in `/root/.cache/composer/vcs`;
- `origin` normally untouched, but see the clobbered-remote message below.

You meet it in two situations: a session on an environment with no setup script
(the whole install), and a session whose lockfile is newer than the snapshot
(only the packages that changed). `scripts/dev-setup.sh` names it when it finds
`.git` directories under `vendor/`. The result is a working `vendor/` — nothing
needs repairing, and `composer clear-cache` gives the 6.9 GB back if the disk
allowance matters.

Concretely, do not:

- add `codeload.github.com` or the `githubusercontent.com` hosts to the egress
  allowlist — they are already on the default Trusted list, and the refusal is
  not an allowlist decision;
- set `GITHUB_TOKEN` or `COMPOSER_AUTH` — the 403 is a scope decision, and a
  token gets the same answer;
- raise network access to `Full` — GitHub traffic does not go through the domain
  allowlist at all, and the in-session results above are from an environment
  with unrestricted network access;
- ship a `vendor/` bundle as a release asset — that is permanent CI machinery
  for a cost the setup script already avoids.

## Three error messages that point away from their cause

**`Could not authenticate against github.com` during `composer install`** is not
an authentication problem and adding a token will not fix it. It is the session's
GitHub proxy refusing a request for a repository outside the session's scope. If
it happens, check the table above before changing any credential.

**`curl error 28 … SSL connection timeout` and `Proxy CONNECT aborted due to
timeout`, also during `composer install`,** are the same refusal seen through
Composer's parallel downloads. They read as a slow network and invite a retry or
a longer timeout; neither helps. Ask one dist URL directly and the answer is an
immediate 403:

```bash
url=$(grep -m1 -o 'https://api.github.com/repos/[^"]*zipball/[^"]*' backend/composer.lock)
curl -sS -L -o /dev/null -w '%{http_code}\n' "$url"
```

Let the install run: the source fallback follows the timeouts and completes.

**`access denied by the git proxy: <someone-else>/<repo> is not in this session's
authorized repository set`** on `git push` reads as a permissions problem and is
almost always a **clobbered remote**. A composer run that fell back to
`--prefer-source` — especially one accidentally started from the repo root
instead of `backend/` — can leave the checkout's `origin` pointing at a
dependency:

```
$ git remote -v
origin  git@github.com:sebastianbergmann/phpunit.git (fetch)
```

History, branches and remote-tracking refs are untouched; only the URLs. Repair:

```bash
git remote set-url origin https://github.com/dgloeckner/clubbar
git remote remove composer   # if a stray one was added
```

## Egress and the container registry

Image pulls and outbound HTTPS go through the environment's allowlist, which is
configured in the environment settings and **not in this repo**. A 403 or 407 is
fixed by an admin there — never worked around in code with a registry rewrite,
an insecure-registry entry or a vendored binary.

To confirm a failure is a policy denial rather than a network fault, ask the
proxy, which names the blocked host:

```bash
curl -sS "$HTTPS_PROXY/__agentproxy/status"   # see recentRelayFailures
```

Already on the default Trusted allowlist, so never worth "adding":
`codeload.github.com`, `objects.githubusercontent.com`,
`release-assets.githubusercontent.com`, `raw.githubusercontent.com`,
`packagist.org`, `repo.packagist.org`, `archive.ubuntu.com`,
`security.ubuntu.com`.

Non-default hosts this project needs, and the one that is denied, are listed in
[CLAUDE.md](../../CLAUDE.md) under *Container registry and egress allowlist*.

### `graph.microsoft.com` is open — and that was never the whole blocker

It was denied when #691 was written, and it is allowed as of **2026-08-25**:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://graph.microsoft.com/v1.0/   # 200
```

The 200 is the service document, answered with Microsoft's own `request-id` and
`x-ms-ags-diagnostic` headers, and `recentRelayFailures` in the proxy status is
empty — so this is a real reach, not a proxy-shaped 200. `login.microsoftonline.com`
was already allowed, so both halves of the transport are now reachable.

**A session older than the change still gets a 403, and that is not a
contradiction.** The policy is bound when the session starts, so a container
created before the allowlist was edited keeps the old one for its whole life. On
2026-08-25 the two observations were minutes apart and both correct: a session
started after the edit saw `200`, while one started before it saw

```
kind:   connect_rejected
detail: gateway answered 403 to CONNECT (policy denial or upstream failure)
host:   graph.microsoft.com:443
```

recorded in that session's own `recentRelayFailures`. So a 403 here means **start
a new session**, not "the allowlist is wrong" and never "retry until it works".
The proxy's status endpoint is the arbiter for the session you are actually in:

```bash
curl -sS "$HTTPS_PROXY/__agentproxy/status"   # recentRelayFailures names the host
```

This generalises past this one host: every entry in the table below describes the
policy as edited, not necessarily the policy your session is running under.

**What still blocks #691's last task is credentials, not egress.** The
verification asks a *real Microsoft 365 tenant* whether `Sites.Selected` `write`
permits delete, and whether library retention makes that delete recoverable.
Answering it needs a tenant, an app registration consented by a Global
Administrator (`scripts/setup-msgraph-backup.ps1` performs it) and the resulting
client id, client secret and site id. None of those exist in a session, and none
should: a credential that could write to the club's backup library is exactly the
kind of secret that must not live in an agent environment. It is a task for
somebody holding the tenant, and its result is written down in
`docs/m365-backup-target.md` as *observed*, not as the docs imply.

Everything else about the transport is tested against a fake
(`backend/tests/Support/FakeHttpClient.php`); ADR-0038's rule that **no test opens
a socket** means CI never wanted this host and never will.

## Where the rest lives

| Concern | File |
|---------|------|
| Starting `dockerd` at session start | `scripts/ensure-docker.sh`, wired in `.claude/settings.json` |
| Bringing the stack up, migrating, seeding, browsers | `scripts/dev-setup.sh` |
| Compose lifecycle and health-waiting | `scripts/dev-stack.sh` |
| GHCR mirror for Docker Hub rate limits | `scripts/pull-images.sh`, `scripts/mirror-images.sh` |

Official documentation:
<https://code.claude.com/docs/en/claude-code-on-the-web>.
