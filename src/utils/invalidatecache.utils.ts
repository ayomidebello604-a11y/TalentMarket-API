
import { Redis } from "../config/redis.ts";

export const invalidateCache = async (key: string): Promise<void> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
        controller.abort();
    }, 1000);

    try {
        const redis = Redis.withAbortSignal(controller.signal);

        if (key === "talentmarket:players:all") {
            // Invalidate all semantic search cache entries
            let cursor = "0";

            do {
                const result = await redis.scan(cursor, {
                    MATCH: "talentmarket:players:search:*",
                    COUNT: 100
                });

                cursor = result.cursor;

                if (result.keys.length > 0) {
                    await redis.del(result.keys);
                }
            } while (cursor !== "0");
        }

        await redis.del(key);

    } catch (error) {
        console.error(`Redis cache invalidation error for "${key}":`, error);
    } finally {
        clearTimeout(timeout);
    }
};
 