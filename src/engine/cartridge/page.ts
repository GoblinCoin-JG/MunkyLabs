import { playerShell, type PlayerLook } from '../presentation.ts'
import type { Cartridge } from './guide'

export function cartridgePage(cartridge: Cartridge, runtime: string, look?: PlayerLook): string {
  const source = runtime.replace(/<\/script/gi, '<\\/script')
  const data = JSON.stringify(cartridge).replaceAll('<', '\\u003c')
  const title = cartridge.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const player = `<main><header><b id="title"></b><span id="score"></span><button id="image" hidden>Save PNG</button><button id="audio" aria-pressed="false">Sound off</button><button id="progress" hidden>Progress</button><button id="pause">Pause</button><button id="reset">Restart</button><button id="fullscreen" hidden>Full screen</button></header>
  <canvas></canvas><nav aria-label="Touch controls"></nav><footer id="hint">Starting…</footer>
  <details hidden><summary>Controls</summary></details></main>`
  return `<!doctype html><html><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src blob:">
  <title>${title}</title>
  <style>
    *{box-sizing:border-box}body{margin:0;color:#ebf0f9;background:#101420;font:500 15px system-ui,sans-serif}
    main{width:min(96vw,145dvh,1280px);margin:auto;padding:12px 0 36px}canvas{width:100%;aspect-ratio:16/9;display:block;outline:none;border-radius:14px}
    header,footer,nav,label{display:flex;gap:12px;align-items:center;margin:8px 0}
    header{justify-content:space-between;flex-wrap:wrap}b,label{overflow-wrap:anywhere}#score{margin-left:auto}#hint{color:#becbdf}
    button,summary{border-radius:10px;background:#2d354c;color:white;border:0;padding:10px 15px;font:inherit;touch-action:none;cursor:pointer}
    summary{width:max-content}input{min-width:75px;max-width:40vw}button:active{background:#ee5d3a}nav{display:none;justify-content:center}
    canvas{touch-action:none}
    header b{max-width:100%}#score{font-variant-numeric:tabular-nums}
    label{flex-wrap:wrap}
    @media(pointer:coarse),(max-width:640px){nav:not(:empty){display:flex}nav button{min-width:40px}header{gap:6px;font-size:13px}header button{font-size:12px;padding:9px}header b{flex:1 1 62%}#player[data-score="false"] header b{flex-basis:100%}}
    @media(orientation:landscape) and (max-height:540px){main{width:min(96vw,130dvh);padding:0}header{gap:6px;font-size:12px;margin:3px 0}header b,#player[data-score="false"] header b{flex:1;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}header button{padding:5px}footer{margin:0;font-size:12px}nav{margin:3px}}
  </style>
  ${playerShell(cartridge.title, look, player)}
  <script id="runtime">${source}</script><script>MunkyCartridge.start(${data})</script></html>`
}
