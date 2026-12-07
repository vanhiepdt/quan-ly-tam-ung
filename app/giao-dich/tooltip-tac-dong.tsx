'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { noiDungTacDong, type TacDongTien } from '@/lib/tai-chinh/tac-dong-nhat-ky'

export function TooltipTacDong({ impact, children }: { impact: TacDongTien; children: ReactNode }) {
  const id = useId()
  const anchor = useRef<HTMLSpanElement>(null)
  const tooltip = useRef<HTMLSpanElement>(null)
  const hovered = useRef(false)
  const focused = useRef(false)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ left: 8, top: 8 })
  const text = noiDungTacDong(impact)
  function update() {
    const rect = anchor.current?.getBoundingClientRect()
    if (!rect) return
    const height = tooltip.current?.getBoundingClientRect().height ?? 112
    const below = rect.bottom + 8
    const above = rect.top - height - 8
    const top = below + height <= window.innerHeight - 8 ? below
      : above >= 8 ? above : Math.max(8, Math.min(below, window.innerHeight - height - 8))
    setPosition({ left: Math.max(8, Math.min(rect.left, window.innerWidth - 272)), top })
  }
  useEffect(() => {
    if (!open) return
    const reposition = () => update()
    update()
    window.addEventListener('scroll', reposition, true)
    window.addEventListener('resize', reposition)
    return () => {
      window.removeEventListener('scroll', reposition, true)
      window.removeEventListener('resize', reposition)
    }
  }, [open])
  return <span ref={anchor} tabIndex={0}
    className="inline-flex rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
    aria-label={`${impact.cot}: ${text}`} aria-describedby={open ? id : undefined}
    onMouseEnter={() => { hovered.current = true; update(); setOpen(true) }}
    onMouseLeave={() => { hovered.current = false; setOpen(focused.current) }}
    onFocus={() => { focused.current = true; update(); setOpen(true) }}
    onBlur={() => { focused.current = false; setOpen(hovered.current) }}
    onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
    {children}
    {open && createPortal(<span ref={tooltip} id={id} role="tooltip"
      className="pointer-events-none fixed z-[70] w-64 whitespace-pre-line rounded-xl border border-slate-200 bg-slate-950 px-3 py-2 text-left text-xs font-normal text-white shadow-xl"
      style={position}>{text}</span>, document.body)}
  </span>
}
