/**
 * Mock AI — deterministic local analysis used when the Firebase config is
 * still a placeholder, or as an honest fallback when a live AI call fails.
 *
 * Every answer produced here is computed ONLY from the entries passed in
 * (totals, top sellers, low-stock rules, simple price heuristics). Nothing
 * is invented. Outputs are always labelled MOCK MODE by the caller.
 */

export type MockKind = 'summary' | 'weekly'

export interface ParsedLine {
  item: string
  qty: number
  price: number
  stock: number
}

const rp = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`

/**
 * Parse free-text daily notes, one sale per line.
 * Accepted formats (case-insensitive, separators , ; or newline):
 *   "Kopi 12 8000"        → item Kopi, qty 12, price 8000
 *   "Kopi 12 @8000"       → same
 *   "Kopi 12 x 8000"      → same
 *   "Gula 5"              → item Gula, qty 5, price 0 (unknown)
 *   "Beras stok 3"        → stock-only note, qty 0
 * Lines that cannot be parsed are skipped and reported.
 */
export function parseNotes(
  text: string,
): { parsed: ParsedLine[]; skipped: string[] } {
  const parsed: ParsedLine[] = []
  const skipped: string[] = []
  for (const raw of text.split(/[\n;]+/)) {
    const line = raw.trim()
    if (!line) continue
    // stock-only note: "Beras stok 3" / "stok beras 3"
    const stockOnly =
      line.match(/^(.+?)\s+stok\s+(\d+(?:[.,]\d+)?)$/i) ??
      line.match(/^stok\s+(.+?)\s+(\d+(?:[.,]\d+)?)$/i)
    if (stockOnly) {
      parsed.push({ item: stockOnly[1].trim(), qty: 0, price: 0, stock: Number(stockOnly[2]) })
      continue
    }
    const m = line.match(
      /^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:x|@)?\s*(\d+(?:[.,]\d+)?)?\s*$/,
    )
    if (m) {
      parsed.push({
        item: m[1].replace(/^(stok\s+)/i, '').trim(),
        qty: Number(m[2]),
        price: m[3] ? Number(m[3]) : 0,
        stock: 0,
      })
    } else {
      skipped.push(line)
    }
  }
  return { parsed, skipped }
}

export interface SaleEntryLike {
  date: string
  item: string
  qty: number
  price: number
  stock: number
}

export function analyzeLocally(entries: SaleEntryLike[], kind: MockKind): string {
  if (entries.length === 0) {
    return kind === 'summary'
      ? 'Belum ada data penjualan hari ini. Tambahkan penjualan lewat formulir atau "Muat contoh data" untuk mencoba ringkasan.'
      : 'Belum ada data penjualan minggu ini. Tambahkan penjualan lewat formulir atau "Muat contoh data" untuk mencoba laporan mingguan.'
  }

  const revenue = entries.reduce((s, e) => s + e.qty * e.price, 0)
  const units = entries.reduce((s, e) => s + e.qty, 0)
  const byItem = new Map<string, { qty: number; revenue: number; stock: number }>()
  for (const e of entries) {
    const cur = byItem.get(e.item) ?? { qty: 0, revenue: 0, stock: e.stock }
    cur.qty += e.qty
    cur.revenue += e.qty * e.price
    cur.stock = e.stock // latest stock wins
    byItem.set(e.item, cur)
  }
  const ranked = [...byItem.entries()].sort((a, b) => b[1].revenue - a[1].revenue)
  const lowStock = [...byItem.entries()].filter(([, v]) => v.stock <= 3)

  if (kind === 'summary') {
    const lines = [
      `Omzet tercatat: ${rp(revenue)} dari ${units} barang terjual (${byItem.size} jenis barang).`,
      `Terlaris: ${ranked[0][0]} — ${ranked[0][1].qty} terjual (${rp(ranked[0][1].revenue)}).`,
    ]
    if (lowStock.length > 0) {
      lines.push(
        `⚠️ Segera restok (${lowStock.length} barang): ` +
          lowStock.map(([name, v]) => `${name} (sisa ${v.stock})`).join(', ') +
          '.',
      )
    } else {
      lines.push('Stok aman — tidak ada barang dengan sisa 3 atau kurang.')
    }
    return lines.join('\n')
  }

  // weekly
  const byDay = new Map<string, number>()
  for (const e of entries) {
    byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.qty * e.price)
  }
  const days = [...byDay.entries()].sort()
  const bestDay = days.reduce((a, b) => (b[1] > a[1] ? b : a), days[0])
  const avgDay = days.length ? revenue / days.length : 0
  const lines = [
    `Omzet ${days.length} hari: ${rp(revenue)} (rata-rata ${rp(avgDay)}/hari).`,
    `Hari terbaik: ${bestDay[0]} (${rp(bestDay[1])}).`,
    `Paling menguntungkan: ${ranked
      .slice(0, 3)
      .map(([n, v]) => `${n} (${rp(v.revenue)})`)
      .join(', ')}.`,
    `Saran harga: ${ranked[0][0]} paling laris — coba naikkan Rp500 dan amati penjualan 2 hari. ` +
      (ranked.length > 1
        ? `${ranked[ranked.length - 1][0]} paling lambat — pertimbangkan promo beli 2 gratis 1 untuk menghabiskan stok.`
        : ''),
  ]
  if (lowStock.length > 0) {
    lines.push(
      `Restok minggu depan: ` +
        lowStock.map(([name, v]) => `${name} (sisa ${v.stock})`).join(', ') +
        '.',
    )
  }
  return lines.join('\n')
}
