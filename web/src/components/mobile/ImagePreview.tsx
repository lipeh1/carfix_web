'use client'

// 全屏图片预览：黑底 lightbox + 左右滑动切换，替代旧 van-image-preview
// cover 插槽用于底部操作条（报价图「保存图片」等）
import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useDialogFocus } from './useDialogFocus'

interface ImagePreviewProps {
  images: string[]
  /** 初始展示的图片下标 */
  index?: number
  onClose: () => void
  label?: string
  /** 底部覆盖操作条 */
  cover?: React.ReactNode
}

export default function ImagePreview({ images, index = 0, onClose, cover, label = '接车照片' }: ImagePreviewProps) {
  const focus = useDialogFocus()
  const [current, setCurrent] = useState(index)
  // 滑动跟手的实时偏移
  const [dragX, setDragX] = useState(0)
  const startX = useRef(0)
  const dragging = useRef(false)
  const multiple = images.length > 1

  const go = (dir: 1 | -1) => {
    const next = current + dir
    if (next >= 0 && next < images.length) setCurrent(next)
  }

  const onTouchStart = (e: React.TouchEvent) => {
    startX.current = e.touches[0].clientX
    dragging.current = true
  }
  const onTouchMove = (e: React.TouchEvent) => {
    if (!dragging.current) return
    setDragX(e.touches[0].clientX - startX.current)
  }
  const onTouchEnd = () => {
    if (!dragging.current) return
    dragging.current = false
    // 滑动超过 60px 切换图片，否则弹回
    if (dragX < -60) go(1)
    else if (dragX > 60) go(-1)
    setDragX(0)
  }

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50" />
        <Dialog.Content aria-describedby={undefined} {...focus} className="fixed inset-0 z-50 flex flex-col"
          style={{ background: 'var(--preview-canvas)', color: 'var(--overlay-ink)' }}
          onKeyDown={e => {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault()
              go(e.key === 'ArrowRight' ? 1 : -1)
            }
          }}>
          <Dialog.Title className="sr-only">{label}预览</Dialog.Title>
          {/* 顶栏：序号 + 关闭 */}
          <div className="flex items-center justify-between px-4 py-3" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)' }}>
            <div className="flex items-center gap-2">
              {multiple && <>
                <button type="button" aria-label="上一张" className="pressable grid size-11 place-items-center disabled:opacity-40" disabled={current === 0} onClick={() => go(-1)}><ChevronLeft size={20} /></button>
                <span aria-live="polite" className="font-mono text-[13px]">{current + 1}/{images.length}</span>
                <button type="button" aria-label="下一张" className="pressable grid size-11 place-items-center disabled:opacity-40" disabled={current === images.length - 1} onClick={() => go(1)}><ChevronRight size={20} /></button>
              </>}
            </div>
            <button
              type="button"
              aria-label="关闭"
              data-dialog-close=""
              className="pressable flex size-11 items-center justify-center rounded-full"
              style={{ background: 'var(--preview-control)' }}
              onClick={onClose}
            >
              <X size={20} style={{ color: 'var(--overlay-ink)' }} />
            </button>
          </div>

          {/* 图片区：滑动切换 */}
          <div
            className="flex flex-1 items-center justify-center overflow-hidden px-2"
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onTouchCancel={() => { dragging.current = false; setDragX(0) }}
          >
            {/* 全屏 lightbox 按手势拖动渲染，dataURL/Blob URL 不走 next/image 优化（豁免 no-img-element） */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={current}
              src={images[current]}
              alt={`${label}，第 ${current + 1} 张`}
              draggable={false}
              className="max-h-full max-w-full select-none object-contain"
              style={{
                transform: `translateX(${dragX}px)`,
                transition: dragX !== 0 ? 'none' : 'transform 0.25s cubic-bezier(0.25, 0.1, 0.25, 1)'
              }}
            />
          </div>

          {/* 底部操作条（报价图保存等） */}
          {cover && (
            <div
              className="flex items-center justify-center px-4 py-4"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}
            >
              {cover}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
