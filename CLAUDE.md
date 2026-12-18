# CLAUDE.md

CLI for the Elastic Email REST API v5. TypeScript, pure ESM (`"type": "module"`),
Node 20+, oclif v4, React + Ink 5 for interactive TUI, axios for HTTP, Vitest.
End-user docs live in README.md; this file is for working on the code.

Naming: the npm package is `elastic-email-cli`, but the installed command is
`elastic-email` (`bin` + `oclif.bin` in package.json). Never hardcode the
command name in user-facing strings — use `this.config.bin` (commands) or
`<%= config.bin %>` (static examples). The config dir stays `~/.elastic-email-cli`.

## Commands

```bash
./bin/dev.js <cmd>     # run from TS source via tsx, no build — preferred
npm run dev -- <cmd>   # same; the `--` is REQUIRED or npm eats flags like --page
npm run build          # clean + tsc -> dist/
npm test               # Vitest (test/*.test.ts)
npm run lint           # ESLint (flat config)
./bin/run.js <cmd>     # run the compiled CLI
```

Smoke-test without touching the real account: set
`ELASTIC_EMAIL_CLI_CONFIG_DIR=$(mktemp -d)` (overrides `~/.elastic-email-cli`)
and unset `ELASTIC_EMAIL_API_KEY`, then assert on exit codes.

## Architecture

- `src/lib/base-command.ts` — every command extends `BaseCommand`. It provides
  the `--api-key` base flag, oclif's `--json` (`enableJsonFlag`), `this.interactive`
  (TTY && !json), `showBanner()`, `requireClient()` (key resolution + exit 2),
  and `fail(err)` (ApiError → exit 4, other → exit 1).
- `src/api/client.ts` — one method per endpoint, axios instance with the
  `X-Auth-Token` header. Every method goes through `call()`, which unwraps the
  v5 envelope (`{ state, data, blockers, ... }` → `data`) and wraps errors in
  `toApiError`. Errors are RFC 9457 problem+json: `toApiError` takes the
  message from `detail` (then `title`) and keeps `code` on `ApiError`.
  `ELASTIC_EMAIL_API_URL` (undocumented) overrides the base URL for tests
  against a local mock server.
  `src/api/types.ts` holds request/response typings.
- `src/config/api-key.ts` — key resolution priority: `--api-key` flag >
  `ELASTIC_EMAIL_API_KEY` env > config file. Keep this order; it's documented.
- `src/config/config.ts` — config file written with mode 0600, dir 0700.
- `src/lib/` — pure helpers (validate, pagination, table, exit-codes), shared by
  commands, Ink forms, and tests. Keep new logic pure and here when possible.
- `src/ui/` — Ink components. Only ever rendered when `this.interactive`.
- `src/ui/tui/` — the fully interactive mode (`tui` command): `App.tsx` holds a
  screen stack (push/pop on Esc), `components.tsx` has the reusable `Menu`,
  `Browser` (paginated keyboard list), and `Detail` views, `SendWizard.tsx` is
  the step-machine send flow (sender w/ verified-domain hints from
  `src/lib/senders.ts`, addresses or list→campaign, text/HTML/template).
  Bare `elastic-email` on a TTY runs it — both `bin/run.js` and `bin/dev.js`
  inject `tui` into argv when invoked with no args and stdin+stdout are TTYs;
  non-TTY bare invocations still print plain help.
- `src/help.ts` — custom `Help` class (wired via `oclif.helpClass`); prints the
  figlet banner + getting-started footer on root help.

### Command pattern

Each command follows the same shape — copy an existing one (e.g.
`src/commands/contacts/list.ts`):

1. validate input → `this.error(msg, { exit: ExitCode.InvalidInput })`
2. `const { client } = this.requireClient()`
2b. destructive commands: spread `...confirmFlags` and `await this.confirmDestructive({action})`
    before the API call; return early with `deleted: false` when it resolves false
3. `this.interactive ? await withSpinner(label, task) : await task`, errors via `this.fail(err)`
4. return a JSON-serializable result; print human output only when `!this.jsonEnabled()`
5. list commands: spread `...paginationFlags`, use `resolvePagination()` and `renderTable()`

Exit codes (`src/lib/exit-codes.ts`): 0 ok, 1 general, 2 missing key, 3 invalid
input, 4 API/network error, 5 confirmation required, 130 interrupted, 143 terminated. Tests/CI rely on them.

## Hard-won gotchas (do not relearn these)

- **Never create `src/commands/index.ts`.** oclif v4 treats a root index command
  as a "single command CLI" (`SINGLE_COMMAND_CLI_SYMBOL`) and breaks all help
  with `MODULE_NOT_FOUND` warnings. Root-help customization belongs in
  `src/help.ts`. Nested `index.ts` (e.g. `commands/lists/index.ts`) is fine.
- **Positional args are mandatory metadata.** With `topicSeparator: " "`, a
  command that takes a positional value MUST declare it in `static args`,
  otherwise oclif glues the token into the command id
  (`auth set-key KEY` → "command auth:set-key:KEY not found").
- **`GET /templates` lists both scopes when `scopeType` is omitted** (v4
  required it). The client still defaults it to `Personal`, so `templates list`
  behaves as before. When adding endpoints, check the v5 reference for
  required params: https://docs.elasticemail.com/docs/api-reference/v5
- **No backticks in comments in `bin/dev.js`** (or any file tsx parses early) —
  tsx's lexer mistakes them for template literals → "Parse error".
