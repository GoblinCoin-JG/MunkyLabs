import type { Project, Section } from '../types.ts'
import { sourceContext } from '../custom/context.ts'
import { gameFields } from './model.ts'
import { uid, sectionName as norm } from '../model.ts'

export type Proposal = { id?: string; title: string; body: string; reason: string; links?: string[] }
export type Question = { title: string; prompt: string; ideas: string[] }
export type Review = { concerns: string[]; proposals: Proposal[]; questions: Question[] }
const obj = (v: unknown): v is Record<string, unknown> => !!v && !Array.isArray(v) && typeof v === 'object'
const str = (v: unknown, max: number): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= max && !v.includes('\0')
export function prepareReview(project: Project, focus: string) {
  const editable = []
  let budget = 14500
  const sections = project.sections
    .filter((s) => !s.locked)
    .sort((a, b) => Number(b.status !== 'Proposed') - Number(a.status !== 'Proposed'))
  for (const { id, title, body, status } of sections) {
    const cost = title.length + body.length + id.length
    if (cost > budget || title.length > 100 || body.length > 3500 || editable.length >= 32) continue
    budget -= cost
    editable.push({ id, title, body, status })
  }
  return {
    focus: focus.trim(),
    brief: sourceContext({ ...project, messages: [] }),
    editable,
    links: gameFields(project)
      .slice(0, 100)
      .map(({ id, label, value }) => ({ id, label, value: value.slice(0, 200) })),
  }
}
export type ReviewInput = ReturnType<typeof prepareReview>

export function readReviewInput(raw: unknown): ReviewInput | undefined {
  if (
    !obj(raw) ||
    typeof raw.focus !== 'string' ||
    raw.focus.length > 1200 ||
    !str(raw.brief, 20000) ||
    !Array.isArray(raw.editable) ||
    raw.editable.length > 32 ||
    !Array.isArray(raw.links) ||
    raw.links.length > 100
  )
    return
  const { brief, focus } = raw
  try {
    if (!obj(JSON.parse(brief))) return
  } catch {
    return
  }
  const editable: ReviewInput['editable'] = []
  const links: ReviewInput['links'] = []
  for (const s of raw.editable) {
    if (
      !obj(s) ||
      !str(s.id, 160) ||
      !str(s.title, 100) ||
      typeof s.body !== 'string' ||
      s.body.length > 3500 ||
      (s.status !== 'Proposed' && s.status !== 'Approved' && s.status !== 'Implemented' && s.status !== 'Verified')
    )
      return
    editable.push({ id: s.id, title: s.title, body: s.body, status: s.status })
  }
  for (const f of raw.links) {
    if (!obj(f) || !str(f.id, 350) || !str(f.label, 220) || typeof f.value !== 'string' || f.value.length > 200)
      return
    links.push({ id: f.id, label: f.label, value: f.value })
  }
  return { focus, brief, editable, links }
}

export function readReview(raw: unknown): Review | undefined {
  if (!obj(raw)) return
  const { concerns = [], proposals = [], questions = [] } = raw
  if (
    !Array.isArray(concerns) ||
    concerns.length > 6 ||
    !concerns.every((c) => str(c, 600)) ||
    !Array.isArray(proposals) ||
    proposals.length > 6 ||
    !Array.isArray(questions) ||
    questions.length > 5
  )
    return
  const review: Review = { concerns, proposals: [], questions: [] }
  for (const p of proposals) {
    if (!obj(p) || !str(p.title, 100) || !str(p.body, 3500) || !str(p.reason, 450)) return
    const item: Proposal = { title: p.title.trim(), body: p.body.trim(), reason: p.reason.trim() }
    if (p.id !== undefined && p.id !== null && p.id !== '') {
      if (!str(p.id, 160)) return
      item.id = p.id
    }
    if (p.links !== undefined) {
      if (!Array.isArray(p.links) || p.links.length > 8 || !p.links.every((k) => str(k, 350))) return
      item.links = [...new Set<string>(p.links)]
    }
    review.proposals.push(item)
  }
  for (const q of questions) {
    if (
      !obj(q) ||
      !str(q.title, 100) ||
      !str(q.prompt, 350) ||
      !Array.isArray(q.ideas) ||
      q.ideas.length > 4 ||
      !q.ideas.every((i) => str(i, 140))
    )
      return
    review.questions.push({ title: q.title.trim(), prompt: q.prompt.trim(), ideas: q.ideas })
  }
  if (review.concerns.length + review.questions.length + review.proposals.length) return review
}

