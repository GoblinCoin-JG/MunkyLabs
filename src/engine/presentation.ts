import type { Project } from '../types.ts'

export type FocusPoint = { x: number; y: number }
export function objectPosition(focus?: FocusPoint) {
  const percent = (value?: number) =>
    (typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 50) +
    '%'
  return percent(focus?.x) + ' ' + percent(focus?.y)
}
export type PlayerLook = {
  id: string
  launch: boolean
  credit: string
  instructions: string
  poster?: string
  focus?: FocusPoint
  accent: string
  score: boolean
  settings: boolean
  buttons: 'auto' | 'on' | 'off'
  action: string
}
export const lookId = (p: Pick<Project, 'game' | 'activeGameId'>) =>
  p.activeGameId ? 'game:' + p.activeGameId : 'template:' + p.game.kind
export const playerLook = (p: Project) => p.players?.find((preset) => preset.id === lookId(p))
export function defaultLook(p: Project): PlayerLook {
  return {
    id: lookId(p),
    launch: false,
    credit: '',
    instructions: '',
    accent: p.gamePalette?.accent || p.accent,
    score: true,
    settings: true,
    buttons: 'auto',
    action: '',
  }
}
export function saveLook(p: Project, look?: PlayerLook): Project['players'] {
  const rest = p.players?.filter((preset) => preset.id !== lookId(p)) || []
  if (look) rest.push(look)
  return rest.length ? rest : undefined
}
export const posterPattern = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/]+={0,2}$/i
const escapeText = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function buttonInk(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff'
}

// Shared by the downloadable game, disk launcher and script-free title preview.
// Keep launch-only fields out of the page when the creator turns the screen off.
export function playerShell(title: string, look: PlayerLook | undefined, body: string, preview = false) {
  const accent = look && /^#[\da-f]{6}$/i.test(look.accent) ? look.accent : '#ff7544'
  const keys = look?.buttons === 'on' || look?.buttons === 'off' ? look.buttons : 'auto'
  const artwork =
    look?.launch && look.poster && posterPattern.test(look.poster) ? '<img alt="" src="' + look.poster + '">' : ''
  const splash = look?.launch
    ? `
   <section id="welcome">${artwork}
    <div id="welcome-copy">
     ${look.credit.trim() ? '<div id="credit">' + escapeText(look.credit.trim()) + '</div>' : ''}
     <h1>${escapeText(title)}</h1>
     ${look.instructions.trim() ? '<p>' + escapeText(look.instructions.trim()) + '</p>' : ''}
     <button id="start-player" type="button" ${preview ? 'tabindex="-1"' : ''}><svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M4 2L18 10 4 18Z"/></svg>Play</button>
    </div>
   </section>`
    : ''
  return `<style>
    :root{--key:${accent};--btn-ink:${buttonInk(accent)}}
    #welcome,#welcome *{box-sizing:border-box}
    #welcome{position:relative;display:flex;align-items:center;min-height:100dvh;isolation:isolate;overflow:hidden;color:white;background:radial-gradient(ellipse at 87% 16%,color-mix(in srgb,var(--key) 82%,#171b28) 0,transparent 63%),linear-gradient(140deg,#111c28,#27324a);font-family:system-ui,sans-serif}
    #welcome img,#welcome:before{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${objectPosition(look?.focus)};z-index:-2}
    #welcome:before{content:"";z-index:-1;background:linear-gradient(90deg,rgba(7,13,23,.9),rgba(9,14,24,.56) 60%,rgba(5,10,16,.1)),linear-gradient(0deg,#08122575,transparent)}
    #welcome-copy{padding:clamp(25px,7vw,140px);width:min(86%,1050px);overflow-wrap:anywhere}
    #welcome-copy h1{font-size:clamp(32px,min(7.2vw,13vh),108px);letter-spacing:-.05em;line-height:1.01;margin:0;text-wrap:balance;font-weight:820}
    #credit{font-size:clamp(12px,1.55vw,20px);font-weight:680;letter-spacing:.05em;margin-bottom:1.2em;color:#eff2ff}
    #welcome-copy p{margin:1.3em 0 0;max-width:44ch;font-size:clamp(15px,1.65vw,24px);font-weight:480;line-height:1.55;color:#f4f7ff;white-space:pre-line}
    #start-player{display:inline-flex;align-items:center;justify-content:center;gap:12px;min-height:46px;padding:13px 34px;margin-top:clamp(22px,4vw,56px);background:var(--key);color:var(--btn-ink);font:720 clamp(16px,1.45vw,22px) system-ui;border:none;cursor:pointer;border-radius:999px;box-shadow:0 10px 25px #0508112e}
    #start-player:hover{filter:brightness(1.08)}
    button:focus-visible,summary:focus-visible{outline:3px solid white;outline-offset:3px}
    [hidden],#player[data-score="false"] #score,#player[data-settings="false"] details,#player[data-buttons="off"] nav{display:none!important}
    #player[data-buttons="on"] nav:not(:empty){display:flex}
    #player nav{flex-wrap:wrap;justify-content:center;align-items:center}
    #player nav button{min-width:42px;min-height:42px;overflow-wrap:anywhere;max-width:100%;user-select:none;-webkit-user-select:none}
    #player button:active{background-color:var(--key);color:var(--btn-ink)}
    #player input[type=range]{accent-color:var(--key)}
    @media(max-width:600px){#welcome-copy{width:100%}#welcome:before{background:#0b1223ad}#player nav{gap:6px}#player nav button{font-size:15px;padding:7px 10px}}
    @media(max-height:440px){#welcome-copy{padding-block:20px}#welcome-copy p{margin-top:.75em}#start-player{margin-top:15px}}
  </style>${splash}
  <div id="player" ${splash ? 'hidden' : ''} data-score="${look?.score !== false}" data-settings="${look?.settings !== false}" data-buttons="${keys}" data-action="${escapeText(look?.action || '')}">${body}</div>`
}
export function posterPage(title: string, look: PlayerLook) {
  return (
    '<!doctype html><html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><style>body{margin:0;background:#161d2b}</style>' +
    playerShell(title, look, '', true) +
    '</html>'
  )
}
