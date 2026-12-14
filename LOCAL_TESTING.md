# AdStudio — local setup and verification

## Folder structure

- `frontend/` — complete React/Vite application.
- `backend/` — Express/MongoDB API, PayHere integration and AI generation service.

Use Node.js 20 or newer. You need a MongoDB database for local testing (local MongoDB or a separate MongoDB Atlas test database).

## 1. Start the backend

1. Open a terminal in `backend`.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Edit `.env` and set at least:

```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/adstudio_local
JWT_SECRET=use_a_long_random_local_secret
FRONTEND_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173
PUBLIC_BACKEND_URL=http://localhost:5000
AI_IMAGE_STORAGE_DIR=./storage
AI_PROVIDER=mock
ENABLE_LOCAL_TEST_CREDITS=true
```

You do not need PayHere or OpenAI credentials for local workflow testing. Start it with:

```bash
npm run dev
```

Check `http://localhost:5000/`. It should return JSON showing the API is running and AI is available in mock mode.

## 2. Start the frontend

1. Open a second terminal in `frontend`.
2. Run `npm install`.
3. Copy `.env.example` to `.env` (or create `.env.local`) and ensure it contains:

```env
VITE_API_URL=http://localhost:5000/api
```

4. Start Vite:

```bash
npm run dev
```

Open the local URL Vite prints, normally `http://localhost:5173`.

## 3. Activate a test plan without PayHere

1. Sign up a new test account in the local frontend.
2. Open browser Developer Tools → Console.
3. Run this command to activate Starter locally:

```js
fetch("http://localhost:5000/api/user/dev/activate-plan", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${localStorage.getItem("token")}`
  },
  body: JSON.stringify({ plan: "starter" })
}).then(r => r.json()).then(console.log);
```

Use `grow` or `scale` instead of `starter` to test the other allowances. Refresh the dashboard after activation. This development-only route returns 404 in production and must never be enabled on Render.

## 4. Test checklist

- Pricing page shows only Starter ($10), Grow ($29.99), and Scale ($100).
- USD is visually prominent; approximate LKR appears smaller beneath it.
- Pricing gallery shows separate sample advertisements, not the old pricing collage.
- Dashboard displays current plan, AI generation balance, download/share balance and monthly expiry date. Demo analytics are compact and shown in one row on wide screens.
- Open AI Ad Generator. The first field is the prompt description, followed by business/product details, contact details, logo/reference uploads, then output settings.
- Generate once in mock mode. It should return the original artwork plus three locally composed variants.
- Switching among the four options must not consume more AI generation credits.
- Confirm AI generation balance decreases by exactly one.
- Edit a variation in AdStudio. Text, decorative WordArt-like text, icon-library objects, logo and offer/discount tag remain separate editable Canvas objects where applicable.
- Save/edit/preview must not consume download/share credits.
- Download once: download/share balance decreases by exactly one.
- Share once: download/share balance decreases by exactly one.
- Try generating when AI balance is zero: backend rejects it and shows the limit message.
- Try download/share when export balance is zero: backend rejects it and shows the limit message.
- Failed generation returns one AI generation credit.

For exact counters, inspect the dashboard or call `GET http://localhost:5000/api/user/usage` with the signed-in Bearer token.

## 5. Enable real OpenAI later

Only after you have purchased API access, change the backend `.env` (or Render backend environment variables) to:

```env
AI_PROVIDER=openai
OPENAI_API_KEY=YOUR_REAL_SECRET_KEY
OPENAI_IMAGE_MODEL=gpt-image-2.6-flare
OPENAI_IMAGE_QUALITY=medium
OPENAI_IMAGE_TIMEOUT_MS=180000
```

The key belongs only in the backend environment. Never add it to `frontend/.env`, `VITE_*` variables, React code, or Git. Keep `ENABLE_LOCAL_TEST_CREDITS` unset/false on Render.

## 6. Before deployment

- Deploy backend first, with production MongoDB, PayHere credentials, correct CORS origin, and persistent storage for generated images.
- On Render, mount a persistent disk (for example `/var/data`) and set `AI_IMAGE_STORAGE_DIR=/var/data/adstudio`.
- Set `PUBLIC_BACKEND_URL` to the public Render service origin (without `/api`).
- Set frontend `VITE_API_URL` to `https://YOUR-RENDER-SERVICE.onrender.com/api` before building Netlify.
- Set `AI_PROVIDER=openai` and the real OpenAI key only when ready.
- Never deploy with `ENABLE_LOCAL_TEST_CREDITS=true`.
- Verify PayHere webhook URLs and merchant settings in the Render environment. Local dev activation does not test PayHere itself.

The local mock validates the app workflow and allowance enforcement; it does not prove the real OpenAI request, live PayHere payment, or Render persistent disk configuration. Those require real credentials and a deployment test.
