import type { Action, GameSettings, StudioRequest, StudioResult, Space } from './types.ts'
import { bound } from './validate.ts'
import { suggestTheme } from '../art/scenes.ts'
import { toolFor } from './tools.ts'

// These are local studio commands, deliberately not represented as model responses.
const colors: Record<string, string> = {
  red: '#c43928',
  coral: '#e96143',
  orange: '#e86521',
  gold: '#c28723',
  yellow: '#c9970c',
  green: '#22865e',
  forest: '#327357',
  sage: '#688467',
  teal: '#087e81',
  mint: '#38a991',
  blue: '#336ac0',
  ocean: '#216a8f',
  navy: '#283457',
  violet: '#7453c7',
  purple: '#8453b7',
  lavender: '#9780cb',
  pink: '#d6488a',
  rose: '#c45773',
  black: '#242124',
  charcoal: '#3c3f47',
  gray: '#747881',
  white: '#ffffff',
  cream: '#fff3dd',
  peach: '#ffb385',
  cyan: '#48c6d1',
}

function color(text: string) {
  const hex = text.match(/#([a-f0-9]{6}|[a-f0-9]{3})\b/)?.[1]
  if (hex)
    return (
      '#' +
      (hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex)
    )
  const key = text.match(new RegExp('\\b(' + Object.keys(colors).join('|') + ')\\b'))?.[0]
  if (key) return colors[key]
}

function tint(hex: string, alpha: number) {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(255 - alpha * (255 - parseInt(hex.slice(i, i + 2), 16)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

const kindName = { puzzle: 'puzzle', flight3d: '3D glider', flight2d: '2D flight game', platformer: 'platformer' }
function summarize({ project, context, game: g }: StudioRequest) {
  const premise = context?.split('\n')[0]?.trim()
  const details =
    g.kind === 'puzzle'
      ? 'The board is ' + Math.max(2, Math.floor(Math.sqrt(g.goal))) + ' tiles wide.'
      : 'The current run targets ' +
        g.goal +
        ' ' +
        (g.collectible || 'letter') +
        (g.goal > 1 ? 's' : '') +
        ' at ' +
        g.speed +
        '× speed and ' +
        g.gravity +
        '× gravity.'
  return [
    project + ' · ' + kindName[g.kind],
    premise && !/^[{[]/.test(premise) ? premise.slice(0, 320) : '',
    g.objective,
    details + ' World seed ' + g.seed + '.',
  ]
    .filter(Boolean)
    .join('\n')
}

const fields = {
  speed: 'speed|pace|velocity',
  gravity: 'gravity',
  turning: 'turning|steering|agility',
  boost: 'boost|turbo',
  density: 'density',
  goal: 'goal|target(?: count)?',
  seed: 'seed',
}

function gameChange(message: string, game: GameSettings) {
  const patch: Partial<GameSettings> = {}
  for (const text of message.split(/\s*(?:,|;|\band\b|\bthen\b)\s*/)) {
    if (/\bplatformer\b/.test(text)) patch.kind = 'platformer'
    else if (/\bpuzzle\b/.test(text)) patch.kind = 'puzzle'
    else if (/\b2d\b/.test(text)) patch.kind = 'flight2d'
    else if (/\b3d\b/.test(text)) patch.kind = 'flight3d'

    if (/\b(night|midnight|nighttime|moonlit|nightfall)\b/.test(text)) {
      patch.timeOfDay = 'night'
      patch.sky = '#253257'
    } else if (/\b(sunset|dusk|twilight|golden hour|sunrise|dawn|evening)\b/.test(text)) {
      patch.timeOfDay = 'sunset'
      patch.sky = '#fab286'
    } else if (/\b(day|daylight|daytime|morning|noon|midday)\b/.test(text)) {
      patch.timeOfDay = 'day'
      patch.sky = '#8cd9f5'
    }
    const paint = color(text)
    if (paint) {
      if (/\bsky\b/.test(text)) patch.sky = paint
      else if (/\b(accent|colou?r|glider|paint|player)\b/.test(text)) patch.accent = paint
    }
    if (/\b(randomi[sz]e|shuffle|new seed|new layout)\b/.test(text)) patch.seed = (game.seed + 7919) | 0
    const grid = text.match(/\b([2-5])\s*[x×]\s*\1\b/)
    if (grid) patch.goal = Number(grid[1]) ** 2

    const item = text.match(/\b(?:(\d+)\s+)?(gem|star|letter)s?\b/)
    if (item) {
      patch.collectible = item[2] as GameSettings['collectible']
      if (item[1]) patch.goal = bound('goal', Number(item[1]))
    }
    if (/\b(harder|tougher|challenging|easier|relaxed|chill)\b/.test(text)) {
      const value = /harder|tougher|challenging/.test(text) ? 1 : -1
      if ((patch.kind ?? game.kind) === 'puzzle')
        patch.goal = Math.min(5, Math.max(2, Math.floor(Math.sqrt(game.goal)) + value)) ** 2
      else {
        patch.speed = bound('speed', game.speed + value * 0.2)
        patch.goal = bound('goal', game.goal + value * 2)
      }
    }

    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      const param = new RegExp('\\b(?:' + fields[key] + ')\\b')
      let direction = 0
      if (key === 'speed' && /\b(faster|quicker|speed up|speed it up)\b/.test(text)) direction = 1
      if (key === 'speed' && /\b(slower|slow down|slow it down)\b/.test(text)) direction = -1
      if (key === 'gravity' && /\b(lighter|floatier|floaty|jump higher)\b/.test(text)) direction = -1
      if (key === 'gravity' && /\b(heavier|weightier)\b/.test(text)) direction = 1
      if (key === 'turning' && /\b(turn faster|sharper turns|tighter turns)\b/.test(text)) direction = 1
      if (key === 'speed' && /\bturn faster\b/.test(text)) direction = 0
      if (key === 'density' && /\bmore (?:trees|scenery|islands)\b/.test(text)) direction = 1
      if (key === 'density' && /\bfewer (?:trees|scenery|islands)\b/.test(text)) direction = -1
      const named = param.test(text)
      if (!named && !direction) continue
      const current = game[key] ?? 1
      if (!direction) {
        if (/\b(raise|more|up|increase|stronger|higher|double|twice)\b/.test(text)) direction = 1
        else if (/\b(reduce|lower|down|decrease|less|weaker|halve|half|cut)\b/.test(text)) direction = -1
      }
      const n = named
        ? text.match(new RegExp(param.source + '\\s*(?:(?:[:=]|to|at|by|of|is)\\s*)?(-?\\d*\\.?\\d+)(%?)'))
        : null
      const percent = text.match(/(\d+(?:\.\d+)?)\s*%/)
      let value: number | undefined
      if (n && (!direction || /\bto\b/.test(text))) value = Number(n[1]) / (n[2] ? 100 : 1)
      else if (direction) {
        if (/\b(half|halve)\b/.test(text)) value = current / 2
        else if (/\b(double|twice)\b/.test(text)) value = current * 2
        else if (percent) value = current * (1 + (direction * Number(percent[1])) / 100)
        else if (n) value = current + direction * Number(n[1])
        else value = current + direction * (key === 'goal' ? 1 : key === 'seed' ? 17 : 0.2)
      }
      if (value != null) patch[key] = bound(key, value)
    }
  }
  const kind = patch.kind ?? game.kind
  if (kind === 'puzzle') {
    delete patch.speed
    delete patch.gravity
    delete patch.collectible
    delete patch.density
  }
  if (!kind.startsWith('flight')) {
    delete patch.boost
    delete patch.turning
  }
  return patch
}

const views: [RegExp, Space, string][] = [
  [/\b(storyboard|mission[s]?)\b/, 'storyboard', 'storyboard'],
  [/\b(game bible|gdd|docs?|document)\b/, 'doc', 'design document'],
  [/\b(play|playtest|preview)\b/, 'play', 'playtest'],
  [/\b(art|palette|styles?)\b/, 'art', 'art direction'],
  [/\b(tools?|lab|workshop)\b/, 'tools', 'tools'],
  [/\b(canvas|board|ideas?)\b/, 'canvas', 'canvas'],
]

function strip(text: string) {
  return text.trim().replace(/^["“]|["”]$/g, '')
}

function copy(text: string, fallback: string) {
  const titled = text.match(/^([^:]{1,70}):\s*(.+)$/s)
  return { title: titled ? strip(titled[1]) : fallback, text: strip(titled ? titled[2] : text) }
}

function beatsFor(game: GameSettings): Action[] {
  const ideas = game.kind.startsWith('flight')
    ? [
        [
          'First dispatch',
          'Glide past the first beacon and pick up the sealed letter. Keep the route visible from takeoff.',
        ],
        ['Crosswind', 'Reveal a shortcut between two islands. Leave a wide route for cautious players.'],
        ['Home light', 'Turn toward a familiar light and make the final delivery before landing.'],
      ]
    : game.kind === 'platformer'
      ? [
          ['First jump', 'Use a bright pickup to mark a safe landing.'],
          ['The split', 'Offer a low, safe path and an upper shortcut across two narrow ledges.'],
          ['The return', 'Repeat the first jump in reverse. Reward a clean landing with the final collectible.'],
        ]
      : [
          ['First pattern', 'Introduce the smallest grid. Demonstrate the consequence of one move.'],
          ['The reversal', 'Ask the player to undo a familiar pattern on a larger grid.'],
          ['Quiet finish', 'Remove the hint and let the player discover the final move.'],
        ]
  return ideas.map(([title, text]) => ({ type: 'beat', title, text }))
}

export function localReply(req: StudioRequest): StudioResult {
  const original = req.message.trim().slice(0, 6000)
  const text = original.toLowerCase()
  const game = req.game
  const reply = (message: string, actions: Action[] = []): StudioResult => ({
    source: 'local',
    reply: (req.image ? 'Local commands can use your text only. ' : '') + message,
    actions,
  })
  if (
    /\b(summariz?e|summarise|summary|recap|describe my game|what (?:is|am i) (?:my game|building))\b/.test(text)
  ) {
    if (req.concept)
      return reply(
        [
          req.project,
          req.context?.split('\n')[0],
          'Still in preproduction. Choose Build game when you’re ready to prototype.',
        ]
          .filter(Boolean)
          .join('\n\n'),
      )
    return reply(req.currentGame || summarize(req))
  }
  if (/^(?:for the storyboard beat|review |explore this|how would you bring)/.test(text)) {
    const subject = original.match(/“(.{1,80}?)”/)?.[1] || req.focus?.slice(0, 80) || 'This idea'
    if (req.concept)
      return reply(
        'Describe the first choice the player will make. Add a storyboard beat or ask Codex to explore it.',
      )
    if (req.currentGame)
      return reply('Playtest “' + req.project + '” and check whether the goal is clear before the first input.')
    const test =
      game.kind === 'puzzle'
        ? 'Try the smallest grid first. Watch which move a new player makes without a hint.'
        : 'Start one approach before the moment. Can a new player spot the target? Try it again at a lower speed and compare.'
    return reply('A playtest for “' + subject + '”\n' + test)
  }
  if (
    !req.concept &&
    !req.currentGame &&
    /^(?:suggest|brainstorm|inspire|give me (?:some )?ideas|next steps|what should)/.test(text)
  ) {
    return reply(
      'One possible sequence for ' +
        req.project +
        '\n\n' +
        beatsFor(game)
          .map((beat, i) => ('text' in beat ? i + 1 + '. ' + beat.title + ' — ' + beat.text : ''))
          .join('\n') +
        '\n\nTry “Add three storyboard beats” to save these ideas.',
    )
  }
  if (/^(?:please )?(?:open|show|go to|take me to|switch to|launch|start|play(?:test)?\b)/.test(text)) {
    const view = views.find(([pattern]) => pattern.test(text))
    if (view) return reply('Open the ' + view[2] + '.', [{ type: 'navigate', space: view[1] }])
  }
  if (
    /\b(?:never|without|avoid|do not|don['’]t|should i|what if)\b/.test(text) &&
    !/\b(note|document|doc|gdd)\b/.test(text)
  ) {
    return reply(
      'No change proposed. Save this as a design rule with “Add a note about …” or connect Codex to explore alternatives.',
    )
  }

  const rename = original.match(
    /^(?:please )?(?:rename (?:(?:the|my) )?(?:game|project)(?: to)?|(?:set|change) (?:the )?(?:game )?title(?: to)?)\s+(.+)$/i,
  )
  if (rename)
    return reply('New project title.', [{ type: 'game', settings: { title: strip(rename[1]).slice(0, 95) } }])
  const doc =
    original.match(
      /^(?:please )?(?:add|put|save|write|record|append)\s+(.+?)\s+(?:to|in|into)\s+(?:(?:the|my)\s+)?(?:(?:game )?design )?(?:docs?|document|gdd|game bible)[.!]?$/is,
    ) ||
    original.match(
      /^(?:add|put|save|append|write)\s+(?:this )?(?:to|in|into)\s+(?:the |my )?(?:game )?(?:design )?(?:docs?|document|gdd|game bible)[:\s]+(.+)$/is,
    ) ||
    original.match(
      /^(?:(?:add|write|update|create|edit)\s+)?(?:(?:the|my|a)\s+)?(?:(?:game )?design )?(?:docs?|document|gdd|game bible)(?: section)?(?: about| for)?[:\s]+(.+)$/is,
    )
  if (doc) {
    const content = copy(doc[1], 'Design note · ' + strip(doc[1]).split(/\s+/).slice(0, 5).join(' '))
    return reply('Design document section drafted.', [
      { type: 'doc', title: content.title.slice(0, 95), text: content.text.slice(0, 5000) },
    ])
  }

  const paper = color(text.split(/\b(?:sticky|note|card)\b/)[0])
  const note =
    original
      .replace(/\b(?:[\w]+|#[\da-f]{6}) (?=(?:sticky|note|card)\b)/i, (word) =>
        color(word.toLowerCase()) ? '' : word,
      )
      .match(
        /^(?:(?:please )?(?:add|put|write|create|make|save|pin|leave)\s+)?(?:me )?(?:(?:a|an|new) )*(?:sticky(?: note)?|note|idea|card)(?: (?:to|on) (?:the )?(?:board|canvas))?(?: (?:saying|about|that|for|with|called))?[:\s]+(.+)$/is,
      ) || original.match(/^(?:add|pin|save|put)\s+(.+?)\s+(?:to|on)\s+(?:the |my )?(?:canvas|board)[.!]?$/is)
  if (note) {
    const card = copy(note[1], 'Idea')
    return reply('A new sticky note for the canvas.', [
      {
        type: 'note',
        ...card,
        text: card.text.slice(0, 300),
        ...(paper && /\b(?:sticky|note|card)\b/.test(text) ? { color: tint(paper, 0.28) } : {}),
      },
    ])
  }
  if (/^(what|why|how|should|where|when|do you|can i)\b/.test(text) || /\b(?:help|commands)\b/.test(text)) {
    return reply(
      req.concept || req.currentGame
        ? 'Try “Add a note about the goal”, “Open the storyboard”, or “Summarize my game”. Connect Codex for custom mechanics and visual feedback.'
        : 'Local commands work without a connection. Try “Add a note about the harbor”, “Create a lighting tool”, “Try a sunset sky”, “Add a delivery stop” or “Summarize my game”. Connect Codex for design advice and image review.',
    )
  }
  if (
    !req.concept &&
    !req.currentGame &&
    /\b(?:mission|quest|storyboard|story beats|delivery stop|story beat|waypoint)\b/.test(text) &&
    !/\b(tool|lab)\b/.test(text)
  ) {
    const detail = original.match(
      /(?:beat|stop|waypoint|mission|quest)(?: (?:called|at|about|named|for))?[:\s]+(.+)/i,
    )?.[1]
    const series =
      /\b(?:mission|quest|storyboard|beats|three|sequence)\b/.test(text) &&
      !/\b(?:a|one|single) (?:new )?(?:storyboard )?beat\b/.test(text)
    const beats = beatsFor(game)
    if (series && (!detail || /\b(3|three|sequence)\b/.test(text)))
      return reply(
        'A three-beat sequence for the storyboard. Capture each location in Playtest to make it a playable route.',
        beats,
      )
    const beat: Action = detail
      ? { type: 'beat', ...copy(detail, 'Next stop') }
      : game.kind.startsWith('flight')
        ? {
            type: 'beat',
            title: 'Lighthouse delivery',
            text: 'Approach from the water and circle the red roof. Drop a letter at the lantern before turning back.',
          }
        : beats[0]
    return reply('A new storyboard beat. Capture the spot in Playtest to attach a playable location.', [beat])
  }

  if (/\b(?:tools?|lab|desk|designer|tuner|panel|sliders?|simulator|workbench)\b/.test(text)) {
    if (req.concept) return reply('Design a custom tool in Tool workshop.', [{ type: 'navigate', space: 'tools' }])
    if (req.currentGame)
      return reply('Open Tool workshop to create a custom tool. Use Playtest to adjust your game’s controls.', [
        { type: 'navigate', space: 'tools' },
      ])
    const tool = toolFor(original, game)
    return tool
      ? reply(tool.title + ' pairs ' + tool.keys.join(', ') + ' with three presets to compare in Tools.', [
          { type: 'tool', tool },
        ])
      : reply(
          'Local tools use the current game’s controls. Try “Create a lighting tool” or specify controls like goal and seed.',
        )
  }
  if (/\b(theme|studio|board|workspace|interface|ui|canvas background|scenery|backdrop)\b/.test(text)) {
    let paint = color(text)
    if (!paint) {
      if (/sunset|dusk|warm|autumn/.test(text)) paint = '#dc6237'
      else if (/night|moon|space|cosmic/.test(text)) paint = '#6955b9'
      else if (/sea|sky|coast|cool/.test(text)) paint = '#22789e'
      else if (/botanic|garden|nature/.test(text)) paint = '#33825a'
    }
    const style = suggestTheme(text)
    const scenery =
      /\b(theme|scenery|backdrop)\b/.test(text) && (style.scene !== 'hills' || /\b(hills?|daylight)\b/.test(text))
        ? style.scene
        : undefined
    if (!paint && scenery && !/\b(backdrop|scenery)\b/.test(text)) paint = style.accent
    if (paint || scenery)
      return reply(
        scenery
          ? 'A new studio style. Your cover still takes priority.'
          : 'A studio color update. Game colors stay the same.',
        [
          {
            type: 'theme',
            ...(paint ? { accent: paint, board: tint(paint, 0.075) } : {}),
            ...(scenery ? { backdrop: scenery } : {}),
          },
        ],
      )
  }
  if (req.currentGame)
    return reply('Adjust the current game’s controls in Playtest or connect Codex for source edits.')
  if (req.concept)
    return reply(
      'Choose Build game to create a playable prototype with Codex. You can also add notes or work on your design document here.',
    )
  const settings = gameChange(text, game)
  if (Object.keys(settings).length) {
    const actions: Action[] = [{ type: 'game', settings }]
    if (req.mode === 'Autonomous' && /\b(playtest|play it|launch)\b/.test(text))
      actions.push({ type: 'navigate', space: 'play' })
    const values = Object.entries(settings)
      .map(([name, v]) => (name === 'timeOfDay' ? 'lighting' : name) + ' → ' + v)
      .join(', ')
    return reply(
      'Game settings · ' + values + (req.mode === 'Collaborator' ? '\nTry a run in Playtest to compare.' : ''),
      actions,
    )
  }
  return reply(
    'I couldn’t match this to a local command. Try “Create a lighting tool”, “Add a note about …” or “Open the storyboard”. Connect Codex for open-ended design work.',
  )
}
