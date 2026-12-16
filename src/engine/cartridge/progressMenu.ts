import type { CartridgeController } from './guide'
import { maxSave } from './playerSave'

const style = `
.ml-progress{font:14px/1.5 system-ui,sans-serif;box-sizing:border-box;position:fixed;inset:0;margin:auto;max-width:min(460px,93vw);width:100%;max-height:94dvh;padding:22px;border:none;background:#fff;color:#242420;border-radius:18px;box-shadow:0 20px 80px #0003;overflow-wrap:anywhere;text-align:left}
.ml-progress::backdrop{background:#10172588;backdrop-filter:blur(3px)}
.ml-progress :is(h2,h3,p){margin:0;color:inherit;text-align:left;line-height:1.4}
.ml-progress h2{font-size:21px;margin-bottom:14px;letter-spacing:-.04em}
.ml-progress h3{font-size:14px}
.ml-progress p{font-size:13px;color:#55564e}
.ml-progress>section{border:1px solid #dededa;padding:14px;border-radius:12px;margin:0 0 12px;display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.ml-progress div{display:flex;flex-wrap:wrap;gap:8px}
.ml-progress button{margin:0;background:white;border:1px solid #dededa;border-radius:9px;cursor:pointer;padding:8px 11px;font:550 13px/1.35 system-ui,sans-serif;color:#252720;min-height:36px;touch-action:manipulation}
.ml-progress button[data-look=solid]{background:#252720;color:white;border-color:#252720}
.ml-progress button:focus-visible{outline:3px solid #5c92c1;outline-offset:1px}
.ml-progress button:hover{box-shadow:0 2px 8px #0002}
.ml-progress button:disabled{opacity:.45;cursor:default}
.ml-progress [role=alert],.ml-progress [data-look=danger]{color:#9d3019}
.ml-progress [role=status]{color:#186a4d}
.ml-progress>p{margin:10px 0}
.ml-progress input[hidden]{display:none}
.ml-progress>button:last-child{width:100%}
@media(max-width:430px){.ml-progress{padding:15px}.ml-progress button{min-height:42px}}
`

