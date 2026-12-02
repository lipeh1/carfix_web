'use client'

// 工单、收款和交车共用同一份账单口径，突出实际仍待收的金额。
import { fenToYuan } from '@/lib/money'
import type { Settlement } from '@/lib/types'

export default function SettlementAmounts({ settlement }: { settlement: Settlement }) {
  const { totalAmount, discount, actualAmount, paidAmount } = settlement
  return (
    <>
      <div className="settlement-due"><span>待收金额</span><span className="amount">¥{fenToYuan(actualAmount - paidAmount)}</span></div>
      <dl className="settlement-ledger">
        <div><dt>项目合计</dt><dd>¥{fenToYuan(totalAmount)}</dd></div>
        <div className={!discount ? 'ledger-quiet' : ''}><dt>优惠</dt><dd>{discount > 0 ? '−' : ''}¥{fenToYuan(discount)}</dd></div>
        <div><dt>优惠后应收</dt><dd>¥{fenToYuan(actualAmount)}</dd></div>
        <div className="ledger-total"><dt>已收金额</dt><dd>¥{fenToYuan(paidAmount)}</dd></div>
      </dl>
    </>
  )
}
