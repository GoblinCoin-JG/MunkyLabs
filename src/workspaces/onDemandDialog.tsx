import { useLayoutEffect, useState, type ComponentType } from 'react'
import type { Project } from '../types'
import { Modal } from '../ui'
import { PanelBoundary } from './PanelBoundary'

type Props = { project?: Project } & ({ close: () => void } | { back: () => void })

// Keep the original trigger in the page while loading. A native dialog
// owns Escape and focus immediately. Replace its contents as soon as the
// module arrives, without waiting for a Suspense transition.
export function onDemandDialog<P extends Props>(
  title: string,
  load: () => Promise<ComponentType<P>>,
  back?: string,
) {
  let cached: ComponentType<P> | undefined
  function Content({ data, close }: { data: P; close: () => void }) {
    const [state, set] = useState<{ View?: ComponentType<P>; error?: unknown }>(() => ({ View: cached }))
    useLayoutEffect(() => {
      if (state.View) return
      let active = true
      load().then(
        (View) => {
          cached = View
          if (active) set({ View })
        },
        (error) => {
          if (active) set({ error })
        },
      )
      return () => {
        active = false
      }
    }, [])
    if ('error' in state) throw state.error
    const View = state.View
    return View ? (
      <View {...data} />
    ) : (
      <Modal title={'Opening ' + title} close={close}>
        <p role="status">Loading studio tools…</p>
      </Modal>
    )
  }
  return function Dialog(props: P) {
    const close = 'close' in props ? props.close : props.back
    return (
      <PanelBoundary
        dialog
        title={title}
        current={() => props.project}
        exit={{ label: back || (props.project ? 'Back to project' : 'Back to library'), go: close }}
      >
        <Content data={props} close={close} />
      </PanelBoundary>
    )
  }
}
