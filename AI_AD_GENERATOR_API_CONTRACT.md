# AdStudio AI and allowance API contract

- `POST /api/ai-ads/generate` — authenticated multipart request; consumes exactly one `aiGenerationCredits` after atomically reserving a paid monthly generation allowance. One provider image is generated. The frontend creates the original choice and three editable layout variants locally from that one image.
- `GET /api/ai-ads/:id` — poll a user's own generation job; returns `remainingGenerations`.
- `GET /api/ai-ads/history` — user's recent generation jobs.
- `POST /api/user/consume` — authenticated download/share action; atomically consumes one `downloadCredits`.
- `GET /api/user/usage` — current plan and both counters.
- `POST /api/user/dev/activate-plan` — local-only test helper; requires `NODE_ENV` not production and `ENABLE_LOCAL_TEST_CREDITS=true`. Never enable this on production.

Generation and export allowances are independent. Saving/editing/previewing/switching options does not consume export credits. Failed generation jobs refund their reserved generation credit once. The monthly period starts when PayHere confirms payment and expires one calendar month later.
