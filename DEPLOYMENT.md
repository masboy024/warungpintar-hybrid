# DEPLOYMENT.md — WarungPintar

Status per 29 Nov 2026 ~00.30 WITA (builder run, VM only).

## What is DONE (verified on the VM)

| Step | Status | Evidence |
|---|---|---|
| App built (Vite + TS + Firebase JS SDK 12.19) | ✅ DONE | `npm run build` passes (`tsc -b && vite build`); `dist/` produced |
| Hybrid inference code (live path) | ✅ DONE | `src/ai.ts`: `getAI` + `GoogleAIBackend`, `getGenerativeModel` with `PREFER_ON_DEVICE` (summary) and `ONLY_IN_CLOUD` (weekly), `initializeDeviceModel()` on button click, route read from `response.inferenceSource`; verified present in `dist/assets/*.js` (`prefer_on_device`, `initializeDeviceModel`) |
| App Check (debug provider) | ✅ DONE (code) | `src/ai.ts` sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN` (pasted token or `true`) then `initializeAppCheck`; **not yet exercised against a real project** — needs the Firebase project below |
| Firestore mirror | ✅ DONE (code) | `src/store.ts` mirrors entries to collection `sales`; **not yet exercised** — needs the Firebase project below |
| Playtest in real Chrome (headless) | ✅ DONE | 20 demo rows → total Rp2.079.500; add-entry, free-text parse ("Ditambahkan 2 catatan"), summary + weekly answers correct; **0 console errors, 0 failed requests** (see BUILD.md) |
| Demo video (real app, mock mode) | ✅ DONE | `../demo/warungpintar-demo.mp4` — 60.5 s, 1280×800, H.264 + AAC, English narration; Xvfb screen recording of the live app; mock mode labelled in UI + narration |
| Repo-ready tree | ✅ DONE | README, LICENSE (MIT), this file; no secrets in tree (scan, see below) |

## What is PENDING — needs Masboy (Firebase project, ~10 min, free, no card)

1. **Create the Firebase project** — console.firebase.google.com (login
   `reisyanurhuda24@gmail.com`) → Add project → name e.g. `warungpintar-hybrid`
   → no Google Analytics → Create.
2. **Enable Gemini Developer API** — Build → AI Logic → Get started → choose
   **Gemini Developer API** (NOT Vertex/Agent Platform — that needs Blaze/billing).
3. **Register the Web app** — Project settings → Your apps → Web app (`</>`) →
   copy the config (`apiKey, authDomain, projectId, storageBucket,
   messagingSenderId, appId`).
4. **App Check debug token** — App Check → Apps → web app → Manage debug tokens
   → copy the token.
5. **Paste both into the app** — replace every `PASTE-MASBOY-HERE` in
   `project/src/firebase-config.ts` (6 config values + `APP_CHECK_DEBUG_TOKEN`),
   then rebuild (`npm run build`) and re-test. The MOCK MODE pill will flip to
   `LIVE · Firebase AI Logic` and the same buttons will call Firebase AI Logic.
6. **Re-record the video** after step 5 (the current video is mock mode and
   says so) — the builder's record scripts are in `tools/` (`record-xvfb.cjs`).
7. **Hosting (optional, recommended)** — Firebase Hosting (needs the project
   from step 1) or GitHub Pages from `dist/`; judges need a live URL.
8. **Repo + submit (coordinator + Masboy's session)** — push to
   `github.com/masboy024/warungpintar-hybrid` (public), upload the video
   (unlisted) to the Masboy24 YouTube channel, submit on Devpost before
   **1 Des 2026 06.00 WITA** (30 Nov 14.00 PT).

## Secret scan (29 Nov 2026 ~00.30 WITA)

```text
$ grep -rEi "service_account|private_key|BEGIN.*PRIVATE KEY" \
    project/src project/*.html project/*.md
→ no matches (the only "key" strings in the tree are the words "API key"
  in prose and the placeholder PASTE-MASBOY-HERE)
$ grep -rn "PASTE-MASBOY-HERE" project/src
→ 9 occurrences, all in src/firebase-config.ts (intended placeholder)
```

No service-account keys, no private keys, no real API keys anywhere in the
tree. `node_modules/` and `dist/` are build artifacts and are not to be
committed (add them to `.gitignore` on repo creation).

## Costs

Rp0. Spark plan (no billing), Gemini Developer API free tier, no wallet, no
purchases. The builder never logged into Google/Firebase from the VM.
