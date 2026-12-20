import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import mongoose from "mongoose";

import User from "../models/User.js";
import AIAdGeneration from "../models/AIAdGeneration.js";
import { AI_GENERATED_DIR, AI_INPUT_DIR, publicAIImageUrl } from "../config/aiStorage.js";
import { generateOneAdArtwork } from "../services/openaiImage.service.js";

const MAX_PER_HOUR = Math.max(1, Number(process.env.AI_AD_MAX_PER_HOUR || 200));
const MAX_ACTIVE_PER_USER = Math.max(1, Number(process.env.AI_AD_MAX_ACTIVE_PER_USER || 1));
const MAX_CONCURRENT_JOBS = Math.max(1, Number(process.env.AI_AD_MAX_CONCURRENT_JOBS || 2));

let activeJobs = 0;
let queuePumpRunning = false;

const allowedSizes = new Set(["square", "portrait", "landscape", "instagramStory", "visitingCard", "businessCard", "bookmark", "instagramPost", "facebookCover"]);
const allowedStyles = new Set(["Modern", "Luxury", "Minimal", "Professional", "Creative", "Bold"]);

function trimField(value, max = 500) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function hasValidImageSignature(file) {
    const b = file?.buffer;
    if (!b || b.length < 12) return false;
    if (file.mimetype === "image/png") {
        return b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    }
    if (file.mimetype === "image/jpeg") {
        return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    }
    if (file.mimetype === "image/webp") {
        return b.toString("ascii", 0, 4) === "RIFF" &&
            b.toString("ascii", 8, 12) === "WEBP";
    }
    return false;
}

function normalizeForm(body) {
    const form = {
        prompt: trimField(body.prompt, 1800),
        businessType: trimField(body.businessType, 80),
        language: trimField(body.language, 12),
        businessName: trimField(body.businessName, 80),
        productName: trimField(body.productName, 100),
        tagline: trimField(body.tagline, 120),
        description: trimField(body.description, 1000),
        offer: trimField(body.offer, 160),
        phone: trimField(body.phone, 40),
        email: trimField(body.email, 120),
        address: trimField(body.address, 180),
        website: trimField(body.website, 120),
        adType: trimField(body.adType, 80) || "Product promotion",
        size: trimField(body.size, 30) || "square",
        style: trimField(body.style, 40) || "Modern",
        extraInstructions: trimField(body.extraInstructions, 300)
    };

    if (!form.prompt && !form.businessName && !form.productName && !form.description) {
        const error = new Error("Please enter a business name, product name or advertisement description.");
        error.status = 400;
        throw error;
    }
    if (!allowedSizes.has(form.size)) {
        const error = new Error("Invalid advertisement size.");
        error.status = 400;
        throw error;
    }
    if (!allowedStyles.has(form.style)) {
        const error = new Error("Invalid visual style.");
        error.status = 400;
        throw error;
    }
    return form;
}

function estimateImageCostUsd(usage) {
    if (!usage || typeof usage !== "object") return null;

    const input = Number(usage.input_tokens || 0);
    const output = Number(usage.output_tokens || 0);
    const details = usage.input_tokens_details || {};
    const imageInput = Number(details.image_tokens || 0);
    const textInput = Number(details.text_tokens || Math.max(0, input - imageInput));

    // GPT Image 2.6 standard rates: image input $8/M, image output $30/M,
    // text input $5/M. This is an estimate based on provider-reported usage.
    const estimate = (imageInput * 8 + output * 30 + textInput * 5) / 1_000_000;
    return Number.isFinite(estimate) ? Number(estimate.toFixed(6)) : null;
}

function buildStatusPayload(job, req, remainingGenerations) {
    const base = {
        success: job.status === "completed",
        generationId: job._id.toString(),
        jobId: job._id.toString(),
        status: job.status,
        remainingGenerations
    };

    if (job.status === "completed") {
        return {
            ...base,
            artworkUrl: publicAIImageUrl(req, job.artworkFilename),
            generatedCopy: job.generatedCopy || {},
            model: job.model,
            usage: job.usage || null
        };
    }
    if (job.status === "failed") {
        return { ...base, message: job.errorMessage || "Advertisement generation failed." };
    }
    return base;
}

async function refundCreditOnce(jobId) {
    const job = await AIAdGeneration.findOneAndUpdate(
        {
            _id: jobId,
            creditCharged: true,
            creditRefunded: false
        },
        { $set: { creditRefunded: true } },
        { new: true }
    );

    if (job) {
        if (job.creditType === "freeTrial") {
            await User.findByIdAndUpdate(job.user, { $set: { freeAIGenerationUsed: false } });
        } else {
            await User.findByIdAndUpdate(job.user, { $inc: { aiGenerationCredits: 1 } });
        }
    }
}

