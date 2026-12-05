import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redisMock = vi.hoisted(() => ({
  del: vi.fn(),
  scan: vi.fn(),
  withAbortSignal: vi.fn(),
}));

vi.mock("../../../src/config/redis.ts", () => ({
  Redis: { withAbortSignal: redisMock.withAbortSignal },
}));

const KEY = "talentmarket:players:all";


const loadInvalidateCache = async () => {
  vi.resetModules();
  const module = await import("../../../src/utils/invalidatecache.utils.ts");
  return module.invalidateCache;
};

describe("invalidateCache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    redisMock.del.mockResolvedValue(1);
    redisMock.scan.mockResolvedValue({ cursor: "0", keys: [] });
    // Like the real node-redis client, a command sent with an already aborted
    // signal is rejected and never reaches Redis.
    redisMock.withAbortSignal.mockImplementation((signal: AbortSignal) => ({
      del: async (key: string | string[]) => {
        if (signal.aborted) throw new Error("The command was aborted");
        return redisMock.del(key);
      },
      scan: async (cursor: string, options: { MATCH: string; COUNT: number }) => {
        if (signal.aborted) throw new Error("The command was aborted");
        return redisMock.scan(cursor, options);
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("deletes the key", async () => {
    const invalidateCache = await loadInvalidateCache();

    await invalidateCache(KEY);

    expect(redisMock.scan).toHaveBeenCalledWith("0", {
      MATCH: "talentmarket:players:search:*",
      COUNT: 100,
    });
    expect(redisMock.del).toHaveBeenCalledExactlyOnceWith(KEY);
  });

  it("deletes cached semantic search keys across scan pages", async () => {
    const invalidateCache = await loadInvalidateCache();
    redisMock.scan
      .mockResolvedValueOnce({
        cursor: "12",
        keys: ["talentmarket:players:search:striker"],
      })
      .mockResolvedValueOnce({
        cursor: "0",
        keys: ["talentmarket:players:search:winger"],
      });

    await invalidateCache(KEY);

    expect(redisMock.del).toHaveBeenNthCalledWith(1, [
      "talentmarket:players:search:striker",
    ]);
    expect(redisMock.del).toHaveBeenNthCalledWith(2, [
      "talentmarket:players:search:winger",
    ]);
    expect(redisMock.del).toHaveBeenNthCalledWith(3, KEY);
  });

  it("still deletes the key long after the server started", async () => {
    const invalidateCache = await loadInvalidateCache();
    await vi.advanceTimersByTimeAsync(60_000);

    await invalidateCache(KEY);

    expect(redisMock.del).toHaveBeenCalledExactlyOnceWith(KEY);
  });

  it("logs a Redis failure instead of throwing", async () => {
    const invalidateCache = await loadInvalidateCache();
    const failure = new Error("connection lost");
    redisMock.withAbortSignal.mockReturnValue({
      scan: vi.fn().mockResolvedValue({ cursor: "0", keys: [] }),
      del: vi.fn().mockRejectedValue(failure),
    });

    await expect(invalidateCache(KEY)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(
      `Redis cache invalidation error for "${KEY}":`,
      failure,
    );
  });
});