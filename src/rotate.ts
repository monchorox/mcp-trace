import { open, rename, type FileHandle } from "node:fs/promises";
import { parse, join } from "node:path";
import { Writable } from "node:stream";

// Each write is one serialized JSONL record. Writable queues both directions
// while a file is being closed or renamed, preserving their arrival order.
export function rotatingTrace(file: string, limit: number): Writable {
  const { dir, name, ext } = parse(file);
  const recent = join(dir, `${name}.1${ext}`);
  const older = join(dir, `${name}.2${ext}`);
  let handle: FileHandle | undefined;
  let bytes = 0;

  async function start(): Promise<void> {
    handle = await open(file, "a");
    bytes = (await handle.stat()).size;
  }

  async function append(line: Buffer): Promise<void> {
    if (handle && bytes > 0 && bytes + line.length > limit) {
      await handle.close();
      handle = undefined;
      try {
        await rename(recent, older);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      }
      await rename(file, recent);
      await start();
    }
    if (!handle) throw new Error("Trace file is not open");
    await handle.writeFile(line);
    bytes += line.length;
  }

  return new Writable({
    construct(done) {
      start().then(() => done(), done);
    },
    write(line: Buffer, _encoding, done) {
      append(line).then(() => done(), done);
    },
    destroy(error, done) {
      if (!handle) return done(error);
      handle.close().then(() => done(error), done);
    },
  });
}
