import { CodexSettings } from './ai/CodexSettings'
import { useState } from 'react'
import { Check, Copy, Laptop, RefreshCw } from 'lucide-react'
import { portableStudio, type AIStatus } from './ai'
import { CodexLogo, Icon, Modal } from './ui'
import './connection.css'

type Props = {
  status: AIStatus
  check: () => Promise<void>
  close: () => void
}

function LoginCommand() {
  const [copied, setCopied] = useState(false)
  const command = 'npx codex login'
  return (
    <div className="row connection-command">
      <code>{command}</code>
      {navigator.clipboard?.writeText && (
        <Icon
          title={copied ? 'Copied' : 'Copy login command'}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(command)
              setCopied(true)
            } catch {
              setCopied(false)
            }
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Icon>
      )}
    </div>
  )
}

function LoginSetup({ api }: { api: boolean }) {
  return (
    <div className="ml-stack">
      <p>
        MunkyLabs automatically uses your existing Codex sign-in on localhost when no API key is set. If you
        haven’t signed in, run this in the project folder and choose <strong>Sign in with ChatGPT</strong>.
      </p>
      <LoginCommand />
      <p>
        {api ? 'To switch from your API key' : 'If an API key is already set'}, restart with{' '}
        <code>npm run dev:codex</code>. To make that choice permanent, set <code>MUNKYLABS_AI=codex</code> in{' '}
        <code>.env.local</code>.
      </p>
    </div>
  )
}

export function Connection({ status, check, close }: Props) {
  const [refresh, setRefresh] = useState<'idle' | 'checking' | 'checked'>('idle')
  const codex = status.available && status.provider === 'codex'
  const api = status.available && !codex
  const heading = codex ? 'Signed in with ChatGPT' : api ? 'OpenAI API configured' : 'Local commands'
  async function recheck() {
    setRefresh('checking')
    await check()
    setRefresh('checked')
  }

  return (
    <Modal title="Codex connection" close={close}>
      <div className="ml-stack connection">
        <div className="row connection-state" role="status">
          {status.available ? <CodexLogo size={23} /> : <Laptop size={23} />}
          <div>
            <strong>{heading}</strong>
            {status.available && status.model && <small>{status.model}</small>}
            {!status.available && status.reason && <small>{status.reason}</small>}
          </div>
        </div>
        {status.available ? (
          <>
            {codex && <CodexSettings status={status} />}
            <p>
              {codex
                ? 'MunkyLabs uses your local Codex session. Your ChatGPT plan’s usage limits apply.'
                : 'MunkyLabs uses the server’s OpenAI API key. API usage may incur charges.'}
            </p>
            <details>
              <summary>What gets shared</summary>
              <p>
                Requests share your prompt and relevant project context with OpenAI. Chat can include selected game
                records and world notes. Game and tool edits and playtest plans include source and editable values.
                Local art, model and sound files are represented by names and keys. Attached images and selected
                frames are shared as pictures.
              </p>
              <p>
                Design review uses text. Playtest review shares recorded states and actions, with one frame only if
                selected. Each extra pass or separate idea uses another request.
              </p>
              {status.background && (
                <p>
                  Background runs need the local server. This browser retains your request and attachments for up
                  to seven days. Completed source drafts also use the local preview cache.
                </p>
              )}
            </details>
            {status.images === false && (
              <p>Image generation is unavailable on this connection. You can still upload references.</p>
            )}
          </>
        ) : (
          <p>
            Local commands adjust game settings, tools and notes on this device. They can’t interpret images or
            generate game or tool source.
          </p>
        )}
        {portableStudio && (
          <p>
            To connect, export your project backup and import it into the server edition of MunkyLabs running on
            your computer.
          </p>
        )}
        {!status.available && (
          <section>
            <h3>Use ChatGPT on your computer</h3>
            <LoginSetup api={false} />
          </section>
        )}
        {api && (
          <details>
            <summary>Switch to ChatGPT</summary>
            <LoginSetup api />
          </details>
        )}
        {!api && (
          <details>
            <summary>Use an OpenAI API key</summary>
            <p>
              Set <code>OPENAI_API_KEY</code> in the server’s private <code>.env.local</code> file, set{' '}
              <code>MUNKYLABS_AI=api</code> and restart with <code>npm run dev</code>. API usage may incur charges.
              Never paste a key into chat.
            </p>
          </details>
        )}
        {!portableStudio && (
          <div className="row connection-actions">
            <small role="status">{refresh === 'checked' && 'Settings checked'}</small>
            <button className="ml-btn" onClick={recheck} disabled={refresh === 'checking'}>
              <RefreshCw />
              {refresh === 'checking' ? 'Checking…' : 'Check connection'}
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
