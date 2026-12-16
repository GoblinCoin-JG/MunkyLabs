import type { GameSystem, EditorLink } from './systems.ts'

import type { Media, ModelBank } from './media.ts'

export interface Cartridge extends Media {
  systems?: GameSystem[]
  editor?: EditorLink
  id: string
  title: string
  description: string
  code: string
  modules?: { name: string; code: string }[]
  assets?: { key: string; title: string; image: string; sheet?: import('./sheets.ts').SpriteSheet }[]
  controls: { key: string; label: string; min: number; max: number; step: number; value: number }[]
}
// Source files share a single lexical environment in QuickJS. Keep the join
// identical for server syntax checks, the studio player and standalone exports.
export function cartridgeSource(cartridge: Pick<Cartridge, 'modules' | 'code'>): string {
  return [...(cartridge.modules || []).map((file) => file.code), cartridge.code].join('\n;\n')
}
export type Vec3 = [number, number, number]
export type Shape = 'mesh' | 'box' | 'sphere' | 'ellipsoid' | 'cylinder' | 'cone'
export type SceneObject = {
  id: string
  shape: Shape
  model?: string
  system?: string
  position: Vec3
  /** Full width, height and depth in world units. */
  size: Vec3
  /** Yaw, pitch and roll in radians. */
  rotation: Vec3
  color: string
}
export type CartridgeScene = {
  camera: { eye: Vec3; target: Vec3; fov: number }
  objects: SceneObject[]
  /** Host-only geometry for picking objects in a captured frame. */
  models?: ModelBank
}
export interface CartridgeStatus {
  progress?: 'ready' | 'invalid' | 'waiting'
  behaviors?: import('./behavior.ts').BehaviorReport
  measurements?: import('./measurements.ts').Measurements
  score: number
  goal: number
  won: boolean
  hint: string
}
export interface CartridgeController {
  progress?: import('./playerSave.ts').ProgressFiles
  destroy(): void
  pause(value: boolean): void
  reset(): void
  configure(settings: Record<string, number>): void
  input(key: string, down: boolean): void
  enableAudio(value: boolean): Promise<boolean>
  recordingAudio(): MediaStreamTrack | undefined
  /** Available only in the studio's controlled playtests and comparisons. */
  checkPointer?: (point?: [number, number], down?: boolean, tap?: boolean) => void
  snapshot(): CartridgeStatus
  scene?(): CartridgeScene | undefined
  targets?(): import('./targets').ScreenTarget[]
  advanceTime(ms: number): Promise<void>
}

