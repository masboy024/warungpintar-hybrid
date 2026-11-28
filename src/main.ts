/**
 * WarungPintar — UI wiring.
 *
 * Flow: entries live in localStorage (and are mirrored to Firestore when a
 * real Firebase config is present). The two AI buttons call the hybrid layer
 * in ai.ts, which either talks to Firebase AI Logic (live) or runs the
 * clearly-labelled local mock analyzer.
 */
import {
  checkOnDeviceAvailability,
  isLive,
  prepareOnDeviceModel,
  quickSummary,
  weeklyReport,
  type AiAnswer,
} from './ai'
import { parseNotes } from './mock-ai'
import {
  demoEntries,
  loadEntries,
  loadFromFirestore,
  mirrorToFirestore,
  saveEntries,
  todayISO,
  uid,
  type SaleEntry,
} from './store'

const rp = (n: number) => `Rp${Math.round(n).toLocaleString('id-ID')}`

let entries: SaleEntry[] = loadEntries()

// ---------- element helpers ----------
function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing element #${id}`)
  return node as T
}

// ---------- status pills ----------
async function renderStatus(): Promise<void> {
  const modePill = el<HTMLSpanElement>('mode-pill')
  const devicePill = el<HTMLSpanElement>('device-pill')
  const mockNote = el<HTMLElement>('mock-note')

  if (isLive) {
    modePill.textContent = 'LIVE · Firebase AI Logic'
    modePill.className = 'pill pill-live'
    mockNote.hidden = true
  } else {
    modePill.textContent = 'MOCK MODE — tanpa Firebase'
    modePill.className = 'pill pill-mock'
    mockNote.hidden = false
  }

  const availability = await checkOnDeviceAvailability()
  devicePill.className = 'pill'
  switch (availability) {
    case 'available':
      devicePill.textContent = 'On-device: Gemini Nano tersedia'
      devicePill.classList.add('pill-ondevice')
      break
    case 'downloading':
      devicePill.textContent = 'On-device: Gemini Nano sedang diunduh…'
      devicePill.classList.add('pill-cloud')
      break
    case 'downloadable':
      devicePill.textContent = 'On-device: Gemini Nano bisa diunduh'
      devicePill.classList.add('pill-cloud')
      break
    case 'unavailable':
      devicePill.textContent = 'On-device: tidak tersedia (fallback cloud)'
      devicePill.classList.add('pill-unknown')
      break
    default:
      devicePill.textContent = 'On-device: browser ini tidak mendukung'
      devicePill.classList.add('pill-unknown')
  }
}

// ---------- entries table ----------
function renderEntries(): void {
  const body = el<HTMLTableSectionElement>('entries-body')
  const totalCell = el<HTMLElement>('total-cell')
  const countCell = el<HTMLElement>('count-cell')
  const saveState = el<HTMLElement>('save-state')

  const sorted = [...entries].sort((a, b) => (a.date < b.date ? 1 : -1))
  const total = entries.reduce((s, e) => s + e.qty * e.price, 0)

  if (sorted.length === 0) {
    body.innerHTML =
      '<tr><td colspan="7" class="muted">Belum ada data — tambah penjualan atau muat contoh data.</td></tr>'
  } else {
    body.innerHTML = sorted
      .map(
        (e) => `<tr>
          <td>${e.date}</td>
          <td>${escapeHtml(e.item)}</td>
          <td>${e.qty}</td>
          <td>${rp(e.price)}</td>
          <td>${rp(e.qty * e.price)}</td>
          <td class="${e.stock <= 3 ? 'stock-low' : ''}">${e.stock}${e.stock <= 3 ? ' ⚠️' : ''}</td>
          <td><button type="button" class="btn btn-danger" data-del="${e.id}" aria-label="Hapus ${escapeHtml(e.item)}">✕</button></td>
        </tr>`,
      )
      .join('')
  }
  totalCell.innerHTML = `<strong>${rp(total)}</strong>`
  countCell.textContent = `${entries.length} catatan · ${entries.reduce((s, e) => s + e.qty, 0)} barang terjual`
  saveState.textContent = isLive
    ? 'Tersimpan lokal + dicerminkan ke Firestore.'
    : 'Tersimpan lokal di perangkat (localStorage).'
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c))
}

function addEntry(entry: SaleEntry): void {
  entries.push(entry)
  saveEntries(entries)
  renderEntries()
  void mirrorToFirestore(entry)
}

// ---------- AI results ----------
function showAnswer(prefix: 'summary' | 'weekly', answer: AiAnswer): void {
  el<HTMLElement>(`${prefix}-result`).hidden = false
  const badge = el<HTMLSpanElement>(`${prefix}-badge`)
  badge.textContent = answer.routeLabel
  badge.className =
    'pill ' +
    (answer.route === 'on-device'
      ? 'pill-ondevice'
      : answer.route === 'cloud'
        ? 'pill-cloud'
        : 'pill-mock')
  el<HTMLElement>(`${prefix}-latency`).textContent =
    answer.latencyMs !== undefined ? `⏱ ${answer.latencyMs} ms` : ''
  el<HTMLElement>(`${prefix}-text`).textContent = answer.text
  el<HTMLElement>(`${prefix}-note`).textContent = answer.note ?? ''
}

