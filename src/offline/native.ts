import { Capacitor } from '@capacitor/core'

/** Android app: the hardware back button goes back in the app, and closes it on the first screen. */
export async function setupNative(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const { App } = await import('@capacitor/app')
  await App.addListener('backButton', ({ canGoBack }) => {
    // an open dialog closes first (dialogs listen for Escape)
    const dialog = document.querySelector('[role="dialog"]')
    if (dialog) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      return
    }
    if (canGoBack && window.location.pathname !== '/') window.history.back()
    else void App.exitApp()
  })
  // ask the system to keep the on-device database even when storage runs low
  try {
    await navigator.storage?.persist?.()
  } catch {
    /* not available */
  }
}