async function removeInputFiles(job) {
    for (const file of job.inputFiles || []) {
        if (file.path) {
            await fs.unlink(file.path).catch(() => {});
        }
    }
}

async function runGeneration(jobId) {
    let job;
    try {
        job = await AIAdGeneration.findOneAndUpdate(
            { _id: jobId, status: "queued" },
            { $set: { status: "processing" } },
            { new: true }
        );
        if (!job) return;

        const generated = await generateOneAdArtwork({
            form: job.form,
            inputFiles: job.inputFiles || [],
            userId: job.user
        });

        const extension = generated.extension || "png";
        const filename = `${job.user}-${job._id}-${crypto.randomBytes(6).toString("hex")}.${extension}`;
        const outputPath = path.join(AI_GENERATED_DIR, filename);
        await fs.writeFile(outputPath, generated.buffer, { flag: "wx" });

        await AIAdGeneration.findByIdAndUpdate(job._id, {
            $set: {
                status: "completed",
                artworkFilename: filename,
                generatedCopy: generated.generatedCopy,
                model: generated.model,
                usage: generated.usage,
                estimatedCostUsd: estimateImageCostUsd(generated.usage),
                completedAt: new Date(),
                errorMessage: ""
            }
        });
    } catch (error) {
        console.error("AI AD GENERATION ERROR:", error?.message || error);
        if (job) {
            await AIAdGeneration.findByIdAndUpdate(job._id, {
                $set: {
                    status: "failed",
                    errorMessage: error?.message?.slice(0, 500) || "Unable to generate your advertisement. Please try again."
                }
            }).catch(() => {});
            await refundCreditOnce(job._id).catch((refundError) => {
                console.error("AI AD CREDIT REFUND ERROR:", refundError?.message || refundError);
            });
            await removeInputFiles(job);
        }
    } finally {
        if (job) {
            const latest = await AIAdGeneration.findById(job._id).catch(() => null);
            if (latest) await removeInputFiles(latest);
        }
        activeJobs = Math.max(0, activeJobs - 1);
        queuePumpRunning = false;
        pumpQueue();
    }
}

async function pumpQueue() {
    if (queuePumpRunning) return;
    queuePumpRunning = true;

    try {
        while (activeJobs < MAX_CONCURRENT_JOBS) {
            const next = await AIAdGeneration.findOne({ status: "queued", readyToProcess: true })
                .sort({ createdAt: 1 });

            if (!next) break;

            activeJobs += 1;
            setImmediate(() => runGeneration(next._id));
        }
    } catch (error) {
        console.error("AI AD QUEUE ERROR:", error?.message || error);
    } finally {
        queuePumpRunning = false;
    }
}

export async function resumePendingAIGenerations() {
    // A job marked processing when the process restarted may have an unknown provider outcome.
    // Fail and refund it rather than silently charging the customer again.
    const incompleteQueued = await AIAdGeneration.find({
        status: "queued",
        readyToProcess: false
    });
    for (const job of incompleteQueued) {
        await AIAdGeneration.findByIdAndUpdate(job._id, {
            $set: {
                status: "failed",
                errorMessage: "The generation request was interrupted before processing. Your ad allowance has been returned."
            }
        });
        await refundCreditOnce(job._id);
        await removeInputFiles(job);
    }

    const interrupted = await AIAdGeneration.find({ status: "processing" });
    for (const job of interrupted) {
        await AIAdGeneration.findByIdAndUpdate(job._id, {
            $set: {
                status: "failed",
                errorMessage: "The generation was interrupted by a server restart. Your ad allowance has been returned."
            }
        });
        await refundCreditOnce(job._id);
        await removeInputFiles(job);
    }
    pumpQueue();
}

