import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, BULAN, today, ymd, type Calendar } from '../api'
import { Back, Cover, useToast } from '../components/ui'

const HEADS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

export default function Kalender() {
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [cal, setCal] = useState<Calendar | null>(null)
  const [sel, setSel] = useState(today())
  const toast = useToast()

  const key = `${ym.y}-${String(ym.m + 1).padStart(2, '0')}`
  useEffect(() => {
    api.get<Calendar>(`/api/calendar?month=${key}`).then(setCal).catch((e) => toast(e.message))
  }, [key, toast])

  const isNow = ym.y === now.getFullYear() && ym.m === now.getMonth()
  function go(delta: number) {
    const d = new Date(ym.y, ym.m + delta, 1)
    setYm({ y: d.getFullYear(), m: d.getMonth() })
    const t = today()
    setSel(t.startsWith(ymd(d).slice(0, 7)) ? t : ymd(d))
    setCal(null)
  }

  const first = new Date(ym.y, ym.m, 1)
  const lead = (first.getDay() + 6) % 7
  const dim = new Date(ym.y, ym.m + 1, 0).getDate()
  const prevDim = new Date(ym.y, ym.m, 0).getDate()
  const total = Math.ceil((lead + dim) / 7) * 7
  const days = cal?.days ?? {}
  const t = today()

  const entries = Object.values(days).flat()
  const pages = entries.reduce((a, e) => a + e.pages, 0)
  const finished = entries.filter((e) => e.finished).length
  const readDays = Object.values(days).filter((list) => list.some((e) => e.pages > 0)).length
  const selList = days[sel] ?? []
  const selD = new Date(Number(sel.slice(0, 4)), Number(sel.slice(5, 7)) - 1, Number(sel.slice(8, 10)))

  const navBtn = (ok: boolean) => ({
    width: 44, height: 44, borderRadius: '50%', border: '1px solid var(--line)', background: 'var(--card)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', color: ok ? 'var(--ink)' : '#CFC3B3',
  })

  return (
    <div className="page" style={{ paddingTop: 18 }}>
      <Back label="Statistik" to="/statistik" />

      <div className="between" style={{ alignItems: 'flex-end' }}>
        <div>
          <h1 className="h1 acc" style={{ fontSize: 42 }}>{BULAN[ym.m].toLowerCase()}{ym.y !== now.getFullYear() ? ` ${ym.y}` : ''}</h1>
          <div className="mono" style={{ marginTop: 8 }}>{cal ? `${readDays} hari membaca, ${pages} halaman, ${finished} buku tamat` : 'memuat…'}</div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button aria-label="Bulan sebelumnya" onClick={() => go(-1)} style={navBtn(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <button aria-label="Bulan berikutnya" disabled={isNow} onClick={() => go(1)} style={navBtn(!isNow)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 5 }}>
        {HEADS.map((h) => <div key={h} className="muted" style={{ textAlign: 'center', fontSize: 12, fontWeight: 700, paddingBottom: 2 }}>{h}</div>)}
        {Array.from({ length: total }, (_, k) => {
          const n = k - lead + 1
          const inMonth = n >= 1 && n <= dim
          const num = inMonth ? n : n < 1 ? prevDim + n : n - dim
          if (!inMonth) {
            return <div key={k} style={{ height: 66, borderRadius: 12, border: '1.5px solid var(--line)', position: 'relative' }}>
              <span style={{ position: 'absolute', top: 5, left: 7, fontSize: 13, fontWeight: 700, color: '#CFC3B3' }}>{num}</span>
            </div>
          }
          const date = `${key}-${String(n).padStart(2, '0')}`
          const e = days[date] ?? []
          const done = e.some((x) => x.finished)
          const future = date > t
          return (
            <button key={k} onClick={() => setSel(date)} disabled={future}
              aria-label={`${n} ${BULAN[ym.m]}, ${e.length ? e.map((x) => x.title).join(' dan ') : 'tidak membaca'}`}
              aria-pressed={sel === date}
              style={{
                position: 'relative', height: 66, borderRadius: 12, padding: 0, overflow: 'hidden',
                background: done ? 'var(--acc)' : e.length ? 'var(--acc-btn)' : 'var(--card)',
                border: date === t ? '2px solid var(--flame)' : '1.5px solid transparent',
                boxShadow: sel === date ? '0 0 0 2px var(--ink)' : 'none', opacity: future ? 0.55 : 1,
              }}>
              <span style={{ position: 'absolute', top: 5, left: 7, fontSize: 13, fontWeight: 700, color: done ? '#fff' : 'var(--muted)' }}>{n}</span>
              {done && <span style={{ position: 'absolute', top: 6, right: 5, width: 7, height: 7, borderRadius: '50%', background: 'var(--gold)' }} />}
              <span style={{ position: 'absolute', left: 0, right: 0, bottom: 5, display: 'flex', justifyContent: 'center' }}>
                {e.slice(0, 2).map((x, j) => (
                  <span key={x.bookId} style={{ marginLeft: j ? -8 : 0, boxShadow: '1px 2px 4px rgba(40,25,15,.3)', lineHeight: 0 }}>
                    <Cover src={x.coverUrl} title={x.title} w={22} h={33} />
                  </span>
                ))}
              </span>
            </button>
          )
        })}
      </div>

      <div className="row muted" style={{ gap: 14, fontSize: 12, fontWeight: 600, flexWrap: 'wrap' }}>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: 'var(--acc-btn)' }} />membaca</span>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 4, background: 'var(--acc)' }} />menamatkan buku</span>
      </div>

      <section className="card stack" style={{ borderRadius: 20, padding: '14px 16px' }}>
        <div className="h2" style={{ fontSize: 20 }}>{selD.getDate()} {BULAN[selD.getMonth()]}</div>
        {selList.map((r) => (
          <Link key={r.bookId} to={`/buku/${r.bookId}`} className="row" style={{ gap: 12, color: 'var(--ink)' }}>
            <Cover src={r.coverUrl} title={r.title} w={38} h={56} />
            <span className="stack" style={{ gap: 2 }}>
              <b style={{ fontSize: 15 }}>{r.title}</b>
              {r.pages > 0 && <span className="muted" style={{ fontSize: 13 }}>{r.pages} halaman</span>}
              {r.finished && <span className="acc" style={{ fontSize: 12, fontWeight: 800 }}>Tamat hari ini</span>}
            </span>
          </Link>
        ))}
        {selList.length === 0 && <div className="muted" style={{ fontSize: 14 }}>{sel === t ? 'Belum ada catatan hari ini.' : 'Tidak membaca hari ini.'}</div>}
      </section>
    </div>
  )
}
