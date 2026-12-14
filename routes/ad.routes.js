import express from "express";
import Ad from "../models/Ad.js";
import AIAdGeneration from "../models/AIAdGeneration.js";
import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

/* ---------------- SAVE AD ---------------- */
router.post("/save", protect, async (req, res) => {
    try {
        const { title, image, data, size, language, aiGenerationId } = req.body;

        if (!title || !image || !data) {
            return res.status(400).json({
                message: "Title, image and canvas data required"
            });
        }

        if (aiGenerationId) {
            const generation = await AIAdGeneration.findOne({
                _id: aiGenerationId,
                user: req.user.userId,
                status: "completed"
            }).select("_id");
            if (!generation) {
                return res.status(400).json({ message: "Invalid AI generation reference." });
            }
        }

        const ad = await Ad.create({
            user: req.user.userId,
            title,
            image,
            data,
            size,
            language,
            aiGenerationId: aiGenerationId || null
        });

        res.status(201).json({ success: true, ad });
    } catch (err) {
        console.error("SAVE AD ERROR:", err);
        res.status(500).json({ message: "Server error" });
    }
});

/* ---------------- UPDATE AD ---------------- */
router.put("/:id", protect, async (req, res) => {
    try {
        const adId = req.params.id;
        const { title, image, data, size, language, aiGenerationId } = req.body;

        if (!title || !image || !data) {
            return res.status(400).json({
                message: "Title, image and canvas data required"
            });
        }

        // Find the ad and ensure it belongs to the user
        const ad = await Ad.findOne({ _id: adId, user: req.user.userId });
        if (!ad) {
            return res.status(404).json({ message: "Ad not found or not authorized" });
        }

        if (aiGenerationId) {
            const generation = await AIAdGeneration.findOne({
                _id: aiGenerationId,
                user: req.user.userId,
                status: "completed"
            }).select("_id");
            if (!generation) {
                return res.status(400).json({ message: "Invalid AI generation reference." });
            }
        }

        // Update the ad
        ad.title = title;
        ad.image = image;
        ad.data = data;
        ad.size = size;
        ad.language = language;
        ad.aiGenerationId = aiGenerationId || null;

        await ad.save();

        res.json({ success: true, ad });
    } catch (err) {
        console.error("UPDATE AD ERROR:", err);
        res.status(500).json({ message: "Server error" });
    }
});


/* ---------------- GET MY ADS ---------------- */
router.get("/my", protect, async (req, res) => {
    try {
        const ads = await Ad.find({ user: req.user.userId })
            .sort({ createdAt: -1 });

        res.json(ads);
    } catch (err) {
        console.error("GET ADS ERROR:", err);
        res.status(500).json({ message: "Server error" });
    }
});



router.delete("/:id", protect, async (req, res) => {
    try {
        const adId = req.params.id;

        const ad = await Ad.findOne({
            _id: adId,
            user: req.user.userId
        });

        if (!ad) {
            return res.status(404).json({
                message:
                    "Ad not found or not authorized"
            });
        }

        await Ad.findByIdAndDelete(adId);

        res.json({
            success: true,
            message: "Ad deleted successfully"
        });

    } catch (err) {

        console.error(
            "DELETE AD ERROR:",
            err
        );

        res.status(500).json({
            message: "Server error"
        });
    }
});


export default router;
