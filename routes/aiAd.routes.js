import express from "express";
import { protect } from "../middleware/auth.middleware.js";
import { aiAdUpload } from "../middleware/aiUpload.middleware.js";
import {
    createAIGeneration,
    getAIGeneration,
    getAIGenerationHistory
} from "../controllers/aiAd.controller.js";

const router = express.Router();

router.post("/generate", protect, aiAdUpload, createAIGeneration);
router.get("/history", protect, getAIGenerationHistory);
router.get("/:id", protect, getAIGeneration);

export default router;
