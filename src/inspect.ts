import { readFile } from "node:fs/promises";
import type { ToolStats, TraceRecord, TraceSummary } from "./types.js";

export function parseTraceLines(content: string): TraceRecord[] {
  const records: TraceRecord[] = [];
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      if (parsed && typeof parsed === "object" && "direction" in parsed && "kind" in parsed) {
        records.push(parsed as TraceRecord);
      }
    } catch {
      // Skip corrupted lines rather than aborting inspection.
    }
  }
  return records;
}

export function summarizeTrace(records: TraceRecord[]): TraceSummary {
  let requests = 0;
  let responses = 0;
  let notifications = 0;
  let errors = 0;
  const latencies: number[] = [];
  const toolMap = new Map<string, { calls: number; errors: number; totalMs: number; maxMs: number }>();

  for (const r of records) {
    if (r.kind === "request") requests++;
    else if (r.kind === "response") responses++;
    else if (r.kind === "notification") notifications++;
    else if (r.kind === "error") errors++;

    if (r.direction === "server->client" && typeof r.durationMs === "number") {
      latencies.push(r.durationMs);
    }

    if (r.direction === "server->client" && r.toolName) {
      const entry = toolMap.get(r.toolName) ?? { calls: 0, errors: 0, totalMs: 0, maxMs: 0 };
      entry.calls++;
      if (r.kind === "error") entry.errors++;
      if (typeof r.durationMs === "number") {
        entry.totalMs += r.durationMs;
        if (r.durationMs > entry.maxMs) entry.maxMs = r.durationMs;
      }
      toolMap.set(r.toolName, entry);
    }
  }

  const avgLatencyMs =
    latencies.length > 0 ? latencies.reduce((a, b) => a + b, 0) / latencies.length : 0;
  const maxLatencyMs = latencies.length > 0 ? Math.max(...latencies) : 0;

  const tools: ToolStats[] = [...toolMap.entries()]
    .map(([name, s]) => ({
      name,
      calls: s.calls,
      errors: s.errors,
      avgMs: s.calls > 0 ? s.totalMs / s.calls : 0,
      maxMs: s.maxMs,
    }))
    .sort((a, b) => b.calls - a.calls);

  return {
    totalRecords: records.length,
    requests,
    responses,
    notifications,
    errors,
    avgLatencyMs,
    maxLatencyMs,
    tools,
  };
}

export function formatSummary(summary: TraceSummary): string {
  const lines = [
    `MCP Trace Summary`,
    `  Records:       ${summary.totalRecords} (${summary.requests} req, ${summary.responses} res, ${summary.notifications} notif, ${summary.errors} err)`,
    `  Latency:       avg ${summary.avgLatencyMs.toFixed(1)}ms | max ${summary.maxLatencyMs.toFixed(1)}ms`,
  ];

  if (summary.tools.length > 0) {
    lines.push("", "  Tools:");
    for (const t of summary.tools) {
      lines.push(
        `    - ${t.name}: ${t.calls} calls, ${t.errors} errors, avg ${t.avgMs.toFixed(1)}ms, max ${t.maxMs.toFixed(1)}ms`,
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

export function filterTraceRecords(records: TraceRecord[], filter: string): TraceRecord[] {
  const needle = filter.toLowerCase();
  return records.filter((r) =>
    (typeof r.method === "string" && r.method.toLowerCase().includes(needle)) ||
    (typeof r.toolName === "string" && r.toolName.toLowerCase().includes(needle)),
  );
}

export async function inspectTraceFile(filePath: string, asJson = false, filter?: string): Promise<string> {
  const content = await readFile(filePath, "utf8");
  let records = parseTraceLines(content);
  if (filter) records = filterTraceRecords(records, filter);
  const summary = summarizeTrace(records);
  return asJson ? `${JSON.stringify(summary, null, 2)}\n` : formatSummary(summary);
}
