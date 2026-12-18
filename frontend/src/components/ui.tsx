// ui.tsx — komponen kecil yang dipakai di banyak layar.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { LOGO_PATHS } from '../brand'

// ---------- Navigasi: bar bawah di ponsel, sidebar di laptop ----------

const ICON = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

// mobile = false: hanya tampil sebagai sidebar di layar lebar (halaman detail tidak punya bar bawah).
export function Nav({ mobile = true }: { mobile?: boolean }) {
  return (
    <nav className={mobile ? 'nav' : 'nav desk-only'} aria-label="Navigasi utama">
      <NavLink to="/" end className="nav-logo" aria-label="Talio, ke beranda"><Wordmark size={26} /></NavLink>
      <NavLink to="/" end>
        <svg {...ICON}><path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>
        Beranda
      </NavLink>
      <NavLink to="/rak">
        <svg {...ICON}><path d="M4 19V5a1 1 0 0 1 1-1h3v15" /><path d="M8 4h3v15" /><path d="m14 5 3-.8 3.4 13.5-3 .8z" /><path d="M3 20h18" /></svg>
        Rak
      </NavLink>
      <NavLink to="/cari" className="plus" aria-label="Cari dan tambah buku">
        <svg {...ICON} width={24} height={24} strokeWidth={2.4}><path d="M12 5v14M5 12h14" /></svg>
        <span className="desk-label">Cari buku</span>
      </NavLink>
      <NavLink to="/statistik">
        <svg {...ICON}><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" /></svg>
        Statistik
      </NavLink>
      <NavLink to="/kalender" className="nav-extra">
        <svg {...ICON}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        Kalender
      </NavLink>
      <NavLink to="/kutipan" className="nav-extra">
        <svg {...ICON}><path d="M10 11H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6c0 3-2 5-5 6" /><path d="M20 11h-4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6c0 3-2 5-5 6" /></svg>
        Kutipan
      </NavLink>
      <NavLink to="/unggah" className="nav-extra">
        <svg {...ICON}><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
        Unggahan
      </NavLink>
    </nav>
  )
}

export function Back({ label, to }: { label: string; to?: string }) {
  const nav = useNavigate()
  return (
    <button className="back" onClick={() => (to ? nav(to) : window.history.length > 1 ? nav(-1) : nav('/'))}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      {label}
    </button>
  )
}

export function Spinner() {
  return <div className="center"><div className="spinner" role="status" aria-label="Memuat" /></div>
}

export function Flame({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#F07A3A" aria-hidden="true">
      <path d="M12 22c4 0 7-2.7 7-7 0-4-3-6-4-9-1 2.5-2.5 3.5-4 4 0-2-1-4-2-5-.5 3-4 5.5-4 10 0 4.3 3 7 7 7z" />
    </svg>
  )
}

// ---------- Logo & maskot Talio ----------

// Lengkung = rumah, buku terbuka = cerita, bintang = semangat membaca.
export function Logo({ size = 32, ink = '#7A2638', page = '#D99A84' }: { size?: number; ink?: string; page?: string }) {
  return (
    <svg width={size} height={size * (276 / 260)} viewBox="76 48 260 276" aria-hidden="true">
      {LOGO_PATHS.map((d, i) => <path key={i} d={d} fill={i === 1 ? page : ink} />)}
    </svg>
  )
}

export function Wordmark({ size = 28, ink = '#7A2638', page = '#D99A84' }: { size?: number; ink?: string; page?: string }) {
  return (
    <span className="row" style={{ gap: size * 0.3, color: ink }} aria-label="Talio">
      <Logo size={size * 0.95} ink={ink} page={page} />
      <span aria-hidden="true" style={{ fontFamily: "'Fraunces', serif", fontWeight: 700, fontSize: size, letterSpacing: '-0.02em', lineHeight: 1 }}>Talio</span>
    </span>
  )
}

// Pose maskot (gambar ada di public/maskot). Rasio lebar/tinggi dipakai supaya tata letak tidak meloncat saat gambar dimuat.
const POSES = {
  baca: 453 / 480, senang: 262 / 287, bingung: 231 / 279, tumpuk: 233 / 294, tidur: 236 / 217,
  kaget: 224 / 219, sorak: 233 / 260, kucing: 190 / 218, berdiri: 210 / 339,
} as const
export type Pose = keyof typeof POSES

