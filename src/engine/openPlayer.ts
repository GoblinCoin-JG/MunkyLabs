// Wait on the creator's optional title screen before constructing a renderer
// or launching the game worker. This module runs only in standalone players.
export function openPlayer(run: () => void | Promise<void>) {
  const launch = document.getElementById('start-player')
  const size = document.getElementById('fullscreen')
  const canvas = document.querySelector('canvas')
  if (size && document.fullscreenEnabled) {
    size.hidden = false
    size.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch {
        size.hidden = true
      }
      canvas?.focus({ preventScroll: true })
    }
    document.addEventListener('fullscreenchange', () => {
      size.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'
    })
  }
  if (!launch) return run()
  launch.focus({ preventScroll: true })
  launch.addEventListener(
    'click',
    () => {
      document.getElementById('welcome')?.remove()
      document.getElementById('player')!.hidden = false
      window.scrollTo(0, 0)
      void run()
    },
    { once: true },
  )
}
export function actionLabel(fallback: string) {
  return document.getElementById('player')?.dataset.action?.trim() || fallback
}
