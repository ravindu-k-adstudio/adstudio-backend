import mongoose from "mongoose";

const aiAdGenerationSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true
        },
        idempotencyKey: {
            type: String,
            required: true,
            trim: true
        },
        status: {
            type: String,
            enum: ["queued", "processing", "completed", "failed"],
            default: "queued",
            index: true
        },
        form: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },
        inputFiles: {
            type: [{
                path: String,
                mimetype: String,
                originalName: String
            }],
            default: []
        },
        artworkFilename: {
            type: String,
            default: null
        },
        artworkUrl: {
            type: String,
            default: null
        },
        generatedCopy: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },
        model: {
            type: String,
            default: ""
        },
        usage: {
            type: mongoose.Schema.Types.Mixed,
            default: null
        },
        estimatedCostUsd: {
            type: Number,
            default: null,
            min: 0
        },
        readyToProcess: {
            type: Boolean,
            default: false
        },
        creditCharged: {
            type: Boolean,
            default: false
        },
        creditType: { type: String, enum: ["paid", "freeTrial", null], default: null },
        creditRefunded: {
            type: Boolean,
            default: false
        },
        firstExportUsed: {
            type: Boolean,
            default: false
        },
        errorMessage: {
            type: String,
            default: ""
        },
        completedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

aiAdGenerationSchema.index(
    { user: 1, idempotencyKey: 1 },
    { unique: true }
);

export default mongoose.model("AIAdGeneration", aiAdGenerationSchema);
