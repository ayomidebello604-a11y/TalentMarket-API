import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
});

export const generateEmbedding = async (text: string): Promise<number[]> => {
    if (!text.trim()) {
        throw new Error("Text cannot be empty");
    }

    const response = await ai.models.embedContent({
        model: process.env.GEMINI_EMBEDDING_MODEL!,
        contents: text,
        config: {
            outputDimensionality: 768,
        },
    });

    const embedding = response.embeddings?.[0]?.values;

    if (!embedding) {
        throw new Error("Failed to generate embedding");
    }

    return embedding;
};