// The exact same controls serve local playtests and the offline player.
// All storage and file access follows a player gesture. No path, filename
// or browser storage object ever crosses the game boundary.
export function progressMenu(controller: CartridgeController, close: (restored: boolean) => void, score = true) {
  const files = controller.progress
  if (!files) return
  controller.pause(true)
  const modal = document.createElement('dialog')
  modal.className = 'ml-progress'
  modal.setAttribute('aria-label', 'Game progress')
  let busy = false,
    closed = false
  function node<K extends keyof HTMLElementTagNameMap>(host: HTMLElement, tag: K, text?: string) {
    const element = document.createElement(tag)
    if (text) element.textContent = text
    host.appendChild(element)
    return element
  }
  function button(host: HTMLElement, text: string, action: () => void, look?: string) {
    const b = node(host, 'button', text)
    if (look) b.dataset.look = look
    b.type = 'button'
    b.onclick = () => {
      if (busy || closed) return
      try {
        action()
      } catch (e) {
        notice((e as Error).message, true)
      }
    }
    return b
  }
  function end(restored: boolean, notify = true) {
    if (closed) return
    closed = true
    modal.close()
    modal.remove()
    if (notify) close(restored)
  }
  function reset() {
    modal.replaceChildren()
    node(modal, 'style', style)
    node(modal, 'h2', 'Game progress')
  }
  function notice(text: string, error = false) {
    const line = modal.querySelector<HTMLElement>('[data-message]')
    if (!line) return
    line.setAttribute('role', error ? 'alert' : 'status')
    line.textContent = text
    line.scrollIntoView({ block: 'nearest' })
  }
  function message() {
    const line = node(modal, 'p')
    line.dataset.message = 'true'
    line.setAttribute('role', 'status')
  }
  function describe(raw: string) {
    const item = files!.inspect(raw)
    return [
      new Date(item.time).toLocaleString(),
      Math.floor(item.seconds / 60) + 'm ' + Math.floor(item.seconds % 60) + 's played',
      score ? 'Score ' + item.score + (item.goal ? ' / ' + item.goal : '') : '',
      item.won ? 'Complete' : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  function confirm(title: string, detail: string, action: string, submit: () => void, danger = false) {
    reset()
    const box = node(modal, 'section')
    node(box, 'h3', title)
    node(box, 'p', detail)
    const buttons = node(box, 'div')
    const cancel = button(buttons, 'Cancel', () => home())
    button(buttons, action, submit, danger ? 'danger' : 'solid')
    message()
    cancel.focus()
  }
  function block(on: boolean) {
    busy = on
    for (const b of modal.querySelectorAll('button')) b.disabled = on
  }
  function preview(raw: string) {
    confirm(
      'Load this progress?',
      describe(raw) + ' · This will replace your current run. Your saved file will stay as it is.',
      'Load and play',
      () => {
        block(true)
        notice('Checking the saved game…')
        void files!
          .restore(raw)
          .then(() => end(true))
          .catch((e: Error) => {
            block(false)
            notice(e.message, true)
          })
      },
    )
  }
  function read(file: File) {
    if (file.size > maxSave) throw Error('Choose a progress file under 24 KB.')
    busy = true
    void file
      .text()
      .then((raw) => {
        busy = false
        if (!closed) preview(raw)
      })
      .catch((e: Error) => {
        busy = false
        notice(e.message, true)
      })
  }
  function download() {
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([files!.capture()], { type: 'application/json' }))
    link.href = url
    link.download = files!.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 20000)
    notice('Save file prepared. Keep it with this version of the game.')
  }
  const embedded = window.self !== window.top
  function home(text?: string) {
    reset()
    const { progress } = controller.snapshot()
    let prior: string | null = null,
      available = !embedded
    try {
      if (available) prior = localStorage.getItem(files!.key)
    } catch {
      available = false
    }
    const section = node(modal, 'section')
    node(section, 'h3', 'Current run')
    node(
      section,
      'p',
      progress === 'invalid'
        ? 'The game returned an invalid checkpoint. Ask the creator to check saving.'
        : progress !== 'ready'
          ? 'Saving is unavailable at this moment.'
          : embedded
            ? 'Use the downloaded game to keep progress.'
            : 'Use this browser or take a file to another device with the same game revision and settings.',
    )
    function save() {
      try {
        const now = files!.capture()
        if (localStorage.getItem(files!.key) !== prior)
          return home('Another tab changed your save. Review it before replacing it.')
        localStorage.setItem(files!.key, now)
        home('Saved in this browser.')
      } catch (e) {
        home()
        notice(
          e instanceof DOMException
            ? 'Cannot save in this browser. Download a file instead.'
            : (e as Error).message,
          true,
        )
      }
    }
    if (!embedded && progress === 'ready') {
      const actions = node(section, 'div')
      if (available) {
        if (prior === null) button(actions, 'Save here', save, 'solid')
        else
          button(
            actions,
            'Replace save',
            () =>
              confirm(
                'Replace your browser save?',
                'This will replace the saved run with your current progress.',
                'Replace save',
                save,
              ),
            'solid',
          )
      }
      button(actions, 'Download save', download, available ? '' : 'solid')
    }
    if (available && prior !== null) {
      const saved = node(modal, 'section')
      node(saved, 'h3', 'Saved in this browser')
      let valid = true
      try {
        node(saved, 'p', describe(prior))
      } catch (e) {
        valid = false
        node(saved, 'p', (e as Error).message)
      }
      const actions = node(saved, 'div')
      if (valid) button(actions, 'Load saved game', () => preview(prior!))
      button(
        actions,
        'Remove save',
        () =>
          confirm(
            'Remove the browser save?',
            'This has no effect on downloaded files or the current run.',
            'Remove save',
            () => {
              if (localStorage.getItem(files!.key) !== prior)
                return home('Another tab changed this save. Review it before removing it.')
              localStorage.removeItem(files!.key)
              home('Removed the browser save.')
            },
            true,
          ),
        'danger',
      )
    }
    const open = node(modal, 'section')
    node(open, 'h3', 'Open a save file')
    node(open, 'p', 'Choose a .munky-save.json file. You’ll review it before loading.')
    const input = node(open, 'input')
    input.type = 'file'
    input.hidden = true
    input.accept = '.json'
    input.setAttribute('aria-label', 'Progress file')
    input.onchange = () => {
      const file = input.files?.[0]
      input.value = ''
      if (file) {
        try {
          read(file)
        } catch (e) {
          notice((e as Error).message, true)
        }
      }
    }
    button(node(open, 'div'), 'Choose save file', () => input.click())
    message()
    const back = button(modal, 'Back to game', () => end(false))
    if (text) notice(text)
    if (modal.open) back.focus({ preventScroll: true })
  }
  modal.oncancel = (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (!busy) end(false)
  }
  home()
  document.body.appendChild(modal)
  modal.showModal()
  return () => end(false, false)
}
