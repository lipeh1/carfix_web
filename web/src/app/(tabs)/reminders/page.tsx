'use client'

// 提醒列表：按提醒状态筛选、查看详情并记录跟进结果。
import { useCallback, useState } from 'react'
import { SegmentedControl } from 'glisse'
import 'glisse/styles.css'
import { toast } from 'sonner'
import NavBar from '@/components/mobile/NavBar'
import Cell from '@/components/mobile/Cell'
import Empty from '@/components/mobile/Empty'
import BottomSheet from '@/components/mobile/BottomSheet'
import Field from '@/components/mobile/Field'
import { Badge } from '@/components/mobile/Badge'
import { Textarea } from '@/components/ui/textarea'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { getReminders, updateReminder } from '@/lib/api'
import type { Reminder } from '@/lib/types'
import { useListView } from '@/lib/useListView'
import { getReminderTypeLabel, formatDate, formatDateTime } from '@/lib/format'

const TABS = [
  { label: '待提醒', value: 'pending', empty: '暂时没有要跟进的提醒' },
  { label: '已提醒', value: 'done', empty: '还没有已提醒记录' },
  { label: '全部', value: '', empty: '还没有提醒记录' }
]

export default function RemindersPage() {
  const [activeTab, setActiveTab] = useState('pending')
  const [showDetail, setShowDetail] = useState(false)
  const [current, setCurrent] = useState<Reminder | null>(null)
  // 标记已提醒的补充信息
  const [doneForm, setDoneForm] = useState({ method: 'wechat', feedback: '' })
  // 标记中状态：防弱网双击重复提交
  const [marking, setMarking] = useState(false)

  const read = useCallback(() => getReminders(activeTab ? { status: activeTab } : {}), [activeTab])
  const { rows: reminders, phase, refresh: loadData } = useListView(read)
  const openDetail = (item: Reminder) => {
    setCurrent(item)
    // 打开新条目时重置待填项，避免上一条的反馈串到下一条
    setDoneForm({ method: 'wechat', feedback: '' })
    setShowDetail(true)
  }

  const markDone = async () => {
    if (!current || marking) return
    setMarking(true)
    try {
      const payload: Record<string, unknown> = {
        status: 'done',
        remindedAt: new Date().toISOString(),
        remindMethod: doneForm.method
      }
      // 反馈选填，未填写则不更新该字段
      if (doneForm.feedback) payload.feedback = doneForm.feedback
      await updateReminder(current.id, payload)
      toast.success('已标记')
      setShowDetail(false)
      void loadData()
    } catch { /* 已拦截 */ } finally {
      setMarking(false)
    }
  }

  return (
    <div className="page-container page-frame">
      <NavBar title="提醒" back={false} />
      <div className="scroll-tabs segmented-filters">
        <SegmentedControl
          aria-label="提醒状态"
          items={TABS}
          value={activeTab}
          onValueChange={setActiveTab}
          size="lg"
        />
      </div>

      <div className="page-content scroll-area">
        {/* 首次加载骨架：与提醒行信息结构对应 */}
        {phase === 'loading' &&
          Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="border-b py-[13px]" style={{ borderColor: 'var(--hairline)' }}>
              <div className="flex-between">
                <div className="flex-1">
                  <div className="sk sk-line" style={{ width: '44%' }} />
                  <div className="sk sk-sm" style={{ width: '56%', marginTop: 8 }} />
                </div>
                <div className="sk sk-pill" />
              </div>
            </div>
          ))}

        {phase === 'ready' && reminders.map(item => (
              <Cell
                key={item.id}
                className="reminder-work-row"
                title={<>
                  <span className="order-plate">{item.vehicle?.plateNumber || getReminderTypeLabel(item.type)}</span>
                  {item.vehicle?.plateNumber && <Badge tone={item.type === 'maintenance' ? 'warning' : 'primary'}>{getReminderTypeLabel(item.type)}</Badge>}
                </>}
                label={<>
                  {item.content}
                  {(item.vehicle?.brand || item.vehicle?.model) && <span className="block">{item.vehicle?.brand} {item.vehicle?.model}</span>}
                </>}
                right={
                  <span className="reminder-date">
                    建议日期<time className="font-mono block">{formatDate(item.remindDate)}</time>
                    {!activeTab && <span>{item.status === 'done' ? '已提醒' : '待提醒'}</span>}
                  </span>
                }
                onClick={() => openDetail(item)}
              />
        ))}
        {phase === 'error' && (
          <Empty page description="提醒加载失败"><button className="inline-action" onClick={loadData}>重试</button></Empty>
        )}
        {phase === 'ready' && !reminders.length && (
          <Empty page description={TABS.find(tab => tab.value === activeTab)?.empty || '还没有提醒记录'}>
            {activeTab && <button className="inline-action" onClick={() => setActiveTab('')}>查看全部提醒</button>}
          </Empty>
        )}
      </div>

      {/* 提醒详情弹窗 */}
      <BottomSheet open={showDetail} onOpenChange={setShowDetail} title={current ? getReminderTypeLabel(current.type) : ''}>
        {current && (
          <div className="flex flex-col gap-2">
            <Cell title="车辆" right={<span style={{ color: 'var(--ink)' }}>{current.vehicle?.plateNumber || '-'}</span>} />
            <Cell title="建议日期" right={<span style={{ color: 'var(--ink)' }}>{formatDate(current.remindDate)}</span>} />
            <Cell title="内容" right={<span style={{ color: 'var(--ink)' }}>{current.content || '-'}</span>} />
            <Cell title="状态" right={<span style={{ color: 'var(--ink)' }}>{current.status === 'done' ? '已提醒' : '待提醒'}</span>} />
            {current.remindedAt && (
              <Cell title="提醒时间" right={<span style={{ color: 'var(--ink)' }}>{formatDateTime(current.remindedAt)}</span>} />
            )}
            {current.feedback && (
              <Cell title="客户反馈" right={<span style={{ color: 'var(--ink)' }}>{current.feedback}</span>} />
            )}

            {/* 标记已提醒需记录方式与客户反馈（DESIGN.md 要求） */}
            {current.status === 'pending' && (
              <div className="mt-3 flex flex-col gap-3">
                <Field label="提醒方式">
                  <RadioGroup
                    value={doneForm.method}
                    onValueChange={v => setDoneForm(f => ({ ...f, method: v }))}
                    className="flex gap-5"
                  >
                    <Label className="flex items-center gap-2 text-[14px] font-normal" style={{ color: 'var(--ink)' }}>
                      <RadioGroupItem value="phone" /> 电话
                    </Label>
                    <Label className="flex items-center gap-2 text-[14px] font-normal" style={{ color: 'var(--ink)' }}>
                      <RadioGroupItem value="wechat" /> 微信
                    </Label>
                  </RadioGroup>
                </Field>
                <Field label="客户反馈">
                  <Textarea
                    rows={2}
                    value={doneForm.feedback}
                    placeholder="可选，记录客户回应"
                    onChange={e => setDoneForm(f => ({ ...f, feedback: e.target.value }))}
                  />
                </Field>
                <Button className="mt-1 h-10" disabled={marking} onClick={markDone}>标记已提醒</Button>
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  )
}
