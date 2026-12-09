# mcp-trace

Zero-dependency CLI proxy, latency profiler, and JSON-RPC replay debugger for **MCP (Model Context Protocol)** stdio servers.

Drop `mcp-trace` in front of any MCP server command (Python, Node, Go, Rust) to inspect every JSON-RPC frame, measure per-tool latency, save `.jsonl` session traces, and replay recorded sessions for regression testing without touching `stdout`.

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

Install globally:

```bash
npm install -g @monchorox/mcp-trace
```

Or run it directly with `npx`:

```bash
npx @monchorox/mcp-trace --out session.jsonl -- python -m my_mcp_server
```

### 1. Trace any MCP stdio server live

```bash
mcp-trace --out session.jsonl -- python -m my_mcp_server
```

Add `--quiet` to suppress live `stderr` logs while still saving the trace file:

```bash
mcp-trace --out session.jsonl --quiet -- python -m my_mcp_server
```

Add `--redact` to replace values for the exact, case-insensitive keys `api_key`,
`apikey`, `x-api-key`, `token`, `secret`, `password`, and `authorization` in
recorded JSON-RPC payloads:

```bash
mcp-trace --out session.jsonl --redact -- python -m my_mcp_server
# or extend redaction with custom sensitive keys (implies --redact):
mcp-trace --out session.jsonl --redact-keys x-tenant-secret,session_id -- python -m my_mcp_server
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
mcp-trace inspect session.jsonl
# or machine-readable JSON:
mcp-trace inspect session.jsonl --json
# filter by JSON-RPC method or tool name:
mcp-trace inspect session.jsonl --filter search_docs
# isolate only error responses and their matching requests:
mcp-trace inspect session.jsonl --errors-only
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
mcp-trace replay session.jsonl -- python -m my_mcp_server
# wait longer than the default 5000 ms for the server to answer:
mcp-trace replay session.jsonl --timeout 10000 -- python -m my_mcp_server
```

Exits with status `0` if all replayed calls succeed, or `1` if any JSON-RPC error is returned.
`--timeout <ms>` sets how long replay waits for the server before collecting the
responses it has; it must be a positive integer.

## Development

```bash
git clone [https://github.com/monchorox/mcp-trace.git](https://github.com/monchorox/mcp-trace.git)
cd mcp-trace
npm install
npm run typecheck
npm test
```

## Contributing

See [CONTRIBUTING.md](https://github.com/monchorox/mcp-trace/blob/main/CONTRIBUTING.md). Comment `/assign` on any open `good first issue` to get auto-assigned.

## License

MIT