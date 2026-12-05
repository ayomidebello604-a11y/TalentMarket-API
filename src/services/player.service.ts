import { 
    getAllProfile, 
    createPlayerProfile, 
    getPlayerProfileById, 
    getPlayerProfileByName,
    getPlayersByPosition,
    updatePlayerProfile, 
    deletePlayerProfile, 
    semanticPlayerSearch,
    type PlayerSearchResult
} from "../repositories/player.repository.ts";
import { Redis } from "../config/redis.ts";
import { invalidateCache } from "../utils/invalidatecache.utils.ts";
import type { playerInput, updatePlayerInput } from "../schemas/user.schema.ts";
import { generateEmbedding } from "./embedding.service.ts";
import { json } from "zod";




export const getAllPlayersService = async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => {
    controller.abort();
}, 1000);

      const CACHE_KEY = "talentmarket:players:all"
    try {
      const CACHED_PLAYERS = await Redis
        .withAbortSignal(controller.signal)
        .get(CACHE_KEY);
      if(CACHED_PLAYERS) {
               return JSON.parse(CACHED_PLAYERS)
    }} catch (error) {
        console.error("Redis GET failed:", error)
    }finally {
        clearTimeout(timeout)
    }

    const allPlayers =  await getAllProfile();
    try {
       await Redis
       .withAbortSignal(controller.signal)
       .setEx(CACHE_KEY,3600,JSON.stringify(allPlayers))
    } catch (error) {
        console.error('Redis Set Error', error)
    } finally {
        clearTimeout(timeout)
    }
       return allPlayers
};
export const createPlayerProfileService = async (
    playerId: string,
    input: playerInput,
    name: string
) => {
    const text = `
        Name: ${name}
        Position: ${input.position}
        Description: ${input.description ?? ""}
    `;

    const embedding = await generateEmbedding(
      text
    );

    const player = await createPlayerProfile(playerId, input, embedding);

    if (player) {
        await invalidateCache("talentmarket:players:all");
    }

    return player;
};
export const getPlayerByIdService = async (playerId: string) => {
    return await getPlayerProfileById(playerId);
};

export const getPlayerByNameService = async (name: string) => {
    return await getPlayerProfileByName(name);
};

export const getPlayersByPositionService = async (position: string) => {
    return await getPlayersByPosition(position);
};

export const updatePlayerProfileService = async (
    input: updatePlayerInput,
    playerId: string
) => {
    const existingPlayer = await getPlayerProfileById(playerId);

    if (!existingPlayer) {
        return null;
    }

    let embedding: number[] | undefined;

    const shouldRegenerate =
        input.position !== undefined ||
        input.description !== undefined;

    if (shouldRegenerate) {
        const position = input.position ?? existingPlayer.position;
        const description =
            input.description ?? existingPlayer.description ?? "";

        const text = `
            Name: ${existingPlayer.name}
            Position: ${position}
            Description: ${description}
        `;

        embedding = await generateEmbedding(text);
    }

    const updatedPlayer = await updatePlayerProfile(
        input,
        playerId,
        embedding
    );

    if (updatedPlayer) {
        await invalidateCache("talentmarket:players:all");
    }

    return updatedPlayer;
};



const REDIS_TIMEOUT_MS = 2000;
const CACHE_TTL_SECONDS = 300;

/** Runs a Redis command with an AbortController timeout. */
const runWithRedisTimeout = async <T>(
    operation: (signal: AbortSignal) => Promise<T>
): Promise<T> => {
    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, REDIS_TIMEOUT_MS);


    
    try {
        return await operation(controller.signal);
    } finally {
        clearTimeout(timeout);
    }
};

export const semanticPlayerSearchService = async (query: string) => {
    const start = performance.now();

    const normalizedQuery = query.trim().toLowerCase();
    const cacheKey = `talentmarket:players:search:${normalizedQuery}`;

    // 1. Check Redis cache
    try {
        const cachedResults = await runWithRedisTimeout((signal) =>
            Redis.withAbortSignal(signal).get(cacheKey)
        );

        if (cachedResults) {
            console.log("Semantic search cache hit");

            return JSON.parse(cachedResults) as PlayerSearchResult[];
        }
    } catch (error) {
        console.error("Redis GET failed:", error);
    }

    // 2. Generate embedding
    const embedding = await generateEmbedding(query);
    const embeddingTime = performance.now();

    // 3. Search PostgreSQL
    const results = await semanticPlayerSearch(embedding);
    const searchTime = performance.now();

    // 4. Save results in Redis
    try {
        await runWithRedisTimeout((signal) =>
            Redis.withAbortSignal(signal).setEx(
                cacheKey,
                CACHE_TTL_SECONDS,
                JSON.stringify(results)
            )
        );
    } catch (error) {
        console.error("Redis SET failed:", error);
    }

    console.log({
        embeddingGeneration: `${(embeddingTime - start).toFixed(2)} ms`,
        databaseSearch: `${(searchTime - embeddingTime).toFixed(2)} ms`,
        total: `${(searchTime - start).toFixed(2)} ms`
    });

    return results;
};


export const deletePlayerProfileService = async (role: string, playerId: string, userId?: string) => {
  const deletedPlayer = await deletePlayerProfile(role, playerId, userId);
  if(deletedPlayer) await invalidateCache("talentmarket:players:all")
    return deletedPlayer
};