export function Maskot({ pose, h, alt = '', style }: { pose: Pose; h: number; alt?: string; style?: CSSProperties }) {
  return <img src={`/maskot/${pose}.webp`} alt={alt} width={Math.round(h * POSES[pose])} height={h} draggable={false} style={{ display: 'block', flex: 'none', ...style }} />
}

// ---------- Hiasan rak ----------

export function DecorSvg({ kind }: { kind: 'mush' | 'vase' | 'candle' }) {
  if (kind === 'mush')
    return (
      <svg width="30" height="36" viewBox="0 0 30 36" aria-hidden="true"><path d="M11 18h8l1.5 17h-11z" fill="#F3E6D3" stroke="#B89A7A" strokeWidth="1" /><path d="M1.5 20C1.5 9.5 7.5 3 15 3s13.5 6.5 13.5 17z" fill="#D9534F" /><circle cx="9" cy="12" r="2.2" fill="#FFF6EC" /><circle cx="17" cy="8" r="1.7" fill="#FFF6EC" /><circle cx="22" cy="15" r="2.2" fill="#FFF6EC" /></svg>
    )
  if (kind === 'vase')
    return (
      <svg width="34" height="62" viewBox="0 0 34 62" aria-hidden="true"><path d="M17 40V14M17 40 9 18M17 40l9-20" stroke="#8E6340" strokeWidth="1.4" fill="none" /><circle cx="17" cy="11" r="4.5" fill="#C98A92" /><circle cx="8" cy="16" r="4" fill="#F6D58E" /><circle cx="27" cy="18" r="4" fill="#C98A92" /><path d="M8 40h18l-2 21H10z" fill="#E8D9C4" stroke="#B89A7A" strokeWidth="1" /></svg>
    )
  return (
    <svg width="24" height="48" viewBox="0 0 24 48" aria-hidden="true"><path d="M12 3c3 4 3 7 0 9-3-2-3-5 0-9z" fill="#F07A3A" /><rect x="7" y="13" width="10" height="28" rx="2" fill="#FFF6EC" stroke="#D9C7AE" /><rect x="2" y="41" width="20" height="6" rx="3" fill="#C9A36A" /></svg>
  )
}

// ---------- Sampul buku (dengan cadangan kalau gambarnya tidak ada) ----------

const PALETTE = ['#7A2638', '#2C4A6E', '#E9B949', '#3E6B5A', '#C8452F', '#7A4E2D', '#1F2A44', '#A64B5C']

export function colorFor(title: string) {
  let h = 0
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

export function Cover({ src, title, w, h, className = '' }: { src: string; title: string; w: number; h: number; className?: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    const bg = colorFor(title)
    return (
      <div className={`cover cover-fallback ${className}`} style={{ width: w, height: h, background: bg, color: bg === '#E9B949' ? '#2A1E17' : '#FFFCF8' }} aria-label={`Sampul ${title}`}>
        {w >= 40 ? title : ''}
      </div>
    )
  }
  return <img className={`cover ${className}`} src={src} alt={`Sampul ${title}`} width={w} height={h} style={{ width: w, height: h }} loading="lazy" onError={() => setBroken(true)} />
}

// ---------- Sheet ----------

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <span className="h2">{title}</span>
          <button className="link-btn" onClick={onClose}>tutup</button>
        </div>
        {children}
      </div>
    </div>
  )
}

// ---------- Toast dengan tombol "batalkan" ----------

interface ToastMsg { text: string; undo?: () => void; action?: { label: string; run: () => void } }
const ToastCtx = createContext<(t: ToastMsg | string) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((t: ToastMsg | string) => {
    const m = typeof t === 'string' ? { text: t } : t
    setMsg(m)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMsg(null), m.undo || m.action ? 6000 : 3500)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          <span>{msg.text}</span>
          {msg.undo && (
            <button onClick={() => { msg.undo?.(); setMsg(null) }}>batalkan</button>
          )}
          {msg.action && (
            <button onClick={() => { msg.action?.run(); setMsg(null) }}>{msg.action.label}</button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)
