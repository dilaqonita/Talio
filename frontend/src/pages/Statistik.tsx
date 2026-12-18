import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, BLN, parseDate, type Stats } from '../api'
import { useAuth } from '../auth'
import { Flame, Spinner, useToast } from '../components/ui'

const HEAT = ['#EFE7DD', '#E9CCC9', '#C98A92', '#A64B5C', '#7A2638']
const DONUT = ['#A64B5C', '#EAD3CF', '#E9B949', '#CFC3B3']

function level(p: number) {
  return p === 0 ? 0 : p < 15 ? 1 : p < 28 ? 2 : p < 40 ? 3 : 4
}

export default function Statistik() {
  const { me, logout } = useAuth()
  const [s, setS] = useState<Stats | null>(null)
  const [picked, setPicked] = useState('')
  const toast = useToast()
  const nav = useNavigate()

  useEffect(() => {
    api.get<Stats>('/api/stats').then(setS).catch((e) => toast(e.message))
  }, [toast])

  if (!s) return <Spinner />

  const maxMonth = Math.max(1, ...s.months.map((m) => m.count))
  const maxRating = Math.max(1, ...s.ratings)
  const genreTotal = s.genres.reduce((a, g) => a + g.count, 0)
  const C = 2 * Math.PI * 38
  let offset = 0
  const thisMonth = new Date().getMonth()

  return (
    <div className="page">
      <h1 className="h1">statistik</h1>

      <section className="card">
        <div className="h3" style={{ fontSize: 14 }}>Selesai</div>
        <div className="num acc" style={{ fontSize: 52, marginTop: 2 }}>{s.finished}</div>
        <div className="muted" style={{ fontSize: 14, marginTop: 4 }}>
          <b style={{ color: 'var(--ink)' }}>buku</b> tahun {s.year === new Date().getFullYear() ? 'ini' : s.year}
          {s.goal ? `, targetnya ${s.goal}` : ''}
        </div>
        <div className="stack" style={{ gap: 5, marginTop: 14 }}>
          {s.months.map((m, i) => (
            <div key={i} className="row" style={{ gap: 8 }}>
              <span className="mono" style={{ width: 28, fontSize: 11 }}>{BLN[i].toLowerCase()}</span>
              <div style={{ flex: 1, height: 28, borderRadius: 8, background: 'var(--bg)', opacity: i > thisMonth && s.year === new Date().getFullYear() ? 0.5 : 1 }}>
                {m.count > 0 && (
                  <div style={{
                    height: '100%', borderRadius: 8, background: '#E9CCC9', display: 'flex', justifyContent: 'flex-end', alignItems: 'center',
                    gap: 2, paddingRight: 4, width: `${Math.round(22 + (m.count / maxMonth) * 78)}%`, overflow: 'hidden',
                  }} aria-label={`${m.count} buku`}>
                    {m.covers.slice(0, 6).map((c, j) =>
                      c ? <img key={j} src={c} alt="" style={{ width: 16, height: 24, objectFit: 'cover', borderRadius: 1, display: 'block', flex: 'none' }} />
                        : <span key={j} style={{ width: 16, height: 24, borderRadius: 1, background: 'var(--acc-2)', flex: 'none' }} />,
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid2">
        <section className="card tight">
          <div className="h3" style={{ fontSize: 13 }}>Rata-rata rating</div>
          <div className="num acc" style={{ fontSize: 38, marginTop: 2 }}>{s.ratingAvg ? s.ratingAvg.toFixed(1).replace('.', ',') : '–'}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 5, alignItems: 'end', height: 70, marginTop: 10 }}>
            {s.ratings.map((n, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 3, height: '100%' }} aria-label={`${i + 1} bintang: ${n} buku`}>
                <div style={{ width: '100%', borderRadius: 5, height: Math.max(4, Math.round((n / maxRating) * 52)), background: n ? 'var(--acc-2)' : 'var(--soft)' }} />
                <span className="mono" style={{ fontSize: 10 }}>{i + 1}★</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card tight">
          <div className="h3" style={{ fontSize: 13 }}>Genre favorit</div>
          {s.genres.length ? (
            <>
              <div className="num acc" style={{ fontSize: 19, lineHeight: 1.1, marginTop: 4 }}>{s.genres[0].name}</div>
              <svg width="96" height="96" viewBox="0 0 100 100" role="img" aria-label={s.genres.map((g) => `${g.name} ${g.count}`).join(', ')} style={{ display: 'block', margin: '8px auto 0' }}>
                <g transform="rotate(-90 50 50)" fill="none" strokeWidth="14">
                  {s.genres.map((g, i) => {
                    const len = (g.count / genreTotal) * C
                    const el = <circle key={i} cx="50" cy="50" r="38" stroke={DONUT[i]} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />
                    offset += len
                    return el
                  })}
                </g>
              </svg>
            </>
          ) : (
            <div className="muted" style={{ fontSize: 13, marginTop: 8 }}>Muncul setelah buku pertamamu tamat.</div>
          )}
        </section>
      </div>

      <section className="card">
        <div className="between" style={{ alignItems: 'baseline' }}>
          <span className="row h3" style={{ fontSize: 14, gap: 6 }}><Flame size={15} />{s.streak.current} hari beruntun</span>
          <span className="mono" style={{ fontSize: 11 }}>rekor {s.streak.best}</span>
        </div>
        <div style={{ marginTop: 12, display: 'grid', gridAutoFlow: 'column', gridTemplateRows: 'repeat(7, 13px)', gridAutoColumns: 13, gap: 2, overflowX: 'auto' }}>
          {s.heat.map((d) => {
            const dt = parseDate(d.date)
            const text = `${dt.getDate()} ${BLN[dt.getMonth()]}, ${d.pages ? `${d.pages} halaman` : 'tidak membaca'}`
            return <button key={d.date} aria-label={text} onClick={() => setPicked(text)} style={{ width: 13, height: 13, borderRadius: 3, padding: 0, border: 0, background: HEAT[level(d.pages)] }} />
          })}
        </div>
        <div className="between" style={{ marginTop: 6 }}>
          <span className="mono" style={{ fontSize: 11 }}>{picked || 'ketuk kotak untuk lihat harinya'}</span>
          <Link to="/kalender" style={{ fontWeight: 800, fontSize: 13, padding: '10px 0' }}>Lihat kalender</Link>
        </div>
      </section>

      <Link to="/wrapped" className="between" style={{ padding: '16px 18px', borderRadius: 22, background: 'var(--espresso)', color: 'var(--bg)' }}>
        <div>
          <div className="mono" style={{ fontSize: 11, color: '#EAD3CF' }}>rangkuman tahunan</div>
          <div className="num" style={{ fontSize: 22, marginTop: 2 }}>Wrapped {s.year}</div>
        </div>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
      </Link>

      <div className="card" style={{ padding: '4px 16px' }}>
        <MenuRow to="/kutipan" label="Kutipanku" />
        <MenuRow to="/unggah" label="Buku unggahanku" />
        <MenuRow to={`/target?year=${s.year}&n=${s.goal || me?.goal || 12}`} label={`Ubah target ${s.year}`} />
        <button className="between" onClick={async () => { await logout(); nav('/masuk', { replace: true }) }}
          style={{ width: '100%', minHeight: 52, border: 0, background: 'none', padding: 0, fontWeight: 700, color: 'var(--acc)' }}>
          Keluar dari {me?.name || 'akun'}
        </button>
      </div>
    </div>
  )
}

function MenuRow({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="between" style={{ minHeight: 52, color: 'var(--ink)', fontWeight: 700, borderBottom: '1px solid var(--line)' }}>
      {label}
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
    </Link>
  )
}
