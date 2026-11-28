/**
 * WarungPintar AI layer — Firebase AI Logic hybrid inference.
 *
 * LIVE path (only when a real Firebase config is pasted in
 * firebase-config.ts):
 *   - Quick summary + restock alerts → hybrid model with
 *     `InferenceMode.PREFER_ON_DEVICE`: Gemini Nano on-device when available
 *     (Chrome desktop 139+), otherwise seamless fallback to cloud Gemini.
 *     `model.initializeDeviceModel()` is called on the user's button click
 *     (user activation required) before the first request.
 *   - Weekly report + price suggestions → cloud-only model
 *     (`InferenceMode.ONLY_IN_CLOUD`, gemini-2.5-flash) for deeper reasoning.
 *   - The route that actually served each request is read from the SDK:
 *     `result.response.inferenceSource` ("on_device" | "in_cloud") and shown
 *     in the UI badge for that answer.
 *   - App Check (debug provider) is initialized before any AI call, per the
 *     official Firebase AI Logic get-started guide.
 *
 * MOCK path (placeholder config): a deterministic local analyzer computes the
 * same answers from the same data, and every output is labelled MOCK MODE.
 * No Firebase service is contacted and no network AI call is made.
 */
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { CustomProvider, initializeAppCheck } from 'firebase/app-check'
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  InferenceSource,
  type GenerativeModel,
} from 'firebase/ai'
import {
  APP_CHECK_DEBUG_TOKEN,
  firebaseConfig,
  hasDebugToken,
  isFirebaseConfigured,
} from './firebase-config'
import type { SaleEntry } from './store'
import { analyzeLocally } from './mock-ai'

export type AiRoute = 'on-device' | 'cloud' | 'mock'

export interface AiAnswer {
  text: string
  route: AiRoute
  /** Human-readable route label, e.g. "On-Device · Gemini Nano". */
  routeLabel: string
  /** Milliseconds the request took (live only). */
  latencyMs?: number
  /** Extra note, e.g. why a fallback happened. */
  note?: string
}

const CLOUD_MODEL = 'gemini-2.5-flash'

let app: FirebaseApp | null = null
let hybridModel: GenerativeModel | null = null
let cloudModel: GenerativeModel | null = null
let deviceModelReady = false

/** True when the app is running against real Firebase (not mock mode). */
export const isLive = isFirebaseConfigured()

/**
 * Initialize Firebase + App Check (debug provider) + AI Logic.
 * Called lazily on the first AI request. Safe to call repeatedly.
 * Throws if the config is still a placeholder — callers must check isLive.
 */
function initFirebase(): FirebaseApp {
  if (app) return app
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase config is still a placeholder (mock mode).')
  }
  app = initializeApp(firebaseConfig)

  // App Check debug provider (accepted for hackathon submissions).
  // When FIREBASE_APPCHECK_DEBUG_TOKEN is set, the SDK exchanges the debug
  // token and never calls the provider below; the CustomProvider only exists
  // to satisfy the required `provider` option and to fail loudly if App
  // Check is ever used in production without a real attestation provider.
  const g = globalThis as Record<string, unknown>
  g.FIREBASE_APPCHECK_DEBUG_TOKEN = hasDebugToken() ? APP_CHECK_DEBUG_TOKEN : true
  initializeAppCheck(app, {
    provider: new CustomProvider({
      getToken: () =>
        Promise.reject(
          new Error(
            'App Check: no real attestation provider configured. ' +
              'Register a reCAPTCHA Enterprise site key for production, or use a debug token.',
          ),
        ),
    }),
    isTokenAutoRefreshEnabled: true,
  })
  return app
}

function getHybrid(): GenerativeModel {
  if (hybridModel) return hybridModel
  const ai = getAI(initFirebase(), { backend: new GoogleAIBackend() })
  hybridModel = getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: { model: CLOUD_MODEL },
  })
  return hybridModel
}

function getCloud(): GenerativeModel {
  if (cloudModel) return cloudModel
  const ai = getAI(initFirebase(), { backend: new GoogleAIBackend() })
  cloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: CLOUD_MODEL },
  })
  return cloudModel
}

/**
 * Must be called from a user gesture (button click) before on-device
 * inference, per the Chrome Prompt API user-activation requirement.
 * Downloads Gemini Nano on first use and reports progress 0..1.
 */
export async function prepareOnDeviceModel(
  onProgress?: (progress: number) => void,
): Promise<void> {
  if (!isLive || deviceModelReady) return
  try {
    await getHybrid().initializeDeviceModel(onProgress)
    deviceModelReady = true
  } catch (err) {
    // On-device unavailable (e.g. not Chrome desktop / model not downloadable)
    // — PREFER_ON_DEVICE will fall back to cloud automatically.
    console.warn('On-device model init failed, cloud fallback will be used:', err)
  }
}

/** Chrome Prompt API availability probe (no Firebase needed). */
export async function checkOnDeviceAvailability(): Promise<
  'available' | 'downloading' | 'downloadable' | 'unavailable' | 'unsupported'
