import fs from "fs/promises";
import { createHash } from "node:crypto";
import OpenAI from "openai";
import { toFile } from "openai/uploads";

let openaiClient;

function makeMockSvg(form) {
  const esc = (v) => String(v || "AdStudio demo artwork").replace(/[&<>\"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const title = esc(form.businessName || "Your Business");
  const brief = esc((form.description || "Mock AI artwork for local testing").slice(0, 110));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#101c3a"/><stop offset=".55" stop-color="#673ab7"/><stop offset="1" stop-color="#f97316"/></linearGradient><radialGradient id="r"><stop stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="1024" height="1024" fill="url(#g)"/><circle cx="720" cy="390" r="360" fill="url(#r)"/><circle cx="760" cy="420" r="205" fill="#f8fafc" fill-opacity=".12" stroke="#fff" stroke-opacity=".38" stroke-width="4"/><path d="M560 530 Q720 220 900 530 Q740 740 560 530" fill="#fbbf24" fill-opacity=".7"/><text x="72" y="760" fill="#fff" font-size="34" font-family="Arial">LOCAL MOCK AI PREVIEW</text><text x="72" y="830" fill="#fff" font-size="58" font-weight="700" font-family="Arial">${title}</text><text x="72" y="885" fill="#fff" font-size="22" font-family="Arial">${brief}</text></svg>`;
  return Buffer.from(svg, "utf8");
}

function getClient() {
    if (!process.env.OPENAI_API_KEY) {
        throw new Error("AI generation is not configured. Please contact AdStudio support.");
    }
    if (!openaiClient) {
        openaiClient = new OpenAI({
            apiKey: process.env.OPENAI_API_KEY,
            timeout: Number(process.env.OPENAI_IMAGE_TIMEOUT_MS || 180000),
            maxRetries: 1
        });
    }
    return openaiClient;
}

const SIZE_MAP = {
    square: "1024x1024",
    instagramPost: "1024x1024",
    portrait: "1024x1536",
    instagramStory: "1024x1536",
    bookmark: "1024x1536",
    landscape: "1536x1024",
    visitingCard: "1536x1024",
    businessCard: "1536x1024",
    facebookCover: "1536x1024"
};

const clean = (value, max = 500) =>
    typeof value === "string" ? value.trim().slice(0, max) : "";

function buildPrompt(form, inputFiles = []) {
    const business = clean(form.businessName, 80);
    const tagline = clean(form.tagline, 120);
    const description = clean(form.description, 1000);
    const offer = clean(form.offer || form.discount, 160);
    const style = clean(form.style, 40) || "Modern";
    const businessType = clean(form.businessType, 80);
    const creativeDirection = clean(form.prompt, 1800);
    const contacts = [
        clean(form.phone, 40) && `Phone: ${clean(form.phone, 40)}`,
        clean(form.email, 120) && `Email: ${clean(form.email, 120)}`,
        clean(form.website, 120) && `Website: ${clean(form.website, 120)}`,
        clean(form.address, 180) && `Address: ${clean(form.address, 180)}`
    ].filter(Boolean);
    const hasLogo = inputFiles.some(item => String(item.originalName || "").startsWith("logo-"));
    const hasBusinessImages = inputFiles.some(item => !String(item.originalName || "").startsWith("logo-"));
    const exactCopy = [
        business && `BUSINESS NAME — render this exact name as the brand identity and never replace it with the description: ${business}`,
        tagline && `TAGLINE — use exactly: ${tagline}`,
        description && `BUSINESS DESCRIPTION — use this only as supporting descriptive content; it is NOT the business name: ${description}`,
        offer && `DISCOUNT / SPECIAL OFFER — prominently include this exact promotion in the advertisement, preserving its wording and numbers exactly: ${offer}`,
        contacts.length && `CONTACT INFORMATION — reproduce exactly, do not alter digits or punctuation:\n${contacts.join("\n")}`
    ].filter(Boolean).join("\n");

    return [
        "DESIGN A FINISHED, READY-TO-PUBLISH COMMERCIAL ADVERTISEMENT — NOT A STOCK PHOTO, NOT A BACKGROUND IMAGE, AND NOT A PRODUCT PHOTO.",
        `Business category: ${businessType || "General business"}.`,
        `Visual style: ${style}.`,
        creativeDirection ? `USER-SELECTED CREATIVE DIRECTION — follow these instructions while preserving all exact business/contact details below:\n${creativeDirection}` : "",
        exactCopy ? `BRAND DETAILS AND EXACT AD COPY:\n${exactCopy}` : "",
        `Uploaded assets: ${hasLogo ? "A real brand logo is attached. Use that exact logo artwork as the brand mark; do not redraw, replace, or invent a logo." : "No logo uploaded."} ${hasBusinessImages ? "Business/product reference image(s) are attached. Use them as authentic visual assets and preserve their recognizable appearance." : "No business/product reference photo uploaded."}`,
        "The output must look like a professionally art-directed advertisement with a clear hierarchy: exact business name, tagline, visual representation of the business, concise supporting copy based on the description, and a neat contact-information area when details are supplied.",
        "Never treat the business description as the business name. Never invent missing business details, claims, prices, discounts, awards, or contact information. If a discount / special offer is supplied above, it MUST be visibly included as a clear promotional badge, ribbon, or offer callout; do not omit it. If no offer is supplied, do not invent one.",
        "Create a distinctive modern commercial layout with elegant typography, deliberate spacing, strong contrast, balanced negative space, refined color harmony, polished graphic accents, and a premium advertising finish. Do not make a plain centered photograph with text merely placed at the bottom. The composition must unmistakably read as an advertisement at first glance.",
        `FORMAT AND CANVAS: ${form.size === "bookmark" ? "very tall, narrow vertical bookmark, 1:3 proportion" : form.size === "portrait" ? "portrait advertisement, approximately 4:5 proportion" : form.size === "instagramStory" ? "full-height vertical story, 9:16 proportion" : form.size === "landscape" ? "horizontal landscape advertisement, 3:2 proportion" : form.size === "visitingCard" || form.size === "businessCard" ? "horizontal business / visiting card, approximately 1.75:1 proportion" : form.size === "facebookCover" ? "extra-wide panoramic social cover, approximately 2.6:1 proportion" : "square advertisement, 1:1 proportion"}. Respect this orientation and keep every important element within safe margins.`,
        "Do not add watermarks, fake social handles, decorative pseudo-text, random letters, fake phone numbers, fake URLs, or unrelated logos. Preserve spelling, capitalization, phone digits, email punctuation, and website characters exactly. Use the uploaded logo faithfully if present. Deliver one complete, finished advertising creative, not an isolated hero image."
    ].filter(Boolean).join("\n\n");
}

export async function generateOneAdArtwork({ form, inputFiles, userId }) {
    const aiProvider = (process.env.AI_PROVIDER || "openai").toLowerCase();
    if (process.env.NODE_ENV === "production" && aiProvider === "mock") {
        throw new Error("Demo image generation is disabled in production. Set AI_PROVIDER=openai and configure OPENAI_API_KEY.");
    }
    if (aiProvider === "mock") {
        // Local mock mode does not call an image AI model. If the user uploads a
        // product reference, use that real image as the preview artwork so the
        // complete editor/import flow can still be tested with a photographic background.
        const productReference = inputFiles?.find(item => !String(item.originalName || "").startsWith("logo-"));
        if (productReference?.path) {
            const reference = productReference;
            const buffer = await fs.readFile(reference.path);
            const mimeType = reference.mimetype || "image/png";
            const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
            return { buffer, mimeType, extension, model: "adstudio-mock-reference-image", usage: null, generatedCopy: { headline: clean(form.businessName, 80), tagline: clean(form.tagline, 120), description: clean(form.description, 240), offer: clean(form.offer, 160) } };
        }
        return { buffer: makeMockSvg(form), mimeType: "image/svg+xml", extension: "svg", model: "adstudio-mock-provider", usage: null, generatedCopy: { headline: clean(form.businessName, 80), tagline: clean(form.tagline, 120), description: clean(form.description, 240), offer: clean(form.offer, 160) } };
    }
    const client = getClient();
    const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-flare";
    const quality = process.env.OPENAI_IMAGE_QUALITY || "medium";
    const size = SIZE_MAP[form.size] || SIZE_MAP.square;
    const prompt = buildPrompt(form, inputFiles);
    const safetyIdentifier = userId
        ? createHash("sha256").update(String(userId)).digest("hex")
        : undefined;

    let result;
    if (inputFiles?.length) {
        const uploads = [];
        for (const item of inputFiles.slice(0, 4)) {
            const buffer = await fs.readFile(item.path);
            uploads.push(await toFile(buffer, item.originalName || "product-reference.png", {
                type: item.mimetype || "image/png"
            }));
        }

        result = await client.images.edit({
            model,
            image: uploads.length === 1 ? uploads[0] : uploads,
            prompt,
            size,
            quality,
            output_format: "png",
            ...(safetyIdentifier ? { safety_identifier: safetyIdentifier } : {})
        });
    } else {
        result = await client.images.generate({
            model,
            prompt,
            n: 1,
            size,
            quality,
            output_format: "png",
            ...(safetyIdentifier ? { safety_identifier: safetyIdentifier } : {})
        });
    }

    const base64 = result?.data?.[0]?.b64_json;
    if (!base64) {
        throw new Error("OpenAI returned no image data. Please try again.");
    }

    return {
        buffer: Buffer.from(base64, "base64"),
        mimeType: "image/png",
        extension: "png",
        model,
        usage: result.usage || null,
        generatedCopy: {
            headline: clean(form.businessName, 80) || "",
            tagline: clean(form.tagline, 120),
            description: clean(form.description, 240),
            offer: clean(form.offer, 160)
        }
    };
}
