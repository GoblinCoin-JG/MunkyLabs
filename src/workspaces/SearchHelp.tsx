import {
  Children,
  Fragment,
  isValidElement,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { ArrowUpRight, Search, X, type LucideIcon } from 'lucide-react'
import { toolConnections } from '../workshop/connections'
import { currentGame } from '../model'
import type { Project } from '../types'
import { missionKey, readMission } from '../director/mission'
import { interactionData } from '../workshop/interactions'
import { storyTables } from '../canvas/storyData'
import { systemNames, type Build } from '../workshop/systems'
import { systemSummary, type GameSystem } from '../engine/cartridge/systems'
import './helpSearch.css'

type TopicProps = { title: string; icon: LucideIcon; children: ReactNode; first?: boolean }
export function Topic({ title, icon: Icon, children, first }: TopicProps) {
  return (
    <details open={first || undefined}>
      <summary>
        <Icon size={17} />
        {title}
      </summary>
      <div>{children}</div>
    </details>
  )
}

const how: Record<GameSystem['kind'], string> = {
  fields: 'Change a rule, color, switch or setting. Use Test in game to see how it affects play.',
  path: 'Drag a waypoint or edit its coordinates. Use Spreadsheet to match rows, or Balance values to try a progression.',
  table:
    'Edit a row or move it in the list. Use Spreadsheet to update matching rows. Balance values adjusts several numbers together.',
  grid: 'Select a tile and paint the board. Plan a map can check routes and suggest how to connect two points.',
  stage:
    'Select an object, drag it into position and use the handles to resize or rotate it. Choose Animate object to add a path.',
  scene:
    'Select an object and drag it in Top view. Use Arrange objects for groups or Animate object to add a path.',
  behavior:
    'Choose a state to edit a timer or event. Try behavior lets you follow transitions before playing the game.',
}
function words(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (isValidElement<{ children?: ReactNode }>(node)) return words(node.props.children)
  if (Array.isArray(node)) return node.map(words).join(' ')
  return ''
}
// Conditional groups can put instructions and buttons inside fragments.
// Flatten just those groups. Keep the inline labels inside each paragraph.
function entries(nodes: ReactNode): ReactNode[] {
  return Children.toArray(
    Children.map(nodes, (node) =>
      isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment
        ? entries(node.props.children)
        : node,
    ),
  )
}
const simplified = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s\p{P}]+/gu, ' ')
    .trim()
