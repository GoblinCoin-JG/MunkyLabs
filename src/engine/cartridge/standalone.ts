import { mountCartridge } from './controller'
import { startSandbox } from './sandbox'
import type { Cartridge } from './guide'

if (typeof document === 'undefined') startSandbox()

export async function start(data: Cartridge & { kind?: 'tool' | 'game' }) {
  const canvas = document.querySelector('canvas')!
  const hint = document.getElementById('hint')!,
    title = document.getElementById('title')!
  const score = document.getElementById('score')!
  const pause = document.getElementById('pause')!
  const image = document.getElementById('image')!
  let paused = false
  const compiler = document.getElementById('runtime')!.textContent!
  const url = URL.createObjectURL(new Blob([compiler], { type: 'application/javascript' }))
  const failure = (e: Error) => {
    hint.textContent = e.message
  }
  title.textContent = data.title
  try {
    const controller = await mountCartridge(
      canvas,
      data,
      (s) => {
        hint.textContent = s.hint
        score.textContent =
          data.kind === 'tool' ? '' : (s.won ? 'Complete · ' : '') + s.score + (s.goal ? ' / ' + s.goal : '')
        pause.hidden = s.won
      },
      failure,
      url,
    )
    function setPaused(value: boolean) {
      paused = value
      controller.pause(paused)
      pause.textContent = paused ? 'Resume' : 'Pause'
      canvas.focus()
    }
    pause.onclick = () => setPaused(!paused)
    document.getElementById('reset')!.onclick = () => {
      controller.reset()
      setPaused(false)
    }
    if (data.kind === 'tool') {
      image.hidden = false
      image.onclick = () => {
        const link = document.createElement('a')
        link.href = canvas.toDataURL('image/png')
        link.download = (data.title.trim().replace(/[^a-z0-9_.-]+/gi, '-') || 'Frame') + '.png'
        link.click()
      }
    }
    canvas.focus()
    if (data.controls.length) {
      const settings = document.querySelector('details')!
      settings.hidden = false
      settings.open = data.kind === 'tool'
      for (const control of data.controls) {
        const label = document.createElement('label')
        const value = document.createElement('output')
        const slider = document.createElement('input')
        slider.type = 'range'
        slider.min = String(control.min)
        slider.max = String(control.max)
        slider.step = String(control.step)
        slider.value = String(control.value)
        value.textContent = slider.value
        slider.oninput = () => {
          controller.configure({ [control.key]: Number(slider.value) })
          value.textContent = slider.value
        }
        label.append(control.label, slider, value)
        settings.append(label)
      }
    }
    if (data.kind === 'tool') return
    for (const [i, key] of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].entries()) {
      const button = document.createElement('button')
      button.textContent = ['←', '→', '↑', '↓', 'Space'][i]
      button.onpointerdown = (e) => {
        e.preventDefault()
        button.setPointerCapture(e.pointerId)
        controller.input(key, true)
      }
      button.onlostpointercapture = () => controller.input(key, false)
      document.querySelector('nav')!.appendChild(button)
    }
  } catch (error) {
    failure(error as Error)
  } finally {
    URL.revokeObjectURL(url)
  }
}
