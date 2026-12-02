'use client'

// 可横向滚动的状态筛选栏：实色底与单条激活指示线
import { useLayoutEffect, useRef } from 'react'

interface ScrollTabsProps {
  tabs: Array<{ label: string; value: string }>
  value: string
  onChange: (value: string) => void
}

export default function ScrollTabs({ tabs, value, onChange }: ScrollTabsProps) {
  const activeButton = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const button = activeButton.current
    const strip = button?.parentElement
    if (!button || !strip) return

    // 深链接和屏幕变窄时只平移标签栏，保留列表或弹层自己的纵向滚动位置。
    const reveal = () => {
      const item = button.getBoundingClientRect()
      const bounds = strip.getBoundingClientRect()
      if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left
      else if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right
    }

    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(strip)
    return () => observer.disconnect()
  }, [value])

  return (
    <div className="scroll-tabs">
      {tabs.map(t => {
        const active = t.value === value
        return (
          <button
            key={t.value}
            ref={active ? activeButton : null}
            type="button"
            className="scroll-tab"
            aria-pressed={active}
            onClick={() => onChange(t.value)}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
