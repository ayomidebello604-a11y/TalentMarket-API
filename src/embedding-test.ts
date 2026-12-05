import "dotenv/config";
import { generateEmbedding } from "./services/embedding.service.ts";

const result = await generateEmbedding(
    "Creative attacking midfielder with excellent vision, passing accuracy and ball control."
);

console.log("Embedding dimensions:", result.length);
console.log("First five values:", result.slice(0, 5));