export async function createAIGeneration(req, res) {
    try {
        const aiProvider = (process.env.AI_PROVIDER || "openai").toLowerCase();
        if (process.env.NODE_ENV === "production" && aiProvider === "mock") {
            return res.status(503).json({
                message: "Demo image generation is disabled in production. Set AI_PROVIDER=openai and configure OPENAI_API_KEY to create real advertisements."
            });
        }
        if (aiProvider !== "mock" && !process.env.OPENAI_API_KEY) {
            return res.status(503).json({
                message: "AI advertisement generation is not configured yet."
            });
        }

        const userId = req.user.userId;
        const idempotencyKey = trimField(req.get("Idempotency-Key"), 100);

        if (!idempotencyKey || !/^[A-Za-z0-9._:-]{8,100}$/.test(idempotencyKey)) {
            return res.status(400).json({
                message: "A valid Idempotency-Key header is required. Please refresh and try again."
            });
        }

        const existing = await AIAdGeneration.findOne({ user: userId, idempotencyKey });
        if (existing) {
            const user = await User.findById(userId).select("aiGenerationCredits plan");
            const remainingGenerations = user?.aiGenerationCredits ?? 0;
            if (existing.status === "failed") {
                return res.status(409).json(buildStatusPayload(existing, req, remainingGenerations));
            }
            return res.status(existing.status === "completed" ? 200 : 202)
                .json(buildStatusPayload(existing, req, remainingGenerations));
        }

        let user = await User.findById(userId).select("hasPaid plan aiGenerationCredits subscriptionExpiresAt freeAIGenerationUsed");
        if (!user) return res.status(404).json({ message: "User not found." });
        const paidPlanActive = Boolean(user.hasPaid && user.subscriptionExpiresAt && user.subscriptionExpiresAt > new Date());
        // Existing accounts that already generated ads before this trial feature launched
        // must not receive a fresh trial simply because the new flag was not present yet.
        const priorSuccessfulOrActiveGenerations = await AIAdGeneration.countDocuments({
            user: userId,
            status: { $in: ["completed", "processing", "queued"] }
        });
        const freeTrialAvailable = !user.hasPaid && !user.freeAIGenerationUsed && priorSuccessfulOrActiveGenerations === 0;
        if (!paidPlanActive && !freeTrialAvailable) {
            return res.status(403).json({
                code: "PAYMENT_REQUIRED",
                freeTrialUsed: true,
                message: "Your free AI generation has already been used. Choose a paid plan to generate more advertisements."
            });
        }

        const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
        const recentCount = await AIAdGeneration.countDocuments({
            user: userId,
            createdAt: { $gte: oneHourAgo }
        });
        if (recentCount >= MAX_PER_HOUR) {
            return res.status(429).json({
                code: "AI_RATE_LIMIT",
                message: "You've reached the AI generation limit for this hour. Please try again later."
            });
        }

        const activeCount = await AIAdGeneration.countDocuments({
            user: userId,
            status: { $in: ["queued", "processing"] }
        });
        if (activeCount >= MAX_ACTIVE_PER_USER) {
            return res.status(429).json({
                code: "AI_JOBS_ACTIVE",
                message: "Please wait for your current advertisement generation to finish."
            });
        }

        const form = normalizeForm(req.body);
        const uploadedFiles = [
            ...(req.files?.logo || []),
            ...(req.files?.productImages || [])
        ];
        if (uploadedFiles.some((file) => !hasValidImageSignature(file))) {
            return res.status(400).json({
                message: "One of the uploaded files is not a valid JPG, PNG or WebP image."
            });
        }

        const job = await AIAdGeneration.create({
            user: userId,
            idempotencyKey,
            status: "queued",
            form
        });

        let updatedUser = user;
        let creditCharged = false;
        let creditType = null;

        if (paidPlanActive) {
            updatedUser = await User.findOneAndUpdate(
                { _id: userId, hasPaid: true, subscriptionExpiresAt: { $gt: new Date() }, aiGenerationCredits: { $gt: 0 } },
                { $inc: { aiGenerationCredits: -1 } }, { new: true }
            );
            if (!updatedUser) {
                await AIAdGeneration.findByIdAndUpdate(job._id, { $set: { status: "failed", errorMessage: "Your monthly AI generation limit is finished or your subscription has expired. Please renew or upgrade your plan." } });
                return res.status(403).json({ code: "CREDITS_EMPTY", message: "Your monthly AI generation limit is finished or your subscription has expired. Please renew or upgrade your plan." });
            }
            creditCharged = true;
            creditType = "paid";
        } else {
            // Atomic claim prevents two parallel requests from using the same free trial.
            updatedUser = await User.findOneAndUpdate(
                { _id: userId, hasPaid: { $ne: true }, freeAIGenerationUsed: { $ne: true } },
                { $set: { freeAIGenerationUsed: true } }, { new: true }
            );
            if (!updatedUser) {
                await AIAdGeneration.findByIdAndUpdate(job._id, { $set: { status: "failed", errorMessage: "Your free AI generation has already been used. Please purchase a plan to continue." } });
                return res.status(403).json({ code: "PAYMENT_REQUIRED", freeTrialUsed: true, message: "Your free AI generation has already been used. Please purchase a plan to continue." });
            }
            creditCharged = true;
            creditType = "freeTrial";
        }
        await AIAdGeneration.findByIdAndUpdate(job._id, { $set: { creditCharged, creditType } });

        const logoFiles = req.files?.logo || [];
        const productFiles = req.files?.productImages || [];
        const referenceFiles = [
            ...logoFiles.map(file => ({ ...file, referenceRole: "logo" })),
            ...productFiles.map(file => ({ ...file, referenceRole: "product" }))
        ];
        const savedInputs = [];

        try {
            for (const file of referenceFiles) {
                const filename = `${job._id}-${file.referenceRole}-${crypto.randomBytes(8).toString("hex")}-${path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_")}`;
                const filePath = path.join(AI_INPUT_DIR, filename);
                await fs.writeFile(filePath, file.buffer, { flag: "wx" });
                savedInputs.push({
                    path: filePath,
                    mimetype: file.mimetype,
                    originalName: `${file.referenceRole}-${filename}`
                });
            }

            await AIAdGeneration.findByIdAndUpdate(job._id, {
                $set: {
                    inputFiles: savedInputs,
                    creditCharged,
                    readyToProcess: true
                }
            });
        } catch (storageError) {
            await AIAdGeneration.findByIdAndUpdate(job._id, {
                $set: { status: "failed", errorMessage: "Unable to store your uploaded reference image. Please try again." }
            });
            if (creditCharged) {
                if (creditType === "freeTrial") await User.findByIdAndUpdate(userId, { $set: { freeAIGenerationUsed: false } });
                else await User.findByIdAndUpdate(userId, { $inc: { aiGenerationCredits: 1 } });
                await AIAdGeneration.findByIdAndUpdate(job._id, { $set: { creditRefunded: true } });
            }
            for (const item of savedInputs) await fs.unlink(item.path).catch(() => {});
            return res.status(500).json({ message: "Unable to store your uploaded reference image." });
        }

        const remainingGenerations = updatedUser?.aiGenerationCredits ?? 0;
        res.status(202).json({
            success: true,
            generationId: job._id.toString(),
            jobId: job._id.toString(),
            status: "queued",
            remainingGenerations,
            freeTrialUsed: Boolean(updatedUser?.freeAIGenerationUsed),
            freeTrial: creditType === "freeTrial"
        });

        pumpQueue();
    } catch (error) {
        if (error?.code === 11000) {
            const existing = await AIAdGeneration.findOne({
                user: req.user.userId,
                idempotencyKey: trimField(req.get("Idempotency-Key"), 100)
            });
            if (existing) {
                const user = await User.findById(req.user.userId).select("aiGenerationCredits plan");
                return res.status(202).json(buildStatusPayload(
                    existing,
                    req,
                    (user?.aiGenerationCredits ?? 0)
                ));
            }
        }
        console.error("CREATE AI AD ERROR:", error?.message || error);
        return res.status(error.status || 500).json({
            message: error.status ? error.message : "Unable to start AI advertisement generation."
        });
    }
}

