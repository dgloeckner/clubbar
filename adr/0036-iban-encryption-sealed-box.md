# ADR-0036: IBAN Encryption at Rest with libsodium Sealed Boxes

**Status**: Accepted

**Date**: 2026-08-13

**Amends**: [ADR-0005](./0005-iban-storage-and-validation.md) (revokes its rejection of at-rest encryption; its validation and audit-masking decisions stand)

**Amended**: 2026-11-28 — printing open mandates with the full IBAN is a second place the private key is supplied (see *Amended 2026-11-28* under *API surface*)

> **Note 2026-12-31 — where this now lives in the admin panel.** This ADR names the Settings screen as it was when the decision was taken, and that wording is left as written. Since [#1147](https://github.com/dgloeckner/clubbar/pull/1147) the Settings page has six tabs by topic (Terminals, Club, Payments, Mail, Admin Users, Security), each with its own address. What this ADR calls "the Security & Credentials page" for the encryption keys is the *IBAN encryption keys* section of **Settings → Security** (`/settings/security`), below the self-check.
>
> One sentence under *Terminal tokens share this lifecycle* no longer describes the screen: terminal tokens are **not** managed from the same page as the keys any more. They are rotated from **Settings → Terminals** (`/settings/terminals`) only, where the table carries the expiry tiers, the days left and the pending-rotation marker; the second list beside the keys was removed because both called the same endpoint. What that sentence was protecting — an admin not having to know which page a credential lives on — now rests on the expiry mail, which names the tab for each credential, and on the dashboard warning for the key, which links to its tab. The shared cryptoperiod, the warning tiers and everything else decided here are unchanged.

---

## Context

Member IBANs are stored in plaintext in `mandates.iban`. The DB credentials sit in `config.php` on the same shared host (ADR-0031 documents that file's protection as "PHP files are executed, not served" plus `0600` where the host allows it). Anyone who obtains the database — SQL injection, a stolen dump, a stolen backup, a co-tenant reading a world-readable export — obtains every member's bank account number.

ADR-0005 rejected at-rest encryption ("HTTPS + access control sufficient"), naming the real blocker: *"Key management overhead (where to store encryption key?)"*. A server-resident symmetric key would indeed add little: the same host compromise that yields the DB usually yields `config.php` and the key with it.

The revised design removes that blocker by removing the decryption key from the server entirely. Sodium and `sodium_crypto_box_seal()` were verified working on the production-like IONOS hosting (PHP 8.4.24; 32-byte Curve25519 keys, 48-byte sealed-box overhead, full roundtrip tested).

Three code paths genuinely need the plaintext IBAN: SEPA pain.008 XML generation, the member create/edit form at submit time, and validation/bank-name resolution at write time. Everything else (lists, previews, eligibility checks, terminal sync, audit, CSV, GDPR export) works from a masked value or mere presence.

## Decision

**IBANs are encrypted at application level with libsodium sealed boxes (`sodium_crypto_box_seal`). The server stores only the public key and can therefore encrypt but never decrypt. The private key is generated offline, archived by the club outside the hosting environment, and supplied temporarily — behind fresh TOTP step-up re-authentication — only for key activation (as proof of possession, see below), SEPA export, exceptional full-IBAN display, and key rotation.**

> **2026-11-28.** "Exceptional full-IBAN display" now has its one concrete form:
> printing a member's still-unsigned mandate with the IBAN filled in. See the
> amendment under *API surface*.

### Threat model

Compromise of any **one** of the following alone must not reveal complete stored IBANs:

| Compromised asset | Why IBANs stay protected |
|---|---|
| MariaDB / SQL dump / DB backup | Rows hold sealed-box ciphertext + last 4 characters only |
| DB credentials | Same — the DB never contains plaintext or the private key |
| PHP source / deployment artifact | Contains no key material |
| `config.php` / `.env` | Holds the fingerprint key (see below), never the private key |
| Entire webspace contents | Private key is never persisted server-side |

Documented residual risks (not addressed by this design):

- private key and ciphertext compromised **together**;
- an administrator workstation compromised while the private key is in use;
- an already-compromised PHP runtime during a legitimate key-supplying request;
- accidental leakage via logs, temp files, or debugging (mitigated: no multipart key upload, audit masking, `zend.exception_ignore_args`).

### Storage

`mandates` (per active or historical mandate):

| Column | Type | Description |
|--------|------|-------------|
| iban_ciphertext | VARBINARY(512) | `sodium_crypto_box_seal(normalized_iban, active_public_key)` |
| iban_last4 | CHAR(4) | Last 4 characters, plaintext — routine display (`****3000`), no decryption needed |
| iban_fingerprint | CHAR(64) | Keyed `sodium_crypto_generichash(normalized_iban, IBAN_FINGERPRINT_KEY)`, hex |
| encryption_key_id | CHAR(36) FK | The key generation this row is sealed under |
| bank_name | VARCHAR(255) | Resolved from the BLZ at write time (list display can no longer derive it) |

There is deliberately **no plaintext IBAN column**. `018` created one as a
nullable remnant so an existing install could seal what it already held; `020`
dropped it, along with the one-time batch encryption that would have filled it
in. Nothing had shipped, so there was no stored IBAN anywhere to migrate — and
while the column existed, "the server cannot read an IBAN" held only for as
long as the column stayed empty. With it gone, no row shape yields a readable
IBAN without the private half of the club's keypair.

The IBAN is normalized (uppercase, no spaces) and mod-97-validated before sealing — validation happens while the plaintext is transiently in memory at write time, exactly as before.

**Why the fingerprint exists**: `MembersRepository::applyMandateChange()` must distinguish a bank change (end mandate, open a new one with a new reference) from a mere correction — it does so by comparing the submitted IBAN with the stored one. Sealed boxes are randomized and the server cannot decrypt, so equality is checked via the keyed fingerprint. The fingerprint key lives in `config.php` (never the DB), so a DB-only attacker cannot run confirmation/brute-force attacks against the enumerable IBAN space; an attacker with both DB and config learns at most equality relations, not account numbers. `sepa_config.creditor_iban` (the club's own account, printed on every letterhead and contribution invoice) deliberately stays plaintext.

### Key lifecycle

States: `PENDING → ACTIVE → RETIRING → RETIRED`, plus `REVOKED` and `COMPROMISED`. Exactly one operational ACTIVE key at any time.

| Rule | Value |
|---|---|
| Cryptoperiod | 365 days from activation (`expires_at = activated_at + 365d`); no extend operation — expiry is resolved by rotation |
| Warnings | ≤ 90 d INFO, ≤ 30 d WARNING, ≤ 7 d CRITICAL — computed at request time (shared hosting has no cron), shown on the dashboard and the Security & Credentials page |
| Expiry enforcement | Server-side hard block of SEPA export **and** of encrypting new/changed IBANs; key management and rotation remain available |
| Generation | On a trusted admin machine with the shipped offline generator (`tools/keypair-generator.html`, vendored libsodium.js); the private key never needs to reach the server to register a public key |
| Activation | Requires the private half of the key being activated, validated by deriving its public key — never by trial decryption — and wiped as soon as it has been compared. A key whose counterpart nobody holds can be registered, but can never become ACTIVE, and therefore never seals an IBAN. See the correction below |
| Metadata | `encryption_keys` table: identifier, algorithm `SODIUM_CRYPTO_BOX_SEAL`, raw 32-byte public key, SHA-256 fingerprint, status, lifecycle timestamps, creator. The DB never contains a private key |
| Compromise | Immediate revocation + replacement regardless of remaining lifetime; re-encrypt as soon as practical (stolen ciphertext + stolen old key is not retroactively fixable) |

### Flows

```mermaid
sequenceDiagram
    participant A as Admin browser
    participant S as Backend (public key only)
    participant DB as MariaDB

    rect rgb(235, 245, 235)
    note over A,DB: Write (create/edit member)
    A->>S: plaintext IBAN (TLS)
    S->>S: validate mod-97, resolve bank name (BLZ)
    S->>S: seal(iban, active public key) + fingerprint
    S->>DB: ciphertext, last4, fingerprint, key id, bank name
    end

    rect rgb(235, 240, 250)
    note over A,DB: SEPA export (the bulk-decryption case)
    A->>S: fresh TOTP step-up
    A->>S: private key (JSON base64 — no multipart temp files)
    S->>S: validate key against registered public key
    loop per member
        DB->>S: iban_ciphertext
        S->>S: open() → XML segment → discard plaintext
    end
    S->>A: pain.008 XML (Cache-Control: no-store), audit SEPA_EXPORT
    S->>S: discard key material
    end
```

Rotation (annual or on compromise): register NEW public key (PENDING) → activate (NEW ACTIVE, OLD RETIRING; new writes use NEW) → re-encrypt in resumable batches of 100, the browser supplying the OLD private key per batch request (never stored server-side, never in a session) → each batch uses optimistic `UPDATE … WHERE encryption_key_id = :old` so a concurrent member edit wins → verify zero rows on OLD → OLD RETIRED. Every step audited with affected row counts.

### Terminal tokens share this lifecycle (#395)

A terminal's bearer token is the club's other long-lived credential: it authenticates a device that reads the member roster and writes transactions, it is hashed at rest, and it expires. It therefore carries the same cryptoperiod and the same warning tiers as the encryption key above, and is managed from the same Security & Credentials page — an admin should not have to know which page a credential lives on to find out which one is about to lapse.

| Rule | Value |
|---|---|
| Cryptoperiod | `API_TOKEN_TTL_DAYS`, default 365 days from issue (was 90). A value below 1 is ignored — expiry cannot be switched off |
| Warnings | The same ≤ 90 / ≤ 30 / ≤ 7 day tiers, computed at request time and served as `lifecycle_state` + `days_until_expiry` on the terminal resource |
| Expiry enforcement | Unchanged (#106): the authentication lookup itself refuses an expired token, fail-closed, and answers the distinct `terminal_token_expired` error |
| Issuance | Enrolling a terminal and rotating its token both require a fresh step-up (own password + own TOTP), the same gate key management carries. Revocation deliberately does not: withdrawing access must never be the harder path |
| Raw token | Shown exactly once, at issue. The server keeps only a SHA-256 hash |
| Rotation | Overlap (below) |

**Why 90 days was the wrong number.** Ninety days is a sensible lifetime for a secret a human retypes and a punitive one for a device in a cupboard: four unannounced outages a year, each ending with a bar that cannot sell. The answer to a long-lived credential is a rotation an admin can prepare ahead of the deadline, not a short one nobody schedules.

**Overlap rotation.** Rotation used to be a cut — the old token died the instant the button was pressed, so it could only be done standing at the terminal. A rotation now issues the replacement as **PENDING alongside the ACTIVE one**. Both authenticate. The first successful authentication with the new token promotes it: it becomes the active hash and the token it replaces is overwritten, and therefore retired, in the same statement. Nobody has to declare the rollout finished, and a token that was written down but never entered never displaces the one that is working.

```mermaid
sequenceDiagram
    participant A as Admin
    participant S as Backend
    participant T as Terminal

    A->>S: rotate (step-up)
    S->>S: stage PENDING beside ACTIVE
    S-->>A: raw token, shown once
    note over S,T: overlap — both tokens authenticate
    T->>S: sync with the OLD token
    S-->>T: 200
    A->>T: enter the new token
    T->>S: sync with the NEW token
    S->>S: promote — NEW ACTIVE, OLD overwritten
    S-->>T: 200
```

**Schema**: three columns on `terminals` (`pending_token_hash`, `pending_token_issued_at`, `pending_token_expires_at`), not a `terminal_tokens` child table. A terminal has at most two live credentials at any instant — the one in the field and the one being rolled out — so a child table would buy a generality nobody needs and turn the single indexed lookup that authenticates every sync into a join. The mirrored column names keep promotion a straight column copy, guarded on the hash so two syncs arriving together cannot both promote. Revoking clears the pending columns along with the active ones; a staged replacement is a credential too.

**Audit**: `TERMINAL_TOKEN_CREATED` / `ACTIVATED` / `ROTATED` / `REVOKED` / `EXPIRED`, carrying which terminal moved through which state and when — never token material. `EXPIRED` is the one event nobody performs: it is *observed*, on a terminal that keeps polling for as long as it stays switched on, so it is written once per expiry rather than once per attempt, deduplicated against a window anchored on the token's own `token_expires_at`.

**At the terminal**: the 401 is surfaced as an undismissable banner and sales are stopped, rather than left to look like an ordinary outage — a till that appears to work while nothing it records can be banked is the failure this replaces. It clears by itself on the first successful sync after the new token is entered; there is no acknowledge action, because there is nothing staff at the bar can authorise.

### API surface

~~Full IBANs leave the system in exactly one place: the SEPA XML handed to the bank.~~ Full IBANs leave the system in two places, each only with the club's private key supplied for that one request: the SEPA XML handed to the bank, and — since 2026-11-28 — the printed mandate of a member who has not signed yet (amendment below). Member list/detail/preview, settlement CSV and the GDPR export carry `iban_last4` (+ mandate reference — sufficient for revision per the retention design; the member knows their own IBAN). The edit form is overwrite-only: it shows `****3000`, an empty field keeps the stored value. Exceptional full-IBAN display is a privileged operation with the same step-up + private-key flow, audited as `IBAN_FULL_VIEW`.

#### Amended 2026-11-28: the mandate print is a second place the key is supplied

[ADR-0052](./0052-member-self-registration-via-qr-code.md) kept this ADR
exception-free by printing an admin's copy of a mandate with the IBAN line
**blank**: the member writes the number by hand and the admin checks it against
`****last4`. That holds for one applicant at a desk. The owner's decision of
2026-11-28 lets a club accept many registrations first and print every open
mandate at once, and at forty members the blank line means forty hand-copied
22-character numbers — the transcription error this system otherwise removes.

**Decision:** an admin may print the open mandates with the IBAN filled in, by
supplying the club's private key for that one request. This is the "exceptional
full-IBAN display" the Decision already names and the audit log already has an
action for; nothing about the server's capabilities changes.

It is deliberately the SEPA export's path, not a new one:

| Property | SEPA export | Mandate print with full IBAN |
|---|---|---|
| How the key arrives | In the JSON body of one request — never a multipart upload, which would be written to a temporary file | The same |
| What must be proven first | A fresh step-up: the caller's password, and their TOTP code when enrolled | The same |
| Which key | The ACTIVE one, validated by deriving its public half and comparing — never by trial decryption | The same |
| How the plaintext is used | Opened per member, right where it goes into the output; no collection of plaintexts is ever assembled | The same — opened as that member's sheet is drawn |
| Lifetime of the key on the server | The one request; wiped before the response is written | The same |
| Response | `Cache-Control: no-store` | The same |
| Refusals | A rejected credential, and a key that is not the club's, are distinct named answers | The same |
| Brute-force limit | The step-up rate limit | The same |
| Who may | `admin`, `kassenwart` | The same — no wider |
| Audit | One entry for the export, with how many IBANs were opened | One entry **per member** whose IBAN was printed (`IBAN_FULL_VIEW`), carrying the masked value only |

Two things differ, and both follow from what is being produced:

- **A mandate sealed under a key that is not the active one is printed blank**,
  not refused. The export can only run on a consistent key; a stack of sheets
  can sensibly have one with an empty IBAN line, and one member's mandate from
  before a rotation must not cost the others their print. The response says how
  many sheets were left blank.
- **The print without a key still exists and is the default.** It needs no
  decryption, no step-up and no key, exactly as before.

**The trade-off, stated plainly.** The export's plaintext goes into a file that
is uploaded to a bank. The print's plaintext goes onto **paper**, and paper is
handed across a bar, left on tables and carried home. Until each sheet is signed
and filed, a readable IBAN exists next to a name, a birth date and an email
address, outside every control this ADR describes:

| What this does *not* protect against | What limits it |
|---|---|
| A printed sheet left lying in the clubhouse | It is the member's own form, on its way to being signed by them and filed by the club, and the mandate paper has always carried the IBAN once filled in — by hand or by print. Nothing here stores the PDF (ADR-0037) |
| The PDF on the admin's machine after printing | `no-store` keeps it out of caches; a saved download is the admin's to delete. This is the "administrator workstation" residual risk above, for a print instead of an export |
| An admin choosing the keyed print out of habit | It is a choice per print, off by default, behind a step-up, and every sheet is an audit entry naming the member |

What the threat model's table promises is unchanged: a database, a dump, a
backup, `config.php` or the whole webspace still yields no readable IBAN.

### Deviations from the handoff document

| Handoff §27 recommends | This ADR decides | Why |
|---|---|---|
| Granular permissions (KEY_MANAGEMENT, SEPA_EXPORT, …) | Flat admin model (ADR-0015) + fresh TOTP step-up per sensitive operation | A role system is a large separate build; step-up gives the "fresh authorization" property with the existing `StepUpAuthService` |
| Scheduled daily expiry evaluation | Request-time computation, warnings on every dashboard load | Shared hosting guarantees no cron (ADR-0031); enforcement is request-time anyway |
| Optional email notifications | Implemented in [#438](https://github.com/dgloeckner/clubbar/issues/438), on the scheduler | Deferred at the time for want of idempotent-notification storage and a trigger. [ADR-0038](./0038-transactional-mail-outbox-on-shared-hosting.md) later supplied both: `UNIQUE (kind, subject_id, dedup_key)` makes a tier fire once rather than once per request that notices it, and the mail outbox made a scheduler **mandatory** rather than optional. See the correction below |

#### Correction: expiry warnings also leave by email (#438)

The row above this one — *"scheduled daily expiry evaluation → request-time
computation"* — stands as written, and nothing about enforcement changes: every
protected operation still checks validity when it runs, and the 90/30/7 banners
are still computed on the request that shows them. Shared hosting still
guarantees no cron for *enforcement* to lean on.

What the reasoning missed is that **notification is not enforcement**. A warning
computed at request time is only ever seen by somebody who made a request, which
is precisely the admin who did not need warning. A club whose treasurer does not
open the panel for a few weeks gets no signal at all until the key lapses and
the SEPA export stops, or a terminal token lapses and a till is locked out mid-
evening.

So a scan runs on the scheduler tick that ADR-0038 already requires
(`bin/cron.php`, before the drain), and queues one message per credential per
tier per admin:

| | |
|---|---|
| Trigger | The existing scheduler tick — **not** an authenticated request. A request-time trigger cannot satisfy "an admin who does not open the panel is told"; it is the same contradiction in different words |
| Scope | The ACTIVE encryption key, and active terminals with no rotation already in flight |
| Idempotency | The tier goes in `dedup_key`; the unique index decides. No scan state, no cursor, no lookup |
| Bound | **At most three messages per credential per admin, per credential lifetime.** Every tier window (60/23/8 days) is shorter than the 90-day retention on delivered rows, so the dedup guard always outlives the window it guards |
| Credential generations | A rotated encryption key is a new row and so a new `subject_id`. A rotated *terminal token* is not — the terminal keeps its id — so the token's `token_issued_at` is carried in `dedup_key` as well. Without it, whether the successor token is warned about would depend on whether retention had pruned the predecessor's row: comfortable at the 365-day default, a coin flip at `API_TOKEN_TTL_DAYS=90` |
| Tiers | 90/30/7, from the same `CredentialLifecycle` the banners use, so mail and dashboard cannot disagree |
| Past expiry | Silent. These are *advance* warnings, and expiry is already an error in the UI and a hard stop in the code |
| Content | Which credential, which tier, the deadline, and the remedy named as the admin panel labels it. **No key material, no token, no fingerprint** |
| Not configured | An installation with no `mail_config` sender does nothing at all — same behaviour as before the feature existed |

#### Correction: registering a public key proved nothing about it

The key lifecycle above described generation as an offline procedure and then
trusted its result. Registration checked that the submitted value was 32
base64-encoded bytes, that it was not one of the keypairs published in this
repository, and that its fingerprint was new. Nothing established that the bytes
were a public key **at all**, let alone one whose private half the club holds.

That gap is not primarily an attack surface — an attacker who reaches key
management generates a real keypair and proves possession of it trivially. It is
a *correctness* gap, and its likely form is a typo. A truncated or mistyped
public key activated exactly like a generated one, every IBAN written afterwards
was sealed under something no archived key could open, and nothing said so until
the next SEPA export refused the treasurer's key — a settlement cycle later,
against rows that cannot be recovered.

So **activation now demands the private half of the key being activated**, and
the sequence is register → prove → activate. The proof reuses the check the
export and rotation already perform: derive the public key from the supplied
secret and compare fingerprints, never attempt a decryption. The secret is wiped
once compared; it is a proof, not a decryption capability.

An earlier draft kept the private key off the server entirely by sealing a nonce
under the submitted public key and asking the admin to return it opened. It was
dropped for two reasons. Key management is **already** a place private keys are
supplied — rotation posts the old private key with every batch — so the property
being defended did not exist. And verifying a sealed box offline would mean
vendoring a BLAKE2b implementation beside TweetNaCl in `tools/`, since
`crypto_box_seal` derives its nonce from a hash TweetNaCl does not ship. One
exposure per key activation, against a monthly one at export through the same
wipe-in-`finally` path, did not justify a second cryptographic dependency in the
offline tool.

**This does not prevent a deliberate key swap**, and should not be read as doing
so. What would is a second admin approving activation; that contradicts the flat
model this ADR reaffirms under *Deviations*, and remains open.

#### Correction: key lifecycle changes leave by mail

The API surface above governs what leaves the system. It did not consider what
leaves it about the *keys themselves*, and the answer was nothing. Registering,
activating and revoking a key are audited — and the audit log is read by whoever
already suspects something. The dashboard alert speaks only for a key that is
missing, expiring or expired, so a key activated today with a full cryptoperiod
ahead of it is silent by construction; and where that banner does speak, it names
the key by `key_identifier`, which is free text supplied by whoever registered
it. An administrator who did not perform the action had no way to learn that the
key sealing every member's bank details had changed.

Mail is the one channel somebody holding an admin session cannot suppress — the
argument [ADR-0038](./0038-transactional-mail-outbox-on-shared-hosting.md)'s
former-address notice already makes about a stolen session moving a login
address. Each of the three transitions queues one message per administrator on
the existing outbox.

| | |
|---|---|
| Content | Which transition, the key identifier, the **full** SHA-256 fingerprint, who performed it, and when. The fingerprint is the public digest of a public key — safe in a mailbox, and the only value that distinguishes the club's own key from someone else's, which the identifier cannot |
| Never carried | Key material of either half, ciphertext, IBANs, and any action link — the remedy is to open Settings → Security & Credentials, and a control reachable from an email would route around the step-up that guards key management |
| The actor | Named when known. The fan-out queues one copy per administrator, so `admin_user_id` is the recipient, not the actor — a separate `actor_admin_user_id` (migration 043) is written at enqueue time and read back at send, without the guessing ADR-0038 rule 5 would otherwise require. It can render blank (a pre-migration row, or an actor whose account was later deleted, `ON DELETE SET NULL`), and the full attribution still lives in the audit entry regardless |
| Failure | Best effort and never a gate. It queues rather than sends, and a failure is logged rather than rolling back a key operation that already succeeded |

## Consequences

### Positive

- ✅ A stolen database, dump, or backup no longer exposes bank accounts — the answer to "IBANs should only be stored offline" is that the *decryption capability* is offline.
- ✅ No server-resident decryption key to manage or rotate under duress; key custody is an organizational procedure the club already understands (like the safe key).
- ✅ Key expiry, rotation, revocation and compromise handling are explicit, visible, audited and enforced server-side.
- ✅ Day-to-day operation (lists, settlements, terminal access checks) needs no key and no decryption.

### Negative

- ❌ **Losing the last valid private key makes all IBANs sealed under it unrecoverable.** The club's key archive is now part of the backup story; recovery copies must be tested periodically (operational procedure in `docs/deployment.md`).
- ❌ SEPA export gains a step: the treasurer must supply the private key (step-up + file/paste) on each export.
- ❌ Since 2026-11-28 the key may also be fetched for a mandate print, so it leaves the archive on more occasions than collection day — and what that print produces is paper carrying full IBANs until it is signed and filed. Off by default and audited per member; see the amendment.
- ❌ The treasurer's workstation becomes security-relevant during key operations — documented residual risk.
- ❌ Rolling back to a pre-encryption release is unsafe: old code would look for a plaintext column that no longer exists, and the values cannot be recovered from the ciphertext without the private key. A DB backup taken before the upgrade, or a SEPA export taken with the key, is the only path back.
- ❌ Activating a key needs the private half to hand, so the archive has to be reachable at the moment a key is put in force — not only at export. That is the intended cost: it is the same moment at which an unopenable key would otherwise become the one sealing everything.
- ❌ A fresh install cannot store an IBAN until an admin registers and activates a key. That is inherent — the server never holds a private key, so nothing it generated for itself would be safe to seal with — but it is a real step between installing and entering the first member's bank details, and the installer cannot do it for the club.
- ❌ Bank-name display depends on write-time resolution; names change only when the mandate is next touched.

### Residual risks kept open (tracked as follow-ups)

- `mysqldump` backups are unencrypted (they now contain ciphertext, but the rest of the row set is still personal data) — recommend `gpg -c` in the backup procedure.
- `TotpService` still uses its own AES-256-CBC path; migrating it onto a shared abstraction is out of scope here. **Resolved by [ADR-0048](./0048-shared-symmetric-crypto-abstraction.md).**

## Alternatives Considered

### Symmetric key in `config.php` (AES-256-GCM)

The natural incremental step (mirrors `TOTP_ENCRYPTION_KEY`). Rejected: the key sits on the same host as the data; a webspace compromise yields both. It protects only the DB-dump-without-filesystem case — real, but strictly weaker than moving the key offline, and it was exactly ADR-0005's original objection.

### MariaDB at-rest / tablespace encryption

Not available on shared hosting, and protects only against physical media theft — the running DB serves plaintext to anyone with credentials.

### Store only last4, keep full IBANs entirely offline (paper)

Strongest storage posture, but SEPA export would require re-typing every IBAN per settlement — operationally untenable and error-prone; sealed boxes achieve the same "server cannot read them" property while keeping export practical.

## Related Decisions

- [ADR-0005](./0005-iban-storage-and-validation.md) — amended by this ADR (validation, audit masking stand)
- [ADR-0015](./0015-authentication-and-authorization-strategy.md) — flat admin model retained; step-up used for sensitive operations
- [ADR-0016](./0016-transport-security.md) — TLS remains the transport layer under all flows here
- [ADR-0029](./0029-two-tier-retention-and-erasure.md) — mandate rows (now ciphertext-bearing) remain retained per its rules
- [ADR-0031](./0031-production-hardening-on-shared-hosting.md) — the hosting constraints this design works within
- [ADR-0037](./0037-mandate-documents-not-retained.md) — removes the other at-rest IBAN copy (scanned documents)

## References

- [libsodium sealed boxes](https://doc.libsodium.org/public-key_cryptography/sealed_boxes) — `crypto_box_seal` construction
- [OWASP Key Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Key_Management_Cheat_Sheet.html) — lifecycle principles this design follows
- Security handoff document 2026-08-12 (club-internal) — agreed architecture incl. IONOS sodium verification
