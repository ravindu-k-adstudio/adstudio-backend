import "dotenv/config";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { ensureAIStorage } from "./config/aiStorage.js";
import { resumePendingAIGenerations } from "./controllers/aiAd.controller.js";

const PORT = Number(process.env.PORT || 5000);

async function startServer() {
    ensureAIStorage();
    await connectDB();
    await resumePendingAIGenerations();

    app.listen(PORT, "0.0.0.0", () => {
        console.log(`AdStudio API listening on port ${PORT}`);
    });
}

startServer().catch((error) => {
    console.error("BACKEND STARTUP FAILED:", error);
    process.exit(1);
});
