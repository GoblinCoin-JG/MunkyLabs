import { asset } from './assets.ts'
import type { Project, Section, Card, View, StudioTool } from './types'
import type { GameKind, Action, Mode } from './ai/types'

export const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)
export const views: Record<View, string> = {
  overview: 'Overview',
  canvas: 'Idea canvas',
  doc: 'Design doc',
  art: 'Art direction',
  storyboard: 'Storyboard',
  tools: 'Tool workshop',
  play: 'Playtest',
}
export const kinds: Record<GameKind, string> = {
  flight3d: '3D Flight',
  flight2d: '2D Flight',
  platformer: '2D Platformer',
  puzzle: 'Logic puzzle',
}
export function currentGame(p: Project) {
  return p.cartridges?.find((c) => c.kind === 'game' && c.id === p.activeGameId)
}

export function gameLabel(p: Project) {
  return p.concept ? 'Concept' : p.activeGameId ? 'Custom game' : kinds[p.game.kind]
}

export function gamePatch(p: Project, source: NonNullable<Project['cartridges']>[number]) {
  if (source.kind !== 'game') throw Error('Only games can be used for playtesting.')
  const entries = p.cartridges || []
  const current = currentGame(p)
  const item = { ...source, id: current?.id ?? source.id }
  if (!current && entries.some((c) => c.id === item.id)) throw Error('This source ID is already in use.')
  return {
    concept: undefined,
    activeGameId: item.id,
    cartridges: current ? entries.map((c) => (c === current ? item : c)) : [...entries, item],
  }
}
export const textures = ['#ffefad', '#ffd7b5', '#d7ecd3', '#c9e7f4', '#eadcfb', '#ffd5df']
export const library = [
  {
    image: asset('/art/isles.webp'),
    title: 'The floating isles',
    colors: ['#244452', '#57abca', '#a6c261', '#f4e8cd', '#ef6538'],
  },
  {
    image: asset('/art/courier.webp'),
    title: 'Mira, the courier',
    colors: ['#25444b', '#a65532', '#e17740', '#ffbb73', '#ffecd2'],
  },
  {
    image: asset('/art/glider.webp'),
    title: 'Glider concept',
    colors: ['#623f52', '#b85b60', '#e86c48', '#f4b071', '#ffe1af'],
  },
]
export const section = (title: string, body: string, status: Section['status'] = 'Proposed'): Section => ({
  id: uid(),
  title,
  body,
  status,
})
export const note = (title: string, text: string, x = 0, y = 0): Card => ({
  id: uid(),
  kind: 'note',
  title,
  text,
  x,
  y,
  w: 270,
  h: 236,
  color: textures[0],
})
export const photo = (title: string, image: string, x = 0, y = 0, w = 340, h = 256): Card => ({
  id: uid(),
  kind: 'image',
  title,
  image,
  x,
  y,
  w,
  h,
})
export function startingGame(name: string, kind: GameKind, accent: string): Project['game'] {
  return {
    title: name,
    kind,
    speed: 1,
    gravity: 1,
    turning: 1,
    boost: 1,
    density: 1,
    goal: kind === 'puzzle' ? 8 : 5,
    seed: 42,
    sky: '#86cce7',
    accent,
    timeOfDay: 'day',
    collectible: kind === 'platformer' ? 'gem' : 'letter',
  }
}

export function createProject(
  name: string,
  description: string,
  kind: GameKind,
  accent = '#f26036',
  board = '#f7f7f4',
  mode: Mode = 'Collaborator',
): Project {
  return {
    id: uid(),
    name,
    description,
    mode,
    accent,
    board,
    font: 'Inter',
    cover: '',
    sections: description ? [section('Creative vision', description)] : [],
    game: startingGame(name, kind, accent),
    beats: [],
    messages: [],
    cards: description ? [note('The idea', description)] : [],
    tools: [],
    links: [],
    log: [{ at: Date.now(), reason: 'Created ' + name }],
  }
}
export function createConcept(
  name: string,
  description: string,
  accent?: string,
  board?: string,
  mode?: Mode,
): Project {
  return { ...createProject(name, description, 'flight2d', accent, board, mode), concept: true }
}

