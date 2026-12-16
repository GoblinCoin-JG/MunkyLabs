import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  BookmarkPlus,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Library,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { PanelProps, StudioTool } from '../types'
import { currentGame, uid } from '../model'
import { mission } from '../director/types'
import { Compare, Dialog, Picker, SavePreset, ToolEditor } from './Dialogs'
import { Ideas } from './ToolIdeas'
import { systemVersion } from '../book/watch'
import { ToolCatalog } from './ToolCatalog'
import type { AIStatus } from '../ai/types'
import { TemplateEditor, TemplateEntry } from './TemplateEditor'
import { levelId } from './levelDesign'
import { activeLevel } from '../engine/levels'
import { EditorPlans } from './EditorPlans'
import { GameEditor } from './GameEditor'
import { logicVersion, editorBrief, systemNames, suggestions, addEditorBrief, behaviorSuggestion } from './systems'
import { systemSummary, systemLimit } from '../engine/cartridge/systems'
import { Preview } from './Preview'
import { Controls } from './Controls'
import {
  adaptTool,
  controlsOnly,
  describe,
  initialTool,
  name,
  readLibrary,
  snapshot,
  valueOf,
  writeLibrary,
} from './tools'
import type { Tuning } from './tools'
import './workshop.css'

interface Props extends PanelProps {
  status: AIStatus
  connect: () => void
  initialTool?: string
  initialObject?: string
  onSelect?: (id: string) => void
  visualTool: (
    id: string,
    prompt?: string,
    image?: string,
    systemKey?: string,
    proposal?: string,
    inputs?: string[],
  ) => void
  editGame: (prompt: string) => void
  preparePlan: (prompt: string, key: string) => void
}

type Popup = 'pick' | 'new' | 'edit' | 'remove' | 'save' | 'library' | 'compare' | 'removePreset' | 'forget'

const headings: Record<Popup, string> = {
  pick: 'Project tools',
  new: 'New tool',
  edit: 'Edit tool',
  remove: 'Delete tool?',
  save: 'Save preset',
  library: 'My tool library',
  compare: 'Compare settings',
  removePreset: 'Delete preset?',
  forget: 'Remove from library?',
}

