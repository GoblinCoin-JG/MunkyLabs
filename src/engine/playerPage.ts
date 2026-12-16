import { playerShell, type PlayerLook } from './presentation.ts'
export function playerPage(name: string, scripts: string, look?: PlayerLook) {
  const player = `<canvas></canvas>
  <aside><span id="score"></span><button id="reset">Restart</button><button id="fullscreen" hidden>Full screen</button></aside>
  <footer><span id="hint"></span></footer><nav aria-label="Touch controls"></nav>`
  const title = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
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
    #score{max-width:60%;overflow-wrap:anywhere;margin-right:auto}
    aside{justify-content:flex-end;flex-wrap:wrap;pointer-events:none}
    aside button{pointer-events:auto}
    #player[data-buttons="on"] footer{bottom:78px}
    @media(max-width:620px){aside{left:7px;right:7px;top:6px;font-size:12px;gap:4px}aside button{padding:8px}#score{flex:1;padding:7px}nav{left:4px;right:4px}}
  </style>
  ${playerShell(name, look, player)}
  ${scripts}</html>`
}
