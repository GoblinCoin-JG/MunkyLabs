import { useDialog } from './navigation'
import type { ReactNode, ButtonHTMLAttributes } from 'react'
import { X } from 'lucide-react'
export function Icon({
  title,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string }) {
  return (
    <button type="button" title={title} aria-label={title} {...props} className={'icon-btn ' + className}>
      {children}
    </button>
  )
}
export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close?: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useDialog()
  return (
    <dialog
      aria-label={title}
      ref={ref}
      className={'ml-dialog' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close?.()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close?.()
      }}
    >
      <div className="ml-inner">
        <div className="ml-heading">
          <h2>{title}</h2>
          {close && (
            <Icon title="Close" onClick={close}>
              <X />
            </Icon>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function CodexLogo({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7.3 20.3C.6 19.7.1 11.4 4.5 9a7.54 7.54 0 0 1 14.6-.4c6.2 2.3 4.7 11.3-1.7 11.7z" />
      <path d="m8 10 3 3-3 3m5-1h3.4" />
    </svg>
  )
}
