'use client'

// 检测报价编辑器：工时/配件两组条目 + 常用预设/小保养模板/复制上次 + 草稿（自旧 Quote.vue 移植）
import { useEffect, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { X, Plus } from 'lucide-react'
import NavBar from '@/components/mobile/NavBar'
import Cell from '@/components/mobile/Cell'
import BottomSheet from '@/components/mobile/BottomSheet'
import ScrollTabs from '@/components/mobile/ScrollTabs'
import { useConfirm } from '@/components/mobile/ConfirmProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { getOrder, saveQuote, getLastQuote } from '@/lib/api'
import { isRejectedRequest } from '@/lib/api-client'
import type { WorkOrder } from '@/lib/types'
import { fenToYuan, yuanToFen } from '@/lib/money'
import { saveDraft, loadDraft, clearDraft } from '@/lib/draft'

// 报价条目（页面内金额均为「元」字符串，提交/载入时才与后端的「分」换算）
interface QuoteItem {
  _id: string
  type: 'service' | 'part'
  name: string
  quantity: string
  unitPrice: string
  subtotal: number
}

type QuoteDraft = { inspection: string; discount: string; items: QuoteItem[]; awaitingReceipt?: boolean }
type QuotePhase = 'loading' | 'loadError' | 'editing' | 'saving' | 'checking' | 'unknown' | 'different' | 'matched' | 'locked'

function readQuote(order: WorkOrder): QuoteDraft {
  return {
    inspection: order.inspection || '',
    discount: fenToYuan(order.discount),
    items: (order.repairItems ?? []).filter(i => i.source === 'quote').map(i => ({
      _id: String(i.id), type: i.type as QuoteItem['type'], name: i.name,
      quantity: String(i.quantity), unitPrice: fenToYuan(i.unitPrice), subtotal: i.subtotal / 100
    }))
  }
}

// 数据库回读顺序可能不同。按项目内容逐项对比，保留同名明细的重复次数。
function sameQuote(a: QuoteDraft, b: QuoteDraft) {
  const rows = (d: QuoteDraft) => d.items.map(i => JSON.stringify([i.type, i.name, Number(i.quantity), yuanToFen(i.unitPrice)])).sort()
  return a.inspection === b.inspection && yuanToFen(a.discount) === yuanToFen(b.discount)
    && JSON.stringify(rows(a)) === JSON.stringify(rows(b))
}

const canEdit = (order: WorkOrder) => ['pending_inspection', 'pending_quote'].includes(order.status)

// 常用项目预设
const PRESETS = {
  service: [
    { name: '发动机检测', price: 200 },
    { name: '刹车系统检测', price: 150 },
    { name: '四轮定位', price: 180 },
    { name: '机油更换工时', price: 50 },
    { name: '空调清洗', price: 120 },
    { name: '轮胎更换工时', price: 80 },
    { name: '电瓶更换工时', price: 30 },
    { name: '变速箱保养', price: 300 },
    { name: '节气门清洗', price: 100 },
    { name: '喷油嘴清洗', price: 150 },
    { name: '三元催化清洗', price: 200 },
    { name: '底盘检查', price: 100 }
  ],
  part: [
    { name: '机油（4L）', price: 280 },
    { name: '机油滤芯', price: 35 },
    { name: '空气滤芯', price: 50 },
    { name: '空调滤芯', price: 45 },
    { name: '前刹车片', price: 280 },
    { name: '后刹车片', price: 260 },
    { name: '刹车油', price: 80 },
    { name: '火花塞（4支）', price: 200 },
    { name: '电瓶', price: 450 },
    { name: '轮胎（条）', price: 400 },
    { name: '雨刮片（对）', price: 60 },
    { name: '防冻液', price: 120 }
  ]
}

// 小保养一键模板：最高频场景，生成后可改数量单价
const MINOR_MAINTENANCE = [
  { type: 'part' as const, name: '机油（4L）', price: 280 },
  { type: 'part' as const, name: '机油滤芯', price: 35 },
  { type: 'service' as const, name: '机油更换工时', price: 50 }
]

const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const formatAmount = (n: number | string) => Number(n || 0).toFixed(2)

export default function QuotePage() {
  const { id } = useParams<{ id: string }>()
  return <QuoteEditor key={id} orderId={Number(id)} />
}

function QuoteEditor({ orderId }: { orderId: number }) {
  const router = useRouter()
  const confirm = useConfirm()
  const reduceMotion = useReducedMotion()

  // 报价表单草稿键（按工单隔离）
  const DRAFT_KEY = 'quote:' + orderId

  const [inspection, setInspection] = useState('')
  const [discount, setDiscount] = useState('0')
  const [items, setItems] = useState<QuoteItem[]>([])
  const [phase, setPhase] = useState<QuotePhase>('loading')
  const [readAttempt, setReadAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const sending = useRef(false)
  const [showItemPicker, setShowItemPicker] = useState(false)
  const [pickerTab, setPickerTab] = useState('service')
  const [order, setOrder] = useState<WorkOrder | null>(null)

  const serviceItems = items.filter(i => i.type === 'service')
  const partItems = items.filter(i => i.type === 'part')
  const itemsTotal = items.reduce((sum, i) => sum + (Number(i.subtotal) || 0), 0)
  const finalAmount = Math.max(0, itemsTotal - (Number(discount) || 0))

  // 计算小计（更新条目时同步）
  const updateItem = (itemId: string, patch: Partial<QuoteItem>) => {
    setItems(prev => prev.map(i => {
      if (i._id !== itemId) return i
      const next = { ...i, ...patch }
      next.subtotal = Number(next.quantity || 0) * Number(next.unitPrice || 0)
      return next
    }))
  }

  const addItem = (type: 'service' | 'part') => {
    setItems(prev => [...prev, { _id: genId(), type, name: '', quantity: '1', unitPrice: '', subtotal: 0 }])
  }

  // 添加预设项目：同名项目数量 +1，否则新增
  const addPresetItem = (preset: { name: string; price: number }) => {
    const type = pickerTab as 'service' | 'part'
    setItems(prev => {
      const existing = prev.find(i => i.name === preset.name && i.type === type)
      if (existing) {
        toast('已添加到现有项目')
        return prev.map(i => i._id === existing._id
          ? { ...i, quantity: String(Number(i.quantity) + 1), subtotal: (Number(i.quantity) + 1) * Number(i.unitPrice || 0) }
          : i)
      }
      return [...prev, { _id: genId(), type, name: preset.name, quantity: '1', unitPrice: String(preset.price), subtotal: preset.price }]
    })
    setShowItemPicker(false)
  }

  // 删除项目
  const removeItem = (itemId: string) => {
    setItems(prev => prev.filter(i => i._id !== itemId))
  }

  // 复制这辆车上次已完成工单的报价项目（接口金额为分，转为元）
  const copyLastItems = async () => {
    try {
      const data = await getLastQuote(orderId)
      if (!data.order || !data.items || data.items.length === 0) {
        return toast('这辆车还没有已完成的历史工单')
      }
      setItems(prev => {
        const next = prev.map(item => ({ ...item }))
        for (const it of data.items) {
          const existing = next.find(i => i.name === it.name && i.type === it.type)
          if (existing) {
            existing.quantity = String(Number(existing.quantity) + it.quantity)
            existing.subtotal = Number(existing.quantity) * Number(existing.unitPrice)
          } else {
            next.push({
              _id: genId(),
              type: it.type as 'service' | 'part',
              name: it.name,
              quantity: String(it.quantity),
              unitPrice: fenToYuan(it.unitPrice),
              subtotal: it.subtotal / 100
            })
          }
        }
        return next
      })
      toast.success(`已带入 ${data.order.orderNo} 的 ${data.items.length} 项`)
    } catch { /* 已拦截 */ }
  }

  // 小保养一键模板
  const applyMinorMaintenance = () => {
    setItems(prev => {
      const next = prev.map(item => ({ ...item }))
      for (const t of MINOR_MAINTENANCE) {
        const existing = next.find(i => i.name === t.name && i.type === t.type)
        if (existing) {
          existing.quantity = String(Number(existing.quantity) + 1)
          existing.subtotal = Number(existing.quantity) * Number(existing.unitPrice)
        } else {
          next.push({ _id: genId(), type: t.type, name: t.name, quantity: '1', unitPrice: String(t.price), subtotal: t.price })
        }
      }
      return next
    })
    toast.success('已生成小保养项目，可调整数量价格')
  }

  function fillForm(draft: QuoteDraft) {
    setInspection(draft.inspection)
    setDiscount(draft.discount)
    setItems(draft.items)
  }

  // 读取工单成功后才开放编辑；等待回执的草稿优先核对，刷新也走同一条路径。
  useEffect(() => {
    let active = true
    const draft = loadDraft<QuoteDraft>(DRAFT_KEY)
    async function read() {
      try {
        const fresh = await getOrder(orderId, { skipToast: true, fresh: true })
        if (!active) return
        if (fresh?.id !== orderId || !Array.isArray(fresh.repairItems)) throw new Error('工单报价不完整')
        const saved = readQuote(fresh)
        setOrder(fresh)
        if (draft?.awaitingReceipt) {
          fillForm(draft)
          if (fresh.status !== 'pending_inspection' && sameQuote(saved, draft)) {
            clearDraft(DRAFT_KEY)
            setPhase('matched')
          } else {
            setPhase('different')
          }
          return
        }
        fillForm(saved)
        if (!canEdit(fresh)) {
          setPhase('locked')
          return
        }
        if (draft?.items && !sameQuote(draft, saved)) {
          const restore = await confirm({ title: '恢复草稿', message: '检测到未提交的报价内容，是否恢复？' })
          if (!active) return
          if (restore) fillForm(draft)
          else clearDraft(DRAFT_KEY)
        }
        setPhase('editing')
      } catch {
        if (active) setPhase(draft?.awaitingReceipt ? 'unknown' : 'loadError')
      }
    }
    void read()
    return () => { active = false }
  }, [orderId, DRAFT_KEY, readAttempt, confirm])

  // 保存报价
  const saveQuoteHandler = async () => {
    if (phase !== 'editing' || !order || sending.current) return
    if (items.length === 0) {
      return toast('请至少添加一个维修项目')
    }
    // 校验项目名称必填；数量为正数；单价允许小数且不能为负
    const invalid = items.find(
      i => !i.name
        || i.unitPrice === ''
        || !Number.isFinite(Number(i.unitPrice))
        || Number(i.unitPrice) < 0
        || !Number.isFinite(Number(i.quantity))
        || Number(i.quantity) <= 0
    )
    if (invalid) {
      return toast('请填写完整的项目名称和单价')
    }
    if (!Number.isFinite(Number(discount)) || Number(discount) < 0) return toast('请输入有效的优惠金额')

    const draft = { inspection, discount, items }
    if (!saveDraft(DRAFT_KEY, { ...draft, awaitingReceipt: true })) {
      return setMessage('浏览器无法保留本次报价草稿。请允许本地存储后再提交。')
    }
    sending.current = true
    setPhase('saving')
    setMessage('')
    try {
      const receipt = await saveQuote(orderId, {
        expectedUpdatedAt: order.updatedAt,
        items: items.map(i => ({
          type: i.type,
          name: i.name,
          quantity: Number(i.quantity),
          unitPrice: yuanToFen(i.unitPrice)
        })),
        inspection,
        discount: yuanToFen(discount)
      }, { skipToast: true })
      if (!receipt?.success) throw new Error('报价回执待核对')
      toast.success('报价单已生成')
      clearDraft(DRAFT_KEY)
      // 有来路才返回；直接打开本页 URL（无历史）时落到工单详情，避免把用户退出站点
      if (window.history.state?.key != null) {
        router.back()
      } else {
        router.replace(`/orders/${orderId}`)
      }
    } catch (error) {
      if (isRejectedRequest(error) && error.status !== 409) {
        saveDraft(DRAFT_KEY, draft)
        setMessage(error.message)
        setPhase('editing')
      } else {
        setPhase('checking')
        setReadAttempt(n => n + 1)
      }
    } finally {
      sending.current = false
    }
  }

  useEffect(() => {
    if (phase !== 'editing' || !order) return
    const draft = { inspection, discount, items }
    const timer = setTimeout(() => {
      if (sameQuote(draft, readQuote(order))) clearDraft(DRAFT_KEY)
      else saveDraft(DRAFT_KEY, draft)
    }, 400)
    return () => clearTimeout(timer)
  }, [inspection, discount, items, phase, order, DRAFT_KEY])

  // 仅项目增删提供短反馈；既有内容不重复进场，减弱动态时立即更新
  const renderItem = (item: QuoteItem, placeholder: string) => (
    <motion.div
      key={item._id}
      className="quote-item"
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.16 }}
      layout={reduceMotion ? false : 'position'}
    >
      <div className="quote-item-name">
        <Input
          value={item.name}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={e => updateItem(item._id, { name: e.target.value })}
        />
        {/* 删除按钮保持完整触控面积，按压不使用过冲弹跳 */}
        <motion.button
          type="button"
          aria-label="删除项目"
          className="quote-item-remove"
          whileTap={reduceMotion ? undefined : { scale: 0.94 }}
          transition={{ type: 'spring', bounce: 0, duration: 0.2 }}
          onClick={() => removeItem(item._id)}
        >
          <X size={18} />
        </motion.button>
      </div>
      <div className="quote-item-values">
        <div className="quote-item-field">
          <label htmlFor={item._id + '-quantity'}>数量</label>
          <Input
            id={item._id + '-quantity'}
            inputMode="decimal"
            value={item.quantity}
            placeholder="1"
            onChange={e => updateItem(item._id, { quantity: e.target.value })}
          />
        </div>
        <div className="quote-item-field">
          <label htmlFor={item._id + '-price'}>单价</label>
          <Input
            id={item._id + '-price'}
            inputMode="decimal"
            value={item.unitPrice}
            placeholder="0.00"
            onChange={e => updateItem(item._id, { unitPrice: e.target.value })}
          />
        </div>
        <div className="quote-item-subtotal">
          <span>小计</span>
          <span>
            ¥{formatAmount(item.subtotal)}
          </span>
        </div>
      </div>
    </motion.div>
  )

  if (phase !== 'editing') {
    const saved = order && ['different', 'matched', 'locked'].includes(phase) ? readQuote(order) : null
    const statusText: Record<Exclude<QuotePhase, 'editing'>, string> = {
      loading: '正在读取工单报价…', loadError: '报价读取失败，请重新读取后再编辑。',
      saving: '正在保存报价…', checking: '正在核对工单上的报价…',
      unknown: '保存结果暂时无法确认，草稿已保留。',
      different: '当前工单与本次草稿不同，请核对已保存的明细。',
      matched: '已核对，本次报价已保存。', locked: '当前工单已结束报价，可查看已保存的明细。'
    }
    return <div className="quote-page">
      <NavBar title="检测报价" />
      <div className="page-content">
        <section className="card flex flex-col gap-3">
          <p role="status">{statusText[phase]}</p>
          {saved && order && <>
            <h2 className="section-title">{order.vehicle?.plateNumber || order.orderNo} · 工单报价</h2>
            {saved.inspection && <p>{saved.inspection}</p>}
            {saved.items.map(i => <Cell key={i._id} title={i.name} label={i.quantity + ' × ¥' + i.unitPrice}
              right={<span className="font-mono">¥{formatAmount(i.subtotal)}</span>} />)}
            <p className="text-muted">优惠 <span className="font-mono">¥{saved.discount}</span></p>
            <p>优惠后应收 <strong className="font-mono">¥{fenToYuan(Math.max(0, (order.quoteAmount ?? 0) - order.discount))}</strong></p>
          </>}
          {['loadError', 'unknown', 'different'].includes(phase) &&
            <Button onClick={() => {
              setPhase(phase === 'loadError' ? 'loading' : 'checking')
              setReadAttempt(n => n + 1)
            }}>{phase === 'loadError' ? '重新读取' : '核对已保存报价'}</Button>}
          {phase === 'different' && order && canEdit(order) &&
            <Button variant="outline" onClick={() => {
              saveDraft(DRAFT_KEY, { inspection, discount, items })
              setPhase('editing')
            }}>继续编辑草稿</Button>}
          {saved && <Button variant="outline" onClick={() => router.replace(`/orders/${orderId}`)}>返回工单</Button>}
        </section>
      </div>
    </div>
  }

  return (
    <div className="quote-page">
      <NavBar title="检测报价" />

      <div className="quote-layout">
        <div className="quote-main">
          {order && (
            <header className="quote-identity">
              <strong className="order-plate">{order.vehicle?.plateNumber || order.orderNo}</strong>
              <div className="identity-meta">
                {(order.vehicle?.brand || order.vehicle?.model) && <span>{order.vehicle.brand} {order.vehicle.model}</span>}
                {order.vehicle?.plateNumber && <span className="font-mono">{order.orderNo}</span>}
              </div>
            </header>
          )}
          {/* 故障描述 */}
          <div className="card">
            <div className="section-title">故障描述</div>
            <Textarea
              rows={3}
              value={inspection}
              placeholder="描述检测到的故障和问题"
              onChange={e => setInspection(e.target.value)}
            />
          </div>

          {/* 维修项目 */}
          <div className="card quote-projects">
            <div className="quote-projects-header">
              <h2 className="section-title">维修项目{items.length > 0 && <small>{items.length} 项</small>}</h2>
              <div className="quote-presets">
                <Button variant="link" size="sm" onClick={applyMinorMaintenance}>小保养</Button>
                <Button variant="link" size="sm" onClick={copyLastItems}>上次项目</Button>
                {items.length > 0 && <Button variant="link" size="sm" onClick={() => setShowItemPicker(true)}>
                  <Plus size={13} /> 常用项目
                </Button>}
              </div>
            </div>

            {/* 工时项目 */}
            {serviceItems.length > 0 && (
              <div className="mb-4">
                <div className="quote-group-title">工时项目</div>
                <AnimatePresence initial={false}>
                  {serviceItems.map(item => renderItem(item, '项目名称'))}
                </AnimatePresence>
              </div>
            )}

            {/* 配件项目 */}
            {partItems.length > 0 && (
              <div className="mb-4 last:mb-0">
                <div className="quote-group-title">配件项目</div>
                <AnimatePresence initial={false}>
                  {partItems.map(item => renderItem(item, '配件名称'))}
                </AnimatePresence>
              </div>
            )}

            {/* 空状态 */}
            {items.length === 0 && <div className="quote-empty-line">
              <span>尚未添加维修项目</span>
              <button type="button" className="inline-action" onClick={() => setShowItemPicker(true)}><Plus size={15} />常用项目</button>
            </div>}

            {/* 手动添加 */}
            <div className="quote-add-actions">
              <Button variant="link" size="sm" onClick={() => addItem('service')}>
                <Plus size={14} /> 添加工时
              </Button>
              <Button variant="link" size="sm" onClick={() => addItem('part')}>
                <Plus size={14} /> 添加配件
              </Button>
            </div>
          </div>

          {/* 优惠 */}
          <div className="card quote-discount">
            <label className="section-title" htmlFor="quote-discount">优惠</label>
            <div className="flex items-center gap-2">
              <Input
                id="quote-discount"
                inputMode="decimal"
                value={discount}
                placeholder="0.00"
                className="h-10 font-mono"
                onChange={e => setDiscount(e.target.value)}
              />
              <span className="text-muted shrink-0">元</span>
            </div>
          </div>
        </div>

        {/* 汇总在桌面跟随右侧阅读，在手机固定底部方便提交 */}
        <aside className="quote-summary">
          {(items.length > 0 || Number(discount) > 0) && <div className="quote-summary-lines">
            <span>项目合计 <b>¥{formatAmount(itemsTotal)}</b></span>
            {Number(discount) > 0 && (
              <span>优惠 <b>-¥{formatAmount(discount)}</b></span>
            )}
          </div>}
          <div className="quote-summary-total">
            <span>应收金额</span>
            <span>¥{formatAmount(finalAmount)}</span>
          </div>
          {message && <p role="alert" className="col-span-full">{message}</p>}
          <Button className="h-11 w-full" onClick={saveQuoteHandler}>
            生成报价单
          </Button>
        </aside>
      </div>

      {/* 常用项目选择弹窗 */}
      <BottomSheet open={showItemPicker} onOpenChange={setShowItemPicker} title="常用项目">
        <ScrollTabs
          tabs={[{ label: '工时', value: 'service' }, { label: '配件', value: 'part' }]}
          value={pickerTab}
          onChange={setPickerTab}
        />
        <div className="max-h-[50vh] overflow-y-auto">
          {(pickerTab === 'service' ? PRESETS.service : PRESETS.part).map(item => (
            <Cell
              key={item.name}
              title={item.name}
              right={<span className="font-mono">参考价 ¥{formatAmount(item.price)}</span>}
              onClick={() => addPresetItem(item)}
            />
          ))}
        </div>
      </BottomSheet>
    </div>
  )
}
