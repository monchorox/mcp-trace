# mcp-trace

Zero-dependency CLI proxy, latency profiler, and JSON-RPC replay debugger for **MCP (Model Context Protocol)** stdio servers.

Drop `mcp-trace` in front of any MCP server command (Python, Node, Go, Rust) to inspect every JSON-RPC frame, measure per-tool latency, save `.jsonl` session traces, and replay recorded sessions for regression testing — without touching `stdout`.

## Why?

Debugging MCP stdio servers is painful because `stdout` *is* the JSON-RPC transport. `mcp-trace` acts as a transparent byte-preserving proxy: it forwards `stdin`/`stdout` untouched, prints human-readable call traces to `stderr`, and records structured `.jsonl` logs you can inspect or replay in CI.

```mermaid
flowchart LR
  Host["MCP Host (Claude / Cursor / CLI)"] -- "stdin (JSON-RPC)" --> Proxy["mcp-trace proxy"]
  Proxy -- "stdin (untouched)" --> Server["Your MCP Server"]
  Server -- "stdout (untouched)" --> Proxy
  Proxy -- "stdout (JSON-RPC)" --> Host
  Proxy -. "stderr live logs + trace.jsonl" .-> Dev["Developer / CI Replay"]
```

## Quick Start

```bash
npm install
npm run build
```

### 1. Trace any MCP stdio server live

```bash
node dist/src/cli.js --out session.jsonl -- python -m my_mcp_server
```

Add `--redact` to replace values for the exact, case-insensitive keys `api_key`,
`apikey`, `x-api-key`, `token`, `secret`, `password`, and `authorization` in
recorded JSON-RPC payloads:

```bash
node dist/src/cli.js --out session.jsonl --redact -- python -m my_mcp_server
# or extend redaction with custom sensitive keys (implies --redact):
node dist/src/cli.js --out session.jsonl --redact-keys x-tenant-secret,session_id -- python -m my_mcp_server
```

Redaction applies only to saved trace payloads; bytes forwarded between the host
and server remain unchanged. Other key names are not redacted.

Live `stderr` output:

```text
[mcp-trace] -> request #1 initialize
[mcp-trace] <- response #1 initialize (12.4ms)
[mcp-trace] -> request #2 tools/call(search_docs)
[mcp-trace] <- response #2 tools/call(search_docs) (84.7ms)
```

### 2. Inspect latency & error stats from a recorded trace

```bash
node dist/src/cli.js inspect session.jsonl
# or machine-readable JSON:
node dist/src/cli.js inspect session.jsonl --json
# filter by JSON-RPC method or tool name:
node dist/src/cli.js inspect session.jsonl --filter search_docs
# isolate only error responses and their matching requests:
node dist/src/cli.js inspect session.jsonl --errors-only
```

```text
MCP Trace Summary
  Records:       4 (2 req, 2 res, 0 notif, 0 err)
  Latency:       avg 48.5ms | p95 84.7ms | max 84.7ms

  Tools:
    - search_docs: 1 calls, 0 errors, avg 84.7ms, p95 84.7ms, max 84.7ms
```

### 3. Replay a recorded session against a server (regression test)

```bash
node dist/src/cli.js replay session.jsonl -- python -m my_mcp_server
# wait longer than the default 5000 ms for the server to answer:
node dist/src/cli.js replay session.jsonl --timeout 10000 -- python -m my_mcp_server
```

Exits with status `0` if all replayed calls succeed, or `1` if any JSON-RPC error is returned.
`--timeout <ms>` sets how long replay waits for the server before collecting the
responses it has; it must be a positive integer.

## Development

```bash
npm install
npm run typecheck
npm test
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Comment `/assign` on any open `good first issue` to get auto-assigned.

## License

MIT