> {
  const lm = (globalThis as Record<string, unknown>).LanguageModel as
    | { availability?: () => Promise<string> }
    | undefined
  if (!lm || typeof lm.availability !== 'function') return 'unsupported'
  try {
    const status = await lm.availability()
    if (status === 'available' || status === 'downloading' || status === 'downloadable') {
      return status as 'available' | 'downloading' | 'downloadable'
    }
    return 'unavailable'
  } catch {
    return 'unavailable'
  }
}

function entriesContext(entries: SaleEntry[]): string {
  if (entries.length === 0) return '(belum ada data penjualan)'
  return entries
    .map(
      (e) =>
        `- ${e.date} | ${e.item} | terjual ${e.qty} x Rp${e.price.toLocaleString('id-ID')} ` +
        `= Rp${(e.qty * e.price).toLocaleString('id-ID')} | stok tersisa ${e.stock}`,
    )
    .join('\n')
}

function routeFromSource(source: unknown): AiRoute {
  return source === InferenceSource.ON_DEVICE ? 'on-device' : 'cloud'
}

function routeLabel(route: AiRoute): string {
  if (route === 'on-device') return 'On-Device · Gemini Nano'
  if (route === 'mock') return 'Mock Mode · analisis lokal'
  return `Cloud · Gemini ${CLOUD_MODEL}`
}

async function runLive(
  model: GenerativeModel,
  prompt: string,
): Promise<{ text: string; route: AiRoute; latencyMs: number; source: unknown }> {
  const started = performance.now()
  const result = await model.generateContent(prompt)
  const latencyMs = Math.round(performance.now() - started)
  const source = result.response.inferenceSource
  return { text: result.response.text(), route: routeFromSource(source), latencyMs, source }
}

/**
 * Feature 1 — quick daily summary + restock alerts.
 * Hybrid: prefers on-device Gemini Nano, falls back to cloud Gemini.
 */
export async function quickSummary(entries: SaleEntry[]): Promise<AiAnswer> {
  if (!isLive) {
    return {
      text: analyzeLocally(entries, 'summary'),
      route: 'mock',
      routeLabel: routeLabel('mock'),
      note: 'MOCK MODE — Firebase config belum ditempel, jawaban dihitung lokal dari data yang sama.',
    }
  }
  const prompt =
    'Kamu asisten warung kelontong Indonesia. Dari data penjualan & stok berikut, ' +
    'buat ringkasan singkat (maks 6 baris): total omzet tercatat, barang terlaris, ' +
    'dan daftar barang yang HARUS segera direstok (stok tersisa 3 atau kurang). ' +
    'Jawab dalam Bahasa Indonesia, pakai format rupiah (Rp). ' +
    'Jangan mengarang barang yang tidak ada di data.\n\nData:\n' +
    entriesContext(entries)
  try {
    const { text, route, latencyMs } = await runLive(getHybrid(), prompt)
    return { text, route, routeLabel: routeLabel(route), latencyMs }
  } catch (err) {
    console.error('Hybrid AI call failed, falling back to local analysis:', err)
    return {
      text: analyzeLocally(entries, 'summary'),
      route: 'mock',
      routeLabel: 'Mock Mode · analisis lokal (fallback)',
      note: `Panggilan Firebase AI Logic gagal (${err instanceof Error ? err.message : err}); jawaban dihitung lokal.`,
    }
  }
}

/**
 * Feature 2 — weekly report + price suggestions.
 * Cloud-only: deeper reasoning over 7 days of data.
 */
export async function weeklyReport(entries: SaleEntry[]): Promise<AiAnswer> {
  if (!isLive) {
    return {
      text: analyzeLocally(entries, 'weekly'),
      route: 'mock',
      routeLabel: routeLabel('mock'),
      note: 'MOCK MODE — Firebase config belum ditempel, jawaban dihitung lokal dari data yang sama.',
    }
  }
  const prompt =
    'Kamu konsultan UMKM Indonesia. Dari data penjualan & stok 7 hari terakhir, ' +
    'buat laporan mingguan: (1) total omzet & tren harian, (2) 3 barang paling menguntungkan, ' +
    '(3) saran harga: barang apa yang harganya bisa naik sedikit dan barang apa yang perlu promo ' +
    'agar cepat laku, dengan alasan singkat per saran. Jawab dalam Bahasa Indonesia, pakai rupiah (Rp). ' +
    'Jangan mengarang barang yang tidak ada di data.\n\nData:\n' +
    entriesContext(entries)
  try {
    const { text, route, latencyMs } = await runLive(getCloud(), prompt)
    return { text, route, routeLabel: routeLabel(route), latencyMs }
  } catch (err) {
    console.error('Cloud AI call failed, falling back to local analysis:', err)
    return {
      text: analyzeLocally(entries, 'weekly'),
      route: 'mock',
      routeLabel: 'Mock Mode · analisis lokal (fallback)',
      note: `Panggilan Firebase AI Logic gagal (${err instanceof Error ? err.message : err}); jawaban dihitung lokal.`,
    }
  }
}
