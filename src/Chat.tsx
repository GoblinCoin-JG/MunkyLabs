import { useEffect, useRef, useState } from 'react'
import type { PanelProps, Message, View } from './types'
import { actionLabel, applyPlan, chooseImage, uid } from './model'
import { askStudio, type AIStatus, type Action } from './ai'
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
const modes = [
  { name: 'Executor', Icon: Command, detail: 'Apply direct instructions immediately.' },
  { name: 'Collaborator', Icon: UsersRound, detail: 'Review proposals before applying them.' },
  { name: 'Autonomous', Icon: Orbit, detail: 'Delegate decisions and apply plans automatically.' },
] as const
export type Draft = { text: string; image?: string }
interface Props extends PanelProps {
  build: (id: string, prompt?: string) => void
  space: View
  selected: string
  clear: () => void
  close: () => void
  status: AIStatus
  settings: () => void
  draft: Draft
  onTool: (id: string) => void
  visible: boolean
}
function message(id: string, text: string, role: Message['role']): Message {
  return { id, text, role }
}
function describe(a: Action) {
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
  const latest = useRef(props)
  latest.current = props
  const current = space === 'canvas' ? p.cards.find((c) => c.id === selected) : null
  const [menu, open] = useState<'mode' | 'reset' | 'chat' | 'add' | null>(null),
    [input, type] = useState(''),
    [attachment, attach] = useState<string>()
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
      type(draft.text)
      attach(draft.image)
      text.current?.focus()
    }
  }, [draft])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => {
    if (list.current && p.messages.length) list.current.scrollTop = list.current.scrollHeight
  }, [p.messages.length, busy, error, visible])
  useEffect(() => {
    if (text.current) {
      text.current.style.height = 'auto'
      text.current.style.height = Math.min(150, Math.max(54, text.current.scrollHeight)) + 'px'
    }
  }, [input])
  function execute(msg: Message, history: Message[], reason: string) {
    const { patch, view, tool } = applyPlan(latest.current.project, msg.actions || [])
    update({ ...patch, messages: history.map((x) => (x.id === msg.id ? { ...x, applied: true } : x)) }, reason)
    if (tool) onTool(tool)
    else if (view) navigate(view)
  }
  async function send(prompt = input) {
    if (busy || status.checking || !prompt.trim()) return
    open(null)
    warn('')
    wait(true)
    const q = {
      ...message(uid(), prompt.trim(), 'user'),
      image: attachment || current?.image,
      context: current?.title,
    }
    const conversation = [...p.messages, q]
    update({ messages: conversation }, '')
    type('')
    attach(undefined)
    const controller = new AbortController()
    abort.current = controller
    try {
      const req = {
        project: p.name,
        game: p.game,
        message: q.text,
        mode: p.mode,
        space,
        focus: current
          ? [current.kind, current.title, current.text, current.colors?.join(' ')].join(' ')
          : undefined,
        context: [
          p.description,
          p.artNotes || '',
          ...p.sections.map((s) => s.title + ' (' + s.status + (s.locked ? ', locked' : '') + ') ' + s.body),
          'Board: ' + p.cards.map((c) => c.title + ' ' + (c.text?.slice(0, 280) || '')).join(' | '),
          'Storyboard: ' + p.beats.map((b) => b.title + ' ' + b.notes).join(' | '),
          'Tools: ' + p.tools.map((t) => t.title + ' ' + t.keys.join(', ')).join(' | '),
        ].join('\n'),
        history: p.messages.slice(-12).map(({ role, text }) => ({ role, text })),
        image: q.image,
      }
      const result = await askStudio(req, { signal: controller.signal, local: !status.available })
      if (controller.signal.aborted) return
      const msg: Message = {
        ...message(uid(), result.reply, 'assistant'),
        source: result.source,
        actions: result.actions,
      }
      const history = [
        ...(latest.current.project.messages.some((item) => item.id === q.id)
          ? latest.current.project.messages
          : conversation),
        msg,
      ]
      const auto = p.mode !== 'Collaborator' || msg.actions?.every((a) => a.type === 'navigate')
      if (auto && result.actions.length) {
        try {
          execute(msg, history, 'Applied · ' + result.actions.map(actionLabel).join(', '))
          return
        } catch (e) {
          warn((e as Error).message)
        }
      }
      update({ messages: history }, '')
    } catch (e) {
      if (!controller.signal.aborted) {
        warn((e as Error).message)
        type(q.text)
        attach(q.image)
      }
    } finally {
      wait(false)
    }
  }
  const demo = p.id === 'windward' && p.name === 'Windward' && p.game.kind === 'flight3d'
  const suggestions: [typeof Wind, string][] = demo
    ? [
        [Wind, 'Create a flight tuning tool'],
        [Sunset, 'Try a sunset sky'],
        [Clapperboard, 'Add a delivery stop'],
      ]
    : [
        [FileText, 'Summarize my game'],
        [SlidersHorizontal, 'Create a tuning tool'],
        [Palette, 'Give my studio a forest theme'],
      ]
  return (
    <aside
      className={'chat-pane' + (visible ? '' : ' closed')}
      aria-label="Codex chat"
      onKeyDown={(e) => {
        if (e.key === 'Escape') open(null)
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
        <Icon title="Chat options" onClick={() => open('chat')}>
          <Ellipsis />
        </Icon>
        <Icon title="Close Codex" onClick={close}>
          <PanelRightClose />
        </Icon>
      </div>
      {menu && menu !== 'reset' && <div className="ml-shield" onClick={() => open(null)} />}
      {menu === 'chat' && (
        <div className="ml-pop ml-list chat-options">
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
                <p>{p.description || 'What should a player feel in the first 30 seconds?'}</p>
                <p>
                  {status.checking
                    ? 'Checking your Codex connection…'
                    : status.available
                      ? 'Describe a mechanic, attach a reference or ask for alternatives.'
                      : 'Local commands can adjust gameplay, build tools, and add design notes. Connect Codex for open-ended ideas.'}
                </p>
              </>
            )}
            <p className="next">What should we work on next?</p>
            <div className="quick-prompts">
              {suggestions.map(([Glyph, prompt]) => (
                <button key={prompt} disabled={status.checking} onClick={() => send(prompt)}>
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
            <div className="answer" key={msg.id}>
              <div className="author">
                <CodexLogo />
                {msg.source === 'codex' ? 'Codex' : 'Local command'}
              </div>
              <p>{rich(msg.text)}</p>
              {!msg.actions?.length && msg.source === 'local' && msg.text.includes('couldn’t match') && (
                <div className="quick-prompts">
                  <button onClick={() => props.build('new-game', p.messages[p.messages.indexOf(msg) - 1]?.text)}>
                    Build a custom game <ArrowUpRight />
                  </button>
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
                      {describe(a) && <small>{describe(a)}</small>}
                    </div>
                  ))}
                  {msg.applied ? (
                    <span className="applied">
                      <CheckCheck size={15} />
                      Applied
                    </span>
                  ) : msg.dismissed ? (
                    <small>Dismissed</small>
                  ) : (
                    <div className="row">
                      <button
                        className="ml-btn primary"
                        onClick={() => {
                          warn('')
                          try {
                            execute(msg, p.messages, 'Applied · ' + msg.actions!.map(actionLabel).join(', '))
                          } catch (e) {
                            warn((e as Error).message)
                          }
                        }}
                      >
                        Apply
                      </button>
                      <button
                        className="ml-btn"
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
        {busy && <p className="thinking">Reviewing the project…</p>}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
      </div>
      <div className="composer">
        {menu === 'add' && (
          <div className="ml-pop ml-list mode-pop">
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
                props.build('new-game', input)
              }}
            >
              <PanelTop />
              Build a custom game
            </button>
            <button
              onClick={() => {
                open(null)
                props.build('new-tool', input)
              }}
            >
              <SlidersHorizontal />
              Build a custom tool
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
          placeholder="Ask Codex anything…"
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
          <Icon title="Add context or create" onClick={() => open('add')}>
            <Plus />
          </Icon>
          <button className="mode-button" onClick={() => open('mode')} title="Collaboration mode">
            <m.Icon />
            {m.name}
            <ChevronDown />
          </button>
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
          <div className="ml-pop ml-list mode-pop">
            {modes.map(({ name, detail, Icon }) => (
              <button
                key={name}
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
      {expand && (
        <Modal title="Attached reference" wide close={() => preview('')}>
          <img src={expand} style={{ width: '100%' }} alt="Reference" />
        </Modal>
      )}
    </aside>
  )
}
