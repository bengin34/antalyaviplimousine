import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import DriverTripsPage from './pages/DriverTripsPage'
import './styles.css'

// Şoför linki oturum istemez; yönetim uygulaması hiç açılmaz.
const driverToken = window.location.hash.match(/^#seyahatler\/(.+)$/)?.[1]

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    {driverToken ? <DriverTripsPage token={driverToken} /> : <App />}
  </StrictMode>,
)

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/admin/service-worker.js', { scope: '/admin/' }).catch(() => {
      // Offline support is optional; online operation remains available.
    })
  }, { once: true })
}
