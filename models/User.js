
import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        password: {
            type: String,
            required: true
        },
        phone: {
            type: String,
            default: ""
        },

        address: {
            type: String,
            default: ""
        },

        city: {
            type: String,
            default: ""
        },

        /*
         * This is the user's current purchased plan.
         *
         * A newly registered user receives "starter" as a
         * default account plan, but hasPaid remains false.
         */
        plan: {
            type: String,
            enum: [
                "starter",
                "grow",
                "scale"
            ],
            required: true,
            default: "starter"
        },

        /*
         * IMPORTANT:
         *
         * This is NOT true merely because the user has a plan name.
         *
         * It becomes true only after the backend receives and verifies
         * a successful PayHere notification.
         */
        hasPaid: {
            type: Boolean,
            default: false
        },

        /* Separate monthly allowances: AI generation rounds and export actions. */
        downloadCredits: { type: Number, default: 0, min: 0 },
        aiGenerationCredits: { type: Number, default: 0, min: 0 },
        // One-time AI trial; claimed atomically by the generation endpoint.
        freeAIGenerationUsed: { type: Boolean, default: false },
        subscriptionStartedAt: { type: Date, default: null },
        subscriptionExpiresAt: { type: Date, default: null }
    },
    {
        timestamps: true
    }
);

export default mongoose.model("User", userSchema);