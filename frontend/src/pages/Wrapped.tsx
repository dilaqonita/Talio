import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, BULAN, fmtNum, shortDate, type Wrapped as W } from '../api'
import { Cover, Logo, Maskot, Spinner, useToast } from '../components/ui'
import { drawLogo, fit } from '../canvas'

const BGS = ['#7A2638', '#C2410C', '#7A4E2D', '#2B2220']
const INISIAL = 'JFMAMJJASOND'

function sisaText(w: W) {
  if (!w.goal) return 'buku.'
  const left = w.goal - w.finished
  if (left <= 0) return `buku. Target ${w.goal} tercapai.`
  return `buku. ${left === 1 ? 'Satu' : left === 2 ? 'Dua' : left} lagi, target ${w.goal} tercapai.`
}

function streakText(w: W) {
  const s = w.bestStreak
  if (!s.days) return 'Belum ada hari membaca tahun ini.'
  if (s.days === 1) return `membaca pada ${shortDate(s.start)}.`
  return `tanpa bolong, ${shortDate(s.start)} sampai ${shortDate(s.end)}.`
}

export default function Wrapped() {
  const [w, setW] = useState<W | null>(null)
  const [covers, setCovers] = useState<string[]>([])
  const [i, setI] = useState(0)
  const [saving, setSaving] = useState(false)
  const toast = useToast()
  const nav = useNavigate()

  useEffect(() => {
    api.get<W>('/api/wrapped').then((r) => {
      setW(r)
      api.get<{ coverUrl: string; finishedAt: string }[]>('/api/books?status=done')
        .then((list) => setCovers(list.filter((b) => b.finishedAt.startsWith(String(r.year)) && b.coverUrl).slice(0, 4).map((b) => b.coverUrl)))
        .catch(() => {})
    }).catch((e) => toast(e.message))
  }, [toast])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((n) => Math.min(3, n + 1))
      if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1))
      if (e.key === 'Escape') nav('/statistik')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nav])

  if (!w) return <div style={{ minHeight: '100vh', background: BGS[0] }}><Spinner /></div>

  const maxMonth = Math.max(1, ...w.monthPages)
  const fav = w.favorite
  const times = fav && fav.totalPages ? w.pages / fav.totalPages : 0
  const genre = w.topGenres[0]?.name
  const author = w.topAuthors[0]

  async function saveImage() {
    if (!w) return
    setSaving(true)
    try {
      const blob = await drawSummary(w, genre, author?.name)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `wrapped-${w.year}.png`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast('Gambar gagal dibuat.')
    }
    setSaving(false)
  }

  return (
    <div style={{ position: 'relative', minHeight: '100vh', overflow: 'hidden', color: '#fff', background: BGS[i], transition: 'background .3s' }}>
      {/* Warna latar penuh layar; isi slide tetap seukuran story (di tengah pada tablet & laptop). */}
      <div style={{ position: 'relative', minHeight: '100vh', maxWidth: 520, margin: '0 auto' }}>
      <div style={{ position: 'absolute', top: 14, left: 16, right: 16, display: 'flex', gap: 4 }}>
        {[0, 1, 2, 3].map((n) => <div key={n} style={{ flex: 1, height: 3, borderRadius: 9, background: n <= i ? '#fff' : 'rgba(255,255,255,.35)' }} />)}
      </div>
      <div style={{ position: 'absolute', top: 26, left: 16, right: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 3 }}>
        <span className="row" style={{ gap: 6, fontSize: 13, fontWeight: 700, opacity: 0.9 }}><Logo size={16} ink="#fff" page="#E9B7A3" />Talio Wrapped {w.year}</span>
        <button aria-label="Tutup" onClick={() => nav('/statistik')} style={{ width: 44, height: 44, border: 0, background: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>

      <div style={{ position: 'absolute', inset: '90px 28px 120px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16, ...(i === 2 ? { alignItems: 'center', textAlign: 'center' } : {}) }}>
        {i === 0 && (
          <>
            <div style={{ fontSize: 16, fontWeight: 600, opacity: 0.85 }}>Tahun ini kamu menamatkan</div>
            <div className="num" style={{ fontSize: 120, lineHeight: 0.9 }}>{w.finished}</div>
            <div style={{ fontWeight: 700, letterSpacing: '-0.02em', fontSize: 26, lineHeight: 1.2 }}>{sisaText(w)}</div>
            {covers.length > 0 && (
              <div aria-hidden="true" style={{ display: 'flex', marginTop: 18 }}>
                {covers.map((c, n) => (
                  <img key={n} src={c} alt="" style={{ width: 74, height: 110, objectFit: 'cover', borderRadius: 6, marginLeft: n ? -18 : 0, transform: `rotate(${[-8, -2, 4, 10][n]}deg)`, boxShadow: '0 10px 22px rgba(0,0,0,.35)' }} />
                ))}
              </div>
            )}
          </>
        )}

        {i === 1 && (
          <>
            <div style={{ fontSize: 16, fontWeight: 600, opacity: 0.9 }}>Kamu membalik</div>
            <div className="num" style={{ fontSize: 84, lineHeight: 0.95 }}>{fmtNum(w.pages)}</div>
            <div style={{ fontWeight: 700, letterSpacing: '-0.02em', fontSize: 24, lineHeight: 1.2 }}>
              halaman.{times >= 2 && fav ? ` Itu hampir ${Math.floor(times)} kali tebal ${fav.title}.` : ''}
            </div>
            <div style={{ marginTop: 22, background: 'rgba(255,255,255,.18)', borderRadius: 18, padding: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, opacity: 0.9 }}>Bulan paling rajin</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 90, marginTop: 10 }}>
                {w.monthPages.map((p, n) => (
                  <div key={n} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, justifyContent: 'flex-end', height: '100%' }}>
                    <div style={{ width: '100%', borderRadius: 3, height: Math.max(2, Math.round((p / maxMonth) * 70)), background: n === w.bestMonth && p ? '#fff' : 'rgba(255,255,255,.4)' }} />
                    <span style={{ fontSize: 9, fontWeight: 700 }}>{INISIAL[n]}</span>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, marginTop: 10 }}>
                {w.monthPages[w.bestMonth] ? `${BULAN[w.bestMonth]}: ${fmtNum(w.monthPages[w.bestMonth])} halaman` : 'Belum ada catatan halaman.'}
              </div>
            </div>
          </>
        )}

        {i === 2 && (
          fav ? (
            <>
              <div style={{ fontSize: 16, fontWeight: 600, opacity: 0.85 }}>Buku favoritmu tahun ini</div>
              <div style={{ boxShadow: '0 20px 40px rgba(0,0,0,.45)', borderRadius: 10, overflow: 'hidden', lineHeight: 0 }}>
                <Cover src={fav.coverUrl} title={fav.title} w={170} h={254} />
              </div>
              <div className="num" style={{ fontSize: 24, lineHeight: 1.2 }}>{fav.title}</div>
              {fav.rating > 0 && <div style={{ fontSize: 22, letterSpacing: 3, color: '#F5B83D' }} aria-label={`Rating ${fav.rating} dari 5`}>{'★'.repeat(fav.rating)}</div>}
              {author && <div style={{ fontSize: 14, opacity: 0.85, lineHeight: 1.5 }}>Penulis yang paling sering kamu baca:<br /><b>{author.name}</b>, {author.count} buku</div>}
            </>
          ) : (
            <div style={{ fontWeight: 700, fontSize: 24 }}>Buku favoritmu muncul di sini setelah kamu menamatkan satu buku.</div>
          )
        )}

        {i === 3 && (
          <>
            <div style={{ fontSize: 16, fontWeight: 600, opacity: 0.9 }}>Rekor streak-mu</div>
            <div className="num" style={{ fontSize: 96, lineHeight: 0.9 }}>{w.bestStreak.days} <span style={{ fontSize: 36 }}>hari</span></div>
            <div style={{ fontWeight: 700, letterSpacing: '-0.02em', fontSize: 24, lineHeight: 1.2 }}>{streakText(w)}</div>
            <div className="grid2" style={{ marginTop: 16 }}>
              <div style={{ background: 'rgba(255,255,255,.16)', borderRadius: 16, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.85 }}>Genre favorit</div>
                <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>{genre || 'Belum ada'}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,.16)', borderRadius: 16, padding: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 700, opacity: 0.85 }}>Paling cepat tamat</div>
                <div style={{ fontSize: 17, fontWeight: 800, marginTop: 4 }}>{w.fastest ? `${w.fastest.title}, ${w.fastest.days} hari` : 'Belum ada'}</div>
              </div>
            </div>
            <button onClick={saveImage} disabled={saving} style={{ marginTop: 14, height: 52, borderRadius: 14, border: 0, background: '#fff', color: 'var(--ink)', fontSize: 15, fontWeight: 800, position: 'relative', zIndex: 2 }}>
              {saving ? 'Membuat gambar…' : 'Simpan sebagai gambar untuk dibagikan'}
            </button>
          </>
        )}
      </div>

      {i === 0 && <Maskot pose="sorak" h={150} style={{ position: 'absolute', right: 18, bottom: 70 }} />}
      {i === 3 && <Maskot pose="kucing" h={84} style={{ position: 'absolute', right: 24, top: 92 }} />}
      <button aria-label="Sebelumnya" onClick={() => setI(Math.max(0, i - 1))} style={{ position: 'absolute', left: 0, top: 80, bottom: 0, width: '30%', border: 0, background: 'transparent', zIndex: 1 }} />
      <button aria-label="Berikutnya" onClick={() => (i < 3 ? setI(i + 1) : nav('/statistik'))} style={{ position: 'absolute', right: 0, top: 80, bottom: 0, width: '70%', border: 0, background: 'transparent', zIndex: 1 }} />
      <div style={{ position: 'absolute', bottom: 28, left: 0, right: 0, textAlign: 'center', fontSize: 12, fontWeight: 600, opacity: 0.75, pointerEvents: 'none' }}>
        {i < 3 ? 'Ketuk kanan untuk lanjut, kiri untuk kembali' : 'Ketuk kanan untuk menutup'}
      </div>
      </div>
    </div>
  )
}

