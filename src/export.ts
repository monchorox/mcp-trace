import { readFile, writeFile } from "node:fs/promises";
import { parseIsoTimestamp, parseTraceLines, summarizeTrace } from "./inspect.js";
import type { TraceRecord, TraceSummary } from "./types.js";

export type ExportFormat = "markdown" | "html" | "chrome-trace";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function formatRecordLabel(r: TraceRecord): string {
  const method = typeof r.method === "string" ? r.method : "-";
  if (typeof r.toolName === "string" && r.toolName.length > 0) {
    return `${method}(${r.toolName})`;
  }
  return method;
}

function formatRecordDetails(r: TraceRecord): string {
  if (r.kind === "error") {
    const code = r.errorCode !== undefined ? `[${r.errorCode}] ` : "";
    const msg = r.errorMessage ?? r.payload?.error?.message ?? "error";
    return `${code}${msg}`;
  }
  return "";
}

export function renderMarkdownReport(
  records: TraceRecord[],
  summary: TraceSummary = summarizeTrace(records),
): string {
  const lines: string[] = [
    "# MCP Trace Report",
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Total Records | ${summary.totalRecords} |`,
    `| Requests | ${summary.requests} |`,
    `| Responses | ${summary.responses} |`,
    `| Notifications | ${summary.notifications} |`,
    `| Errors | ${summary.errors} |`,
    `| Avg Latency | ${summary.avgLatencyMs.toFixed(1)}ms |`,
    `| P95 Latency | ${summary.p95LatencyMs.toFixed(1)}ms |`,
    `| Max Latency | ${summary.maxLatencyMs.toFixed(1)}ms |`,
  ];

  if (summary.tools.length > 0) {
    lines.push(
      "",
      "## Tools",
      "",
      "| Tool | Calls | Errors | Avg (ms) | P95 (ms) | Max (ms) |",
      "| --- | ---: | ---: | ---: | ---: | ---: |",
    );
    for (const t of summary.tools) {
      lines.push(
        `| ${escapeMarkdownCell(t.name)} | ${t.calls} | ${t.errors} | ${t.avgMs.toFixed(1)} | ${t.p95Ms.toFixed(1)} | ${t.maxMs.toFixed(1)} |`,
      );
    }
  }

  lines.push(
    "",
    "## Timeline",
    "",
    "| Time | Direction | Kind | ID | Method / Tool | Duration | Details |",
    "| --- | --- | --- | --- | --- | ---: | --- |",
  );
  for (const r of records) {
    const ts = escapeMarkdownCell(r.ts ?? "");
    const dir = escapeMarkdownCell(r.direction);
    const kind = escapeMarkdownCell(r.kind);
    const id = r.id !== undefined && r.id !== null ? escapeMarkdownCell(String(r.id)) : "-";
    const label = escapeMarkdownCell(formatRecordLabel(r));
    const dur = typeof r.durationMs === "number" ? `${r.durationMs.toFixed(1)}ms` : "-";
    const details = escapeMarkdownCell(formatRecordDetails(r));
    lines.push(`| ${ts} | ${dir} | ${kind} | ${id} | ${label} | ${dur} | ${details} |`);
  }

  return `${lines.join("\n")}\n`;
}

export function renderHtmlReport(
  records: TraceRecord[],
  summary: TraceSummary = summarizeTrace(records),
): string {
  const toolRows = summary.tools
    .map(
      (t) =>
        `<tr><td>${escapeHtml(t.name)}</td><td>${t.calls}</td><td>${t.errors}</td><td>${t.avgMs.toFixed(1)}</td><td>${t.p95Ms.toFixed(1)}</td><td>${t.maxMs.toFixed(1)}</td></tr>`,
    )
    .join("\n");

  const timelineRows = records
    .map((r) => {
      const ts = escapeHtml(r.ts ?? "");
      const dir = escapeHtml(r.direction);
      const kind = escapeHtml(r.kind);
      const id = r.id !== undefined && r.id !== null ? escapeHtml(String(r.id)) : "-";
      const label = escapeHtml(formatRecordLabel(r));
      const dur = typeof r.durationMs === "number" ? `${r.durationMs.toFixed(1)}ms` : "-";
      const details = escapeHtml(formatRecordDetails(r));
      const rowClass = r.kind === "error" ? ' class="error"' : "";
      return `<tr${rowClass}><td>${ts}</td><td>${dir}</td><td>${kind}</td><td>${id}</td><td>${label}</td><td>${dur}</td><td>${details}</td></tr>`;
    })
    .join("\n");

  const toolsSection = summary.tools.length > 0
    ? `<section>
<h2>Tools</h2>
<table>
<thead><tr><th>Tool</th><th>Calls</th><th>Errors</th><th>Avg (ms)</th><th>P95 (ms)</th><th>Max (ms)</th></tr></thead>
<tbody>
${toolRows}
</tbody>
</table>
</section>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>MCP Trace Report</title>
<style>
body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem; color: #1f2937; background: #fff; }
h1, h2 { color: #111827; }
table { border-collapse: collapse; width: 100%; margin: 1rem 0 2rem; font-size: 0.9rem; }
th, td { border: 1px solid #e5e7eb; padding: 0.5rem 0.75rem; text-align: left; }
th { background: #f9fafb; font-weight: 600; }
tr.error { background: #fef2f2; color: #991b1b; }
</style>
</head>
<body>
<h1>MCP Trace Report</h1>
<section>
<h2>Summary</h2>
<table>
<tbody>
<tr><th>Total Records</th><td>${summary.totalRecords}</td><th>Avg Latency</th><td>${summary.avgLatencyMs.toFixed(1)}ms</td></tr>
<tr><th>Requests</th><td>${summary.requests}</td><th>P95 Latency</th><td>${summary.p95LatencyMs.toFixed(1)}ms</td></tr>
<tr><th>Responses</th><td>${summary.responses}</td><th>Max Latency</th><td>${summary.maxLatencyMs.toFixed(1)}ms</td></tr>
<tr><th>Notifications</th><td>${summary.notifications}</td><th>Errors</th><td>${summary.errors}</td></tr>
</tbody>
</table>
</section>
${toolsSection}
<section>
<h2>Timeline</h2>
<table>
<thead><tr><th>Time</th><th>Direction</th><th>Kind</th><th>ID</th><th>Method / Tool</th><th>Duration</th><th>Details</th></tr></thead>
<tbody>
${timelineRows}
</tbody>
</table>
</section>
</body>
</html>
`;
}

/** Export measured completions as Chrome Trace Event complete slices. */
export function renderChromeTrace(records: TraceRecord[]): string {
  const spans = records.flatMap((record) => {
    if (record.kind !== "response" && record.kind !== "error") return [];
    if (typeof record.durationMs !== "number" || !Number.isFinite(record.durationMs) || record.durationMs < 0) return [];
    const endMs = typeof record.ts === "string" ? parseIsoTimestamp(record.ts) : undefined;
    if (endMs === undefined) return [];
    const dur = Math.round(record.durationMs * 1000);
    // The proxy records wall-clock completion and monotonic elapsed time.
    // Do not pair request IDs: merged traces may reuse the same IDs.
    const ts = endMs * 1000 - dur;
    if (!Number.isSafeInteger(dur) || !Number.isSafeInteger(ts)) return [];
    return [{ record, ts, dur }];
  }).sort((a, b) => a.ts - b.ts);

  const sources = new Map<string | undefined, { pid: number; ends: number[] }>();
  const traceEvents = spans.map(({ record, ts, dur }) => {
    let source = sources.get(record.source);
    if (!source) {
      source = { pid: sources.size + 1, ends: [] };
      sources.set(record.source, source);
    }
    // Complete slices on one thread must not partially overlap. Allocate
    // virtual lanes per source, reusing a lane once its previous slice ends.
    let lane = source.ends.findIndex((end) => end <= ts);
    if (lane === -1) lane = source.ends.length;
    source.ends[lane] = ts + dur;
    return {
      name: formatRecordLabel(record),
      cat: record.kind === "error" ? "mcp.error" : "mcp",
      ph: "X",
      ts,
      dur,
      pid: source.pid,
      tid: lane + 1,
      args: { id: record.id, source: record.source, errorCode: record.errorCode },
    };
  });
  return JSON.stringify({ traceEvents }, null, 2) + "\n";
}

export async function exportTraceFile(
  filePath: string,
  format: ExportFormat,
  outFile?: string,
): Promise<string> {
  const content = await readFile(filePath, "utf8");
  const records = parseTraceLines(content);
  const output = format === "chrome-trace"
    ? renderChromeTrace(records)
    : format === "html"
      ? renderHtmlReport(records)
      : renderMarkdownReport(records);
  if (outFile) {
    await writeFile(outFile, output, "utf8");
  }
  return output;
}
