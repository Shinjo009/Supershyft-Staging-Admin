import { describe, expect, it } from "vitest";
import { describeChunkFailures, runChunked } from "./chunkedBulk";

describe("runChunked", () => {
  it("keeps results of successful chunks when a later chunk fails", async () => {
    const progress: number[] = [];
    const { results, failures } = await runChunked(
      [[1, 2], [3, 4], [5]],
      async (chunk) => {
        if (chunk[0] === 3) throw new Error("timeout");
        return chunk.length;
      },
      { onProgress: (done) => progress.push(done), errorMessage: (e) => (e as Error).message }
    );
    expect(results).toEqual([2, 1]);
    expect(failures).toEqual([{ ids: [3, 4], message: "timeout" }]);
    expect(progress).toEqual([2, 4, 5]);
  });

  it("describes failures with a count", () => {
    expect(describeChunkFailures([])).toBeNull();
    expect(describeChunkFailures([{ ids: [3, 4], message: "timeout" }])).toContain("2 participants were not processed (timeout)");
  });
});
