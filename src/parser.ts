import type { JsonRpcMessage } from "./types.js";

/**
 * Incrementally splits newline-delimited JSON-RPC frames from a stdio stream.
 * Preserves partial chunks across data events without dropping bytes.
 */
export class LineFrameParser {
  private buffer = "";

  push(chunk: string): JsonRpcMessage[] {
    this.buffer += chunk;
    const messages: JsonRpcMessage[] = [];

    let newlineIndex = this.buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      const line = this.buffer.slice(0, newlineIndex).trim();
      this.buffer = this.buffer.slice(newlineIndex + 1);
      if (line.length > 0) {
        try {
          const parsed: unknown = JSON.parse(line);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            messages.push(parsed as JsonRpcMessage);
          }
        } catch {
          // Ignore non-JSON lines so proxy never crashes on noisy servers.
        }
      }
      newlineIndex = this.buffer.indexOf("\n");
    }

    return messages;
  }
}

export function extractToolName(msg: JsonRpcMessage): string | undefined {
  if (msg.method !== "tools/call") return undefined;
  const name = msg.params?.name;
  return typeof name === "string" && name.length > 0 ? name : undefined;
}
