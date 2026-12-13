# Club Bar Terminal

The kiosk POS: a member taps an RFID card, picks products, checks out. Flutter
on Linux/macOS, Drift (SQLite) for the local cache, fully operational offline —
it syncs when it can and never blocks a sale on the network.

Deployment on a Raspberry Pi is covered in [INSTALL.md](./INSTALL.md).

## Terminal Onboarding

### Prerequisites

- Backend running and accessible (e.g. `http://localhost:8080/api`)
- Admin access to create a terminal in the admin panel
- Terminal app installed on the target device

### 1. Create Terminal in Admin Panel

1. Log in to the admin panel
2. Navigate to **Settings** > **Terminals** > **Add Terminal**
3. Enter a descriptive Terminal ID (e.g. `Club Bar-Kühlschrank`)
4. The admin panel generates a 64-character hex API token (shown once)
5. Copy the Terminal ID and API Token

### 2. Configure Terminal App

The terminal reads its configuration from a `config.json` file. Without a valid config, the app exits with an error message to stderr indicating the expected config file path.

Create `config.json` at the platform-specific path:

| Platform | Path |
|----------|------|
| Linux | `~/.local/share/de.clubbar.clubbar_terminal/config.json` |
| macOS | `~/Library/Containers/de.clubbar.clubbarTerminal/Data/Library/Application Support/de.clubbar.clubbarTerminal/config.json` |
| Windows | `%APPDATA%\de.clubbar.clubbar_terminal\config.json` |

**Required fields:**

```json
{
  "terminalId": "Club Bar-Kühlschrank",
  "apiUrl": "https://club.example.com/api",
  "apiToken": "<64-char-hex-token>"
}
```

**Optional fields:**

```json
{
  "terminalId": "Club Bar-Kühlschrank",
  "apiUrl": "https://club.example.com/api",
  "apiToken": "<64-char-hex-token>",
  "fullscreen": true,
  "soundsEnabled": true,
  "demoMode": false,
  "seedTestData": false,
  "fontSizes": {
    "xs": 12, "sm": 14, "base": 16, "lg": 18, "xl": 24, "xxl": 32, "xxxl": 48
  },
  "dispenser": {
    "enabled": false,
    "baseUrl": "http://192.168.1.100",
    "signingKey": "<dispenser-signing-key>"
  }
}
```

| Field | Default | Description |
|-------|---------|-------------|
| `fullscreen` | `false` | Launch in fullscreen mode |
| `soundsEnabled` | `true` | Audio feedback for scans, checkout, cart actions |
| `demoMode` | `false` | Shows a "Simulate Card Scan" button on idle screen (no RFID reader needed) |
| `seedTestData` | `false` | Seeds mock categories, products, and members into local DB (dev only) |
| `fontSizes` | — | Override the 7 font size scale steps |
| `dispenser` | — | Token dispenser hardware integration (ESP8266 / Azkoyen Hopper) |

### 3. Alternative: Environment Variables

For automated deployment or CI, environment variables override config file values:

```bash
export TERMINAL_ID="Club Bar-Kühlschrank"
export TERMINAL_API_URL="https://club.example.com/api"
export TERMINAL_API_TOKEN="<64-char-hex-token>"
export TERMINAL_FULLSCREEN="true"
export TERMINAL_SOUNDS_ENABLED="true"
export TERMINAL_SEED_TEST_DATA="false"
export TERMINAL_DEMO_MODE="false"
export DISPENSER_ENABLED="false"
export DISPENSER_BASE_URL="http://192.168.1.100"
export DISPENSER_SIGNING_KEY="<dispenser-signing-key>"
```

Note: `fontSizes` cannot be set via environment variables.

### Token Rotation

1. In the admin panel, navigate to the terminal and click **Rotate Token**
2. Copy the new token
3. Update `apiToken` in the terminal's `config.json` and restart the app

### Troubleshooting

| Issue | Solution |
|-------|----------|
| App exits immediately | Config file missing or has invalid JSON. Check stderr for the expected path. |
| Token rejected (401) | The token may have been rotated. Get a new token from the admin panel and update `config.json`. |
| Sync shows "offline" | Backend unreachable. Verify `apiUrl` and network connectivity. The terminal continues operating offline. |
| Sync failures | Check backend logs. The terminal retries automatically every 60 seconds. |

## Development

These are the commands CI runs, in order:

```bash
flutter pub get
dart run build_runner build                                        # Drift + generated code
flutter analyze
flutter test                                                       # unit tests
xvfb-run flutter test integration_test/ --exclude-tags=walkthrough # needs a display
flutter run                                                        # the app
```

The dispenser flow suite is separate, because it needs a binary from another
repository — the Go mock beside the firmware in
`dgloeckner/remote-token-dispenser`:

```bash
scripts/flow-test.sh                                    # sibling checkout of the mock repo
DISPENSER_REPO=~/src/remote-token-dispenser scripts/flow-test.sh
```

It buys tokens against that mock over real HTTP and asserts on the rows the
terminal writes — what the member is billed, and what is left to reconcile.
CI runs it in `build-terminal` against a pinned commit of the mock.
`flow_test/README.md` explains the harness and why some scenarios are skipped.

`scripts/reset-db.sh` reloads the backend with mock data;
`scripts/run-tests.sh` is the same test run with a bounded timeout, which is
worth using locally because a hung Flutter test otherwise waits forever.
A `Makefile` wraps some of these, but nothing in CI or the docs depends on it.

### Running a build on macOS without Xcode

`flutter run` and `flutter build macos` need a full Xcode; the Command Line
Tools are not enough. To only *run* a commit — `main` against a staging
backend, say — let CI build the app instead:

```bash
gh workflow run terminal-macos.yaml --ref main
gh run watch "$(gh run list --workflow terminal-macos.yaml --limit 1 --json databaseId -q '.[0].databaseId')"
gh run download --dir /tmp/clubbar-terminal \
  "$(gh run list --workflow terminal-macos.yaml --limit 1 --json databaseId -q '.[0].databaseId')"
tar -xzf /tmp/clubbar-terminal/*/*.tar.gz -C /tmp/clubbar-terminal
open /tmp/clubbar-terminal/clubbar_terminal.app
```

The app reads the same `config.json` as a local build (path above). It is
signed ad hoc and not notarised: `gh run download` sets no quarantine
attribute, a browser download does, and then the first launch needs a
right-click → Open. There is no hot reload and no debugger this way — for work
on the terminal itself, install Xcode.

For local development, create a `config.json` with `seedTestData: true` and
`demoMode: true` to get mock data and a simulated RFID scan button without
needing hardware or a running backend.

## More

- [INSTALL.md](./INSTALL.md) — deployment on Raspberry Pi, including the optional token dispenser
- [RFID_IMPLEMENTATION.md](./RFID_IMPLEMENTATION.md) — how card scanning works
- [docs/](./docs/) — audio setup, font sizing, state-management design
- [../adr/](../adr/) — binding architectural decisions ([0033](../adr/0033-terminal-sync-contract.md) sync,
  [0045](../adr/0045-age-restricted-products.md) Jugendschutz, [0047](../adr/0047-configurable-credit-limits.md) limits)

## License

Apache-2.0 (see the root [LICENSE](../LICENSE)).
