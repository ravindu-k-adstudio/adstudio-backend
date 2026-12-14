import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "path";

import authRoutes from "./routes/auth.routes.js";
import adRoutes from "./routes/ad.routes.js";
import userRoutes from "./routes/user.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import aiAdRoutes from "./routes/aiAd.routes.js";
import { AI_GENERATED_DIR, ensureAIStorage } from "./config/aiStorage.js";

ensureAIStorage();

const app = express();
app.set("trust proxy", 1);

const configuredOrigins = (process.env.CORS_ORIGINS || process.env.FRONTEND_URL || "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);

const developmentOrigins = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173"
];

app.use(cors({
    origin(origin, callback) {
        if (!origin ||
            configuredOrigins.includes(origin.replace(/\/$/, "")) ||
            (process.env.NODE_ENV !== "production" && developmentOrigins.includes(origin))) {
            return callback(null, true);
        }
        return callback(new Error("Origin is not allowed by CORS."));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Origin", "X-Requested-With", "Content-Type", "Accept", "Authorization", "Idempotency-Key"]
}));

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// Generated artwork is stored on a persistent disk in production.
// Configure AI_IMAGE_STORAGE_DIR to a Render persistent-disk mount such as /var/data/adstudio.
app.use(
    "/uploads/ai-generated",
    express.static(AI_GENERATED_DIR, {
        maxAge: "7d",
        immutable: true,
        setHeaders(res) {
            res.setHeader("Access-Control-Allow-Origin", "*");
        }
    })
);

app.use("/api/auth", authRoutes);
app.use("/api/ads", adRoutes);
app.use("/api/user", userRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/ai-ads", aiAdRoutes);

app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "AdStudio API is running",
        aiAds: (process.env.AI_PROVIDER || "openai").toLowerCase() === "mock" || Boolean(process.env.OPENAI_API_KEY)
    });
});

app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err?.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ message: "Each uploaded image must be 15 MB or smaller." });
    }
    if (err?.code === "LIMIT_FILE_COUNT") {
        return res.status(400).json({ message: "Upload one logo and up to three product images." });
    }
    if (err?.name === "MulterError" || err?.message?.includes("Upload JPG")) {
        return res.status(400).json({ message: err.message });
    }
    if (err?.message === "Origin is not allowed by CORS.") {
        return res.status(403).json({ message: err.message });
    }

    console.error("UNHANDLED API ERROR:", err?.message || err);
    return res.status(500).json({ message: "Unexpected server error." });
});

export default app;
