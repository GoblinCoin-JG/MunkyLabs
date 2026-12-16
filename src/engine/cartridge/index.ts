import { asset } from '../../assets'
import type { Cartridge } from './guide'
export { mountCartridge } from './controller'
export type { Cartridge, CartridgeStatus, CartridgeController } from './guide'
export { cartridgeGuide } from './guide'
export { demoCartridge } from './demo'

// The source of a cartridge is data. It only ever becomes executable inside
// the isolated QuickJS guest. HTML and the browser script both stay fixed.
export async function cartridgeHTML(cartridge: Cartridge): Promise<string> {
  const response = await fetch(asset('/cartridge.js'))
  if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
    throw Error('Unable to load the cartridge player. Run the project build first.')
  const source = (await response.text()).replace(/<\/script/gi, '<\\/script')
  const data = JSON.stringify(cartridge).replaceAll('<', '\\u003c')
  const title = cartridge.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  return `<!doctype html><html><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src blob:">
  <title>${title}</title>
  <style>
    *{box-sizing:border-box}body{margin:0;color:#ebf0f9;background:#101420;font:500 15px system-ui,sans-serif}
    main{width:min(96vw,145dvh,1280px);margin:auto;padding:12px 0 36px}canvas{width:100%;aspect-ratio:16/9;display:block;outline:none;border-radius:14px}
    header,footer,nav,label{display:flex;gap:12px;align-items:center;margin:8px 0}
    header{justify-content:space-between;flex-wrap:wrap}b,label{overflow-wrap:anywhere}#score{margin-left:auto}#hint{color:#becbdf}
    button,summary{border-radius:10px;background:#2d354c;color:white;border:0;padding:10px 15px;font:inherit;touch-action:none;cursor:pointer}
    summary{width:max-content}input{min-width:75px;max-width:40vw}button:active{background:#ee5d3a}nav{display:none;justify-content:center}
    @media(pointer:coarse),(max-width:640px){nav:not(:empty){display:flex}nav button{min-width:40px}}
  </style>
  <main><header><b id="title"></b><span id="score"></span><button id="image" hidden>Save PNG</button><button id="pause">Pause</button><button id="reset">Restart</button></header>
  <canvas></canvas><nav></nav><footer id="hint">Starting…</footer>
  <details hidden><summary>Controls</summary></details></main>
  <script id="runtime">${source}</script><script>MunkyCartridge.start(${data})</script></html>`
}