// Gambar ringkasan 1080×1920 untuk dibagikan ke story.
async function drawSummary(w: W, genre?: string, author?: string): Promise<Blob> {
  await document.fonts.ready
  const c = document.createElement('canvas')
  c.width = 1080
  c.height = 1920
  const g = c.getContext('2d')!
  g.fillStyle = '#7A2638'
  g.fillRect(0, 0, 1080, 1920)
  g.fillStyle = '#C2410C'
  g.beginPath()
  g.arc(1000, 160, 340, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#fff'
  const head = (size: number) => `800 ${size}px "Schibsted Grotesk", sans-serif`
  const body = (size: number, weight = 700) => `${weight} ${size}px "Plus Jakarta Sans", sans-serif`

  g.font = body(44)
  drawLogo(g, 90, 106, 66, '#F5F0E8', '#E9B7A3')
  g.fillText(`Talio Wrapped ${w.year}`, 174, 160)
  g.font = body(52, 600)
  g.fillText('Tahun ini aku menamatkan', 90, 430)
  g.font = head(340)
  g.fillText(String(w.finished), 80, 740)
  g.font = body(64)
  g.fillText(w.goal ? `buku dari target ${w.goal}` : 'buku', 90, 840)

  const rows: [string, string][] = [
    ['Halaman dibalik', fmtNum(w.pages)],
    ['Rekor streak', `${w.bestStreak.days} hari`],
    ['Genre favorit', genre || '-'],
    ['Penulis favorit', author || '-'],
  ]
  let y = 940
  for (const [label, val] of rows) {
    g.fillStyle = 'rgba(255,255,255,.16)'
    g.beginPath()
    g.roundRect(90, y, 900, 160, 36)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,.8)'
    g.font = body(36)
    g.fillText(label, 130, y + 62)
    g.fillStyle = '#fff'
    g.font = head(56)
    let v = val
    while (g.measureText(v).width > 820 && v.length > 4) v = v.slice(0, -2)
    g.fillText(v === val ? v : v + '…', 130, y + 128)
    y += 180
  }
  if (w.favorite) {
    g.fillStyle = 'rgba(255,255,255,.8)'
    g.font = body(36)
    g.fillText('Buku favorit', 90, 1760)
    g.fillStyle = '#fff'
    g.font = head(52)
    g.fillText(fit(g, w.favorite.title, 900), 90, 1830)
  }
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('kosong'))), 'image/png'))
}

