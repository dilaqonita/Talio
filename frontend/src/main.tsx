import { lazy, StrictMode, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import './styles.css'
import { AuthProvider, useAuth } from './auth'
import { Nav, Spinner, ToastProvider } from './components/ui'
import Mulai from './pages/Mulai'
import Target from './pages/Target'
import Beranda from './pages/Beranda'
import Rak from './pages/Rak'
import Cari from './pages/Cari'
import Buku from './pages/Buku'
import Selesai from './pages/Selesai'
import Statistik from './pages/Statistik'
import Kalender from './pages/Kalender'
import Wrapped from './pages/Wrapped'
import Fokus from './pages/Fokus'
import Kutipan from './pages/Kutipan'
const Baca = lazy(() => import('./pages/Baca'))
const Unggah = lazy(() => import('./pages/Unggah'))

// Halaman yang butuh rak. Kalau target tahunan belum diisi, arahkan ke /target dulu.
// nav: 'full' = navigasi bawah di ponsel + sidebar di laptop, 'side' = sidebar saja,
// tidak diisi = layar penuh (membaca, fokus, wrapped, target).
function Private({ children, nav }: { children: ReactNode; nav?: 'full' | 'side' }) {
  const { me, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <Spinner />
  if (!me) return <Navigate to="/mulai" replace />
  if (me.needsGoal && loc.pathname !== '/target') return <Navigate to="/target" replace />
  if (!nav) return <main className="solo">{children}</main>
  return (
    <div className="shell">
      <Nav mobile={nav === 'full'} />
      <main className="main">{children}</main>
    </div>
  )
}

function App() {
  const { me, loading } = useAuth()
  return (
    <div className="app">
      <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/mulai" element={loading ? <Spinner /> : me ? <Navigate to="/" replace /> : <Mulai />} />
        <Route path="/target" element={<Private><Target /></Private>} />
        <Route path="/" element={<Private nav="full"><Beranda /></Private>} />
        <Route path="/rak" element={<Private nav="full"><Rak /></Private>} />
        <Route path="/cari" element={<Private nav="full"><Cari /></Private>} />
        <Route path="/statistik" element={<Private nav="full"><Statistik /></Private>} />
        <Route path="/kalender" element={<Private nav="full"><Kalender /></Private>} />
        <Route path="/buku/:id" element={<Private nav="side"><Buku /></Private>} />
        <Route path="/buku/:id/selesai" element={<Private nav="side"><Selesai /></Private>} />
        <Route path="/wrapped" element={<Private><Wrapped /></Private>} />
        <Route path="/fokus/:id" element={<Private><Fokus /></Private>} />
        <Route path="/kutipan" element={<Private nav="side"><Kutipan /></Private>} />
        <Route path="/baca/:id" element={<Private><Baca /></Private>} />
        <Route path="/unggah" element={<Private nav="side"><Unggah /></Private>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
