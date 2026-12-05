import { generateEmbedding } from "./embedding.service.ts";

export const generatePlayerEmbedding = async (
    name: string,
    position: string,
    description: string
): Promise<number[]> => {
const text = `
Name: ${name}
Position: ${position}
Description: ${description}
`;
const embedding = await generateEmbedding(text)

return embedding 
};