'use client'

// 实色操作面板：手机从底部展开，桌面收敛为固定宽度对话框
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { useDialogFocus } from './useDialogFocus'

interface BottomSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  children: React.ReactNode
  className?: string
  /** 顶部把手条（默认显示） */
  handle?: boolean
}

export default function BottomSheet({ open, onOpenChange, title, children, className, handle = true }: BottomSheetProps) {
  const focus = useDialogFocus()
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className={cn('sheet-material bottom-sheet-panel', className)}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        {...focus}
      >
        {handle && (
          <div className="flex justify-center pt-2 pb-1">
            <div className="h-1 w-9 rounded-full" style={{ background: 'var(--hairline-strong)' }} />
          </div>
        )}
        {title ? (
          <SheetHeader className="pb-2">
            <SheetTitle className="text-[16px]">{title}</SheetTitle>
            <SheetDescription className="sr-only">{title}</SheetDescription>
          </SheetHeader>
        ) : (
          // 无标题时仍需可访问名，避免读屏器读到空弹窗
          <SheetTitle className="sr-only">弹窗</SheetTitle>
        )}
        <div className="bottom-sheet-body">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