export const cartridgeGuide = `Write plain synchronous JavaScript up to 32000 characters per file. It runs in an isolated QuickJS realm without browser, DOM, canvas APIs, external data, storage, network, host calls, imports, libraries or timers. Declare variables at top level for persistent state and define function frame(i). It is called once per rendered frame, including an initial frame at t=0. Do not use loops waiting for input. Use i.dt to advance physics. 2D coordinates are pixels in a fixed 960 by 540 canvas, y increases downward. Input i contains
t (elapsed game seconds), dt (seconds since last frame, 0 to 0.08), keys (boolean ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Space; WASD mapped to arrows), pressed (same boolean names, true on the first frame of each new press, including quick taps between frames; use i.pressed.Space for one action per press and i.keys.Space for a hold), pointer {x,y,down,tap} (tap true on first frame of press; coordinates start at -1 until pointer movement), settings (object mapping slider keys to current numbers).
On a tap, optional i.hit identifies the top object under the original press on the previously drawn frame. It is absent for empty space. For stage or layout use i.hit?.system===key and i.hit.id===object.id. Stage shapes respect rotation and layers, and images use their full rectangle. For 3D it picks the nearest visible solid by ID, including imported models. For custom directorTargets it returns the target id and any system, field, row, column. Do not depend on a hit in the first frame or while dragging.
To support saving and loading progress in a game, return checkpoint:{...} alongside commands on every frame including the first and last. Store all gameplay state needed to continue as a plain JSON object with short property names, small arrays, booleans, finite numbers, strings of at most 512 characters and null. Keep it below 8 KB, 512 values and 6 levels deep. Save stable IDs instead of copying records from i.data. On a restored first frame i.resume is that object, i.t is the elapsed time and i.dt is zero. Restore your variables immediately, validate IDs and ranges and redraw the same checkpoint, score, goal and won state before advancing gameplay on later frames. Do not trigger effects, update the score or emit signals again when restoring. The player handles file access, mission progress, behavior states and clocks. Never put source code or personal information in a checkpoint. Omit checkpoint for tools.
Return {score:number, goal:number, won:boolean, hint:string, commands:array}. Keep hint under 120 characters with controls or objective. When won is true the game freezes until reset. Tools and open-ended games can keep goal at 0 and won false. Always draw the full scene in commands, up to 900 command arrays totaling under 96 KB of JSON. Use colors like '#ff8833', '#abc' or '#ddaa4477'. Supported commands in draw order:
['gradient', topColor, bottomColor] fills the canvas
['rect', x, y, width, height, color, optionalCornerRadius]
['circle', centerX, centerY, radius, color]
['line', x1, y1, x2, y2, color, lineWidth]
['poly', [x1,y1,x2,y2,x3,y3,...], color] up to 64 vertices
['text', string, x, y, fontSize, color, 'left'|'center'|'right'] vertically centered, up to 180 characters.
['caption', string, x, centerY, fontSize, color, 'left'|'center'|'right', width, maxLines=2] for dialogue, labels or instructions. Up to 240 characters. Wrap within width (1–1920 px) using 1–6 lines centered vertically on centerY, line spacing 1.2 times fontSize. Overflow ends in an ellipsis. Use up to 24 captions per frame.
In games, i.bounds[key] for a stage or layout gives a fixed enclosing box {x,y,z,width,height,depth} centered at x,y,z, including all motion paths. Use it to frame 3D scenes. A layout object may have a motion track. In a game, i.data contains the current animated position and rotation every frame, and the built-in stage or layout commands draw exactly those poses. Use them for collisions, moving platforms and targets. Do not animate them twice. Linked tools read resting positions and should preserve the motion property unchanged.
['stage', systemKey, skipIds=[]] draws a 2D stage from game data once, in layer order, with automatic director targets. Use the optional array of object IDs to hide e.g. collected items. Do not duplicate the objects in commands or directorTargets. A linked tool has its own assigned artwork, so represent game sprites with simple shapes in a tool.
['sprite', key, x, y, width, height, rotationRadians=0, opacity=1, clipName='', seconds=i.t] draws selected project art centered at (x,y) with clockwise rotation and opacity 0–1. Use only the exact keys supplied with this project (e.g. 'art1'). An image with sheet metadata plays the first clip by default. Use exact sheet.clips names to select other clips, e.g. ['sprite','art1',x,y,64,64,0,1,'Run',elapsed]. The host handles frame cropping, fps, and loop, once or bounce. For once, count elapsed seconds from the event. Omit the clip name and time for stills. The host draws the image at this position in the command list. Limit total sprite area to 32 screens per frame. Never embed or request image bytes, paths or URLs.
Audio is muted until enabled. Add optional top-level audio events ONLY on a trigger, for example audio:collected?[['tone',660,0.12,0.35,'sine']]:[]. Use ['tone',frequencyHz (40–2400),seconds (0.02–2),volume (0–1),waveform ('sine','triangle','square' or 'sawtooth')] or ['sound',soundKey,volume=1,rate=1] with an exact selected sound key and rate 0.5–2. At most 8 events per frame, 20 per second. A separate top-level loop:'sound1' repeats a selected sound while the key is present each frame. Omit loop to stop it. Never place audio in commands.
In games with a behavior system, i.behaviors[systemKey] contains {id, row, elapsed, entered, previous, via}. row is the active state record (label, color, custom fields), elapsed is seconds in that state. entered is true only on its first frame, previous is the previous id and via the event name or "timer". The first row starts on reset. Return signals:{systemKey:"exact declared event"} alongside commands when a relevant gameplay event occurs. Do not keep sending a held key as a new event. The next frame applies one matching transition per system or its expired timer, events first. Never simulate that timer yourself. Use the current row to drive gameplay and presentation, including after the creator changes the transitions, starting row or labels. A visual tool uses its connected i.data, not i.behaviors.
Branching storyboard missions have rows with requires and match in i.data.storyMission. On those games only, i.mission provides {ready,done,ends,finished}. The arrays contain ONE-BASED step numbers matching the storyboard. Show the available objectives by reading i.data.storyMission[n-1] for n in i.mission.ready. When the player meets a ready objective's trigger, return completeStep:n alongside commands on that frame. The engine accepts one ready step per frame, handles All/Any prerequisites and sends updated progress on the next frame. Locked, completed or unknown steps are ignored. Once all terminal objectives are complete, i.mission.finished is true. Use that signal to show the ending and report won. Alternative paths can finish without visiting every step. An engine reset clears progress. Linear missions without these fields use the game's own sequence logic.
For games, return an optional top-level measurements object alongside commands for the few numbers a designer would want to compare in playtests. Example measurements:{'Energy (%)':energy,'Seeds planted':count}. Use 1–8 stable, distinct short names (up to 40 characters, include units where useful), each mapped to a finite number between -1e9 and 1e9. Include the same names on every frame, even menus and win screens. Use real game state only. No strings or user information.
For 2D games include a top-level directorTargets array alongside commands for important visible items, characters, tiles or waypoints. Each target is a rectangle {id:'stable unique ID',x:left,y:top,w:width,h:height} in screen pixels. The last overlapping entry wins. Use up to 160 items with a unique id of up to 80 characters. Keep each rectangle in sync with movement. To open the right editor include system:'dataKey' and, where applicable, field:'fieldKey' for a fields system, row:index for a table or path, or row:y,column:x for a grid cell. Use zero-based indices. Example {id:'Garden gate',x:30,y:20,w:50,h:50,system:'route',row:0}. Targets support the studio director and i.hit. Implement gameplay input in frame().
For 3D use a perspective scene with depth testing. Y is up, +X right, +Z toward the viewer. Draw 2D sky/background first, then up to 384 opaque 3D solids, then 2D overlays. All solids draw together at the first solid's location in the list. Emit one camera per frame, with optional sun and fog.
['camera', x,y,z, targetX,targetY,targetZ, verticalFovDegrees=52] looks from eye position toward target. Near plane 0.05, far 4096.
['sun', x,y,z, ambient=0.6] direction toward the light, ambient 0–1.
['fog', color, near, far] fades distant objects into the horizon color.
['box', x,y,z, width,height,depth, color, yaw=0,pitch=0,roll=0]
['sphere', x,y,z, radius, color]
['ellipsoid', x,y,z, radiusX,radiusY,radiusZ, color, yaw=0,pitch=0,roll=0]
['cylinder', x,y,z, radius,height, color, yaw=0,pitch=0,roll=0]
['cone', x,y,z, radius,height, color, yaw=0,pitch=0,roll=0]
['layout', systemKey, skipIds=[]] draws the named scene system with its current transforms, colors and stable object IDs. skipIds is an optional list of IDs to skip, e.g. pickups already collected. Read i.data[systemKey] to drive the actual collision and objective logic.
['mesh', modelKey, x,y,z, size, yaw=0,pitch=0,roll=0] uses the exact supplied model key e.g. 'model1' and its local tint. The longest dimension is size in world units. A stable ID may follow the rotations. Limit imported models to 120000 total triangles per frame. Never invent a key or reference an unavailable model.
Positions are centers. Rotations are radians about Y, X and Z respectively. For director selection append a short stable unique string ID to each solid, e.g. ['sphere',0,1,0,1,'#ee7722','fox-head']. Keep entity state, movement and collisions in your code.
Example: let x=200; function frame(i){ x+=i.dt*100; return {score:0,goal:1,won:x>900,hint:'Watch the sun',commands:[['gradient','#17316a','#ffb273'],['circle',x,246,57,'#fff9da']]}; }`
