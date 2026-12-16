import { useState } from 'react'
import { ArrowLeft, Box, Music2, Plus, Replace } from 'lucide-react'
import { ModelPreview, SoundPreview } from './MediaPreview'
import { firstAvailable, isModel, reuse, type Item, type Option } from './library'

type Props = {
  list: Item[]
  options: Option[]
  cancel: () => void
  apply: (next: Item[], key: string) => void
}
export default function LibraryPicker({ list, options, cancel, apply }: Props) {
  const [query, search] = useState('')
  const [selected, select] = useState('')
  const [target, replace] = useState('')
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const results = options.filter(({ item, from }) => {
    const text = [from, item.title, item.key, isModel(item) ? '3d model' : 'sound clip audio']
      .join(' ')
      .toLowerCase()
    return terms.every((t) => text.includes(t))
  })
  const chosen = results.find((a) => a.source === selected) ?? results[0]
  const item = chosen?.item
  const kind = item && isModel(item) ? 'models' : 'sounds'
  const free = firstAvailable(kind, list)
  const existing = list.filter((v) => isModel(v) === (kind === 'models'))
  const draft = (() => {
    if (!item) return {}
    try {
      return { copy: reuse(list, item, target) }
    } catch (error) {
      return { problem: (error as Error).message }
    }
  })()
  return (
    <div className="cm-studio cm-picker">
      <div className="cm-line">
        <button className="ml-link row" onClick={cancel}>
          <ArrowLeft size={15} /> Back to files
        </button>
        <small>{results.length} available</small>
      </div>
      <input
        type="search"
        aria-label="Search project media"
        placeholder="Search by name, game, tool or type"
        value={query}
        onChange={(e) => {
          search(e.target.value)
          replace('')
        }}
      />
      {item ? (
        <div className="cm-layout">
          <div className="cm-options" role="group" aria-label="Project media">
            {results.map(({ item, from, source }) => (
              <button
                key={source}
                className="cm-row"
                aria-pressed={chosen.source === source}
                onClick={() => {
                  select(source)
                  replace('')
                }}
              >
                {isModel(item) ? <Box /> : <Music2 />}
                <span>
                  {item.title}
                  <small>
                    {from} · {item.key}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <div className="cm-inspector" key={chosen.source}>
            {isModel(item) ? <ModelPreview item={item} /> : <SoundPreview item={item} />}
            <label>
              Add as
              <select aria-label="Destination" value={target} onChange={(e) => replace(e.target.value)}>
                <option value="">{free ? 'New file · ' + free : 'No available slots'}</option>
                {existing.map((i) => (
                  <option key={i.key} value={i.key}>
                    Replace {i.key} · {i.title}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {target
                ? 'Keeps ' + target + ' and changes its file, name and settings.'
                : 'Keeps the name and settings.'}{' '}
              The original stays in {chosen.from}.
            </small>
            {draft.problem && <p role="alert">{draft.problem}</p>}
            <button
              className="ml-btn primary"
              disabled={!draft.copy}
              onClick={() => {
                if (draft.copy) apply(draft.copy.next, draft.copy.key)
              }}
            >
              {target ? <Replace /> : <Plus />}
              {target ? 'Replace ' + target : 'Add to selection'}
            </button>
          </div>
        </div>
      ) : (
        <p role="status">No matching models or sounds.</p>
      )}
    </div>
  )
}
