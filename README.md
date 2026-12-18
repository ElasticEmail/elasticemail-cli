<h1 align="center">
  <img src="./assets/elastic-email-cli.png" width="838" alt="Elastic Email CLI">
</h1>
<p align="center">A command-line interface for the <a href="https://docs.elasticemail.com/docs/api-reference/v5">Elastic Email API</a>: send transactional emails and campaigns, manage templates, contacts, lists and segments, track delivery — interactively or fully scripted.

<p align="center">
<a href="https://github.com/ElasticEmail/elasticemail-cli/actions/workflows/ci.yml"><img src="https://github.com/ElasticEmail/elasticemail-cli/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<a href="https://www.npmjs.com/package/elastic-email-cli"><img src="https://img.shields.io/npm/v/elastic-email-cli.svg" alt="npm version"></a>
<a href="https://www.npmjs.com/package/elastic-email-cli"><img src="https://img.shields.io/npm/dm/elastic-email-cli.svg" alt="npm downloads"></a>
<a href="https://nodejs.org"><img src="https://img.shields.io/node/v/elastic-email-cli.svg" alt="Node.js version"></a>
<a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript"></a>
<a href="http://www.opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-brightgreen.svg" alt="License: MIT"></a>
<a href="https://github.com/ElasticEmail/elasticemail-cli/issues"><img src="https://img.shields.io/github/issues/ElasticEmail/elasticemail-cli.svg" alt="GitHub issues"></a>
</p>


### Key Features

- **Interactive mode**. Run `elastic-email` with no arguments to get a keyboard-driven TUI: browse everything, pick with arrows, and send email through a guided wizard.
- **Script-friendly**. Every command supports `--json`, exit codes are stable, and piped/CI output carries no banner or decorations.
- **Full sending toolkit**. From transactional emails, saved templates, and campaigns to whole lists or segments.

### Requirements

