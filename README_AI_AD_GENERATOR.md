# AdStudio backend — new monthly plans and AI generation

## Plans

| Plan | Price | AI generation rounds/month | Download/share actions/month |
|---|---:|---:|---:|
| Starter | $10 | 20 | 20 |
| Grow | $29.99 | 50 | 50 |
| Scale | $100 | 200 | 200 |

The two counters are independent. A successful AI generation round decrements `aiGenerationCredits` by one. A successful download/share authorization decrements `downloadCredits` by one. Previewing, editing, switching among the six results, and saving a design do not consume either counter. One generated image is produced by the AI provider; AdStudio creates the six complete editable ad compositions (original, subtle, color, modern, premium and creative) from the same image using local Canvas layers (tint/overlay panels, editable text, contact information and editable discount tags). No extra image API calls are required for those three variations.

A verified PayHere success grants the selected plan's two allowances and starts a one-calendar-month paid period. Both generation and export endpoints enforce the paid period and their respective counters server-side. A failed generation refunds exactly one generation credit.

## Local setup

1. Install Node.js 20+ and have MongoDB running locally (or use your own MongoDB Atlas test database).
2. Copy `.env.example` to `.env` and set `MONGO_URI`, `JWT_SECRET`, `FRONTEND_URL`, and `CORS_ORIGINS`.
3. Keep `AI_PROVIDER=mock` and `ENABLE_LOCAL_TEST_CREDITS=true` for local testing. The mock provider creates a local SVG sample and does not call OpenAI.
4. Run `npm install`, then `npm run dev`.
5. Create an account in the frontend. For local testing only, call `POST /api/user/dev/activate-plan` with `{"plan":"starter"}` and your bearer token. This grants 20 generation and 20 export credits for 30 days. The route returns 404 in production and must never be enabled on Render.
6. Generate an AI ad. The mock service returns a sample image. Confirm the generation counter decreases by one. Switch among six complete ad options; no more generation credits should be used. Download/share; the export counter decreases by one.

## Add real OpenAI credentials later

In the backend `.env` (local) or Render environment variables, set:

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your_real_api_key_here
OPENAI_IMAGE_MODEL=gpt-image-2.6-flare
OPENAI_IMAGE_QUALITY=medium
OPENAI_IMAGE_TIMEOUT_MS=180000
```

Never put `OPENAI_API_KEY` in frontend variables or source code. Keep `ENABLE_LOCAL_TEST_CREDITS` unset/false in production. The backend stores generated files under `AI_IMAGE_STORAGE_DIR`; on Render mount a persistent disk and set this to its mount path, e.g. `/var/data/adstudio`.

## Production environment essentials

- `NODE_ENV=production`
- `MONGO_URI=...`
- `JWT_SECRET=...`
- `FRONTEND_URL=https://adstudioo.com` (also used by the existing payment flow)
- `CORS_ORIGINS=https://adstudioo.com`
- `PUBLIC_BACKEND_URL=https://your-render-service.onrender.com`
- `AI_IMAGE_STORAGE_DIR=/var/data/adstudio` (with a Render persistent disk mounted at `/var/data`)
- `AI_PROVIDER=openai` and the OpenAI variables above
- Existing PayHere merchant environment values from your own secure configuration
- Do not set `ENABLE_LOCAL_TEST_CREDITS=true`

## Important

The backend uses a 30-day allowance period tied to each successful PayHere payment. It does not silently auto-charge the customer. The customer must complete a renewal payment to receive the next month's credits unless you separately configure recurring billing with PayHere. The dashboard reads the counters from `/api/auth/me`.
