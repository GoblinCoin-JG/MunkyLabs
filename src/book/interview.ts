import { currentGame, note, photo, section, sectionName, spaceFor } from '../model.ts'
import type { Project, Card, Section } from '../types'

export const labels = ['Game feel', 'Design pillars', 'Visual identity', 'Creative rules']
const keys = ['feel', 'pillars', 'style', 'rules'] as const
const colors = ['#ffefad', '#c9e7f4', '#ffd7b5', '#d7ecd3']

export type Answer = {
  label: string
  key?: Section['interviewKey']
  existing?: Section
  card?: Card
  body: string
  reason?: string
  preserveCard?: boolean
  fact?: string
}
export function interview(p: Project, extra?: string): Answer[] {
  const system = currentGame(p)?.systems?.find((s) => extra?.startsWith(s.title.slice(0, 68) + ' · '))
  return (extra ? [...labels, extra] : labels).map((label, i) => {
    const key = keys[i]
    const matches = p.sections.filter(
      (s) => (key && s.interviewKey === key) || sectionName(s.title) === sectionName(label),
    )
    const existing = matches.find((s) => s.locked) || matches[0]
    const card =
      existing?.cardIds?.length === 1
        ? p.cards.find(
            (c) =>
              c.id === existing.cardIds![0] && c.kind === 'note' && sectionName(c.title) === sectionName(label),
          )
        : undefined
    const body = existing?.body || ''
    const reason = !existing
      ? undefined
      : existing.locked
        ? 'This section is locked. Unlock it in the design doc to revise it.'
        : existing.status !== 'Proposed'
          ? existing.status + ' decision. Revise this section in the design doc.'
          : matches.length > 1
            ? 'Several sections use this title. Review them in the design doc.'
            : !existing.interviewKey && !card
              ? 'This section was written separately. Edit it in the design doc.'
              : body.length > 800
                ? 'This section is longer than an interview answer. Edit it in the design doc.'
                : undefined
    const preserveCard = !!existing && (!card || card.locked || card.text !== body)
    const fact = !key && system ? 'system/' + p.activeGameId + '/' + system.key : undefined
    return { label, key, existing, card, body, reason, preserveCard, fact }
  })
}

// Only touch answers this person changed. Preserve card geometry, connections,
// and independent edits even on older interviews without interview keys.
export function saveAnswers(p: Project, initial: Answer[], answers: string[], image = '') {
  const sections = [...p.sections],
    cards = [...p.cards]
  let changed = false,
    revised = false
  function put(c: Card) {
    cards.push({ ...c, ...spaceFor(cards, c.w, c.h) })
    changed = true
  }
  const latest = interview(p, initial[4]?.label)
  for (const [i, a] of initial.entries()) {
    const body = answers[i]?.trim()
    if (a.reason || !body || body === a.body.trim()) continue
    const now = latest[i]
    if (now.reason || now.existing?.id !== a.existing?.id || now.body !== a.body)
      throw Error('“' + a.label + '” changed while this interview was open. Reopen the interview to review it.')
    if (now.existing) {
      const prior = now.existing
      sections[sections.indexOf(prior)] = { ...prior, body, interviewKey: now.key }
      if (now.card && !a.preserveCard && !now.preserveCard && now.card.id === a.card?.id)
        cards[cards.indexOf(now.card)] = { ...now.card, text: body }
      changed = revised = true
    } else {
      const card = note(a.label, body)
      card.color = colors[i % colors.length]
      put(card)
      sections.push({
        ...section(a.label, body),
        interviewKey: a.key,
        cardIds: [card.id],
        factKeys: a.fact ? [a.fact] : undefined,
      })
    }
  }
  if (image && !cards.some((c) => c.image === image)) put(photo('Visual direction', image))
  if (image && image !== p.cover) {
    changed = true
    revised ||= !!p.cover
  }
  if (!changed) return
  return {
    patch: {
      sections,
      cards,
      cover: image || p.cover,
      ...(image && image !== p.cover ? { coverFocus: undefined } : {}),
    },
    checkpoint: revised ? 'Before design interview' : undefined,
  }
}
