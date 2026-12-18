import { lazy, StrictMode, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import './styles.css'
import { AuthProvider, useAuth } from './auth'
import { Nav, Spinner, ToastProvider } from './components/ui'
import Masuk from './pages/Masuk'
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

// Halaman yang butuh login. Kalau target tahunan belum diisi, arahkan ke /target dulu.
function Private({ children, nav = false }: { children: ReactNode; nav?: boolean }) {
  const { me, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <Spinner />
  if (!me) return <Navigate to="/masuk" replace />
  if (me.needsGoal && loc.pathname !== '/target') return <Navigate to="/target" replace />
  return (
    <>
      {children}
      {nav && <Nav />}
    </>
  )
}

function App() {
  const { me, loading } = useAuth()
  return (
    <div className="app">
      <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/masuk" element={loading ? <Spinner /> : me ? <Navigate to="/" replace /> : <Masuk />} />
        <Route path="/target" element={<Private><Target /></Private>} />
        <Route path="/" element={<Private nav><Beranda /></Private>} />
        <Route path="/rak" element={<Private nav><Rak /></Private>} />
        <Route path="/cari" element={<Private nav><Cari /></Private>} />
        <Route path="/statistik" element={<Private nav><Statistik /></Private>} />
        <Route path="/kalender" element={<Private nav><Kalender /></Private>} />
        <Route path="/buku/:id" element={<Private><Buku /></Private>} />
        <Route path="/buku/:id/selesai" element={<Private><Selesai /></Private>} />
        <Route path="/wrapped" element={<Private><Wrapped /></Private>} />
        <Route path="/fokus/:id" element={<Private><Fokus /></Private>} />
        <Route path="/kutipan" element={<Private><Kutipan /></Private>} />
        <Route path="/baca/:id" element={<Private><Baca /></Private>} />
        <Route path="/unggah" element={<Private><Unggah /></Private>} />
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
