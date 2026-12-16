export interface Cartridge {
  id: string
  title: string
  description: string
  code: string
  controls: { key: string; label: string; min: number; max: number; step: number; value: number }[]
}
export interface CartridgeStatus {
  score: number
  goal: number
  won: boolean
  hint: string
}
export interface CartridgeController {
  destroy(): void
  pause(value: boolean): void
  reset(): void
  configure(settings: Record<string, number>): void
  input(key: string, down: boolean): void
  snapshot(): CartridgeStatus
}

export const cartridgeGuide = `Write plain synchronous JavaScript up to 32000 characters. It runs in an isolated QuickJS realm without browser, DOM, canvas APIs, external data, storage, network, host calls, imports, libraries or timers. Declare variables at top level for persistent state and define function frame(i). It is called once per rendered frame, including an initial frame at t=0. Do not use loops waiting for input. Use i.dt to advance physics. Coordinates are pixels in a fixed 960 by 540 canvas, y increases downward. Input i contains
t (elapsed game seconds), dt (seconds since last frame, 0 to 0.08), keys (boolean ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Space; WASD mapped to arrows), pointer {x,y,down,tap} (tap true on first frame of press; coordinates start at -1 until pointer movement), settings (object mapping slider keys to current numbers).
Return {score:number, goal:number, won:boolean, hint:string, commands:array}. Keep hint under 120 characters with controls or objective. When won is true the game freezes until reset. Tools and open-ended games can keep goal at 0 and won false. Always draw the full scene in commands, up to 900 command arrays totaling under 96 KB of JSON. Use colors like '#ff8833', '#abc' or '#ddaa4477'. Supported commands in draw order:
['gradient', topColor, bottomColor] fills the canvas
['rect', x, y, width, height, color, optionalCornerRadius]
['circle', centerX, centerY, radius, color]
['line', x1, y1, x2, y2, color, lineWidth]
['poly', [x1,y1,x2,y2,x3,y3,...], color] up to 64 vertices
['text', string, x, y, fontSize, color, 'left'|'center'|'right'] vertically centered, up to 180 characters.
Example: let x=200; function frame(i){ x+=i.dt*100; return {score:0,goal:1,won:x>900,hint:'Watch the sun',commands:[['gradient','#17316a','#ffb273'],['circle',x,246,57,'#fff9da']]}; }`
