import { currentGame } from '../model.ts'
import type { Project } from '../types.ts'
import { brokenLink, resolveLinks } from '../custom/bindings.ts'
import { editableExtras, readOnlyExtras } from '../engine/cartridge/systems.ts'
import { logicChanged, resolveBinding, type Build } from './systems.ts'

export function toolConnections(project: Project, tool: Build) {
  const binding = resolveBinding(project, tool.editor)
  const links = resolveLinks(project, tool)
  const problem = (!!tool.editor && !binding) || links.some(brokenLink)
  const revisit = logicChanged(currentGame(project), binding)
  const edits = binding ? [binding.system, ...editableExtras(binding)] : []
  const reads = binding ? readOnlyExtras(binding) : []
  const controls = links.flatMap((link) => (!brokenLink(link) && link.to ? [link.to.label] : []))
  const reconnect =
    tool.editor && !binding ? [tool.editor.system, ...(tool.editor.inputs || [])].map((s) => s.title) : []
  const state = problem
    ? 'Reconnect'
    : revisit
      ? 'Check calculations'
      : binding || controls.length
        ? 'Connected'
        : 'Independent'
  const access = [
    edits.length ? 'Edits ' + edits.map((s) => s.title).join(', ') : '',
    reads.length ? 'Reads ' + reads.map((s) => s.title).join(', ') : '',
    controls.length ? 'Settings ' + controls.join(', ') : '',
    reconnect.length ? 'Stored copy of ' + reconnect.join(', ') : '',
    links.some(brokenLink) ? 'Check control connections' : '',
  ].filter(Boolean)
  return { state, revisit, problem, edits, reads, controls, access }
}
export function relatedTools(project: Project, systemKey: string) {
  return (project.cartridges || []).flatMap((tool) => {
    if (tool.kind !== 'tool' || !tool.editor) return []
    const { edits, reads, revisit } = toolConnections(project, tool)
    const editable = edits.some((s) => s.key === systemKey)
    if (!editable && !reads.some((s) => s.key === systemKey)) return []
    return [{ tool, editable, revisit }]
  })
}
