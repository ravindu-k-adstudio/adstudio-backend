import User from "../models/User.js";
// Compatibility guard for legacy routes. Saving/editing designs does not
// consume export credits; only POST /api/user/consume charges downloads/shares.
export const checkAdsLimit = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.userId).select("hasPaid subscriptionExpiresAt");
    if (!user) return res.status(404).json({ message: "User not found." });
    if (!user.hasPaid || !user.subscriptionExpiresAt || user.subscriptionExpiresAt <= new Date()) {
      return res.status(403).json({ code: "SUBSCRIPTION_INACTIVE", message: "Please purchase or renew a plan to continue." });
    }
    return next();
  } catch (error) {
    console.error("CHECK SUBSCRIPTION ERROR:", error);
    return res.status(500).json({ message: "Server error." });
  }
};
