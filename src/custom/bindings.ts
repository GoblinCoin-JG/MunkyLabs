import type { Project, ToolBinding } from '../types.ts'
import type { Cartridge } from '../engine/cartridge/guide.ts'
import { resolveBinding } from '../workshop/systems.ts'
import { currentGame } from '../model.ts'

type Control = Cartridge['controls'][number]
export function accepts(c: Control, value: number) {
  const steps = (value - c.min) / c.step
  return (
    Number.isFinite(value) &&
    value >= c.min &&
    value <= c.max &&
    (value === c.max || Math.abs(steps - Math.round(steps)) < 1e-6)
  )
}

// Slider connections transfer reviewed numeric values. A visual editor may
// separately propose changes to one checked game system in the same project.
export function resolveLinks(project: Project, tool: Cartridge) {
  const game = currentGame(project)
  const links = project.toolBindings?.filter((l) => l.toolId === tool.id && l.gameId === game?.id) || []
  return links.map((link) => ({
    link,
    from: tool.controls.find((c) => c.key === link.control),
    to: game?.controls.find((c) => c.key === link.setting),
  }))
}

export function brokenLink({ from, to }: ReturnType<typeof resolveLinks>[number]) {
  return !from || !to || !accepts(from, to.value)
}

export function connectControls(project: Project, tool: Cartridge, bindings: ToolBinding[]) {
  const game = currentGame(project)
  if (!game || !project.cartridges?.some((c) => c.id === tool.id && c.kind === 'tool'))
    throw Error('Reopen this tool with your game selected.')
  const used = new Set<string>()
  const mapped = new Map<string, number>()
  for (const b of bindings) {
    const source = tool.controls.find((c) => c.key === b.control)
    const target = game.controls.find((c) => c.key === b.setting)
    if (
      b.gameId !== game.id ||
      b.toolId !== tool.id ||
      !source ||
      !target ||
      used.has(b.setting) ||
      mapped.has(b.control)
    )
      throw Error('Choose each game setting only once.')
    if (!accepts(source, target.value))
      throw Error(
        source.label +
          ' cannot display the current game value of ' +
          target.value +
          '. Choose a compatible control.',
      )
    used.add(b.setting)
    mapped.set(b.control, target.value)
  }
  const toolBindings = [
    ...(project.toolBindings || []).filter(
      (b) => b.toolId !== tool.id || (b.gameId !== game.id && !mapped.has(b.control)),
    ),
    ...bindings,
  ]
  return {
    toolBindings,
    cartridges: project.cartridges.map((c) =>
      c.id !== tool.id
        ? c
        : { ...c, controls: c.controls.map((k) => ({ ...k, value: mapped.get(k.key) ?? k.value })) },
    ),
  }
}

export function applyTool(project: Project, tool: Cartridge) {
  const game = currentGame(project)
  const links = resolveLinks(project, tool)
  if (!game || !links.length || !project.cartridges?.some((c) => c.kind === 'tool' && c.id === tool.id))
    throw Error('Connect this tool to the current game first.')
  const values = new Map<string, number>()
  for (const { from, to } of links) {
    if (!from || !to || !accepts(from, to.value) || values.has(to.key))
      throw Error('The controls changed. Review the connections before applying.')
    if (from.value === to.value) continue
    if (!accepts(from, from.value) || !accepts(to, from.value))
      throw Error(to.label + ' needs a value from ' + to.min + ' to ' + to.max + ' in steps of ' + to.step + '.')
    values.set(to.key, from.value)
  }
  return {
    cartridges: project.cartridges.map((c) =>
      c.id === game.id
        ? { ...c, controls: c.controls.map((k) => ({ ...k, value: values.get(k.key) ?? k.value })) }
        : c.id === tool.id
          ? { ...c, controls: tool.controls }
          : c,
    ),
  }
}

// Read through the saved game when reopening a connected tool, even after
// tuning from Playtest. Leave unmatched or incompatible controls alone.
export function withGameValues<T extends Cartridge>(project: Project, tool: T): T {
  const editor = resolveBinding(project, tool.editor)
  if (editor && tool.editor !== editor) tool = { ...tool, editor }
  const links = resolveLinks(project, tool)
  if (!links.length) return tool
  const controls = tool.controls.map((c) => {
    const value = links.find((l) => l.from === c)?.to?.value
    return value !== undefined && accepts(c, value) ? { ...c, value } : c
  })
  return controls.some((c, i) => c.value !== tool.controls[i].value) ? { ...tool, controls } : tool
}
