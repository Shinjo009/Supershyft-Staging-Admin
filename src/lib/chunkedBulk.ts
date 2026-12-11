/**
 * Run a bulk operation chunk by chunk without losing work already done.
 *
 * Each chunk is committed by the server on its own, so a failing chunk must not throw
 * away the results of chunks that already succeeded. Failed chunks are reported with
 * their ids so the caller can show partial totals plus what was not processed.
 */
export type ChunkFailure = { ids: number[]; message: string };

export type ChunkedRunResult<T> = {
  results: T[];
  failures: ChunkFailure[];
};

export async function runChunked<T>(
  chunks: number[][],
  call: (chunk: number[]) => Promise<T>,
  options: {
    onProgress?: (done: number, total: number) => void;
    errorMessage: (err: unknown) => string;
  }
): Promise<ChunkedRunResult<T>> {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const results: T[] = [];
  const failures: ChunkFailure[] = [];
  let done = 0;
  for (const chunk of chunks) {
    try {
      results.push(await call(chunk));
    } catch (err) {
      failures.push({ ids: chunk, message: options.errorMessage(err) });
    }
    done += chunk.length;
    options.onProgress?.(done, total);
  }
  return { results, failures };
}

/** One line for the dialog: how many participants were not processed and why (first reason). */
export function describeChunkFailures(failures: ChunkFailure[]): string | null {
  if (failures.length === 0) return null;
  const count = failures.reduce((sum, f) => sum + f.ids.length, 0);
  const reasons = Array.from(new Set(failures.map((f) => f.message))).slice(0, 2).join(" · ");
  return `${count} participant${count === 1 ? " was" : "s were"} not processed (${reasons}). Totals above cover the rest; run again for these.`;
}
