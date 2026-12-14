import express from "express";
import User from "../models/User.js";
import { protect } from "../middleware/auth.middleware.js";
const router = express.Router();
router.get("/usage", protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("plan hasPaid downloadCredits aiGenerationCredits freeAIGenerationUsed subscriptionStartedAt subscriptionExpiresAt");
    if (!user) return res.status(404).json({ message: "User not found" });
    const AIAdGeneration = (await import("../models/AIAdGeneration.js")).default;
    const priorGenerations = await AIAdGeneration.countDocuments({ user: user._id, status: { $in: ["completed", "processing", "queued"] } });
    const freeTrialAvailable = !user.hasPaid && !user.freeAIGenerationUsed && priorGenerations === 0;
    res.json({ success: true, usage: { plan: user.plan, hasPaid: user.hasPaid, downloadCredits: user.downloadCredits, aiGenerationCredits: user.aiGenerationCredits, freeAIGenerationUsed: user.freeAIGenerationUsed, freeTrialAvailable, subscriptionStartedAt: user.subscriptionStartedAt, subscriptionExpiresAt: user.subscriptionExpiresAt } });
  } catch (error) { console.error("USAGE ERROR", error); res.status(500).json({ message: "Unable to load usage." }); }
});

// Local-only helper for exercising the complete paid workflow without PayHere.
// It is disabled in production and requires ENABLE_LOCAL_TEST_CREDITS=true.
router.post("/dev/activate-plan", protect, async (req, res) => {
  if (process.env.NODE_ENV !== "development" || process.env.ENABLE_LOCAL_TEST_CREDITS !== "true") {
    return res.status(404).json({ message: "Not found" });
  }
  const { PLANS } = await import("../config/plans.js");
  const plan = String(req.body?.plan || "starter").toLowerCase();
  const allowance = PLANS[plan];
  if (!allowance) return res.status(400).json({ message: "Choose starter, grow or scale." });
  const started = new Date();
  const expires = new Date(started);
  expires.setMonth(expires.getMonth() + 1);
  const user = await User.findByIdAndUpdate(req.user.userId, {
    $set: { hasPaid: true, plan, downloadCredits: allowance.downloads, aiGenerationCredits: allowance.generations, subscriptionStartedAt: started, subscriptionExpiresAt: expires }
  }, { new: true });
  if (!user) return res.status(404).json({ message: "User not found" });
  return res.json({ success: true, message: `Local test ${plan} plan activated.`, user: { plan: user.plan, downloadCredits: user.downloadCredits, aiGenerationCredits: user.aiGenerationCredits, subscriptionExpiresAt: user.subscriptionExpiresAt } });
});

router.post("/consume", protect, async (req, res) => {
  try {
    const user = await User.findOneAndUpdate(
      { _id: req.user.userId, hasPaid: true, subscriptionExpiresAt: { $gt: new Date() }, downloadCredits: { $gt: 0 } },
      { $inc: { downloadCredits: -1 } }, { new: true }
    );
    if (!user) {
      const current = await User.findById(req.user.userId).select("hasPaid downloadCredits subscriptionExpiresAt");
      if (!current?.hasPaid) return res.status(403).json({ allowed: false, code: "PAYMENT_REQUIRED", message: "Please purchase a plan before downloading or sharing." });
      if (!current?.subscriptionExpiresAt || current.subscriptionExpiresAt <= new Date()) return res.status(403).json({ allowed: false, code: "SUBSCRIPTION_EXPIRED", message: "Your monthly plan has expired. Renew your plan to continue." });
      return res.status(403).json({ allowed: false, code: "DOWNLOAD_LIMIT_REACHED", message: "You have used all downloads/shares included in your monthly plan." });
    }
    return res.json({ allowed: true, remaining: user.downloadCredits, aiGenerationsRemaining: user.aiGenerationCredits });
  } catch (error) { console.error("CONSUME DOWNLOAD CREDIT ERROR", error); return res.status(500).json({ allowed: false, message: "Unable to authorize this download/share." }); }
});
export default router;