export function windward(): Project {
  const p = createProject(
    'Windward',
    'A cozy adventure about delivering letters between floating islands in a handmade glider.',
    'flight3d',
  )
  const [isles, courier, glider] = library
  const world = photo(isles.title, isles.image, 12, 16, 506, 349)
  const pilot = photo(courier.title, courier.image, 556, 320, 358, 285)
  const plane = { ...photo(glider.title, glider.image, 15, 419, 300, 232), rotate: -3 }
  const loop = {
    ...note('Core loop', 'Pick up mail, glide between islands & deliver little stories.', 628, 31),
    rotate: 4,
    w: 258,
    h: 222,
  }
  const palette: Card = {
    id: uid(),
    kind: 'palette',
    title: 'Sky palette',
    colors: ['#254b5b', '#6bb6d6', '#ffedc5', '#f9984d', '#e64f2a'],
    x: 342,
    y: 480,
    w: 187,
    h: 130,
  }
  const flight: StudioTool = {
    id: 'flight',
    title: 'Flight lab',
    keys: ['speed', 'turning', 'gravity', 'boost', 'timeOfDay', 'density'],
    presets: [
      { label: 'Breezy', settings: { speed: 0.8, turning: 1.2, gravity: 0.7 } },
      { label: 'Tailwind', settings: { speed: 1.5, turning: 1.3, boost: 1.4 } },
    ],
  }
  const scenery: StudioTool = {
    id: 'scenery',
    title: 'World builder',
    keys: ['density', 'sky', 'timeOfDay', 'seed', 'accent', 'goal'],
    presets: [
      { label: 'Golden hour', settings: { timeOfDay: 'sunset', density: 1.5 } },
      { label: 'Blue morning', settings: { timeOfDay: 'day', sky: '#8acde8' } },
    ],
  }
  return {
    ...p,
    id: 'windward',
    cover: isles.image,
    tools: [flight, scenery],
    cards: [world, loop, pilot, plane, palette],
    links: [
      { id: uid(), from: loop.id, to: world.id },
      { id: uid(), from: plane.id, to: pilot.id },
    ],
    sections: [
      section(
        'Creative vision',
        'Give players the quiet pleasure of finding a familiar roof in a sea of clouds. Each delivery brings two people a little closer.',
        'Approved',
      ),
      {
        ...section(
          'Flight & delivery',
          'Steer through the sky and collect letters. Use a short boost to reach the next island. No timers, no penalties for getting lost.',
          'Implemented',
        ),
        factKeys: ['Speed', 'Goal', 'Boost'],
      },
      {
        ...section(
          'Mira, the courier',
          'Mira grew up in the lighthouse. Her red scarf lets the islanders spot her long before they hear the glider. The letters in her bag carry news of faraway homes.',
        ),
        cardIds: [pilot.id],
      },
      section(
        'Art direction',
        'Sunlit islands, billowing clouds and soft gouache brushwork. Vermilion sails guide the eye against a light blue sky.',
        'Approved',
      ),
    ],
    beats: [
      {
        id: uid(),
        image: isles.image,
        title: 'The lighthouse',
        notes: 'Start on the edge of the home island. A letter is waiting at the little red postbox.',
      },
      {
        id: uid(),
        image: glider.image,
        title: 'First flight',
        notes:
          'Follow the warm current over the cloud bank. Let the player discover the next island in their own time.',
      },
    ],
  }
}
export function spaceFor(cards: Card[], w: number, h: number) {
  if (!cards.length) return { x: 0, y: 0 }
  const top = Math.min(...cards.map((c) => c.y)),
    left = Math.min(...cards.map((c) => c.x))
  for (let y = top; y <= Math.max(...cards.map((c) => c.y + c.h)) + 70; y += 35) {
    for (let x = left; x <= left + 1120 - w; x += 35) {
      if (!cards.some((c) => c.x < x + w + 26 && c.x + c.w > x - 26 && c.y < y + h + 26 && c.y + c.h > y - 26))
        return { x, y }
    }
  }
  return { x: left, y: Math.max(...cards.map((c) => c.y + c.h)) + 50 }
}