const labels = (s: GameSystem) => (s.kind === 'grid' ? s.tiles : s.fields).map((f) => f.label)
function instruction(s: GameSystem, game?: Build) {
  if (s.kind === 'table' && game) {
    if (interactionData(game)?.rules.key === s.key)
      return 'Choose an object or a role, then assign an action, points and any requirements. Test in game before applying.'
    if ((s.key === 'storyScenes' || s.key === 'storyChoices') && storyTables(game))
      return s.key === 'storyScenes'
        ? 'Edit the scene text and illustration. Test a route to see what the player can reach.'
        : 'Set the destination for each choice. Add markers or requirements, then test a route.'
    if (s.key === missionKey && readMission(s))
      return 'Edit each objective, trigger and outcome. Change the order and prerequisites in Storyboard, then sync the revised mission.'
    if (!s.fields.some((f) => f.type === 'number'))
      return 'Edit a row or move it in the list. Use Spreadsheet to update matching rows. Test the draft before applying.'
  }
  return how[s.kind]
}
type Props = {
  children: ReactNode
  project?: Project
  active?: string
  custom?: string
  go: (system: GameSystem) => void
  openTool: (id: string) => void
}
export function SearchHelp({ children, project, active, custom, go, openTool }: Props) {
  const game = project && currentGame(project)
  const data = useMemo(
    () => (game?.systems || []).map((s) => ({ s, tip: instruction(s, game), fields: labels(s) })),
    [game],
  )
  const connections = useMemo(
    () =>
      project
        ? (project.cartridges || [])
            .filter((t) => t.kind === 'tool')
            .map((tool) => ({ tool, ...toolConnections(project, tool) }))
        : [],
    [project],
  )
  const [query, search] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const topics = useMemo(
    () =>
      Children.toArray(children)
        .filter(
          (child): child is ReactElement<TopicProps> => isValidElement<TopicProps>(child) && child.type === Topic,
        )
        .map(({ props }) => {
          const elements = entries(props.children)
          const rows = elements.filter((n) => isValidElement(n) && (n.type === 'p' || n.type === 'dl'))
          const actions = elements.filter((n) => !rows.includes(n))
          return { props, rows: rows.map((n) => ({ node: n, text: simplified(words(n)) })), actions }
        })
        .sort((a, b) => Number(!!b.props.first) - Number(!!a.props.first)),
    [children],
  )
  const request = query.trim() === '?' ? 'keyboard shortcuts' : simplified(query)
  const terms = request.split(' ').filter(Boolean)
  const matches = (text: string) => terms.every((term) => text.includes(term))
  const editors = data.filter(({ s, tip, fields }) =>
    request
      ? matches(simplified([s.title, systemNames[s.kind], tip, s.description, ...fields].join(' ')))
      : active === s.key,
  )
  const tools = connections.filter(({ tool, access, state }) =>
    request
      ? matches(simplified([tool.title, tool.description, 'Custom tool', state, ...access].join(' ')))
      : custom === tool.id,
  )
  const results = topics.flatMap(({ props, rows, actions }) => {
    if (!request) return [<Topic key={props.title} {...props} />]
    const title = simplified(props.title)
    const whole = matches(title)
    const selected = rows.filter((row) => whole || matches(row.text))
    if (!selected.length) {
      const related = rows.filter((row) => matches(title + ' ' + row.text))
      selected.push(...related)
    }
    const shortcuts = selected.length ? actions : actions.filter((action) => matches(simplified(words(action))))
    if (!selected.length && !shortcuts.length) return []
    return [
      <Topic key={'hit/' + props.title} {...props} first>
        {selected.map((r) => r.node)}
        {shortcuts}
      </Topic>,
    ]
  })
  const total = editors.length + results.length + tools.length
  function change(text: string) {
    search(text)
    const dialog = input.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }
  return (
    <>
      <div className="gh-search">
        <Search />
        <input
          ref={input}
          type="search"
          aria-label="Search help"
          placeholder="Search help or a game editor…"
          value={query}
          maxLength={140}
          onChange={(e) => change(e.target.value)}
        />
        {query && (
          <button
            aria-label="Clear help search"
            onClick={() => {
              change('')
              input.current?.focus()
            }}
          >
            <X />
          </button>
        )}
      </div>
      {!!request && (
        <small role="status" className="gh-count">
          {total
            ? total + (total === 1 ? ' result' : ' results')
            : 'No matching help. Try a shorter search or a field name.'}
        </small>
      )}
      {editors.map(({ s, tip, fields }) => (
        <article key={s.key} className="gh-match">
          <small>
            {systemNames[s.kind]} · {systemSummary(s)}
          </small>
          <strong>{s.title}</strong>
          <p>{tip}</p>
          {!!fields.length && (
            <small>
              {s.kind === 'grid' ? 'Tiles' : 'Fields'} · {fields.join(' · ')}
            </small>
          )}
          <button className="ml-link" onClick={() => go(s)}>
            {active === s.key ? 'Return to ' : 'Go to '}
            {s.title}
            <ArrowUpRight size={14} />
          </button>
        </article>
      ))}
      {tools.map(({ tool, state, access, problem, revisit }) => (
        <article key={'tool/' + tool.id} className="gh-match">
          <small>Custom tool · {state}</small>
          <strong>{tool.title}</strong>
          <p>{tool.description}</p>
          {access.map((line) => (
            <small key={line}>{line}</small>
          ))}
          {problem ? (
            <p>Check the missing connection before applying changes to the game.</p>
          ) : (
            revisit && <p>The game has changed. Check how this tool calculates its results.</p>
          )}
          <button className="ml-link" onClick={() => openTool(tool.id)}>
            {custom === tool.id ? 'Return to ' : 'Go to '}
            {tool.title}
            <ArrowUpRight size={14} />
          </button>
        </article>
      ))}
      {results}
    </>
  )
}
