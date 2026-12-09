#!/usr/bin/env node
import { inspectTraceFile } from "./inspect.js";
import { runProxy } from "./proxy.js";
import { replayTraceFile } from "./replay.js";

const REPLAY_TIMEOUT_DEFAULT_MS = 5000;

/** The longest delay setTimeout honours; above this Node fires the timer immediately. */
const MAX_TIMEOUT_MS = 2147483647;

const HELP = `mcp-trace v0.1.0 - Zero-dependency MCP stdio proxy, profiler & replay debugger

Usage:
  mcp-trace [--out <file.jsonl>] [--redact] [--redact-keys <k1,k2>] [--quiet] -- <server-cmd> [args...]
  mcp-trace inspect <trace.jsonl> [--filter <term>] [--errors-only] [--json]
  mcp-trace replay <trace.jsonl> [--timeout <ms>] -- <server-cmd> [args...]
  mcp-trace --help

  --redact replaces values of known sensitive keys in recorded payloads only.
           Forwarded stdin/stdout bytes are not modified.
  --redact-keys <k1,k2> extends sensitive key redaction (implies --redact).
  --filter matches inspect records by method or tool name, case-insensitively.
  --errors-only filters inspect output to error responses and their matching requests.

Examples:
  mcp-trace --out session.jsonl -- python -m my_mcp_server
  mcp-trace inspect session.jsonl
  mcp-trace replay session.jsonl -- node ./server.js
  mcp-trace replay session.jsonl --timeout 10000 -- node ./server.js
`;

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const filterAt = argv[0] === "inspect" ? argv.indexOf("--filter", 2) : -1;
  const wantsHelp = argv.some((arg, index) =>
    (filterAt === -1 || index !== filterAt + 1) && (arg === "--help" || arg === "-h"),
  );
  if (argv.length === 0 || wantsHelp) {
    process.stdout.write(HELP);
    process.exit(0);
  }

  if (argv[0] === "inspect") {
    const file = argv[1];
    if (!file) {
      process.stderr.write("Error: missing trace file path.\n");
      process.exit(1);
    }
    const flags = argv.slice(2);
    const asJson = flags.includes("--json");
    const errorsOnly = flags.includes("--errors-only");
    const filterTerm = filterAt === -1 ? undefined : argv[filterAt + 1];
    if (filterAt !== -1 && (!filterTerm?.trim() || filterTerm.startsWith("--"))) {
      process.stderr.write("Usage: mcp-trace inspect <trace.jsonl> [--filter <term>] [--errors-only] [--json]\n");
      process.exit(1);
    }
    const output = await inspectTraceFile(file, asJson, filterTerm, errorsOnly);
    process.stdout.write(output);
    return;
  }

  if (argv[0] === "replay") {
    const file = argv[1];
    const sep = argv.indexOf("--");
    if (!file || sep === -1 || sep + 1 >= argv.length) {
      process.stderr.write("Usage: mcp-trace replay <trace.jsonl> [--timeout <ms>] -- <command> [args...]\n");
      process.exit(1);
    }
    const flags = argv.slice(2, sep);
    let timeoutMs = REPLAY_TIMEOUT_DEFAULT_MS;
    const timeoutAt = flags.indexOf("--timeout");
    if (timeoutAt !== -1) {
      const raw = flags[timeoutAt + 1];
      // Node turns any setTimeout delay above 2^31-1 into 1 ms, which would kill the
      // server before it answers, so the upper bound is part of the accepted range.
      if (
        raw === undefined
        || !/^[1-9]\d*$/.test(raw)
        || Number(raw) > MAX_TIMEOUT_MS
      ) {
        const got = raw === undefined ? "no value" : '"' + raw + '"';
        process.stderr.write(
          "Error: --timeout must be an integer from 1 to " + MAX_TIMEOUT_MS
            + " milliseconds (got " + got + ").\n",
        );
        process.exit(1);
      }
      timeoutMs = Number(raw);
    }
    const [cmd, ...cmdArgs] = argv.slice(sep + 1);
    const result = await replayTraceFile(file, cmd, cmdArgs, timeoutMs);
    process.stdout.write(
      `Replayed ${result.sent} messages -> ${result.received} responses (${result.errors} errors)\n`,
    );
    process.exit(result.errors > 0 ? 1 : 0);
  }

  const sep = argv.indexOf("--");
  if (sep === -1 || sep + 1 >= argv.length) {
    process.stderr.write("Error: specify target server command after `--`.\n");
    process.exit(1);
  }

  const flags = argv.slice(0, sep);
  const [command, ...cmdArgs] = argv.slice(sep + 1);
  const outIdx = flags.indexOf("--out");
  const outFile = outIdx !== -1 ? flags[outIdx + 1] : undefined;
  const redact = flags.includes("--redact");
  const redactKeysIdx = flags.indexOf("--redact-keys");
  let redactKeys: string[] | undefined;
  if (redactKeysIdx !== -1) {
    const rawKeys = flags[redactKeysIdx + 1];
    if (!rawKeys || rawKeys.startsWith("--")) {
      process.stderr.write("Error: --redact-keys requires a comma-separated list of keys.\n");
      process.exit(1);
    }
    redactKeys = rawKeys.split(",").map((k) => k.trim()).filter(Boolean);
  }
  const quiet = flags.includes("--quiet");

  const code = await runProxy({ command, args: cmdArgs, outFile, redact, redactKeys, quiet });
  process.exit(code);
}

main().catch((err: unknown) => {
  process.stderr.write(`[mcp-trace] fatal: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
