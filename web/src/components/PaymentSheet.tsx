'use client'

// 每次实际收款保留独立的请求标识，断网和刷新后先核对流水，再决定是否重发原请求。
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { addPayment, getOrder } from '@/lib/api'
import { isRejectedRequest } from '@/lib/api-client'
import { clearDraft, loadDraft, saveDraft } from '@/lib/draft'
import { hapticFeedback } from '@/lib/feedback'
import { getPaymentMethodLabel } from '@/lib/format'
import { fenToYuan, yuanToFen } from '@/lib/money'
import type { Settlement, WorkOrder } from '@/lib/types'
import BottomSheet from './mobile/BottomSheet'
import SettlementAmounts from './SettlementAmounts'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { RadioGroup, RadioGroupItem } from './ui/radio-group'

type PaymentAttempt = { requestId: string; amount: number; method: string; type: string }

export const paymentDraftKey = (orderId: number) => 'payment:' + orderId

export default function PaymentSheet({ order, settlement, onOrderChange, onPendingChange, onClose, children }: {
  order: WorkOrder
  settlement: Settlement
  onOrderChange: (order: WorkOrder) => void
  onPendingChange: (pending: boolean) => void
  onClose: () => void
  children: React.ReactNode
}) {
  const key = paymentDraftKey(order.id)
  const [attempt, setAttempt] = useState(() => loadDraft<PaymentAttempt>(key))
  const [amount, setAmount] = useState(() => fenToYuan(settlement.actualAmount - settlement.paidAmount))
  const [method, setMethod] = useState('cash')
  const [message, setMessage] = useState('')
  const [checkedMissing, setCheckedMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const recorded = attempt && settlement.payments?.find(p => p.requestId === attempt.requestId)

  function forget(payment: PaymentAttempt) {
    if (loadDraft<PaymentAttempt>(key)?.requestId === payment.requestId) clearDraft(key)
    setAttempt(null)
    onPendingChange(!!loadDraft(key))
  }

  async function reconcile(payment: PaymentAttempt, closeOnMatch = false) {
    setCheckedMissing(false)
    try {
      const fresh = await getOrder(order.id, { skipToast: true, fresh: true })
      if (!mounted.current) return
      if (!fresh?.settlement?.payments) throw new Error('收款流水尚未载入')
      onOrderChange(fresh)
      if (fresh.settlement.payments.some(p => p.requestId === payment.requestId)) {
        setMessage('')
        if (closeOnMatch) {
          forget(payment)
          hapticFeedback()
          toast.success('收款已入账')
          onClose()
        }
      } else {
        setCheckedMissing(true)
        setMessage('已核对流水，暂未查到这笔收款。可以用同一笔记录重试。')
      }
    } catch {
      if (mounted.current) setMessage('暂时无法核对流水。恢复网络后，请先核对本次收款。')
    }
  }

  async function act(action: 'submit' | 'check' | 'retry') {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    try {
      let payment = attempt ?? loadDraft<PaymentAttempt>(key)
      if (payment && action !== 'retry') {
        setAttempt(payment)
        await reconcile(payment)
        return
      }
      if (!payment) {
        const cents = yuanToFen(amount)
        if (!Number.isSafeInteger(cents) || cents <= 0 || cents > settlement.actualAmount - settlement.paidAmount) {
          return setMessage('请输入大于零且不超过待收金额的数额。')
        }
        // 随机字节也适用于门店局域网内使用普通 HTTP 的浏览器。
        const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
        payment = { requestId, amount: cents, method, type: settlement.paidAmount > 0 ? 'supplement' : 'initial' }
        if (!saveDraft(key, payment)) return setMessage('浏览器无法保留本次收款标识。请允许本地存储后再登记。')
        setAttempt(payment)
        onPendingChange(true)
      }
      setCheckedMissing(false)
      setMessage('正在登记并核对本次收款…')
      try {
        const receipt = await addPayment(settlement.id, payment, { skipToast: true })
        if (receipt?.requestId !== payment.requestId) throw new Error('收款回执待核对')
      } catch (error) {
        if (!mounted.current) return
        if (isRejectedRequest(error) && error.status !== 409) {
          forget(payment)
          setMessage(error.message)
          return
        }
        await reconcile(payment)
        return
      }
      if (mounted.current) await reconcile(payment, true)
    } finally {
      locked.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <BottomSheet open onOpenChange={open => { if (!open) onClose() }} title="收款">
      {children}
      {(!attempt || recorded || checkedMissing) && <div className="mb-4"><SettlementAmounts settlement={settlement} /></div>}
      {attempt ? (
        <div className="flex flex-col gap-3">
          <p role="status">{recorded ? '已核对，本次收款已入账' : '本次收款待核对'} · {getPaymentMethodLabel(recorded?.method ?? attempt.method)} <span className="font-mono">¥{fenToYuan(recorded?.amount ?? attempt.amount)}</span></p>
          {recorded ? <Button onClick={() => { forget(attempt); onClose() }}>完成</Button> : <>
            {message && <p className="text-muted" role="status">{message}</p>}
            <Button disabled={busy} onClick={() => void act('check')}>核对收款记录</Button>
            {checkedMissing && <Button variant="outline" disabled={busy} onClick={() => void act('retry')}>重试这笔收款</Button>}
          </>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div><Label htmlFor="payment-amount">收款金额（元）</Label>
            <Input id="payment-amount" className="payment-amount mt-1" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} />
          </div>
          <div><span id="payment-method-label">收款方式</span>
            <RadioGroup aria-labelledby="payment-method-label" value={method} onValueChange={setMethod} className="payment-methods">
              {['cash', 'wechat', 'alipay', 'card', 'transfer'].map(value => (
                <Label key={value} className="payment-method flex items-center"><RadioGroupItem value={value} aria-label={getPaymentMethodLabel(value)} /> {getPaymentMethodLabel(value)}</Label>
              ))}
            </RadioGroup>
          </div>
          {message && <p role="status">{message}</p>}
          <Button className="mt-2 min-h-11" disabled={busy} onClick={() => void act('submit')}>确认收款</Button>
        </div>
      )}
    </BottomSheet>
  )
}