- Node.js 20 or newer
- An [Elastic Email](https://elasticemail.com) account and API key (dashboard → Settings → API)
- A [verified sending domain](https://help.elasticemail.com/en/articles/4934400-how-to-verify-your-domain). Elastic Email only sends from verified domains, so your `--from` address must use one.


## Getting Started

Install the [`elastic-email-cli`](https://www.npmjs.com/package/elastic-email-cli) package from npm:

```bash
npm install -g elastic-email-cli
elastic-email --help
```

or run it without installing:

```bash
npx elastic-email-cli --help
```

### Install from source

```bash
git clone https://github.com/ElasticEmail/elasticemail-cli.git
cd elasticemail-cli
npm install
npm run build
npm link                                # makes the elastic-email command available globally
elastic-email --help
```

### Authentication

The API key is resolved in this order: `--api-key` flag → `ELASTIC_EMAIL_API_KEY` environment variable → local config file.

```bash
elastic-email auth set-key              # interactive, masked prompt
elastic-email auth set-key <key>        # non-interactive (CI)
elastic-email auth set-key <key> --default-from sender@yourdomain.com
elastic-email auth status               # where the key comes from + live connection test
elastic-email auth clear                # remove the local config
```

> ⚠️ `auth set-key` stores the key in plaintext at `~/.elastic-email-cli/config.json`
> with `0600` permissions. Convenient, but not an OS keychain - treat the file as a
> secret and prefer the `ELASTIC_EMAIL_API_KEY` environment variable in shared or CI
> environments. The key is never printed to logs or errors (only a masked form).

## Interactive mode

A bare invocation in a terminal opens the interactive mode (also available as `elastic-email tui`):

```bash
elastic-email
```

- **↑/↓** move · **Enter** open/select · **←/→** pages · **Space** multi-select · **Esc** back · **q** quit.
- Browse templates, lists (and their contacts), contacts, segments (with their rules), delivery events, verification results, sender domains, statistics, and account info.
- Guided send wizard: sender (with verified-domain hints), recipients - addresses, or multi-selected lists/segments on Marketing-plan accounts - content (text, HTML, or a saved template), review, send.
- Verify an email address interactively; **forget me** (`f` in Account info) removes the local config after confirmation.
- Prompts for an API key on first run.

In pipes, redirects, and CI (no TTY), a bare invocation prints plain help instead - interactive mode never breaks scripted usage.

## Demo

```bash
elastic-email auth set-key
elastic-email emails send --to you@example.com --subject "Hello" --text "It works!" --from me@yourdomain.com
elastic-email emails status <transactionid>
elastic-email templates create "Welcome" --html-file welcome.html --subject "Welcome!"
elastic-email emails send --to-list Newsletter --template "Welcome" --from me@yourdomain.com
```

## JSON output

Add `--json` to any command for clean, machine-readable output:

```bash
elastic-email account info --json
elastic-email emails send --to a@example.com --subject Hi --text Hello --from me@yourdomain.com --json | jq '.messageId'
```

## Dry run

`emails send --dry-run` validates the input and prints the exact request that would be sent — no API call is made:

```bash
elastic-email emails send --to a@example.com --subject Hi --text Hello --from me@yourdomain.com --dry-run
```

## Commands

### Auth

```bash
elastic-email auth set-key [key]        # store the API key (interactive without [key])
elastic-email auth status               # key source + live connection test
elastic-email auth clear                # remove the local config (asks for confirmation)
```

### Sending

```bash
elastic-email emails send --to <email> --subject <s> --text <t> --from <email>
                                        # send a transactional email
elastic-email emails send --to <email> --subject <s> --html "<b>Hi</b>" --from <email>
                                        # HTML body (combine with --text for both parts)
elastic-email emails send --to "a@x.com,b@x.com" ...
                                        # multiple recipients (or repeat --to)
elastic-email emails send --to <email> --template <name> --from <email>
                                        # send a saved template (--subject optional)
elastic-email emails send --to-list <list> --template <name> --from <email>
                                        # send to a whole list (creates an Active campaign)
elastic-email emails send               # interactive compose form on a TTY
elastic-email emails send ... --dry-run # validate + preview without sending
elastic-email emails status <transactionid>
                                        # delivery counts for a sent email
elastic-email emails status <transactionid> --recipients
                                        # include per-recipient address lists
```

`--from` is required for every send unless you configured a default sender
(`elastic-email auth set-key <key> --default-from sender@yourdomain.com`).

### Templates

```bash
elastic-email templates list            # sendable email templates
elastic-email templates list --all      # no type filter (API v5 lists only sendable types)
elastic-email templates get <name>      # metadata (--body prints the full body)
elastic-email templates create <name> --html-file <path>
                                        # create an HTML template ("-" reads stdin)
elastic-email templates create <name> --html "<h1>Hi</h1>" --subject <s>
elastic-email templates delete <name>   # asks for confirmation (--yes to skip)
```

### Contacts & lists

```bash
elastic-email contacts list             # all contacts
elastic-email contacts get <email>
elastic-email contacts add <email> --first-name <n> --list <list>
elastic-email contacts add "a@x.com,b@x.com" --list <list>
                                        # comma-separated batch
elastic-email contacts delete <email>   # asks for confirmation (--yes to skip)
elastic-email lists                     # your contact lists
elastic-email lists contacts <name>     # contacts that belong to a list
elastic-email lists create <name> --allow-unsubscribe
elastic-email lists delete <name>       # contacts are kept; asks for confirmation
```

### Segments

```bash
elastic-email segments list             # segments with their rules
elastic-email segments contacts "All Contacts"
                                        # API v5 can list only this built-in segment
```

### Suppressions

```bash
elastic-email suppressions list         # all suppressed addresses
elastic-email suppressions list --type bounces --search <text>
elastic-email suppressions add <email> --type unsubscribes
elastic-email suppressions delete <email>
                                        # allow sending again; asks for confirmation
```

### Delivery events & verification

```bash
elastic-email events list               # recent sends, opens, clicks, bounces...
elastic-email events list --from 2026-06-01T00:00:00Z --limit 50
elastic-email verify <email>            # deliverability check for one address
elastic-email verifications list        # past verification results
```

### Domains & account

```bash
elastic-email domains list              # sender domains + SPF/DKIM/MX/DMARC status
elastic-email domains get <domain>
elastic-email account info              # account name, plan, limits, account-wide BCC
elastic-email account stats             # sending statistics (default: last 30 days)
elastic-email account stats --days 7
```

### Pagination

Every list command (`contacts list`, `templates list`, `segments list`, `events list`,
`suppressions list`, `lists`, ...) paginates the same way - fetch the next page by
incrementing `--page`:

```bash
elastic-email contacts list --page 1 --page-size 50   # first page (default: page 1, 20 items)
elastic-email contacts list --page 2 --page-size 50   # next page
elastic-email templates list --page 3 --page-size 10

elastic-email contacts list --limit 10 --offset 20    # or raw limit/offset style
```

An empty result means you've paged past the last item. In interactive mode
use **←/→** to switch pages.

## Destructive commands

`contacts delete`, `lists delete`, `templates delete`, `suppressions delete` and
`auth clear` ask before they act:

```bash
$ elastic-email contacts delete jane@example.com
Delete contact jane@example.com? This cannot be undone. [y/N]
```

Enter or `n` cancels, `y` proceeds. Pass `--yes` (or `-y`) to skip the question.

When there is no terminal to ask — CI, a pipe, or `--json` — the command
**refuses** rather than guessing, and nothing is deleted:

```
$ elastic-email contacts delete jane@example.com     # in CI
Error: Refusing to delete contact jane@example.com without confirmation
       — not an interactive terminal. Pass --yes to confirm.
```

So automation has to state the intent explicitly:

```bash
elastic-email contacts delete jane@example.com --yes
```

This also makes destructive steps greppable in a pipeline: every place that
deletes something carries a visible `--yes`.

## Exit codes

| Exit | `error.code` (JSON)     | Meaning                                              |
| ---- | ----------------------- | ---------------------------------------------------- |
| `0`  | —                       | Success                                              |
| `1`  | `general`               | Unexpected error                                     |
| `2`  | `missing_api_key`       | No API key found                                     |
| `3`  | `invalid_input`         | Invalid input: bad email, missing field, unknown flag |
| `4`  | `api_error`             | Elastic Email API / network error                    |
| `5`  | `confirmation_required` | Destructive command blocked (no `--yes`, no terminal) |
| `130`| `interrupted`           | Interrupted: Ctrl+C (at a prompt or while running) or SIGINT |
| `143`| `terminated`            | Terminated by SIGTERM (e.g. a CI timeout)            |

A destructive command refused for lack of confirmation exits `5`, so automation can
stop and escalate for human approval instead of treating it as bad input and retrying.

With `--json`, errors are printed to stdout in a fixed shape, and the process
exits with the same code:

```json
{
  "error": {
    "code": "confirmation_required",
    "exitCode": 5,
    "message": "Refusing to delete template \"Old\" without confirmation — not an interactive terminal. Pass --yes to confirm."
  }
}
```

When the Elastic Email API returned an error code, it is added as `apiCode`
(e.g. `"apiCode": "validation_failed"`, see the
[API v5 error codes](https://docs.elasticemail.com/docs/api-reference/v5/errors)).

`code` names are stable — branch on them rather than on `message`. A signal in
`--json` mode also produces this body (`interrupted` / `terminated`), so stdout
is never left empty.

## Configuration via env

```bash
ELASTIC_EMAIL_API_KEY                   # API key (overridden only by --api-key)
ELASTIC_EMAIL_CLI_CONFIG_DIR            # config directory (default ~/.elastic-email-cli)
```

## Shell autocomplete

```bash
elastic-email autocomplete              # install instructions
elastic-email autocomplete zsh          # or bash / fish
```

## Contributing

```bash
npm install
./bin/dev.js --help                     # run from TypeScript source, no build needed
npm run dev -- <command>                # same via npm (the -- is required)
npm test
```

Architecture notes, project layout, and development gotchas live in [CLAUDE.md](CLAUDE.md). See [CONTRIBUTING.md](CONTRIBUTING.md) for how to report bugs and open pull requests, and please follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Issues & Feedback
Feel free to [contact us](https://elasticemail.com/contact) if you encounter any issues with the library. Please leave comments, concerns and requests on the [Issues page](https://github.com/ElasticEmail/elasticemail-cli/issues).

## License

MIT
