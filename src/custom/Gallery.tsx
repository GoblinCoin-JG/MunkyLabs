import { ChevronRight, Gamepad2, MoveUpRight, Shapes } from 'lucide-react'
import type { Project } from '../types'

function Night() {
  return (
    <svg viewBox="0 0 360 148" aria-hidden>
      <defs>
        <linearGradient id="dusk" x2="0" y2="1">
          <stop stopColor="#6a82bc" />
          <stop offset="1" stopColor="#ffbb89" />
        </linearGradient>
      </defs>
      <path fill="url(#dusk)" d="M0 0h360v148H0z" />
      <circle cx="259" cy="84" r="54" fill="#fff1b6" opacity=".24" />
      <circle cx="259" cy="84" r="40" fill="#fff4c8" />
      <path d="m0 50 30 45 55-25 27 13 33 14 39-29 15 15 22 11 36-22 13 13 40-17 50-40v120H0" fill="#9b7593" />
      <path d="m0 80 25 15 60 1 6 10 30 20 44 2 53-32 26 14 38-17 28 1 50-36v90H0" fill="#554a76" />
      <g fill="#2e345d">
        <path d="M0 78h58v15h37v55H0zm182 42h44v28h-44zm98-26h80v54h-80z" />
        <path d="M0 74h62v10H0zm54 15h44v10H54zm124 27h52v10h-52zm98-26h84v10h-84z" fill="#192944" />
        <path d="M0 74h62v4H0zm54 15h44v4H54zm124 27h52v4h-52zm98-26h84v4h-84z" fill="#ffc585" />
      </g>
      <g fill="#ffe89d">
        {[114, 139, 166, 201].map((x, i) => (
          <path key={x} transform={'translate(' + x + ' ' + [68, 53, 50, 71][i] + ')'} d="M0-8 6 0 0 8-6 0Z" />
        ))}
      </g>
      <g transform="translate(66 63)">
        <path d="M0 0h14v9h4v8h-7v5H3v-5h-6V6h3z" fill="#ff6c4c" />
        <path d="M4-3h14v4H4zM7 1h8v9H7zM2 17h4v6H2zm10 0h4v6h-4z" fill="#ffe49d" />
        <path d="M10 2h6v6h-6zM3 22h5v4H3zm10 0h5v4h-5z" fill="#13243f" />
      </g>
      {Array.from({ length: 24 }, (_, i) => (
        <circle
          key={i}
          cx={((i * 137) % 356) + 2}
          cy={((i * i * 41 + i * 97) % 51) + 3}
          r={(i % 4) * 0.26 + 0.45}
          fill="#fffbe0"
        />
      ))}
    </svg>
  )
}
function Threads() {
  return (
    <svg viewBox="0 0 360 148" aria-hidden>
      <path d="M0 0h360v148H0z" fill="#142743" />
      {Array.from({ length: 12 }, (_, i) => (
        <g
          transform={'rotate(' + i * 15 + ' 180 74)'}
          key={i}
          fill="none"
          stroke={['#fba3a5', '#72eff6', '#fff2b3'][i % 3]}
        >
          <ellipse cx="180" cy="74" rx="120" ry="29" strokeWidth="1.15" />
          <circle cx="300" cy="74" r="3" />
          <circle cx="60" cy="74" r="3" />
        </g>
      ))}
    </svg>
  )
}

export function Gallery({ project, open }: { project: Project; open: (id: string) => void }) {
  return (
    <div className="ct-gallery">
      <h2>Build with Codex</h2>
      <p>Describe an idea, test the result, then refine it in your own words.</p>
      <div className="ct-options">
        <button onClick={() => open('new-game')}>
          <Night />
          <strong>
            New 2D game <MoveUpRight />
          </strong>
          <small>Invent your own mechanics, goals and controls.</small>
        </button>
        <button onClick={() => open('new-tool')}>
          <Threads />
          <strong>
            New visual tool <MoveUpRight />
          </strong>
          <small>Build an interactive designer, simulation or visual experiment.</small>
        </button>
      </div>
      {!!project.cartridges?.length && (
        <>
          <h3>Saved in {project.name}</h3>
          <div className="ct-list">
            {project.cartridges.map((c) => (
              <button key={c.id} onClick={() => open(c.id)}>
                {c.kind === 'game' ? <Gamepad2 /> : <Shapes />}
                <span>
                  <b>{c.title}</b>
                  <small>{c.description}</small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
