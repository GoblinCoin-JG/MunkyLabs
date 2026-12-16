import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Images, X } from 'lucide-react'
import type { PanelProps, Project, Card } from './types'
import { Modal, Icon } from './ui'
import { chooseImage, note, photo, section, spaceFor } from './model'

function prompts(p: Project) {
  const action = {
    puzzle: [
      'What should click for the player?',
      'Patterns hidden in plain sight',
      'A satisfying chain reaction',
      'Many ways to solve it',
    ],
    platformer: ['What makes a good jump?', 'Soft landings', 'Split-second timing', 'Discovering shortcuts'],
    flight2d: ['What drives the journey?', 'Finding collectibles', 'Riding the wind', 'Chasing a high score'],
    flight3d: ['What should players discover?', 'Secret routes', 'Peaceful vistas', 'A trail of clues'],
  }
  return [
    ['How should it feel?', 'Quiet and curious', 'Playful and bright', 'Tense and fast', 'A little mysterious'],
    action[p.game.kind],
    ['What does it look like?', 'Cut paper', 'Chunky pixels', 'Watercolor', 'Soft 3D', 'Graphic minimalism'],
    [
      'Any rules to protect?',
      'No time pressure',
      'No text required',
      'Playable with one hand',
      'No permanent loss',
    ],
  ]
}
const labels = ['Game feel', 'Design pillars', 'Visual identity', 'Creative rules']
export function Interview({ project: p, update, ask, close }: PanelProps & { close: () => void }) {
  const [index, step] = useState(0),
    [answers, write] = useState(['', '', '', '']),
    [image, set] = useState('')
  const [question, ...options] = prompts(p)[index]
  const review = index === 3
  function answer(s: string) {
    write(answers.map((v, i) => (i === index ? s : v)))
  }
  function finish(send = false) {
    const sections = [...p.sections],
      cards = [...p.cards]
    function put(c: Card) {
      cards.push({ ...c, ...spaceFor(cards, c.w, c.h) })
    }
    if (image) put(photo('Visual direction', image))
    answers.forEach((v, i) => {
      if (!v.trim()) return
      const c = note(labels[i], v.trim())
      c.color = ['#ffefad', '#c9e7f4', '#ffd7b5', '#d7ecd3'][i]
      put(c)
      sections.push({ ...section(labels[i], v.trim()), cardIds: [c.id] })
    })
    if (answers.some((s) => s.trim()) || image)
      update({ sections, cards, cover: image || p.cover }, 'Saved design interview')
    close()
    if (send)
      ask(
        'Use this brief to propose three distinct directions for ' +
          p.name +
          '. Keep my creative rules intact.\n' +
          answers
            .map((s, i) => (s ? labels[i] + ' — ' + s : ''))
            .filter(Boolean)
            .join('\n'),
        image || undefined,
      )
  }
  return (
    <Modal title="Design interview" close={close}>
      <div className="ml-stack interview">
        <div className="steps">
          {labels.map((l, i) => (
            <button className={i <= index ? 'done' : ''} onClick={() => step(i)} key={l} title={l} />
          ))}
        </div>
        <p>
          {p.name} · {index + 1} of 4
        </p>
        <strong>{question}</strong>
        <div className="choices">
          {options.map((s) => (
            <button
              key={s}
              className={answers[index].includes(s) ? 'chosen' : ''}
              onClick={() =>
                answer(
                  answers[index].includes(s)
                    ? answers[index]
                        .split(', ')
                        .filter((x) => x !== s)
                        .join(', ')
                    : [answers[index], s].filter(Boolean).join(', '),
                )
              }
            >
              {s}
            </button>
          ))}
        </div>
        <label>
          <textarea
            value={answers[index]}
            aria-label={labels[index]}
            maxLength={800}
            rows={3}
            placeholder="Describe it in your own words or skip this question…"
            onChange={(e) => answer(e.target.value)}
          />
        </label>
        {index === 2 && (
          <div className="row">
            {image ? (
              <>
                <img src={image} alt="Reference" style={{ height: 100, borderRadius: 10 }} />
                <Icon title="Remove image" onClick={() => set('')}>
                  <X />
                </Icon>
              </>
            ) : (
              <label className="ml-btn">
                <Images />
                Add a visual reference
                <input
                  hidden
                  type="file"
                  accept="image/*"
                  onChange={(e) => chooseImage(e.target.files?.[0], set)}
                />
              </label>
            )}
          </div>
        )}
        {review && <p>Your answers become editable canvas notes and draft sections in the design doc.</p>}
        <div className="ml-actions">
          {index > 0 && (
            <Icon title="Previous" onClick={() => step(index - 1)}>
              <ArrowLeft />
            </Icon>
          )}
          {review ? (
            <>
              <button className="ml-btn" onClick={() => finish(true)}>
                Discuss with Codex
              </button>
              <button className="ml-btn primary" onClick={() => finish()}>
                <Check />
                Save
              </button>
            </>
          ) : (
            <button className="ml-btn primary" onClick={() => step(index + 1)}>
              {answers[index] || (index === 2 && image) ? 'Continue' : 'Skip'}
              <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
