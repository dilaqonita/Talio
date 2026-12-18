import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { api, BULAN, HARI, firstAuthor, type Home } from '../api'
import { useAuth } from '../auth'
import { Cover, Flame, Maskot, Spinner } from '../components/ui'

function greeting(h: number) {
  if (h >= 4 && h < 11) return 'selamat pagi'
  if (h < 15 && h >= 11) return 'selamat siang'
  if (h < 18 && h >= 15) return 'selamat sore'
  return 'selamat malam'
}

export default function Beranda() {
  const { me } = useAuth()
  const [data, setData] = useState<Home | null>(null)
  const [error, setError] = useState('')
  const [idx, setIdx] = useState(0)

  useEffect(() => {
    api.get<Home>('/api/home').then(setData).catch((e) => setError(e.message))
  }, [])

  const now = new Date()
  if (error) return <div className="page"><div className="err">{error}</div></div>
  if (!data) return <Spinner />

  const book = data.reading[idx % Math.max(data.reading.length, 1)]
  const maxP = Math.max(20, ...data.week.map((w) => w.pages))
  const { goal, genres } = data

  return (
    <div className="page" style={{ gap: 14 }}>
      <div>
        <div className="mono">{HARI[now.getDay()].toLowerCase()}, {now.getDate()} {BULAN[now.getMonth()].toLowerCase()}</div>
        <h1 className="h1" style={{ marginTop: 8 }}>{greeting(now.getHours())}{me?.name ? `, ${me.name.toLowerCase()}` : ''}.</h1>
      </div>

      <div className="home-grid">
      <div className="card stack home-main" style={{ gap: 14 }}>
        <div className="between mono">
          <span className="acc">sedang dibaca</span>
          {data.reading.length > 1 && (
            <button className="link-btn mono" style={{ minHeight: 0, color: 'var(--muted)' }} onClick={() => setIdx(idx + 1)} aria-label="Buku berikutnya">
              {(idx % data.reading.length) + 1} dari {data.reading.length} ›
            </button>
          )}
        </div>
        {book ? (
          <>
            <Link to={`/buku/${book.id}`} style={{ display: 'flex', gap: 14, color: 'var(--ink)' }}>
              <Cover src={book.coverUrl} title={book.title} w={62} h={92} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="h2" style={{ fontSize: 21 }}>{book.title}</div>
                <div className="muted" style={{ fontSize: 13 }}>{firstAuthor(book.authors)}</div>
                <div className="bar" style={{ marginTop: 'auto', height: 7 }}>
                  <i style={{ width: `${book.totalPages ? Math.min(100, (book.currentPage / book.totalPages) * 100) : 0}%` }} />
                </div>
                <div className="between mono" style={{ fontSize: 11 }}>
                  <span>hal. {book.currentPage} / {book.totalPages || '?'}</span>
                  {book.totalPages > 0 && <span>{Math.max(book.totalPages - book.currentPage, 0)} lagi</span>}
                </div>
              </div>
            </Link>
            <div className="row" style={{ gap: 8 }}>
              <Link className="btn pill tint" style={{ flex: 1 }} to={`/buku/${book.id}?catat=1`}>catat halaman</Link>
              <Link className="btn pill line" style={{ flex: 1 }} to={`/buku/${book.id}?kutipan=1`}>tambah kutipan</Link>
            </div>
          </>
        ) : (
          <div className="row" style={{ gap: 14 }}>
            <Maskot pose="senang" h={104} />
            <div className="stack" style={{ gap: 6 }}>
              <div className="h2" style={{ fontSize: 20 }}>Belum ada buku yang sedang dibaca.</div>
              <Link to="/cari" style={{ fontWeight: 800 }}>Cari buku pertamamu</Link>
            </div>
          </div>
        )}
        <div style={{ borderTop: '1px dashed var(--line)', paddingTop: 12 }}>
          <div className="mono row" style={{ gap: 6 }}>
            <span style={{ flex: 1 }}>minggu ini</span>
            {data.streak.current > 0
              ? <><Flame size={13} /><b style={{ color: 'var(--ink)' }}>{data.streak.current} hari beruntun</b></>
              : <><Maskot pose="tidur" h={40} style={{ margin: '-8px 0' }} /><b style={{ color: 'var(--ink)' }}>streak mulai lagi hari ini</b></>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, alignItems: 'end', height: 70, marginTop: 10 }}>
            {data.week.map((w, i) => {
              const future = w.pages < 0
              const style: CSSProperties = future
                ? { height: 6, background: 'var(--soft)' }
                : w.pages === 0
                  ? { height: 10, border: '1.5px dashed var(--acc-2)' }
                  : { height: Math.round(12 + (w.pages / maxP) * 40), background: i % 2 ? 'var(--gold)' : 'var(--acc-2)' }
              return (
                <div key={w.date} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 4, height: '100%' }} title={future ? '' : `${w.pages} halaman`}>
                  <div style={{ width: '100%', borderRadius: 6, ...style }} />
                  <span className="mono" style={{ fontSize: 11 }}>{'ssrkjsm'[i]}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <div className="grid2 home-side">
        <Link to={goal.target ? '/statistik' : `/target?year=${goal.year}`} className="card tight stack" style={{ gap: 6, color: 'var(--ink)' }}>
          <span className="mono acc" style={{ fontSize: 11 }}>target {goal.year}</span>
          {goal.target ? (
            <>
              <span className="num" style={{ fontSize: 26 }}>{goal.done}<span className="muted" style={{ fontSize: 15 }}> / {goal.target}</span></span>
              <div className="bar" style={{ height: 6 }}><i style={{ width: `${Math.min(100, (goal.done / goal.target) * 100)}%`, background: 'var(--gold)' }} /></div>
              <span className="muted" style={{ fontSize: 12 }}>{goal.done >= goal.target ? 'target tercapai' : `kurang ${goal.target - goal.done} buku`}</span>
            </>
          ) : (
            <>
              <span className="num" style={{ fontSize: 22 }}>{goal.done} buku</span>
              <span className="acc" style={{ fontSize: 13, fontWeight: 800 }}>Atur target</span>
            </>
          )}
        </Link>
        <Link to="/statistik" className="card tight stack" style={{ gap: 6, color: 'var(--ink)' }}>
          <span className="mono acc" style={{ fontSize: 11 }}>tantangan</span>
          <span className="h2" style={{ fontSize: 17, lineHeight: 1.15 }}>Penjelajah genre</span>
          <div className="bar" style={{ height: 6 }}><i style={{ width: `${Math.min(100, (genres.done / genres.target) * 100)}%` }} /></div>
          <span className="muted" style={{ fontSize: 12 }}>{genres.done} / {genres.target} genre</span>
        </Link>
      </div>

      <div className="home-next" style={{ background: 'var(--espresso)', borderRadius: 22, padding: '16px 14px 0', color: '#F5F0E8', overflow: 'hidden' }}>
        <div className="between mono" style={{ color: '#F5F0E8' }}>
          <span>berikutnya<span style={{ color: '#C9B8AE', marginLeft: 8 }}>{data.wishCount}</span></span>
          <Link to="/rak" style={{ color: 'var(--acc-btn)' }}>ke rak ›</Link>
        </div>
        <div className="scroll-x" style={{ alignItems: 'flex-end', marginTop: 14, height: 110 }}>
          {data.next.length === 0 && <Link to="/cari" style={{ color: 'var(--acc-btn)', alignSelf: 'center', fontWeight: 700 }}>Tambah buku ke wishlist</Link>}
          {data.next.map((b) => (
            <Link key={b.id} to={`/buku/${b.id}`} aria-label={b.title} style={{ flex: 'none' }}>
              <Cover src={b.coverUrl} title={b.title} w={70} h={105} />
            </Link>
          ))}
        </div>
        <div style={{ height: 8, margin: '0 -14px', background: '#6E4E35', borderBottom: '5px solid #4E3524' }} />
      </div>
      </div>
    </div>
  )
}
