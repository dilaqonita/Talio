import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, type Me } from '../api'
import { useAuth } from '../auth'

const COLORS = ['#231F1C', '#F5F0E8', '#F07A3A', '#A64B5C', '#F2C14E', '#231F1C']
const PRESETS: [number, string][] = [[6, 'Santai'], [12, 'Sebulan satu'], [24, 'Rajin'], [52, 'Seminggu satu']]

function paceText(n: number) {
  const days = 365 / n
  let every
  if (n >= 52) every = 'lebih dari 1 buku per minggu'
  else if (days <= 10) every = `1 buku tiap ${Math.round(days)} hari`
  else if (days <= 45) every = `1 buku tiap ${Math.round(days / 7)} minggu`
  else every = `1 buku tiap ${Math.round(days / 30)} bulan`
  return [`Artinya sekitar ${every}`, `± ${Math.round((n * 300) / 365)} halaman per hari`]
}

export default function Target() {
  const { me, setMe } = useAuth()
  const [params] = useSearchParams()
  // ?year=2026&n=24 dipakai saat mengubah target dari Beranda/Statistik.
  const year = Number(params.get('year')) || me?.year || new Date().getFullYear()
  const [n, setN] = useState(Number(params.get('n')) || me?.goal || 24)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nav = useNavigate()
  const set = (v: number) => setN(Math.max(1, Math.min(365, v)))
  const editing = !me?.needsGoal

  async function save() {
    setBusy(true)
    setError('')
    try {
      setMe(await api.put<Me>('/api/goals', { year, target: n }))
      nav('/', { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const [line1, line2] = paceText(n)
  return (
    <div className="page no-nav" style={{ padding: '28px 24px', gap: 20, minHeight: '100vh' }}>
      <div className="mono" style={{ color: 'var(--ink)', fontWeight: 500 }}>{editing ? 'ubah target' : 'satu langkah lagi'}</div>
      <div>
        <h1 className="h1" style={{ fontSize: 30, lineHeight: 1.12 }}>Berapa buku ingin kamu baca di {year}?</h1>
        <p className="muted" style={{ margin: '10px 0 0' }}>Pilih angka yang realistis. Kamu bisa mengubahnya kapan saja.</p>
      </div>

      <div style={{ background: '#fff', borderRadius: 22, padding: '22px 18px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <div className="row" style={{ gap: 20 }}>
          <button onClick={() => set(n - 1)} aria-label="Kurangi" style={{ width: 52, height: 52, borderRadius: '50%', border: '1px solid var(--line)', background: '#fff', fontSize: 26 }}>−</button>
          <div style={{ textAlign: 'center', minWidth: 110 }}>
            <div className="num" style={{ fontSize: 72, lineHeight: 0.95 }}>{n}</div>
            <div className="muted" style={{ fontSize: 14, fontWeight: 600 }}>buku</div>
          </div>
          <button onClick={() => set(n + 1)} aria-label="Tambah" style={{ width: 52, height: 52, borderRadius: '50%', border: 0, background: 'var(--acc)', color: '#fff', fontSize: 26 }}>+</button>
        </div>
        <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 3, justifyContent: 'center', maxWidth: 320, minHeight: 26 }}>
          {Array.from({ length: Math.min(n, 52) }, (_, i) => (
            <div key={i} style={{ width: 6, height: 18 + ((i * 7) % 9), borderRadius: 2, background: COLORS[i % COLORS.length], boxShadow: i % 6 === 1 ? 'inset 0 0 0 1px #E6DCCF' : undefined }} />
          ))}
        </div>
        <div style={{ fontSize: 14, color: 'var(--acc)', fontWeight: 600, textAlign: 'center' }}>{line1}<br />{line2}</div>
      </div>

      <div>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Atau pilih cepat</div>
        <div className="grid2">
          {PRESETS.map(([v, label]) => (
            <button key={v} onClick={() => set(v)} style={{
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: '12px 14px', minHeight: 60, borderRadius: 14, textAlign: 'left',
              background: v === n ? 'var(--acc-tint)' : '#fff', border: `2px solid ${v === n ? 'var(--ink)' : '#EAE2D6'}`,
            }}>
              <span style={{ fontSize: 18, fontWeight: 700 }}>{v} buku</span>
              <span style={{ fontSize: 12, opacity: 0.75 }}>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && <div className="err" role="alert">{error}</div>}
      <div className="row" style={{ marginTop: 'auto' }}>
        {editing && <button className="btn ghost" style={{ flex: 1 }} onClick={() => nav(-1)}>Batal</button>}
        <button className="btn" style={{ flex: 2 }} disabled={busy} onClick={save}>{editing ? 'Simpan target' : 'Simpan dan buka rakku'}</button>
      </div>
    </div>
  )
}
