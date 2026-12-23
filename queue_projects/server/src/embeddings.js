import crypto from "node:crypto";
import OpenAI from "openai";
import { config } from "./config.js";

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

class LocalEmbeddings {
  constructor(dimensions = 384) {
    this.dimensions = dimensions;
  }

  embedText(text) {
    const vector = new Array(this.dimensions).fill(0);
    const tokens = tokenize(text);
    for (const token of tokens) this.addFeature(vector, token, 1);
    for (let i = 0; i < tokens.length - 1; i += 1) {
      this.addFeature(vector, `${tokens[i]}_${tokens[i + 1]}`, 0.6);
    }
    const joined = tokens.join("");
    for (let i = 0; i < joined.length - 2; i += 1) {
      this.addFeature(vector, joined.slice(i, i + 3), 0.12);
    }
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
    return vector.map((value) => value / norm);
  }

  addFeature(vector, feature, weight) {
    const hash = crypto.createHash("sha256").update(feature).digest();
    const index = hash.readUInt16BE(0) % this.dimensions;
    const sign = hash[2] % 2 === 0 ? 1 : -1;
    vector[index] += sign * weight;
  }

  async embedDocuments(documents) {
    return documents.map((document) => this.embedText(document));
  }

  async embedQuery(document) {
    return this.embedText(document);
  }
}

class OpenAIEmbeddings {
  constructor() {
    this.client = new OpenAI({ apiKey: config.openaiApiKey });
  }

  async embedDocuments(documents) {
    if (!documents.length) return [];
    const response = await this.client.embeddings.create({
      model: config.embeddingModel,
      input: documents,
    });
    return response.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  }

  async embedQuery(document) {
    const [vector] = await this.embedDocuments([document]);
    return vector;
  }
}

export function createEmbeddings() {
  if (config.embeddingProvider === "openai") {
    if (!config.openaiApiKey) {
      throw new Error("OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai");
    }
    return new OpenAIEmbeddings();
  }
  return new LocalEmbeddings(config.embeddingDim);
}

export function toVectorLiteral(values) {
  return `[${values.join(",")}]`;
}
