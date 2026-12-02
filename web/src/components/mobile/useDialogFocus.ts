'use client'

// 受控弹层没有固定的触发器。记住本次入口，打开时先聚焦关闭键，避免弹出软键盘。
import { useRef } from 'react'

export function useDialogFocus() {
  const opener = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus(event: Event) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      const close = (event.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-dialog-close]')
      if (close) {
        event.preventDefault()
        close.focus({ preventScroll: true })
      }
    },
    onCloseAutoFocus(event: Event) {
      event.preventDefault()
      const target = opener.current
      const activeDialog = document.activeElement?.closest('[role="dialog"][data-state="open"]')
      // 连续打开下一层时，上一层退出的延迟回调不能抢走新弹层的焦点。
      if (target?.isConnected && (!activeDialog || activeDialog.contains(target))) {
        target.focus({ preventScroll: true })
      }
    }
  }
}
