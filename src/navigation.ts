import { useLayoutEffect, useRef } from 'react'

// Close before React removes the element. Native dialogs can then return
// keyboard focus to the invoking control, including inside another dialog.
export function useDialog() {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return ref
}

type Panel = 'menu' | 'chat' | undefined
export function usePanelFocus(panel: Panel, view: string) {
  const studio = useRef<HTMLDivElement>(null)
  const previous = useRef<{ panel: Panel; view: string }>({ panel: undefined, view })
  useLayoutEffect(() => {
    const from = previous.current
    previous.current = { panel, view }
    const root = studio.current
    if (!root || panel === from.panel || document.querySelector('dialog[open]')) return
    if (panel) {
      const area = root.querySelector(panel === 'chat' ? '.chat-pane' : '.sidebar')
      if (!area?.contains(document.activeElement))
        area?.querySelector<HTMLButtonElement>('[data-close-panel]')?.focus({ preventScroll: true })
    } else if (from.panel) {
      const next = from.view === view ? '[data-open-panel="' + from.panel + '"]' : 'main.stage'
      root.querySelector<HTMLElement>(next)?.focus({ preventScroll: true })
    }
  }, [panel, view])
  return studio
}

// Chat menus appear in different parts of the pane. Move keyboard users
// directly to the choices and restore the trigger after a selection.
export function useChatMenu(menu: string | null, open: (next: null) => void) {
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = list.current
    if (!menu || !el) return
    const trigger = document.activeElement
    const first =
      el.querySelector<HTMLButtonElement>('button[aria-pressed=true]') ||
      el.querySelector<HTMLButtonElement>('button:enabled')
    first?.focus({ preventScroll: true })
    const dismiss = (event: FocusEvent) => {
      if (event.target instanceof Node && !el.contains(event.target)) open(null)
    }
    // Tabbing out keeps the new destination. If the menu itself was
    // removed first, focus may already have fallen back to the page.
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('focusin', dismiss)
      if (
        trigger instanceof HTMLElement &&
        (document.activeElement === document.body || el.contains(document.activeElement))
      )
        trigger.focus({ preventScroll: true })
    }
  }, [menu, open])
  return list
}
