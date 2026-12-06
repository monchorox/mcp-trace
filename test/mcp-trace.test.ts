import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { inspectTraceFile, parseTraceLines, summarizeTrace } from "../src/inspect.js";
import { extractToolName, LineFrameParser } from "../src/parser.js";
import { replayTraceFile } from "../src/replay.js";

test("LineFrameParser splits chunked JSON-RPC lines and ignores noise", () => {
  const parser = new LineFrameParser();
  const part1 = parser.push('{"jsonrpc":"2.0","id":1,"method":"tools/list"');
  assert.equal(part1.length, 0);

  const part2 = parser.push('}\nnot-json-banner\n{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"search"}}\n');
  assert.equal(part2.length, 2);
  assert.equal(part2[0]?.method, "tools/list");
  assert.equal(extractToolName(part2[1]!), "search");
});

test("summarizeTrace aggregates tool calls, latencies, and errors", () => {
  const lines = [
    JSON.stringify({
      ts: "2026-12-06T00:00:00.000Z",
      direction: "client->server",
      kind: "request",
      id: 1,
      method: "tools/call",
      toolName: "get_weather",
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_weather" } },
    }),
    JSON.stringify({
      ts: "2026-12-06T00:00:00.025Z",
      direction: "server->client",
      kind: "response",
      id: 1,
      method: "tools/call",
      toolName: "get_weather",
      durationMs: 25,
      payload: { jsonrpc: "2.0", id: 1, result: { temp: 22 } },
    }),
    JSON.stringify({
      ts: "2026-12-06T00:00:00.050Z",
      direction: "server->client",
      kind: "error",
      id: 2,
      method: "tools/call",
      toolName: "get_weather",
      durationMs: 15,
      errorCode: -32000,
      errorMessage: "timeout",
      payload: { jsonrpc: "2.0", id: 2, error: { code: -32000, message: "timeout" } },
    }),
  ].join("\n");

  const summary = summarizeTrace(parseTraceLines(lines));
  assert.equal(summary.totalRecords, 3);
  assert.equal(summary.requests, 1);
  assert.equal(summary.responses, 1);
  assert.equal(summary.errors, 1);
  assert.equal(summary.avgLatencyMs, 20);
  assert.equal(summary.maxLatencyMs, 25);
  assert.equal(summary.tools.length, 1);
  assert.equal(summary.tools[0]?.name, "get_weather");
  assert.equal(summary.tools[0]?.calls, 2);
  assert.equal(summary.tools[0]?.errors, 1);
});

test("end-to-end proxy records trace, inspect summarizes, and replay re-runs against mock server", async () => {
  const dir = await mkdtemp(join(tmpdir(), "mcp-trace-test-"));
  const serverPath = join(dir, "mock-mcp.mjs");
  const tracePath = join(dir, "session.jsonl");
  const cliPath = resolve("dist/src/cli.js");

  await writeFile(
    serverPath,
    `
import readline from "node:readline";
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (req.id !== undefined) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result: { ok: true, method: req.method } }) + "\\n");
  }
});
`,
    "utf8",
  );

  try {
    const responses: string[] = [];
    await new Promise<void>((resolveRun, rejectRun) => {
      const proc = spawn(
        process.execPath,
        [cliPath, "--out", tracePath, "--quiet", "--", process.execPath, serverPath],
        { stdio: ["pipe", "pipe", "pipe"] },
      );

      proc.stdout.on("data", (d: Buffer) => responses.push(d.toString("utf8")));
      proc.on("error", rejectRun);
      proc.on("close", (code) => {
        assert.equal(code, 0);
        resolveRun();
      });

      proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" })}\n`);
      proc.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "ping" } })}\n`,
      );
      proc.stdin.end();
    });

    const outLines = responses.join("").trim().split(/\r?\n/);
    assert.equal(outLines.length, 2);

    const rawTrace = await readFile(tracePath, "utf8");
    const records = parseTraceLines(rawTrace);
    assert.equal(records.length, 4);

    const inspectJson = JSON.parse(await inspectTraceFile(tracePath, true));
    assert.equal(inspectJson.requests, 2);
    assert.equal(inspectJson.responses, 2);
    assert.equal(inspectJson.tools[0].name, "ping");

    const replay = await replayTraceFile(tracePath, process.execPath, [serverPath]);
    assert.equal(replay.sent, 2);
    assert.equal(replay.received, 2);
    assert.equal(replay.errors, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
