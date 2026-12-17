import { codexSummary } from './ai/codexModels'
import { useChatMenu } from './navigation'
import { taskBrief } from './book/production'
import { taskTicket } from './book/taskTicket'
import { useBrief } from './custom/useBrief'
import { chatRequest } from './ai/chat'
import { chatInputs } from './ai/validate'
import type { Category } from './ai/sharing'
import { RequestPreview, previewGeneration } from './ai/RequestPreview'
import { flushSync } from 'react-dom'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { reviewData, targetFor, matchingSystem } from './ai/data'
import { editorBrief, addEditorBrief, suggestions as editorSuggestions, displayValue } from './workshop/systems'
import { systemLimit } from './engine/cartridge/systems'
import type { PanelProps, Message, View } from './types'
import { type GameEdit } from './custom/context'
import { findPreview, previewBase, startPreview } from './custom/previews'
import { currentGame, actionLabel, applyPlan, chooseImage, uid } from './model'
import { askStudio, prepareChat, type AIStatus, type Action } from './ai'
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  Plus,
  PanelRightClose,
  Sunset,
  Wind,
  Clapperboard,
  SlidersHorizontal,
  MessageSquarePlus,
  Paperclip,
  X,
  UsersRound,
  Square,
  Command,
  Orbit,
  FileText,
  Ellipsis,
  Image as ImageIcon,
  Info,
  PanelTop,
  Palette,
  CheckCheck,
} from 'lucide-react'
import { CodexLogo, Icon, Modal } from './ui'
import './chat.css'
const DataReview = lazy(() => import('./workshop/SystemReview').then((m) => ({ default: m.SystemReview })))
const modes = [
  { name: 'Executor', Icon: Command, detail: 'Apply direct instructions immediately.' },
  { name: 'Collaborator', Icon: UsersRound, detail: 'Review proposals before applying them.' },
  { name: 'Autonomous', Icon: Orbit, detail: 'Delegate decisions and apply plans automatically.' },
] as const
export type Draft = { text: string; image?: string }
interface Props extends PanelProps {
  editGame: (prompt?: string, proposal?: GameEdit, image?: string) => void
  visualTool: (prompt: string, image?: string, system?: string, proposal?: string, inputs?: string[]) => void
  space: View
  systemKey?: string
  selected: string
  clear: () => void
  close: () => void
  status: AIStatus
  settings: () => void
  draft: Draft
  onTool: (id: string) => void
  visible: boolean
  focusRequest?: { message?: string }
}
function message(id: string, text: string, role: Message['role']): Message {
  return { id, text, role }
}
function describe(a: Action, kept?: number[]) {
  if (a.type === 'planWork')
    return a.steps
      .map((s, i) => i + 1 + '. ' + s.title + (kept && !kept.includes(i + 1) ? ' · Skipped' : ''))
      .join('\n')
  if (a.type === 'editData')
    return (
      a.system +
      ' · ' +
      a.changes
        .slice(0, 3)
        .map((c) =>
          [
            c.system || '',
            c.row ? 'Row ' + c.row : '',
            c.field || 'Column ' + c.column,
            displayValue(c.before) + ' → ' + displayValue(c.value),
          ]
            .filter(Boolean)
            .join(' · '),
        )
        .join(' | ') +
      (a.changes.length > 3 ? ' · +' + (a.changes.length - 3) + ' more' : '')
    )
  if (a.type === 'designTool') return a.system ? 'Game data · ' + a.system : 'Independent tool'
  if (a.type === 'tool') return a.tool.keys.join(', ')
  if (a.type === 'beat' || a.type === 'note' || a.type === 'doc') return a.text
}
function rich(text: string) {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((s, i) => (s.startsWith('**') && s.endsWith('**') ? <b key={i}>{s.slice(2, -2)}</b> : s))
}
export function Chat(props: Props) {
  const {
    project: p,
    update,
    space,
    navigate,
    selected,
    clear,
    close,
    status,
    settings,
    draft,
    onTool,
    visible,
  } = props
  const game = currentGame(p)
  const editing = space === 'tools' ? game?.systems?.find((s) => s.key === props.systemKey) : undefined
  const primary = editing || game?.systems?.[0]
  const [review, inspect] = useState<ReturnType<typeof reviewData> & { id: string }>()
  const latest = useRef(props)
  latest.current = props
  const current = space === 'canvas' ? p.cards.find((c) => c.id === selected) : null
  const [menu, open] = useState<'mode' | 'reset' | 'chat' | 'add' | null>(null),
    [attachment, attach] = useState<string>()
  const menuList = useChatMenu(menu, open)
  const composer = useBrief(p.id, 'chat', undefined, '')
  const { text: input, edit: type } = composer
  const contents = useRef({ input, attachment })
  contents.current = { input, attachment }
  const last = p.messages.at(-1)
  const waitingForReply = last?.role === 'user' ? last : undefined
  const [busy, wait] = useState(false),
    [error, warn] = useState(''),
    [expand, preview] = useState('')
  const list = useRef<HTMLDivElement>(null),
    text = useRef<HTMLTextAreaElement>(null),
    file = useRef<HTMLInputElement>(null),
    abort = useRef<AbortController | null>(null)
  const m = modes.find((a) => a.name === p.mode) || modes[1]
  useEffect(() => {
    if (
      draft.text ||
      draft.image ||
      (props.visible && document.activeElement?.getAttribute('aria-label') === 'Discuss in Codex')
    ) {
      if (!input.trim() || input === draft.text) type(draft.text)
      else composer.replace(draft.text)
      attach(draft.image)
      text.current?.focus()
    }
  }, [draft])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (list.current && p.messages.length) list.current.scrollTop = list.current.scrollHeight
  }, [p.messages.length, busy, error, visible])
  useEffect(() => {
    if (!props.focusRequest || !visible) return
    const id = props.focusRequest.message
    const entry = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-proposal]') || []).find(
      (el) => el.dataset.proposal === id,
    )
    if (!entry) {
      text.current?.focus()
      return
    }
    entry.scrollIntoView({ block: 'center' })
    entry.focus({ preventScroll: true })
  }, [props.focusRequest])
  useEffect(() => {
    if (text.current) {
      text.current.style.height = 'auto'
      text.current.style.height = Math.min(150, Math.max(54, text.current.scrollHeight)) + 'px'
    }
  }, [input])
  function execute(msg: Message, history: Message[], reason: string) {
    const { patch, view, tool } = applyPlan(latest.current.project, msg.actions || [])
    latest.current.update(
      { ...patch, messages: history.map((x) => (x.id === msg.id ? { ...x, applied: true } : x)) },
      reason,
      patch.game ? 'Before Codex edit' : undefined,
    )
    if (tool) onTool(tool)
    else if (view) navigate(view)
  }
  function proposalInput(user: Message, msg: Message) {
    return {
      message: user.text,
      image: user.image,
      previous: game,
      proposal: msg.id,
      base: previewBase(p, undefined, game),
    }
  }
  async function previewEdit(msg: Message) {
    if (busy) return
    if (!status.available) return settings()
    const user = p.messages[p.messages.indexOf(msg) - 1]
    if (user?.role !== 'user') return warn('Ask Codex for a new edit to this game.')
    warn('')
    const existing = findPreview(p.id)
    if (existing?.draft || existing?.abort) {
      if (existing.proposal !== msg.id)
        return warn(
          'Finish or discard the current preview before trying this suggestion. Open View generation to review it.',
        )
      props.editGame('', { id: uid() })
      return
    }
    startPreview(p, proposalInput(user, msg))
    props.editGame('', { id: uid() })
  }
  function chooseProposal(msg: Message) {
    warn('')
    const action = msg.actions?.[0]
    try {
      if (action?.type === 'planWork') return navigate('doc', undefined, 'production/review/' + msg.id)
      if (action?.type === 'editGame') return void previewEdit(msg)
      if (action?.type === 'editData') return inspect({ ...reviewData(game, action, msg.target), id: msg.id })
      if (action?.type === 'designTool') {
        const user = p.messages[p.messages.indexOf(msg) - 1]
        if (user?.role !== 'user') throw Error('Describe the tool you would like to create.')
        const existing = findPreview(p.id, 'new-tool')
        if (existing?.draft || existing?.abort) {
          if (existing.proposal !== msg.id)
            throw Error('Review the current tool preview first. It’s available under View generation.')
          props.visualTool('', undefined, action.system, msg.id)
          return
        }
        const selected = action.system ? matchingSystem(game, action, msg.target) : undefined
        props.visualTool(user.text, user.image, selected?.key, msg.id, action.inputs)
        return
      }
      execute(msg, p.messages, 'Applied · ' + msg.actions!.map(actionLabel).join(', '))
    } catch (e) {
      warn((e as Error).message)
    }
  }
  function question(prompt: string, keep: boolean) {
    const next = {
      ...message(uid(), prompt.trim(), 'user'),
      image: keep ? undefined : attachment || current?.image,
      context: keep ? undefined : current?.title,
    }
    const retry =
      waitingForReply &&
      waitingForReply.text === next.text &&
      waitingForReply.image === next.image &&
      waitingForReply.context === next.context
    const q = retry ? waitingForReply : next
    return { q, retry: !!retry }
  }
  function buildForChat(q: Message, keep: boolean, retry: boolean, exclude?: Category[]) {
    return chatRequest(p, { space, q, keep, retry, connected: !!status.available, current, editing, exclude })
  }
  async function send(prompt = input, suggestion = false) {
    if (busy || status.checking || !prompt.trim()) return
    open(null)
    warn('')
    wait(true)
    // Clicking a starter must not consume work already in the composer.
    const keep = suggestion && !!(input.trim() || attachment)
    const { q, retry } = question(prompt, keep)
    // A stopped request can leave an unanswered message on disk. Reuse
    // that question on an identical retry and omit it from prior context.
    if (!retry) flushSync(() => update({ messages: [...p.messages, q] }, ''))
    const asked = latest.current.project
    const stillCurrent = () => latest.current.project.messages.at(-1)?.id === q.id
    if (!keep) {
      type('')
      attach(undefined)
    }
    const controller = new AbortController()
    abort.current = controller
    try {
      const req = buildForChat(q, keep, retry)
      const result = await askStudio(req, { signal: controller.signal, local: !status.available })
      if (controller.signal.aborted || !stillCurrent()) return
      const msg: Message = {
        ...message(uid(), result.reply, 'assistant'),
        source: result.source,
        actions:
          (game || p.concept) &&
          result.actions.some((a) => a.type === 'game' && Object.keys(a.settings).some((k) => k !== 'title'))
            ? [{ type: 'editGame' }]
            : result.actions,
      }
      const proposal = msg.actions?.[0]
      if (proposal?.type === 'planWork' && game) msg.planGame = game.id
      if (proposal?.type === 'editData' || proposal?.type === 'designTool') {
        msg.target = targetFor(game, proposal)
      }
      // A restored project can have the same ID but an entirely different conversation.
      const active = latest.current.project
      const history = [...active.messages, msg]
      const auto =
        active === asked &&
        active.mode === p.mode &&
        (active.mode !== 'Collaborator' || msg.actions?.every((a) => a.type === 'navigate'))
      if (
        auto &&
        result.actions.length &&
        !msg.actions?.some((a) => ['editGame', 'editData', 'designTool', 'planWork'].includes(a.type))
      ) {
        try {
          execute(msg, history, 'Applied · ' + result.actions.map(actionLabel).join(', '))
          return
        } catch (e) {
          warn((e as Error).message)
        }
      }
      latest.current.update({ messages: history }, '')
    } catch (e) {
      if (!controller.signal.aborted && stillCurrent()) {
        warn((e as Error).message)
        if (!keep && !contents.current.input && !contents.current.attachment && !q.image) type(q.text)
      }
    } finally {
      wait(false)
    }
  }
  const demo = !game && p.id === 'windward' && p.name === 'Windward' && p.game.kind === 'flight3d'
  type Starter = [typeof Wind, string, (() => void)?]
  const suggestions: Starter[] = demo
    ? [
        [Wind, 'Create a flight tuning tool'],
        [Sunset, 'Try a sunset sky'],
        [Clapperboard, 'Add a delivery stop'],
      ]
    : p.concept
      ? [
          [FileText, 'Summarize my game'],
          [Clapperboard, 'Open the storyboard', () => navigate('storyboard')],
          [Orbit, 'Plan the world', () => navigate('doc', undefined, 'world/')],
        ]
      : game
        ? [[FileText, 'Summarize my game']]
        : [
            [FileText, 'Summarize my game'],
            [SlidersHorizontal, 'Create a tuning tool'],
            [Palette, 'Give my studio a forest theme'],
          ]
  const firstTask = p.concept && p.tasks?.find((t) => t.phase === 'Planned' && !t.after.length)
  if (firstTask) {
    const plans = p.editorPlans || []
    suggestions[0] = [
      Clapperboard,
      'Prepare first prototype',
      () => {
        const message = [
          p.description,
          taskBrief(p, firstTask),
          plans.length
            ? 'Use the selected editor plans in gameplay and make their effects easy to test.'
            : 'Build a small playable prototype around this task.',
        ]
          .filter(Boolean)
          .join('\n')
          .slice(0, 5900)
        props.editGame(message, { id: uid(), task: taskTicket(p, firstTask), plans: plans.map((s) => s.key) })
      },
    ]
    if (plans.length)
      suggestions[1] = [SlidersHorizontal, 'Edit ' + plans[0].title, () => onTool('plan/' + plans[0].key)]
  }
  if (game) {
    if (primary) {
      suggestions.push([
        SlidersHorizontal,
        'Edit game data · ' + primary.title,
        () => onTool('system/' + primary.key),
      ])
      if (status.available)
        suggestions.push([
          PanelTop,
          'Design a tool for ' + primary.title,
          () => props.visualTool(editorBrief(game, primary), undefined, primary.key),
        ])
    }
    const idea =
      !primary && status.available && (game.systems?.length || 0) < systemLimit && editorSuggestions(game)[0]
    if (idea)
      suggestions.push([
        Plus,
        'Add a ' + idea.name.toLowerCase(),
        () => props.editGame(addEditorBrief(game, idea)),
      ])
    if (suggestions.length < 3)
      suggestions.push([Orbit, 'Explore the world guide', () => navigate('doc', undefined, 'world/')])
    if (suggestions.length < 3)
      suggestions.push([SlidersHorizontal, 'Open Tool workshop', () => navigate('tools')])
  }
  return (
    <aside
      className={'chat-pane' + (visible ? '' : ' closed')}
      aria-label="Codex chat"
      onKeyDown={(e) => {
        if (!menu || menu === 'reset' || document.querySelector('dialog[open]')) return
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          open(null)
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const rows = Array.from(menuList.current?.querySelectorAll<HTMLButtonElement>('button:enabled') || [])
          const row = rows.indexOf(e.target as HTMLButtonElement)
          if (row < 0) return
          e.preventDefault()
          rows[(row + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length].focus()
        }
      }}
    >
      <div className="chat-top">
        <CodexLogo size={23} />
        <b>Codex</b>
        <button
          className={'ai-state' + (status.available ? ' live' : '')}
          disabled={status.checking}
          title="Connection settings"
          onClick={settings}
        >
          <i />
          {status.checking
            ? 'Checking…'
            : !status.available
              ? 'Local'
              : status.provider === 'codex'
                ? 'ChatGPT'
                : 'API'}
        </button>
        <div style={{ flex: 1 }} />
        <Icon title="Chat options" aria-expanded={menu === 'chat'} onClick={() => open('chat')}>
          <Ellipsis />
        </Icon>
        <Icon title="Close Codex" data-close-panel="" onClick={close}>
          <PanelRightClose />
        </Icon>
      </div>
      {!!status.catalog && (
        <button className="chat-model" onClick={settings} title="Change model and reasoning effort">
          <span>{codexSummary(status.catalog, status.choice)}</span> <ChevronDown size={14} />
        </button>
      )}
      {menu && menu !== 'reset' && <div className="ml-shield" onClick={() => open(null)} />}
      {menu === 'chat' && (
        <div ref={menuList} className="ml-pop ml-list chat-options">
          <button
            onClick={() => {
              settings()
              open(null)
            }}
          >
            <Info />
            Connection settings
          </button>
          <button disabled={busy || !p.messages.length} onClick={() => open('reset')}>
            <MessageSquarePlus />
            Clear conversation
          </button>
        </div>
      )}
      {menu === 'reset' && (
        <Modal title="Clear this chat?" close={() => open(null)}>
          <p>The project and its design history will stay in your studio.</p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => open(null)}>
              Cancel
            </button>
            <button
              className="ml-btn primary"
              onClick={() => {
                update({ messages: [] }, '')
                open(null)
                warn('')
              }}
            >
              Clear chat
            </button>
          </div>
        </Modal>
      )}
      <div className="conversation" ref={list}>
        {p.messages.length === 0 && (
          <div className="guide">
            {demo && (
              <div className="you">Let’s build a cozy game about delivering mail between floating islands.</div>
            )}
            <div className="author">
              <CodexLogo />
              Codex {demo && <small>Sample brief</small>}
            </div>
            {demo ? (
              <>
                <p>
                  Welcome to <strong>Windward</strong>! You’re a sky courier with a glider, a bag of letters, and a
                  whole archipelago to explore.
                </p>
                <p>Here’s your starting point.</p>
                <div className="context-files">
                  <button onClick={() => navigate('canvas')}>
                    <span className="mini-gallery">
                      {p.cards
                        .filter((x) => x.image)
                        .slice(0, 3)
                        .map((c) => (
                          <img key={c.id} src={c.image} alt="" />
                        ))}
                    </span>
                    <span>
                      Idea canvas<small>{p.cards.length} items</small>
                    </span>
                    <ArrowUpRight />
                  </button>
                  <button onClick={() => navigate('doc')}>
                    <span className="mini-doc">
                      <FileText size={18} />
                    </span>
                    <span>
                      Design doc<small>{p.sections.length} sections</small>
                    </span>
                    <ArrowUpRight />
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  Let’s shape <b>{p.name}</b> together.
                </p>
                <p>{game?.description || p.description || 'What should a player feel in the first 30 seconds?'}</p>
                <p>
                  {status.checking
                    ? 'Checking your Codex connection…'
                    : primary
                      ? status.available
                        ? 'Ask about a game value, test a change or design a tool for ' + primary.title + '.'
                        : 'Open an editor to change game values locally. Connect Codex to request changes in chat.'
                      : status.available
                        ? 'Describe a mechanic, attach a reference or ask for alternatives.'
                        : p.concept
                          ? 'Add notes and plan your project here. Choose Build game to make a playable prototype.'
                          : 'Local commands can adjust gameplay, build tools, and add design notes. Connect Codex for open-ended ideas.'}
                </p>
              </>
            )}
            <p className="next">What should we work on next?</p>
            <div className="quick-prompts">
              {suggestions.map(([Glyph, prompt, action]) => (
                <button key={prompt} disabled={status.checking} onClick={action || (() => send(prompt, true))}>
                  <Glyph />
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {p.messages.map((msg) =>
          msg.role === 'user' ? (
            <div key={msg.id} className="you">
              {msg.image && (
                <button onClick={() => preview(msg.image!)}>
                  <img src={msg.image} alt="Attached reference" />
                </button>
              )}
              {msg.context && <small>{msg.context}</small>}
              {msg.text}
            </div>
          ) : (
            <div className="answer" key={msg.id} data-proposal={msg.id} tabIndex={-1}>
              <div className="author">
                <CodexLogo />
                {msg.source === 'codex' ? 'Codex' : 'Local command'}
              </div>
              <p>{rich(msg.text)}</p>
              {!msg.actions?.length && msg.source === 'local' && msg.text.includes('couldn’t match') && (
                <div className="quick-prompts">
                  <button onClick={settings}>
                    Connect Codex <ArrowUpRight />
                  </button>
                </div>
              )}
              {!!msg.actions?.length && (
                <div className="plan">
                  {msg.actions.map((a, i) => (
                    <div className="change" key={i}>
                      <b>{actionLabel(a)}</b>
                      {msg.target?.summary ? (
                        <small>{msg.target.summary}</small>
                      ) : (
                        describe(a, msg.kept) && <small>{describe(a, msg.kept)}</small>
                      )}
                    </div>
                  ))}
                  {msg.applied ? (
                    <span className="applied">
                      <CheckCheck size={15} />
                      {msg.kept && msg.actions[0]?.type === 'planWork'
                        ? `Added ${msg.kept.length} of ${msg.actions[0].steps.length} tasks`
                        : 'Applied'}
                    </span>
                  ) : msg.dismissed ? (
                    <small>Dismissed</small>
                  ) : (
                    <div className="row chat-plan-actions">
                      {!busy &&
                        status.available &&
                        msg.actions[0]?.type === 'editGame' &&
                        p.messages[p.messages.indexOf(msg) - 1]?.role === 'user' && (
                          <RequestPreview
                            compact
                            label="Review edit context"
                            project={p}
                            status={status}
                            prepare={(exclude, signal) =>
                              previewGeneration(
                                p,
                                proposalInput(p.messages[p.messages.indexOf(msg) - 1], msg),
                                exclude,
                                signal,
                              )
                            }
                          />
                        )}
                      <button className="ml-btn primary" disabled={busy} onClick={() => chooseProposal(msg)}>
                        {msg.actions?.[0]?.type === 'editGame'
                          ? 'Preview edit'
                          : msg.actions?.[0]?.type === 'editData'
                            ? 'Review values'
                            : msg.actions?.[0]?.type === 'designTool'
                              ? 'Open tool brief'
                              : msg.actions?.[0]?.type === 'planWork'
                                ? 'Review tasks'
                                : 'Apply'}
                      </button>
                      <button
                        className="ml-btn"
                        disabled={busy}
                        onClick={() =>
                          update(
                            { messages: p.messages.map((q) => (q === msg ? { ...q, dismissed: true } : q)) },
                            '',
                          )
                        }
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ),
        )}
        {!busy && waitingForReply && (
          <div className="chat-retry">
            <small>No reply saved for this message.</small>
            {(!input.trim() || input === waitingForReply.text) &&
              !attachment &&
              (!input || waitingForReply.image) && (
                <button
                  className="ml-link"
                  onClick={() => {
                    type(waitingForReply.text)
                    if (waitingForReply.image) {
                      clear()
                      attach(waitingForReply.image)
                    }
                    text.current?.focus()
                  }}
                >
                  {waitingForReply.image ? 'Restore message and image' : 'Use last message'}
                </button>
              )}
          </div>
        )}
        {busy && <p className="thinking">Reviewing the project…</p>}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
      </div>
      <div className="composer">
        {menu === 'add' && (
          <div ref={menuList} className="ml-pop ml-list mode-pop">
            <button
              onClick={() => {
                open(null)
                file.current?.click()
              }}
            >
              <Paperclip />
              Attach image
            </button>
            <button
              onClick={() => {
                open(null)
                props.editGame(input, undefined, attachment || current?.image)
              }}
            >
              <PanelTop />
              {p.concept ? 'Build game' : 'Edit current game'}
            </button>
            <button
              onClick={() => {
                open(null)
                props.visualTool(input, attachment || current?.image)
              }}
            >
              <SlidersHorizontal />
              New custom tool
            </button>
            <button
              onClick={() => {
                open(null)
                navigate('art')
              }}
            >
              <ImageIcon />
              Art direction
            </button>
          </div>
        )}
        {(attachment || current) && (
          <div className="chat-attach">
            {(attachment || current?.image) && <img src={attachment || current?.image} alt="" />}
            <span>{current?.title || 'Reference image'}</span>
            <Icon
              title="Remove reference"
              onClick={() => {
                clear()
                attach(undefined)
              }}
            >
              <X />
            </Icon>
          </div>
        )}
        {composer.previous && (
          <div className="chat-unsent">
            {composer.previous === input ? (
              <small>Unsent text from this tab. Check any references before sending.</small>
            ) : (
              <button
                type="button"
                className="ml-link"
                onClick={() => {
                  type(composer.previous)
                  attach(undefined)
                  clear()
                  text.current?.focus()
                }}
              >
                Recover earlier unsent text
              </button>
            )}
          </div>
        )}
        {composer.warning && (
          <small className="chat-unsent" role="alert">
            This tab couldn’t save your text. Copy it before leaving.
          </small>
        )}
        <textarea
          autoComplete="off"
          rows={2}
          ref={text}
          aria-label="Ask Codex"
          value={input}
          maxLength={6000}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
          onPaste={(e) => {
            const f = e.clipboardData.files[0]
            if (f?.type.startsWith('image')) {
              e.preventDefault()
              chooseImage(f, attach)
            }
          }}
          placeholder={'Ask Codex about ' + p.name + '…'}
        />
        <input
          ref={file}
          type="file"
          hidden
          accept="image/*"
          onChange={(e) => {
            chooseImage(e.target.files?.[0], attach)
            e.target.value = ''
          }}
        />
        <div className="composer-buttons">
          <Icon title="Add context or create" aria-expanded={menu === 'add'} onClick={() => open('add')}>
            <Plus />
          </Icon>
          <button
            className="mode-button"
            aria-expanded={menu === 'mode'}
            onClick={() => open('mode')}
            title="Collaboration mode"
          >
            <m.Icon />
            {m.name}
            <ChevronDown />
          </button>
          {status.available && !busy && (
            <RequestPreview
              compact
              label="Review chat context"
              project={p}
              status={status}
              prepare={async (exclude, signal) => {
                const { q, retry } = question(input, false)
                const req = buildForChat(q, false, retry, exclude)
                const { fields, image } = chatInputs(
                  await prepareChat({ ...req, message: req.message || '…' }, signal),
                )
                return { fields: req.message ? fields : { ...fields, message: '' }, image }
              }}
            />
          )}
          {busy ? (
            <Icon title="Stop generating" onClick={() => abort.current?.abort()}>
              <Square size={15} fill="currentColor" />
            </Icon>
          ) : (
            <Icon
              title="Send message"
              disabled={status.checking || !input.trim()}
              onClick={() => send()}
              className="send"
            >
              <ArrowUp />
            </Icon>
          )}
        </div>
        {menu === 'mode' && (
          <div ref={menuList} className="ml-pop ml-list mode-pop">
            {modes.map(({ name, detail, Icon }) => (
              <button
                key={name}
                aria-pressed={name === p.mode}
                onClick={() => {
                  update({ mode: name }, 'Switched to ' + name)
                  open(null)
                }}
              >
                <Icon />
                <span>
                  {name}
                  <small>{detail}</small>
                </span>
                {name === p.mode && <Check />}
              </button>
            ))}
          </div>
        )}
      </div>
      {review && (
        <Suspense fallback={<p role="status">Opening game values…</p>}>
          <DataReview
            editor={review.editor}
            proposed={review.proposed}
            extras={review.extras}
            project={p}
            reviewOnly={() => inspect(undefined)}
            onApply={() => inspect(undefined)}
            update={(patch, why, before) =>
              update(
                { ...patch, messages: p.messages.map((m) => (m.id === review.id ? { ...m, applied: true } : m)) },
                why,
                before,
              )
            }
          />
        </Suspense>
      )}
      {expand && (
        <Modal title="Attached reference" wide close={() => preview('')}>
          <img src={expand} style={{ width: '100%' }} alt="Reference" />
        </Modal>
      )}
    </aside>
  )
}
