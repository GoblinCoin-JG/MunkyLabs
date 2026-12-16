import { asset } from '../assets'
import type { GameConfig } from './types'
export type { GameConfig, GameStatus, Place, Controller } from './types'
export { mountGame } from './runtime'

// Everything needed is embedded. Exported games can be played from file:// offline.
export async function gameHTML(config: GameConfig): Promise<string> {
  const response = await fetch(asset('/engine.js'))
  if (!response.ok || response.headers.get('content-type')?.includes('text/html'))
    throw new Error('Game export runtime unavailable. Run the project build first.')
  const source = (await response.text()).replace(/<\/script/gi, '<\\/script')
  const data = JSON.stringify(config).replaceAll('<', '\\u003c')
  const title = config.title.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  return `<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <style>
    body{margin:0;background:#17212e;color:white;font:500 14px system-ui;user-select:none}
    canvas{display:block;width:100vw;height:100dvh;outline:none;touch-action:none}
    aside,footer,nav{position:fixed;display:flex;gap:8px;align-items:center;left:16px;right:16px}
    aside{top:16px;justify-content:space-between}
    footer,nav{bottom:16px;justify-content:center;pointer-events:none}
    span,button{border:0;background:#101b2fc9;padding:10px 15px;border-radius:12px;backdrop-filter:blur(5px);color:inherit;font:inherit}
    button{pointer-events:auto;cursor:pointer;touch-action:none}
    button:active{background:#fc6344}
    nav{display:none}
    @media(pointer:coarse),(max-width:620px){nav{display:flex}footer{display:none}nav button{font-size:24px;min-width:46px}}
  </style>
  <canvas></canvas>
  <aside><span id="score"></span><button id="reset">Restart</button></aside>
  <footer><span id="hint"></span></footer><nav></nav>
  <script>${source}</script><script>window.MunkyGame.start(${data})</script></html>`
}