export function actionLabel(a: Action) {
  switch (a.type) {
    case 'planWork':
      return 'Production plan · ' + a.steps.length + (a.steps.length === 1 ? ' task' : ' tasks')
    case 'designTool':
      return 'Design a custom tool'
    case 'editData':
      return 'Review game data'
    case 'editGame':
      return 'Edit current game'
    case 'navigate':
      return 'Open ' + views[a.space]
    case 'game':
      return Object.entries(a.settings)
        .map(([k, v]) => k + ' → ' + v)
        .join(', ')
    case 'theme':
      return 'Studio style · ' + [a.backdrop, a.accent, a.board].filter(Boolean).join(' / ')
    case 'doc':
      return 'Design doc · ' + a.title
    case 'note':
      return 'Canvas note · ' + a.title
    case 'beat':
      return 'Storyboard · ' + a.title
    case 'tool':
      return 'New tool · ' + a.tool.title
  }
}

export function sectionName(title: string) {
  return title
    .normalize('NFKC')
    .replace(/[\u200b\ufeff]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

export function applyPlan(p: Project, actions: Action[]) {
  let view: View | undefined, tool: string | undefined
  const patch: Partial<Project> = {}
  for (const a of actions) {
    if (a.type === 'planWork') throw Error('Review production tasks before adding them to the plan.')
    if (
      a.type === 'editGame' ||
      a.type === 'editData' ||
      a.type === 'designTool' ||
      ((p.activeGameId || p.concept) &&
        (a.type === 'tool' || (a.type === 'game' && Object.keys(a.settings).some((k) => k !== 'title'))))
    )
      throw Error('The game has changed. Ask Codex to edit the current game.')
    switch (a.type) {
      case 'game':
        patch.game = { ...p.game, ...patch.game, ...a.settings }
        if (a.settings.title) patch.name = a.settings.title
        break
      case 'theme':
        if (a.accent) patch.accent = a.accent
        if (a.board) patch.board = a.board
        if (a.backdrop) patch.backdrop = a.backdrop
        break
      case 'navigate':
        view = a.space
        break
      case 'tool':
        tool = uid()
        patch.tools = [...(patch.tools || p.tools), { id: tool, ...a.tool }]
        view = 'tools'
        break
      case 'doc': {
        const current = patch.sections || p.sections
        const name = sectionName(a.title)
        if (!name) throw Error('Choose a section title.')
        const matches = current.filter((x) => sectionName(x.title) === name)
        const locked = matches.find((s) => s.locked)
        if (locked) throw Error('“' + locked.title + '” is locked. Unlock this section to change it.')
        if (matches.length > 1)
          throw Error('More than one section has this name. Rename one in the design doc first.')
        const s = matches[0]
        patch.sections = s
          ? current.map((x) => (x === s ? { ...s, body: a.text, status: 'Proposed' } : x))
          : [...current, section(a.title, a.text)]
        break
      }
      case 'note': {
        const current = patch.cards || p.cards
        const n = note(a.title, a.text)
        patch.cards = [...current, { ...n, ...spaceFor(current, n.w, n.h), color: a.color || n.color }]
        break
      }
      case 'beat':
        patch.beats = [...(patch.beats || p.beats), { id: uid(), title: a.title, notes: a.text, image: '' }]
        break
    }
  }
  return { patch, view, tool }
}

export function fileData(file: File | Blob, limit = 1536, png = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const el = new Image()
    const url = URL.createObjectURL(file)
    el.onload = () => {
      URL.revokeObjectURL(url)
      const f = Math.min(1, limit / Math.max(el.naturalWidth, el.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, el.naturalWidth * f)
      canvas.height = Math.max(1, el.naturalHeight * f)
      canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height)
      resolve(png ? canvas.toDataURL('image/png') : canvas.toDataURL('image/webp', 0.86))
    }
    el.onerror = () => {
      URL.revokeObjectURL(url)
      reject(Error('Choose a readable image.'))
    }
    el.src = url
  })
}
export const chooseImage = async (file: File | undefined, cb: (image: string) => void) => {
  if (file)
    try {
      cb(await fileData(file))
    } catch (e) {
      alert((e as Error).message)
    }
}
export function download(data: string, filename: string, type = 'application/json') {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data], { type }))
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