function setBusy(btn: HTMLButtonElement, busy: boolean, label: string): void {
  btn.disabled = busy
  btn.textContent = busy ? '⏳ Memproses…' : label
}

// ---------- wire up ----------
function init(): void {
  renderStatus().catch((err) => console.warn('status render failed:', err))
  renderEntries()

  // Add-entry form
  el<HTMLFormElement>('entry-form').addEventListener('submit', (ev) => {
    ev.preventDefault()
    const item = el<HTMLInputElement>('f-item').value.trim()
    const qty = Number(el<HTMLInputElement>('f-qty').value)
    const price = Number(el<HTMLInputElement>('f-price').value)
    const stock = Number(el<HTMLInputElement>('f-stock').value)
    if (!item || Number.isNaN(qty) || Number.isNaN(price) || Number.isNaN(stock)) return
    addEntry({ id: uid(), date: todayISO(), item, qty, price, stock })
    el<HTMLInputElement>('f-item').value = ''
    el<HTMLInputElement>('f-item').focus()
  })

  // Free-text notes
  el<HTMLButtonElement>('btn-parse-notes').addEventListener('click', () => {
    const raw = el<HTMLTextAreaElement>('f-notes').value
    const { parsed, skipped } = parseNotes(raw)
    const today = todayISO()
    for (const p of parsed) {
      addEntry({ id: uid(), date: today, item: p.item, qty: p.qty, price: p.price, stock: p.stock })
    }
    el<HTMLElement>('notes-result').textContent =
      parsed.length === 0
        ? 'Tidak ada baris yang bisa diuraikan. Format: "Nama barang jumlah @harga", satu per baris.'
        : `Ditambahkan ${parsed.length} catatan.` +
          (skipped.length ? ` Dilewati ${skipped.length} baris tak dikenal: ${skipped.join(' | ')}` : '')
    el<HTMLTextAreaElement>('f-notes').value = ''
  })

  // Delete buttons (event delegation)
  el<HTMLElement>('entries-body').addEventListener('click', (ev) => {
    const target = (ev.target as HTMLElement).closest('[data-del]') as HTMLElement | null
    if (!target) return
    const id = target.dataset.del
    entries = entries.filter((e) => e.id !== id)
    saveEntries(entries)
    renderEntries()
  })

  // Demo data + clear
  el<HTMLButtonElement>('btn-demo').addEventListener('click', () => {
    entries = demoEntries()
    saveEntries(entries)
    renderEntries()
  })
  el<HTMLButtonElement>('btn-clear').addEventListener('click', () => {
    if (entries.length === 0) return
    if (window.confirm('Hapus semua catatan penjualan?')) {
      entries = []
      saveEntries(entries)
      renderEntries()
    }
  })

  // AI: quick summary (hybrid, prefers on-device)
  el<HTMLButtonElement>('btn-summary').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement
    setBusy(btn, true, '⚡ Buat Ringkasan')
    const progress = el<HTMLElement>('device-progress')
    try {
      if (isLive) {
        progress.textContent = 'Menyiapkan model on-device (bila tersedia)…'
        await prepareOnDeviceModel((p) => {
          progress.textContent = `Mengunduh Gemini Nano: ${Math.round(p * 100)}%`
        })
        progress.textContent = ''
      }
      const answer = await quickSummary(entries)
      showAnswer('summary', answer)
    } catch (err) {
      showAnswer('summary', {
        text: 'Terjadi kesalahan saat meminta ringkasan.',
        route: 'mock',
        routeLabel: 'Error',
        note: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusy(btn, false, '⚡ Buat Ringkasan')
    }
  })

  // AI: weekly report (cloud)
  el<HTMLButtonElement>('btn-weekly').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement
    setBusy(btn, true, '📊 Buat Laporan Mingguan')
    try {
      const answer = await weeklyReport(entries)
      showAnswer('weekly', answer)
    } catch (err) {
      showAnswer('weekly', {
        text: 'Terjadi kesalahan saat meminta laporan mingguan.',
        route: 'mock',
        routeLabel: 'Error',
        note: err instanceof Error ? err.message : String(err),
      })
    } finally {
      setBusy(btn, false, '📊 Buat Laporan Mingguan')
    }
  })

  // Live mode: also pull recent Firestore entries on load (best-effort).
  if (isLive) {
    loadFromFirestore()
      .then((remote) => {
        if (remote.length === 0) return
        const known = new Set(entries.map((e) => `${e.date}|${e.item}|${e.qty}|${e.price}`))
        const fresh = remote.filter((e) => !known.has(`${e.date}|${e.item}|${e.qty}|${e.price}`))
        if (fresh.length > 0) {
          entries = [...entries, ...fresh]
          saveEntries(entries)
          renderEntries()
        }
      })
      .catch((err) => console.warn('Firestore load failed:', err))
  }
}

init()