- **API v5 JSON is PascalCase** (`Recipients`, `Content`, `Body`, `Name`); the
  envelope and problem+json members are lower case. Send body parts as
  `{ ContentType: 'Html' | 'PlainText', Charset, Content }` — but template
  bodies keep upper-case `HTML`. Array query params need
  `paramsSerializer: { indexes: null }` (see `listTemplates`). Date-time query
  params are RFC 3339 UTC ending in `Z` (`toApiDateTime()` in `src/lib/dates.ts`).
- **The v5 API has no account endpoint** — `account info` calls the legacy
  `GET /v3/account` (base derived from the v5 base; v3 needs the
  `X-ElasticEmail-ApiKey` header, which `getAccount()` sends instead of
  `X-Auth-Token` for that call only; the only v3 call in the CLI). Sending
  stats are v5 `GET /statistics`, exposed as `account stats`.
- The `--json` / non-TTY contract: no banner, no Ink, no decorations — output
  must stay pipe- and CI-safe. `shouldShowBanner()` in `src/banner.ts` is the
  single guard; it's unit-tested.
- **`--json` errors are built by us, not oclif.** `BaseCommand` overrides
  `toErrorJson()` → `{ error: { code, exitCode, message, apiCode? } }` (see
  `src/lib/error-json.ts`) and `catch()`. The oclif defaults were broken twice:
  `toErrorJson` serialized the whole error, including the parser's argv/config
  (~190 KB, and it leaked the `--api-key` value on any flag typo), and `catch`
  read `err.exitCode`, which oclif never sets, so every JSON error exited 1.
  oclif's own parse errors default to exit 2 (= our MissingApiKey);
  `resolveExitCode()` reclassifies them as 3. `error.code` names in
  `ERROR_CODE_NAMES` are public contract — never rename.
- **Ctrl+C at an Ink prompt is not a SIGINT.** Ink puts stdin in raw mode and
  unmounts itself on Ctrl+C without calling the component's callbacks. Every
  `prompt*()` helper must settle its promise on `waitUntilExit()` — rejecting
  with `InterruptedError` (exit 130) — or Node exits with "unsettled top-level
  await". `BaseCommand.catch` exits 130/143 quietly in plain mode (no "Error:"
  banner); in `--json` mode `installJsonSignalHandlers()` prints the error body
  on SIGINT/SIGTERM. To test signals, kill a *hanging* request (point
  `HTTPS_PROXY` at a TCP server that never answers); killing a fast command
  usually hits an already-finished zombie and misleadingly shows exit 0.
- **Never print the API key.** Use `maskApiKey()` for display and
  `formatApiError()` for errors (it appends the API's message but never
  headers/config). `toApiError` deliberately drops the axios config.
- **Only `SENDABLE_TEMPLATE_TYPES`** (RawHTML, DragDropEditor, TemplateEditor —
  see `src/api/types.ts`) can be email content; landing-page types can't be
  sent. Template lists/pickers filter to these server-side via repeated
  `templateTypes` query params (`templates list --all` disables the filter).
- **Confirmation needs BOTH streams to be a TTY.** `this.interactive` only checks
  `stdout`, which is right for banners/spinners but wrong for prompts: with
  `echo | elastic-email contacts delete x` stdout is still a TTY, so an Ink
  prompt would read "y" from the pipe and self-confirm. `decideConfirmation()`
  in `src/lib/confirm.ts` requires `stdin` too — use it, not `this.interactive`,
  for anything that asks a question.
- **Destructive commands refuse rather than guess.** No TTY (CI, pipe, `--json`)
  and no `--yes` → exit 5, nothing happens. Adding a new destructive command
  means adding the guard; it is not automatic.
- **No segment-contacts endpoint in v5**, and `GET /contacts` has no `rule`
  filter any more. `segments contacts` lists only the built-in "All Contacts"
  segment (rule `All`) and exits 1 with the rule for any other; the TUI
  segment screen shows the segment's details instead of its contacts.
- **Suppression removal needs `humanApproved=true`.** `deleteSuppression()`
  sends it only when the caller passes `{ humanApproved: true }`, which
  `suppressions delete` does only after `confirmDestructive()`.
- **Sending to a list = creating a campaign.** v5 has no "send to list"
  endpoint; `emails send --to-list` POSTs `/campaigns` with `Status: 'Active'`
  (starts sending immediately) and requires a saved template for content.
  Campaigns are a Marketing-plan feature — the TUI only offers "send to a
  whole list" when `GeneralInfo.ProductType === 'Marketing'`.
- **TUI screens of the same component type need unique `key` props.** The
  screen stack often renders two `Browser`s back-to-back (lists → contacts of
  a list); without a `key` React keeps the previous screen's state (rows!) and
  skips the refetch, so the new columns render `-` for every cell. `App.tsx`
  derives `screenKey` from the stack — keep passing it to every screen.
- **Don't truncate identifier columns** (names, emails) in `renderTable` /
  TUI `Browser` — users copy them into `get`/`delete`/`--template` commands.
  `maxWidth` is opt-in per column for long free-text only.
- `npm audit` shows dev-only vulns from the vitest/vite chain; they don't ship
  (`files` whitelist publishes only `/bin` + `/dist`). Don't `audit fix --force`.

## Releasing

`prepack` runs build + `oclif manifest`; `prepublishOnly` runs build + tests.
`oclif.manifest.json` is gitignored and generated at pack time.
