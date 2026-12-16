import './impact.css'
import type { Project } from '../types'
import { changes, type Impact } from '../book/continuity'
type Build = NonNullable<Project['cartridges']>[number]

export function ImpactList({ items }: { items: Impact[] }) {
  return (
    <ul className="ct-impact">
      {items.map((item, i) => (
        <li key={i}>
          <span>{item.kind}</span>
          <strong>{item.name}</strong>
          <div>{item.detail}</div>
        </li>
      ))}
    </ul>
  )
}

export default function Changes({ saved, draft }: { saved: Build; draft: Build }) {
  const items = changes(saved, draft)
  return (
    <>
      <details className="ct-changes">
        <summary>What changed ({items.length})</summary>
        {items.length ? (
          <ul>
            {items.map((message, i) => (
              <li key={i}>{message}</li>
            ))}
          </ul>
        ) : (
          <span>Codex returned the same source and settings.</span>
        )}
      </details>
    </>
  )
}