// Recheck targets at approval time. The model supplies prose only. Section
// identity, links, references, locks and review status belong to the studio.
export function proposalIssue(p: Proposal, project: Project, input: ReviewInput) {
  const current = project.sections.find((s) => s.id === p.id)
  if (current?.locked) return 'This section is locked.'
  if (p.id) {
    const base = input.editable.find((s) => s.id === p.id)
    if (
      !current ||
      !base ||
      current.title !== base.title ||
      current.body !== base.body ||
      current.status !== base.status
    )
      return 'The section changed or is outside this review.'
    if (norm(current.title) !== norm(p.title)) return 'This section has a different title.'
  } else if (project.sections.some((s) => norm(s.title) === norm(p.title)))
    return 'A section with this title already exists.'
  if (p.links?.some((k) => !input.links.some((l) => l.id === k) || !gameFields(project).some((f) => f.id === k)))
    return 'An editor link is unavailable.'
  if (!p.body.trim() || p.body.length > 3500) return 'Enter a section of up to 3,500 characters.'
  return ''
}

export function applyProposals(project: Project, input: ReviewInput, items: Proposal[]) {
  let sections = [...project.sections]
  const used = new Set<string>()
  for (const p of items) {
    const error = proposalIssue(p, project, input)
    if (error) throw Error(error)
    if (used.has(norm(p.title))) throw Error('Choose one suggestion for each section.')
    used.add(norm(p.title))
    const old = sections.find((s) => s.id === p.id)
    const item: Section = {
      ...old,
      id: old?.id || uid(),
      title: old?.title || p.title.trim(),
      body: p.body.trim(),
      status: 'Proposed',
    }
    const links = [...new Set([...(item.factKeys || []), ...(p.links || [])])]
    if (links.length) item.factKeys = links
    if (old) sections = sections.map((s) => (s.id === old.id ? item : s))
    else sections.push(item)
  }
  if (sections.length > 2000) throw Error('Make room in the design document before adding more sections.')
  return sections
}

export function localQuestions(project: Project) {
  const game = project.cartridges?.find((c) => c.kind === 'game' && c.id === project.activeGameId)
  const suggestions: Question[] = []
  function offer(title: string, prompt: string, ...ideas: string[]) {
    if (project.sections.some((s) => norm(s.title) === norm(title))) return
    suggestions.push({ title: title.slice(0, 100), prompt, ideas })
  }
  if (project.concept) {
    offer(
      'First playable moment',
      'In the first ten seconds of ' + project.name + ', how does the player discover what they can do?',
      'Let a moving object invite interaction',
      'Give the player one reversible choice',
      'Show the goal before explaining the controls',
    )
    offer(
      'Player motivation',
      'What would make someone come back to ' + project.name + '?',
      'Master a short challenge',
      'Grow something over many sessions',
      'Uncover another piece of the story',
    )
  }
  for (const s of game?.systems || []) {
    const label = s.title.slice(0, 68)
    if (s.kind === 'scene' || s.kind === 'stage') {
      const landmark = s.value.find((r) => r.role && r.role !== s.roles[0]) || s.value[0]
      offer(
        label + ' · Landmarks',
        'What should draw attention to ' + landmark.label + ' in ' + label + '?',
        'Give it a recognizable silhouette',
        'Use a contrasting color and a sound cue',
        'Frame the view from the starting point',
      )
    }
    if (s.kind === 'behavior')
      offer(
        label + ' · Feedback',
        'How should players notice a change from ' + s.value[0].label + ' in ' + label + '?',
        'Change the animation or pace',
        'Repeat a distinctive sound',
        'Explain the new action briefly',
      )
    if (s.kind === 'grid')
      offer(
        label + ' · First puzzle',
        'How will the player learn what the tiles in ' + label + ' do?',
        'A tiny practice board',
        'One safe move with immediate feedback',
        'Free undo and a hint after a pause',
      )
    if (s.kind === 'path')
      offer(
        label + ' · Pacing',
        'How should the player feel near the end of ' + label + '?',
        'A final sprint',
        'Time to explore',
        'One last decision',
      )
    if (s.kind === 'table' && s.key !== 'storyMission')
      offer(
        label + ' · Balance',
        'Which choice in ' + label + ' should the player wrestle with?',
        'Spend now or save for later',
        'Trade speed for flexibility',
        'Try an unfamiliar strategy',
      )
  }
  if (project.beats.length)
    offer(
      'Story pacing',
      'What changes for the player after “' + shortTitle(project.beats[0].title) + '”?',
      'Open a new route',
      'Reveal an unexpected consequence',
      'Introduce a new ability',
    )
  if (project.artNotes || project.cover || project.references?.length)
    offer(
      'Visual hierarchy',
      'How should an interactive object stand out against the chosen art direction?',
      'Consistent shape language',
      'Motion on approach',
      'A high-contrast outline',
    )
  offer(
    'Feedback and feel',
    'How will players know their first action in ' + project.name + ' worked?',
    'Change the sound and motion together',
    'Show the result in the world',
    'Let a character react',
  )
  offer(
    'Recovery',
    'What should happen after a mistake?',
    'Immediate retry',
    'Offer a clue',
    'Let the player undo one action',
  )
  return suggestions.slice(0, 3)
}
function shortTitle(value: string) {
  return value.slice(0, 90)
}
