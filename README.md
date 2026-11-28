# WarungPintar — Offline-First AI Assistant for Indonesian Warungs

> Built for **#BuildHybridAI 2026** (Devpost × Google/Firebase · $30,000 cash prizes).
> An AI assistant for *warung* owners — Indonesia's small family shops — that
> works even when the internet doesn't.

A warung owner records daily sales and stock as plain text. WarungPintar then:

1. **Quick summary & restock alerts** — hybrid inference via **Firebase AI Logic**
   (`InferenceMode.PREFER_ON_DEVICE`): on-device **Gemini Nano** when available
   (free, private, works offline), seamless fallback to cloud Gemini otherwise.
2. **Weekly report & pricing advice** — cloud-only Gemini (`ONLY_IN_CLOUD`,
   `gemini-2.5-flash`) for deeper reasoning over 7 days of data.
3. **Data that survives** — entries are stored locally (offline-first) and
   mirrored to **Firestore** when Firebase is connected.

Every AI answer displays a badge showing the route that **actually served it**
(read from the SDK: `response.inferenceSource` — `on_device` or `in_cloud`),
so the hybrid story is visible, not claimed.

## How Firebase AI Logic is used

```ts
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai'

// Gemini Developer API backend — free tier, no billing (Spark plan)
const ai = getAI(firebaseApp, { backend: new GoogleAIBackend() })

// Feature 1 — hybrid: Gemini Nano on-device when possible, cloud fallback
const hybridModel = getGenerativeModel(ai, {
  mode: InferenceMode.PREFER_ON_DEVICE,
  inCloudParams: { model: 'gemini-2.5-flash' },
})
// Called from the user's button click (user activation required):
await hybridModel.initializeDeviceModel((p) => showProgress(p))
const result = await hybridModel.generateContent(prompt)
result.response.inferenceSource // 'on_device' | 'in_cloud' → shown in the UI

// Feature 2 — cloud-only for deeper weekly analysis
const cloudModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: { model: 'gemini-2.5-flash' },
})
```

**App Check** is initialized with the debug provider before any AI call
(`self.FIREBASE_APPCHECK_DEBUG_TOKEN` + `initializeAppCheck`), as required —
debug tokens are accepted for hackathon submissions. On-device inference needs
Chrome desktop 139+ with the Prompt API flag
(`chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`).

## Run it

```bash
npm install
npm run dev      # dev server
npm run build    # typecheck (tsc) + production build → dist/
npm run preview  # serve the production build
```

## Mock mode (no Firebase project yet)

The Firebase config ships as placeholders in `src/firebase-config.ts`
(`"PASTE-MASBOY-HERE"`). Until the real config is pasted, the app runs in
clearly-labelled **MOCK MODE**: the same three features work end-to-end, but
AI answers are computed locally from the same data by a deterministic analyzer
(`src/mock-ai.ts`) — nothing is invented, and every output says MOCK MODE.
No Firebase service is contacted.

**To go live (project owner only):** create a free Firebase project
(Spark plan, no card) → enable the **Gemini Developer API** in AI Logic →
register a Web app → paste the config into `src/firebase-config.ts` →
register an App Check debug token → paste it as `APP_CHECK_DEBUG_TOKEN`.
Full steps: see [DEPLOYMENT.md](DEPLOYMENT.md).

## Project structure

```
index.html                  # UI (Indonesian + English)
src/
  main.ts                   # UI wiring
  ai.ts                     # Firebase AI Logic hybrid layer (live path)
  mock-ai.ts                # deterministic local analyzer (mock path)
  store.ts                  # localStorage + Firestore mirror
  firebase-config.ts        # PLACEHOLDER config — paste real values here
  style.css
```

## Tech

Vite 6 + TypeScript + Firebase JS SDK 12.19 (`firebase/ai`, `firebase/app-check`,
`firebase/firestore`). No backend server, no cost: Spark free tier throughout.

## License

MIT — see [LICENSE](LICENSE).
