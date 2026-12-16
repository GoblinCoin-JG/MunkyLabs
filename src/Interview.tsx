import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Images, X } from 'lucide-react'
import type { PanelProps, Project } from './types'
import { Modal, Icon } from './ui'
import { chooseImage } from './model'
import { labels, interview, saveAnswers } from './book/interview'
import { localQuestions } from './book/review'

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
    p.concept || p.activeGameId
      ? [
          'What will the player do most often?',
          'Discover and explore',
          'Build and improve',
          'Plan and solve',
          'Practice a skill',
        ]
      : action[p.game.kind],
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
export function Interview({ project: p, update, ask, close }: PanelProps & { close: () => void }) {
  const [extra] = useState(() => localQuestions(p)[0])
  const [initial] = useState(() => interview(p, extra?.title))
  const [error, fail] = useState('')
  const [index, step] = useState(0),
    [answers, write] = useState(() => initial.map((a) => a.body)),
    [image, set] = useState('')
  const [question, ...options] = prompts(p)[index]
  const review = index === 3
  const current = initial[index]
  const updating = initial.some((a) => a.existing)
  function answer(s: string, i = index) {
    if (initial[i]?.reason) return
    write(answers.map((v, j) => (j === i ? s.slice(0, 800) : v)))
  }
  function finish(send = false) {
    try {
      const result = saveAnswers(p, initial, answers, image)
      if (result) update(result.patch, 'Saved design interview', result.checkpoint)
    } catch (e) {
      fail((e as Error).message)
      return
    }
    close()
    if (send)
      ask(
        'Use this brief to propose three distinct directions for ' +
          p.name +
          '. Keep my creative rules intact.\n' +
          answers
            .map((s, i) => s.trim() || initial[i].body)
            .map((s, i) => (s ? initial[i].label + ' — ' + s : ''))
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
            <button
              className={i <= index ? 'done' : ''}
              onClick={() => step(i)}
              key={l}
              title={l}
              aria-label={'Go to ' + l}
              aria-current={i === index ? 'step' : undefined}
            />
          ))}
        </div>
        <p>
          {p.name} · {index + 1} of 4
        </p>
        <strong>{question}</strong>
        {current.reason ? (
          <small>{current.reason}</small>
        ) : (
          current.existing && (
            <small>
              {current.preserveCard
                ? 'This answer updates only the document. Your separate canvas edits stay as they are.'
                : 'This answer updates the linked note and draft section. Leave it blank to keep the previous answer.'}
            </small>
          )
        )}
        {!current.reason && (
          <div className="choices">
            {options.map((s) => (
              <button
                key={s}
                aria-pressed={answers[index].split(', ').includes(s)}
                className={answers[index].split(', ').includes(s) ? 'chosen' : ''}
                onClick={() =>
                  answer(
                    answers[index].split(', ').includes(s)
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
        )}
        <label>
          <textarea
            readOnly={!!current.reason}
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
        {review && extra && (
          <details className="interview-extra">
            <summary>One more question about {extra.title} · Optional</summary>
            <p>{extra.prompt}</p>
            <div className="choices">
              {extra.ideas.map((s) => (
                <button
                  key={s}
                  className={answers[4] === s ? 'chosen' : ''}
                  aria-pressed={answers[4] === s}
                  onClick={() => answer(answers[4] === s ? '' : s, 4)}
                >
                  {s}
                </button>
              ))}
            </div>
            <textarea
              aria-label={extra.title}
              rows={3}
              maxLength={800}
              placeholder="Add your own answer…"
              value={answers[4]}
              onChange={(e) => answer(e.target.value, 4)}
            />
          </details>
        )}
        {review && (
          <p>
            {updating
              ? 'Save updates the answers you edited. Existing notes and sections keep their links.'
              : 'Your answers become editable canvas notes and draft sections in the design doc.'}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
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
