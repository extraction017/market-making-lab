/// <reference types="vite/client" />

export const supportsOffline = import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext
const script = '/stock-offline.js'

export async function offlineEnabled() {
  if (!supportsOffline) return false
  const registration = await navigator.serviceWorker.getRegistration('/')
  return registration?.active?.scriptURL.endsWith(script) ?? false
}

export async function enableOffline() {
  if (!supportsOffline) throw new Error('Offline app caching is available in the production build on localhost or HTTPS.')
  const registration = await navigator.serviceWorker.register(script)
  if (registration.active) return
  const worker = registration.installing ?? registration.waiting
  if (!worker) throw new Error('Offline caching could not start.')
  await new Promise<void>((resolve, reject) => {
    function check() {
      if (worker?.state === 'activated') {
        worker.removeEventListener('statechange', check)
        resolve()
      } else if (worker?.state === 'redundant') {
        worker.removeEventListener('statechange', check)
        reject(new Error('The app could not cache its files. Try again while connected.'))
      }
    }
    worker.addEventListener('statechange', check)
    check()
  })
}
