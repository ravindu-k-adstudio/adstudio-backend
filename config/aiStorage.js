import fs from "fs";
import path from "path";

export const AI_STORAGE_ROOT = path.resolve(
    process.env.AI_IMAGE_STORAGE_DIR || path.join(process.cwd(), "storage")
);

export const AI_GENERATED_DIR = path.join(AI_STORAGE_ROOT, "ai-generated");
export const AI_INPUT_DIR = path.join(AI_STORAGE_ROOT, "ai-inputs");

export function ensureAIStorage() {
    fs.mkdirSync(AI_GENERATED_DIR, { recursive: true });
    fs.mkdirSync(AI_INPUT_DIR, { recursive: true });
}

export function publicAIImageUrl(req, filename) {
    const configuredBase = process.env.PUBLIC_BACKEND_URL?.replace(/\/$/, "");
    const base = configuredBase || `${req.protocol}://${req.get("host")}`;
    return `${base}/uploads/ai-generated/${encodeURIComponent(filename)}`;
}
