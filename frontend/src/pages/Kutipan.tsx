import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, firstAuthor, type Quote } from '../api'
import { Back, Cover, Logo, Maskot, Sheet, Spinner, useToast } from '../components/ui'
import { drawLogo, fit } from '../canvas'

const SETS = [
  { name: 'Merah bata', bg: '#7A2E1F', fg: '#F6EBDD', mute: '#E2C9B5' },
  { name: 'Krem', bg: '#F1E6D2', fg: '#3B1D14', mute: '#7A5A48' },
  { name: 'Burgundy', bg: '#7A2638', fg: '#FFFFFF', mute: '#EED8D5' },
  { name: 'Kuning mentega', bg: '#F6E3A8', fg: '#3B2A10', mute: '#7A5A20' },
]

// family, berat, ukuran di kartu pratinjau (lebar 236), tinggi baris
const FONTS = [
  { label: 'Fraunces', family: "'Fraunces', serif", size: 23, lh: 1.3 },
  { label: 'Tulisan tangan', family: "'Caveat', cursive", size: 30, lh: 1.12 },
  { label: 'Playfair', family: "'Playfair Display', serif", size: 22, lh: 1.35 },
]

export default function Kutipan() {
  const [params, setParams] = useSearchParams()
  const [quotes, setQuotes] = useState<Quote[] | null>(null)
  const [c, setC] = useState(0)
  const [f, setF] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const toast = useToast()

  useEffect(() => {
    api.get<Quote[]>('/api/quotes').then(setQuotes).catch((e) => toast(e.message))
  }, [toast])

  if (!quotes) return <Spinner />

  const qid = Number(params.get('id'))
  const q = quotes.find((x) => x.id === qid)

  // Tanpa ?id: daftar semua kutipan untuk dipilih.
  if (!q) {
    return (
      <div className="page no-nav narrow">
        <Back label="Kembali" />
        <h1 className="h1" style={{ fontSize: 30, marginTop: -6 }}>kutipanku</h1>
        {quotes.length === 0 && <div className="empty row" style={{ gap: 14 }}><Maskot pose="kaget" h={84} /><span>Belum ada kutipan. Simpan kalimat favorit dari halaman buku yang sedang kamu baca.</span></div>}
        {quotes.map((x) => (
          <button key={x.id} onClick={() => setParams({ id: String(x.id) })} className="card tight" style={{ textAlign: 'left', display: 'flex', gap: 12 }}>
            <Cover src={x.coverUrl || ''} title={x.bookTitle || ''} w={40} h={60} />
            <span className="stack" style={{ gap: 4 }}>
              <span style={{ fontFamily: "'Fraunces', serif", fontSize: 16, lineHeight: 1.35 }}>“{x.text}”</span>
              <span className="muted" style={{ fontSize: 12, fontWeight: 700 }}>{x.bookTitle}{x.page ? `, hal. ${x.page}` : ''}</span>
            </span>
          </button>
        ))}
      </div>
    )
  }

  const t = SETS[c]
  const font = FONTS[f]
  // Kutipan panjang dikecilkan supaya tetap muat di kartu.
  const shrink = Math.min(1, Math.sqrt(140 / Math.max(140, q.text.length)))

  async function save() {
    if (!q) return
    setSaving(true)
    try {
      const blob = await drawCard(q, t, font)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `kutipan-${(q.bookTitle || 'buku').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast('Gambar gagal dibuat.')
    }
    setSaving(false)
  }

  return (
    <div className="page no-nav narrow" style={{ paddingTop: 18, minHeight: '100vh' }}>
      <Back label="Kembali" />
      <h1 className="h1" style={{ fontSize: 28, lineHeight: 1.1, marginTop: -6 }}>Kartu kutipan</h1>

      <div style={{ alignSelf: 'center', width: 236, height: 420, padding: 22, borderRadius: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 18px 40px rgba(0,0,0,.2)', background: t.bg, color: t.fg }}>
        <div className="between">
          <span className="row" style={{ gap: 5, fontFamily: "'Fraunces', serif", fontSize: 13, fontWeight: 700, color: t.mute }}><Logo size={13} ink={t.mute} page={t.mute} />Talio</span>
          {q.page > 0 && <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', color: t.mute }}>hal. {q.page}</span>}
        </div>
        <div style={{ fontFamily: font.family, fontWeight: 600, fontSize: font.size * shrink, lineHeight: font.lh, letterSpacing: f === 0 ? '-0.01em' : 0, overflow: 'hidden' }}>“{q.text}”</div>
        <div className="row" style={{ gap: 12 }}>
          <Cover src={q.coverUrl || ''} title={q.bookTitle || ''} w={40} h={60} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 800 }}>{q.bookTitle}</div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.04em', color: t.mute }}>{firstAuthor(q.authors || '')}</div>
          </div>
        </div>
      </div>

      <div>
        <div className="h3" style={{ fontSize: 13, marginBottom: 8 }}>Gaya huruf</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
          {FONTS.map((x, i) => (
            <button key={x.label} onClick={() => setF(i)} aria-pressed={i === f}
              style={{ height: 46, borderRadius: 12, fontSize: 15, fontFamily: x.family, background: i === f ? 'var(--acc-tint)' : '#fff', border: `2px solid ${i === f ? 'var(--acc)' : 'var(--line)'}` }}>{x.label}</button>
          ))}
        </div>
        <div className="h3" style={{ fontSize: 13, marginBottom: 8 }}>Warna kartu</div>
        <div role="radiogroup" aria-label="Warna kartu" className="row">
          {SETS.map((s, i) => (
            <button key={s.name} role="radio" aria-checked={i === c} aria-label={s.name} onClick={() => setC(i)}
              style={{ width: 44, height: 44, borderRadius: '50%', background: s.bg, border: `3px solid ${i === c ? 'var(--ink)' : '#fff'}`, boxShadow: '0 0 0 1px var(--line)' }} />
          ))}
        </div>
      </div>

      <div className="row" style={{ marginTop: 'auto' }}>
        <button className="btn ghost" style={{ flex: 1 }} onClick={() => setEditing(true)}>Ubah teks</button>
        <button className="btn" style={{ flex: 1.4 }} disabled={saving} onClick={save}>{saving ? 'Membuat…' : 'Simpan gambar'}</button>
      </div>

      {editing && (
        <EditQuote q={q} onClose={() => setEditing(false)} onSaved={(nq) => {
          setQuotes(quotes.map((x) => (x.id === nq.id ? nq : x)))
          setEditing(false)
          toast('Kutipan diperbarui.')
        }} onDeleted={() => {
          setQuotes(quotes.filter((x) => x.id !== q.id))
          setEditing(false)
          setParams({})
          toast('Kutipan dihapus.')
        }} />
      )}
    </div>
  )
}

function EditQuote({ q, onClose, onSaved, onDeleted }: { q: Quote; onClose: () => void; onSaved: (q: Quote) => void; onDeleted: () => void }) {
  const [text, setText] = useState(q.text)
  const [page, setPage] = useState(q.page ? String(q.page) : '')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const fail = (e: unknown) => { toast((e as Error).message); setBusy(false) }
  return (
    <Sheet title="Ubah kutipan" onClose={onClose}>
      <div className="field">
        <label htmlFor="qt">Kutipan</label>
        <textarea id="qt" className="input" rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="qp">Halaman</label>
        <input id="qp" className="input" inputMode="numeric" value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, ''))} />
      </div>
      <div className="row">
        <button className="btn danger-outline" style={{ flex: 1 }} disabled={busy} onClick={async () => {
          setBusy(true)
          try { await api.del(`/api/quotes/${q.id}`); onDeleted() } catch (e) { fail(e) }
        }}>Hapus</button>
        <button className="btn" style={{ flex: 1.4 }} disabled={busy || !text.trim()} onClick={async () => {
          setBusy(true)
          try {
            await api.patch(`/api/quotes/${q.id}`, { text: text.trim(), page: Number(page) || 0 })
            onSaved({ ...q, text: text.trim(), page: Number(page) || 0 })
          } catch (e) { fail(e) }
        }}>Simpan</button>
      </div>
    </Sheet>
  )
}

// ---------- Gambar kartu 1080×1920 ----------

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    if (!src) return res(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => res(img)
    img.onerror = () => res(null)
    img.src = src
  })
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word
      if (g.measureText(test).width > width && line) {
        lines.push(line)
        line = word
      } else line = test
    }
    lines.push(line)
  }
  return lines
}

async function drawCard(q: Quote, t: (typeof SETS)[number], font: (typeof FONTS)[number]): Promise<Blob> {
  await document.fonts.ready
  const W = 1080, H = 1920, P = 100
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = t.bg
  g.fillRect(0, 0, W, H)

  g.fillStyle = t.mute
  g.font = '700 46px "Fraunces", serif'
  drawLogo(g, P, P - 6, 52, t.mute, t.mute)
  g.fillText('Talio', P + 62, P + 40)
  g.font = '700 40px "Plus Jakarta Sans", sans-serif'
  if (q.page) {
    g.textAlign = 'right'
    g.fillText(`hal. ${q.page}`, W - P, P + 40)
    g.textAlign = 'left'
  }

  // Cari ukuran huruf terbesar yang masih muat.
  const family = font.family.replace(/'/g, '"')
  const box = { top: P + 140, bottom: H - P - 320 }
  let size = font.size * 4.6
  let lines: string[] = []
  for (; size > 40; size -= 4) {
    g.font = `600 ${size}px ${family}`
    lines = wrap(g, `“${q.text}”`, (W - P * 2) * 0.9)
    if (lines.length * size * font.lh <= box.bottom - box.top) break
  }
  g.fillStyle = t.fg
  g.textBaseline = 'top'
  const blockH = lines.length * size * font.lh
  let y = box.top + (box.bottom - box.top - blockH) / 2
  for (const l of lines) {
    g.fillText(l, P, y)
    y += size * font.lh
  }

  const img = await loadImage(q.coverUrl || '')
  const by = H - P - 220
  let tx = P
  if (img) {
    g.save()
    g.shadowColor = 'rgba(0,0,0,.3)'
    g.shadowBlur = 30
    g.shadowOffsetY = 12
    g.drawImage(img, P, by, 146, 220)
    g.restore()
    tx = P + 146 + 44
  }
  g.fillStyle = t.fg
  g.font = '800 52px "Plus Jakarta Sans", sans-serif'
  g.fillText(fit(g, q.bookTitle || '', W - P - tx), tx, by + 60)
  g.fillStyle = t.mute
  g.font = '700 40px "Plus Jakarta Sans", sans-serif'
  g.fillText(fit(g, firstAuthor(q.authors || ''), W - P - tx), tx, by + 130)

  return new Promise((res, rej) => {
    try {
      c.toBlob((b) => (b ? res(b) : rej(new Error('kosong'))), 'image/png')
    } catch (e) {
      rej(e)
    }
  })
}