export function Workshop(props: Props) {
  const game = currentGame(props.project)
  if (props.project.concept)
    return (
      <div className="ws-root">
        <div className="ws-content">
          <EditorPlans key={props.project.id} {...props} prepare={props.preparePlan} />
          <VisualTools {...props} />
          <section className="ws-tools">
            <h3>Plan your first prototype</h3>
            <p>
              Explore an idea with a custom tool now. Once you build your game, you can connect its controls to the
              tool.
            </p>
            <button className="ws-btn" onClick={() => props.navigate('play')}>
              <ArrowUpRight /> Open game brief
            </button>
          </section>
        </div>
      </div>
    )
  const system = game?.systems?.find((s) => 'system/' + s.key === props.initialTool)
  if (game && system)
    return (
      <GameEditor
        {...props}
        game={game}
        system={system}
        back={() => props.navigate('tools')}
        create={() => props.visualTool('new-tool', editorBrief(game, system), undefined, system.key)}
      />
    )
  if (game)
    return (
      <div className="ws-root">
        <div className="ws-content">
          {!!game.systems?.length && (
            <section className="ws-tools">
              <h3>Editors for {game.title}</h3>
              <small>Change the game data and test it before applying.</small>
              <div className="gs-suggestions">
                {game.systems.map((s) => (
                  <button key={s.key} onClick={() => props.navigate('tools', 'system/' + s.key)}>
                    <span>
                      {systemNames[s.kind]} <ArrowUpRight />
                    </span>
                    <strong>{s.title}</strong>
                    <small>{systemSummary(s)}</small>
                  </button>
                ))}
              </div>
            </section>
          )}
          <VisualTools
            {...props}
            ideas={
              <Ideas
                key={[game.id, logicVersion(game), ...(game.systems || []).map(systemVersion)].join('/')}
                game={game}
                project={props.project}
                update={props.update}
                connected={props.status.available}
                connect={props.connect}
                prepare={(idea, brief) => {
                  if (idea.type === 'editor') props.editGame(brief)
                  else
                    props.visualTool(
                      'new-tool',
                      brief,
                      undefined,
                      brief ? idea.system : undefined,
                      undefined,
                      brief ? idea.inputs : undefined,
                    )
                }}
              />
            }
          />
          <EditorPlans key={props.project.id} {...props} prepare={props.preparePlan} />
          {(game.systems?.length || 0) < systemLimit && (
            <section className="ws-tools">
              <h3>Add a game editor</h3>
              <small>
                Choose a starting point to prepare a Codex request. Applying the game revision adds its editor to
                Project tools.
              </small>
              <div className="gs-suggestions">
                {[
                  ...suggestions(game),
                  ...(!game.systems?.some((s) => s.kind === 'behavior') ? [behaviorSuggestion(game)] : []),
                ].map((item) => (
                  <button key={item.name} onClick={() => props.editGame(addEditorBrief(game, item))}>
                    <span>
                      {systemNames[item.kind]} <ArrowUpRight />
                    </span>
                    <strong>{item.name}</strong>
                    <small>{item.detail}</small>
                  </button>
                ))}
                <button
                  onClick={() =>
                    props.editGame(
                      'Add an editor to ' +
                        game.title +
                        '. Connect its editable data to actual gameplay and preserve the rest of the game. I want to edit ',
                    )
                  }
                >
                  <span>
                    Custom <Sparkles />
                  </span>
                  <strong>Describe your own</strong>
                  <small>Choose the part of the game you want to edit visually.</small>
                </button>
              </div>
            </section>
          )}
          <section className="ws-tools">
            <h3>{game.title}</h3>
            <p>{game.description}</p>
            {!!game.controls.length && (
              <p>Adjustable settings include {game.controls.map((c) => c.label).join(', ')}.</p>
            )}
            <div className="ws-row">
              <button className="ws-btn" onClick={() => props.navigate('play')}>
                <SlidersHorizontal /> Playtest & tune game
              </button>
              {!!game.controls.length && (
                <button
                  className="ws-btn"
                  onClick={() =>
                    props.visualTool(
                      'new-tool',
                      'Design a visual tuning tool for ' +
                        game.title +
                        '. Show how changing these settings affects play. Match the key, range, step and current value of each control so I can connect the tool to the game.\n' +
                        game.controls
                          .map(
                            (c) =>
                              c.label +
                              ' (' +
                              c.key +
                              '), range ' +
                              c.min +
                              ' to ' +
                              c.max +
                              ', step ' +
                              c.step +
                              ', current ' +
                              c.value,
                          )
                          .join('\n'),
                    )
                  }
                >
                  <Sparkles /> Design a matching tool
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    )
  if (props.initialTool === levelId(props.project.game.kind)) return <TemplateEditor {...props} />
  return <Workspace {...props} key={props.project.id + props.project.game.kind} />
}

function VisualTools({
  project,
  visualTool,
  ideas,
}: Pick<Props, 'project' | 'visualTool'> & { ideas?: React.ReactNode }) {
  return (
    <section className="ws-tools">
      <div className="ws-row">
        <div>
          <h3>Custom tools</h3>
          <small>Design a visual editor or simulation for {project.name} with Codex.</small>
        </div>
        {ideas}
        <button className="ws-btn ws-primary" onClick={() => visualTool('new-tool')}>
          <Sparkles /> New custom tool
        </button>
      </div>
      <ToolCatalog project={project} open={visualTool} />
    </section>
  )
}

function Workspace({
  project,
  update,
  navigate,
  ask,
  initialTool: requested,
  onSelect,
  visualTool,
  preparePlan,
  status,
  connect,
  jump,
}: Props) {
  const [selection, setSelection] = useState(requested)
  useEffect(() => {
    if (requested !== 'create-tool') setSelection(requested)
  }, [requested])
  const [popup, setPopup] = useState<Popup | null>(null)
  const [library, setLibrary] = useState<StudioTool[]>([])
  const [forget, setForget] = useState<StudioTool>()
  const [notice, notify] = useState('')
  const [trash, setTrash] = useState(-1)
  const [draft, setDraft] = useState<Tuning>({})
  const base = project.game
  const available = useMemo(() => {
    const list = project.tools.map((t) => adaptTool(t, base.kind)).filter((t): t is StudioTool => !!t)
    return list.length ? list : [initialTool(base.kind)]
  }, [project.tools, base.kind])
  const tool = available.find((t) => t.id === selection || t.title === selection) || available[0]
  const saved = project.tools.some((t) => t.id === tool.id)
  const preview = useMemo(() => ({ ...base, ...controlsOnly(tool.keys, draft) }), [base, tool, draft])
  // A world seed may enable a different set of storyboard waypoints.
  const scene = useMemo(() => {
    if (base.seed === preview.seed) return preview
    return { ...preview, waypoints: mission(project.beats, preview) }
  }, [preview, base.seed, project.beats])
  const dirty = tool.keys.some((k) => valueOf(k, base) !== valueOf(k, preview))
  const summary = tool.keys
    .map((k) => name(k, base.kind) + ' ' + describe(k, valueOf(k, preview), base.kind))
    .join(', ')
  const matches = tool.presets.findIndex((p) => {
    const values = { ...base, ...p.settings }
    return tool.keys.every((k) => valueOf(k, values) === valueOf(k, preview))
  })

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 3000)
    return () => clearTimeout(id)
  }, [notice])

  // Never carry a pending edit across tools or override an external (e.g.
  // Codex or history) change to settings with a stale draft.
  const gameState = JSON.stringify(base)
  useEffect(() => {
    setDraft({})
    setPopup(null)
  }, [tool.id, gameState])

  useEffect(() => {
    if (requested === 'create-tool') {
      setPopup('new')
      onSelect?.(tool.id)
    }
  }, [requested])

  function close() {
    setPopup(null)
  }
  function select(t: StudioTool) {
    setSelection(t.id)
    onSelect?.(t.id)
    close()
  }

  function persist(next: StudioTool, reason: string) {
    const tools = project.tools.some((t) => t.id === next.id)
      ? project.tools.map((t) => (t.id === next.id ? next : t))
      : [...project.tools, next]
    update({ tools }, reason)
    select(next)
  }

  const conflict = (title: string) =>
    available.some((t) => t.title.toLowerCase() === title.toLowerCase() && !(popup === 'edit' && t.id === tool.id))

  function copy(t: StudioTool, importing = false) {
    let title = t.title,
      count = 1
    while (conflict(title)) title = t.title + ' (' + ++count + ')'
    persist({ ...t, id: uid(), title }, (importing ? 'Imported ' : 'Duplicated ') + title)
    notify(importing ? 'Imported to ' + project.name : 'Tool duplicated')
  }

  function apply() {
    if (!dirty) return
    const label = matches >= 0 ? tool.presets[matches].label : summary
    update({ game: preview }, 'Applied ' + tool.title + ' · ' + label)
    setDraft({})
    notify('Applied to ' + project.name)
  }

  function manageLibrary(action: 'open' | 'save' | 'delete') {
    try {
      const list = readLibrary()
      if (action === 'open') {
        setLibrary(list)
        setPopup('library')
      } else if (action === 'save') {
        // Save independent copies. Editing a project tool does not mutate the library.
        writeLibrary([{ ...tool, id: uid() }, ...list])
        notify('Saved a copy to your library')
      } else if (forget) {
        const next = list.filter((t) => t.id !== forget.id)
        writeLibrary(next)
        setLibrary(next)
        setPopup('library')
      }
    } catch {
      close()
      notify('Library unavailable. Check browser storage.')
    }
  }

  return (
    <div className="ws-root">
      <div className="ws-content">
        <TemplateEntry project={project} navigate={navigate} />
        <VisualTools project={project} visualTool={visualTool} />
        <EditorPlans
          project={project}
          update={update}
          jump={jump}
          navigate={navigate}
          prepare={preparePlan}
          status={status}
          connect={connect}
        />
        <header className="ws-bar">
          <button className="ws-title" title="Choose tool" onClick={() => setPopup('pick')}>
            <span className="ws-symbol">
              <SlidersHorizontal />
            </span>
            <b>{tool.title}</b>
            <ChevronDown />
          </button>
          <div>
            <button className="ws-btn" onClick={() => manageLibrary('open')}>
              <Library />
              Library
            </button>
            <button className="ws-btn" onClick={() => setPopup('new')}>
              <Plus />
              New tuning tool
            </button>
          </div>
        </header>
        {base.level?.kind === base.kind && (
          <p className="ld-alert">
            {activeLevel(preview)
              ? 'This preview uses your custom level. The seed still controls the scenery.'
              : 'This size uses a generated level. Your custom layout returns at its saved size.'}
          </p>
        )}
        <div className="ws-grid">
          <div className="ws-game">
            <Preview
              key={base.kind}
              game={scene}
              busy={!!popup}
              ask={ask}
              prompt={
                'Review this ' + tool.title + ' preview with ' + summary + '. How would you improve the game?'
              }
            />
            <div className="ws-under">
              <button
                className="ws-link"
                onClick={() => ask('Create a tuning tool for ' + project.name + ' to experiment with ')}
              >
                <Sparkles />
                Ask Codex to tune
              </button>
              <button
                className="ws-link"
                onClick={() => {
                  apply()
                  navigate('play')
                }}
              >
                {dirty ? 'Apply & playtest' : 'Open playtest'}
                <ArrowUpRight />
              </button>
            </div>
          </div>

          <section className="ws-tune">
            <div className="ws-row">
              <h3>Controls</h3>
              <div>
                <button
                  className="ws-icon"
                  title="Edit tool"
                  aria-label="Edit tool"
                  onClick={() => setPopup('edit')}
                >
                  <Pencil />
                </button>
                <button
                  className="ws-icon"
                  title="Duplicate tool"
                  aria-label="Duplicate tool"
                  onClick={() => copy(tool)}
                >
                  <Copy />
                </button>
                <button
                  className="ws-icon"
                  title="Save to library"
                  aria-label="Save to library"
                  onClick={() => manageLibrary('save')}
                >
                  <BookmarkPlus />
                </button>
                {saved && (
                  <button
                    className="ws-icon"
                    title="Delete tool"
                    aria-label="Delete tool"
                    onClick={() => setPopup('remove')}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            </div>
            <Controls
              keys={tool.keys}
              base={base}
              game={preview}
              tune={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            />
            <div className="ws-actions">
              <button
                className="ws-btn"
                title="Discard preview changes"
                aria-label="Discard preview changes"
                disabled={!dirty}
                onClick={() => setDraft({})}
              >
                <RotateCcw />
              </button>
              <button className="ws-btn ws-primary" disabled={!dirty} onClick={apply}>
                <Check />
                Apply to game
              </button>
            </div>
            <small>
              {dirty
                ? 'Preview only. Apply before leaving to keep these changes.'
                : 'Adjust a control or try a preset to preview changes.'}
            </small>
          </section>

          <section className="ws-presets">
            <div className="ws-row">
              <h3>Presets</h3>
              <div>
                <button className="ws-link" onClick={() => setPopup('compare')}>
                  <Columns2 />
                  Compare
                </button>
                <button className="ws-link" onClick={() => setPopup('save')}>
                  <Plus />
                  Save preset
                </button>
              </div>
            </div>
            {!tool.presets.length && (
              <button className="ws-empty" onClick={() => setPopup('save')}>
                <Plus />
                Save your first preset
              </button>
            )}
            {tool.presets.map((preset, i) => {
              const keys = tool.keys.filter((k) => preset.settings[k] !== undefined)
              const values = keys.map(
                (k) => name(k, base.kind) + ' ' + describe(k, valueOf(k, preset.settings), base.kind),
              )
              return (
                <div key={i} className={'ws-preset' + (matches === i ? ' selected' : '')}>
                  <button
                    className="ws-open"
                    title={values.join(' · ')}
                    aria-pressed={matches === i}
                    onClick={() => setDraft(controlsOnly(tool.keys, preset.settings))}
                  >
                    <span className="ws-index">
                      {matches === i ? <Check /> : (i + 1).toString().padStart(2, '0')}
                    </span>
                    <span>
                      <b>{preset.label}</b>
                      <small>{values.join(' · ')}</small>
                    </span>
                  </button>
                  <button
                    className="ws-icon"
                    title="Delete preset"
                    aria-label={'Delete preset ' + preset.label}
                    onClick={() => {
                      setTrash(i)
                      setPopup('removePreset')
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              )
            })}
          </section>
        </div>
      </div>

      {notice && (
        <div role="status" className="ws-notice">
          {notice}
        </div>
      )}
      {popup && (
        <Dialog key={popup} heading={headings[popup]} close={close}>
          {popup === 'pick' && <Picker list={available} current={tool.id} game={base} open={select} />}
          {popup === 'library' && (
            <Picker
              list={library}
              current={tool.id}
              game={base}
              library
              open={(t) => copy(t, true)}
              remove={(t) => {
                setForget(t)
                setPopup('forget')
              }}
            />
          )}
          {popup === 'forget' && forget && (
            <>
              <p>Remove “{forget.title}” from your library? Project copies will remain available.</p>
              <footer>
                <button className="ws-btn" onClick={() => setPopup('library')}>
                  Cancel
                </button>
                <button className="ws-btn ws-danger" onClick={() => manageLibrary('delete')}>
                  Remove
                </button>
              </footer>
            </>
          )}
          {popup === 'new' && (
            <button className="ws-btn" onClick={() => visualTool('new-tool')}>
              <Sparkles /> New custom tool
            </button>
          )}
          {(popup === 'new' || popup === 'edit') && (
            <ToolEditor
              edit={popup === 'edit' ? tool : undefined}
              game={base}
              save={(t) => persist(t, (popup === 'new' ? 'Created ' : 'Updated ') + t.title)}
              cancel={close}
              conflict={conflict}
            />
          )}
          {popup === 'save' && (
            <SavePreset
              presets={tool.presets}
              cancel={close}
              save={(label) => {
                const preset = { label, settings: snapshot(tool.keys, preview) }
                persist({ ...tool, presets: [...tool.presets, preset] }, 'Saved ' + label + ' in ' + tool.title)
                notify('Preset saved')
              }}
            />
          )}
          {popup === 'compare' && (
            <Compare
              tool={tool}
              game={preview}
              base={base}
              load={(values) => {
                setDraft(controlsOnly(tool.keys, values))
                close()
              }}
            />
          )}
          {popup === 'remove' && (
            <>
              <p>
                Remove “{tool.title}” and its presets from {project.name}? Game settings will be preserved.
              </p>
              <footer>
                <button className="ws-btn" onClick={close}>
                  Cancel
                </button>
                <button
                  className="ws-btn ws-danger"
                  onClick={() => {
                    update({ tools: project.tools.filter((t) => t.id !== tool.id) }, 'Deleted ' + tool.title)
                    const fallback = available.find((t) => t.id !== tool.id) || initialTool(base.kind)
                    select(fallback)
                    setDraft({})
                  }}
                >
                  Delete tool
                </button>
              </footer>
            </>
          )}
          {popup === 'removePreset' && (
            <>
              <p>
                Delete “{tool.presets[trash]?.label}” from {tool.title}?
              </p>
              <footer>
                <button className="ws-btn" onClick={close}>
                  Cancel
                </button>
                <button
                  className="ws-btn ws-danger"
                  onClick={() => {
                    persist(
                      { ...tool, presets: tool.presets.filter((_, i) => i !== trash) },
                      'Removed preset from ' + tool.title,
                    )
                  }}
                >
                  Delete preset
                </button>
              </footer>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
