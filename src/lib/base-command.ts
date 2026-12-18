import { Command, Flags, type Interfaces } from '@oclif/core';
import { ElasticEmailClient, createClient } from '../api/client.js';
import { ApiError, formatApiError } from '../api/errors.js';
import { API_KEY_ENV_VAR, resolveApiKey, type ApiKeySource } from '../config/api-key.js';
import { printBanner } from '../banner.js';
import {
  confirmQuestion,
  decideConfirmation,
  refusalMessage,
  type ConfirmRequest,
} from './confirm.js';
import {
  apiKeyFromArgv,
  isSignalExit,
  resolveExitCode,
  toErrorPayload,
  type ErrorPayload,
} from './error-json.js';
import { ExitCode } from './exit-codes.js';

export type BaseFlags<T extends typeof Command> = Interfaces.InferredFlags<
  (typeof BaseCommand)['baseFlags'] & T['flags']
>;
export type BaseArgs<T extends typeof Command> = Interfaces.InferredArgs<T['args']>;

/**
 * Shared base for every command. Provides:
 *  - the global `--api-key` override flag and oclif's `--json` flag,
 *  - API key resolution + client construction with a clean missing-key error,
 *  - a banner helper that respects the TTY / `--json` guard,
 *  - consistent mapping of {@link ApiError} to process exit codes.
 */
export abstract class BaseCommand<T extends typeof Command> extends Command {
  // Enables oclif's built-in `--json` flag and JSON output handling.
  static override enableJsonFlag = true;

  static override baseFlags = {
    'api-key': Flags.string({
      // Resolution order (flag > env > config) is handled explicitly in
      // resolveApiKey, so we intentionally do NOT wire oclif's `env` here.
      summary: 'Elastic Email API key (overrides env var and saved config).',
      helpValue: '<key>',
    }),
  };

  protected flags!: BaseFlags<T>;
  protected args!: BaseArgs<T>;

  public override async init(): Promise<void> {
    if (this.jsonEnabled()) this.installJsonSignalHandlers();
    await super.init();
    const { args, flags } = await this.parse({
      flags: this.ctor.flags,
      baseFlags: (super.ctor as typeof BaseCommand).baseFlags,
      enableJsonFlag: this.ctor.enableJsonFlag,
      args: this.ctor.args,
      strict: this.ctor.strict,
    });
    this.flags = flags as BaseFlags<T>;
    this.args = args as BaseArgs<T>;
  }

  /** True when stdout is an interactive terminal. */
  protected get isTty(): boolean {
    return Boolean(process.stdout.isTTY);
  }

  /** True when Ink / banner / decorations are allowed (TTY and not `--json`). */
  protected get interactive(): boolean {
    return this.isTty && !this.jsonEnabled();
  }

  /** Prints the ASCII banner when allowed (TTY and not `--json`). */
  protected showBanner(): void {
    printBanner({ isTty: this.isTty, json: this.jsonEnabled() });
  }

  /**
   * Resolves the API key (flag > env > config) and returns a ready client.
   * Exits with {@link ExitCode.MissingApiKey} and a helpful message if none.
   */
  protected requireClient(): { client: ElasticEmailClient; source: ApiKeySource; key: string } {
    const flagValue = (this.flags as Record<string, unknown>)['api-key'] as string | undefined;
    const resolved = resolveApiKey(flagValue);
    if (!resolved.key) {
      this.error(
        `No API key found. Provide --api-key, set ELASTIC_EMAIL_API_KEY, or run \`${this.config.bin} auth set-key\`.`,
        { exit: ExitCode.MissingApiKey },
      );
    }
    return {
      client: createClient(resolved.key),
      source: resolved.source,
      key: resolved.key,
    };
  }

  /**
   * Gates a destructive action. Returns true to proceed, false if the user
   * declined at the prompt. Exits with {@link ExitCode.ConfirmationRequired} when there
   * is no interactive terminal and --yes was not passed.
   *
   * Requires `...confirmFlags` in the command's static flags.
   */
  protected async confirmDestructive(request: ConfirmRequest): Promise<boolean> {
    const yes = Boolean((this.flags as Record<string, unknown>).yes);
    const decision = decideConfirmation({
      yes,
      stdinIsTty: Boolean(process.stdin.isTTY),
      stdoutIsTty: this.isTty,
      json: this.jsonEnabled(),
    });

    if (decision === 'proceed') return true;
    if (decision === 'refuse') {
      this.error(refusalMessage(request), { exit: ExitCode.ConfirmationRequired });
    }

    const { promptConfirm } = await import('../ui/ConfirmPrompt.js');
    return promptConfirm(confirmQuestion(request));
  }

  /**
   * Normalizes the exit code for every error, in both output modes:
   *  - oclif parse errors (exit 2 by default) become InvalidInput, so they
   *    no longer collide with MissingApiKey;
   *  - in --json mode oclif reads `err.exitCode`, which its own errors never
   *    set, so without this every JSON error exited 1.
   */
  override async catch(err: any): Promise<any> {
    const exitCode = resolveExitCode(err);
    if (exitCode === 0) {
      process.exitCode = 0;
      return;
    }
    if (isSignalExit(exitCode) && !this.jsonEnabled()) {
      // An interruption is not a failure: no "Error:" banner, just end the
      // prompt line so the shell prompt does not glue onto it.
      if (process.stdout.isTTY) process.stdout.write('\n');
      process.exitCode = exitCode;
      return;
    }
    if (err?.oclif) err.oclif.exit = exitCode; // read by the top-level handler (non-JSON)
    process.exitCode = exitCode; // read by oclif's catch (JSON)
    return super.catch(err);
  }

  /**
   * In --json mode a signal would otherwise kill the process with an empty
   * stdout. Emit the documented error body instead, then exit 130 / 143.
   * Plain mode keeps Node's default: the shell already reports 130 / 143.
   */
  private installJsonSignalHandlers(): void {
    const handler = (exitCode: number, message: string) => () => {
      this.logJson(this.toErrorJson(Object.assign(new Error(message), { oclif: { exit: exitCode } })));
      process.exit(exitCode);
    };
    process.once('SIGINT', handler(ExitCode.Interrupted, 'Interrupted (SIGINT).'));
    process.once('SIGTERM', handler(ExitCode.Terminated, 'Terminated (SIGTERM).'));
  }

  /** `--json` error body: `{ error: { code, exitCode, message, apiCode? } }`, secrets masked. */
  protected override toErrorJson(err: unknown): ErrorPayload {
    return toErrorPayload(err, [process.env[API_KEY_ENV_VAR], apiKeyFromArgv(this.argv)]);
  }

  /** Maps an unknown error to a clean message + exit code. Never leaks the key. */
  protected fail(err: unknown): never {
    if (err instanceof ApiError) {
      try {
        this.error(formatApiError(err), { exit: ExitCode.ApiError });
      } catch (cliError) {
        // Carry the API v5 problem code into the --json error body (apiCode).
        if (err.code && cliError && typeof cliError === 'object') {
          Object.assign(cliError, { apiCode: err.code });
        }
        throw cliError;
      }
    }
    this.error(formatApiError(err), { exit: ExitCode.General });
  }
}
