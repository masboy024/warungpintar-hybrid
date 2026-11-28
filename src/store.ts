/**
 * WarungPintar data store.
 *
 * Single source of truth: localStorage (works offline, works in mock mode).
 * When a real Firebase config is present, entries are ALSO mirrored to
 * Firestore (collection `sales`, Spark free tier) so data survives across
 * devices. Firestore is best-effort: a failed write never blocks the UI.
 */
import { getFirestore, addDoc, collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { initializeApp, getApps } from 'firebase/app'
import { firebaseConfig, isFirebaseConfigured } from './firebase-config'

export interface SaleEntry {
  id: string
  date: string // YYYY-MM-DD
  item: string
  qty: number
  price: number // rupiah per unit
  stock: number // remaining stock after the sale
}

const STORAGE_KEY = 'warungpintar.entries.v1'

export function todayISO(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function loadEntries(): SaleEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as SaleEntry[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveEntries(entries: SaleEntry[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
}

/** Demo dataset (7 days) so the app + video demo work with one click. */
export function demoEntries(): SaleEntry[] {
  const rows: Array<[string, string, number, number, number]> = [
    // [date, item, qty, price, stock]
    ['2026-11-23', 'Kopi Sachet', 24, 1500, 18],
    ['2026-11-23', 'Gula 1kg', 6, 17500, 4],
    ['2026-11-23', 'Minyak 1L', 5, 38000, 2],
    ['2026-11-24', 'Kopi Sachet', 31, 1500, 12],
    ['2026-11-24', 'Mie Instan', 18, 3500, 9],
    ['2026-11-24', 'Beras 5kg', 3, 62000, 5],
    ['2026-11-25', 'Kopi Sachet', 28, 1500, 6],
    ['2026-11-25', 'Teh Botol', 15, 5000, 11],
    ['2026-11-25', 'Gula 1kg', 8, 17500, 1],
    ['2026-11-26', 'Mie Instan', 22, 3500, 3],
    ['2026-11-26', 'Kopi Sachet', 35, 1500, 2],
    ['2026-11-26', 'Rokok Kretek', 10, 22000, 7],
    ['2026-11-27', 'Beras 5kg', 4, 62000, 2],
    ['2026-11-27', 'Minyak 1L', 7, 38000, 0],
    ['2026-11-27', 'Teh Botol', 12, 5000, 8],
    ['2026-11-28', 'Kopi Sachet', 30, 1500, 1],
    ['2026-11-28', 'Gula 1kg', 5, 17500, 0],
    ['2026-11-28', 'Mie Instan', 16, 3500, 2],
    ['2026-11-29', 'Kopi Sachet', 26, 1500, 0],
    ['2026-11-29', 'Teh Botol', 9, 5000, 5],
  ]
  return rows.map(([date, item, qty, price, stock]) => ({
    id: uid(),
    date,
    item,
    qty,
    price,
    stock,
  }))
}

// ---- Firestore mirror (live mode only, best-effort) ----

function getDb() {
  if (!isFirebaseConfigured()) return null
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig)
  return getFirestore(app)
}

/** Mirror one entry to Firestore. Never throws. */
export async function mirrorToFirestore(entry: SaleEntry): Promise<void> {
  try {
    const db = getDb()
    if (!db) return
    await addDoc(collection(db, 'sales'), {
      date: entry.date,
      item: entry.item,
      qty: entry.qty,
      price: entry.price,
      stock: entry.stock,
      createdAt: new Date().toISOString(),
    })
  } catch (err) {
    console.warn('Firestore mirror failed (local data is safe):', err)
  }
}

/** Load the most recent entries from Firestore (live mode only). */
export async function loadFromFirestore(): Promise<SaleEntry[]> {
  const db = getDb()
  if (!db) return []
  const snap = await getDocs(query(collection(db, 'sales'), orderBy('createdAt', 'desc'), limit(100)))
  return snap.docs.map((d) => {
    const data = d.data()
    return {
      id: d.id,
      date: String(data.date ?? ''),
      item: String(data.item ?? ''),
      qty: Number(data.qty ?? 0),
      price: Number(data.price ?? 0),
      stock: Number(data.stock ?? 0),
    } satisfies SaleEntry
  })
}