export async function getAIGeneration(req, res) {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: "Invalid generation ID." });
        }
        const job = await AIAdGeneration.findOne({
            _id: req.params.id,
            user: req.user.userId
        });
        if (!job) return res.status(404).json({ message: "Generation not found." });

        const user = await User.findById(req.user.userId).select("aiGenerationCredits plan");
        const remainingGenerations = (user?.aiGenerationCredits ?? 0);
        const payload = buildStatusPayload(job, req, remainingGenerations);

        if (job.status === "failed") {
            return res.status(200).json(payload);
        }
        return res.status(200).json(payload);
    } catch (error) {
        console.error("GET AI AD STATUS ERROR:", error?.message || error);
        return res.status(500).json({ message: "Unable to retrieve generation status." });
    }
}

export async function getAIGenerationHistory(req, res) {
    try {
        const jobs = await AIAdGeneration.find({ user: req.user.userId })
            .sort({ createdAt: -1 })
            .limit(30)
            .select("status form artworkFilename generatedCopy model usage estimatedCostUsd createdAt completedAt errorMessage");

        const user = await User.findById(req.user.userId).select("aiGenerationCredits plan");
        return res.json({
            success: true,
            remainingGenerations: (user?.aiGenerationCredits ?? 0),
            generations: jobs.map((job) => ({
                id: job._id.toString(),
                status: job.status,
                form: job.form,
                artworkUrl: job.artworkFilename ? publicAIImageUrl(req, job.artworkFilename) : null,
                generatedCopy: job.generatedCopy,
                model: job.model,
                usage: job.usage,
                estimatedCostUsd: job.estimatedCostUsd,
                createdAt: job.createdAt,
                completedAt: job.completedAt,
                errorMessage: job.errorMessage
            }))
        });
    } catch (error) {
        console.error("AI AD HISTORY ERROR:", error?.message || error);
        return res.status(500).json({ message: "Unable to load AI generation history." });
    }
}
