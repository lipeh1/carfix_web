// 保存报价（维修项目/配件，自 Express orders.ts 移植）
import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { AppError } from '@/lib/errors'
import { withAuth } from '@/lib/api-helpers'

export const POST = withAuth<{ id: string }>(async (req, { params }) => {
  const { id } = await params
  const orderId = Number(id)
  const { items, inspection, discount, expectedUpdatedAt } = await req.json()
  if (!Array.isArray(items) || items.length === 0) throw new AppError('请至少添加一个维修项目')
  // 优惠金额随报价落库（单位:分），后续结算直接沿用
  const disc = Math.max(0, Math.round(Number(discount) || 0))

  // 删旧明细与重建、更新工单在同一事务内完成，
  // 中途失败时保留原报价而不是留下半份报价
  let total = 0
  await prisma.$transaction(async (tx) => {
    // 先锁定工单再校验读取时的版本，旧页面或延迟抵达的重试不能覆盖新版报价。
    await tx.$queryRaw`SELECT id FROM work_orders WHERE id = ${orderId} FOR UPDATE`
    const order = await tx.workOrder.findUnique({ where: { id: orderId } })
    if (!order) throw new AppError('工单不存在', 404)
    if (!['pending_inspection', 'pending_quote'].includes(order.status)) {
      throw new AppError('当前状态不可修改报价', expectedUpdatedAt === undefined ? 400 : 409)
    }
    if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== order.updatedAt.toISOString()) {
      throw new AppError('工单已更新，请核对最新报价', 409)
    }
    await tx.repairItem.deleteMany({ where: { workOrderId: orderId, source: 'quote' } })

    for (const item of items) {
      // 单价入参为整数「分」（接口统一分制，前端已用 yuanToFen 换算，服务端不可再乘 100，否则双重换算）
      const unitFen = Math.round(Number(item.unitPrice))
      if (!Number.isSafeInteger(unitFen) || unitFen < 0) {
        throw new AppError('单价必须是不小于0的整数（单位:分）')
      }
      // 数量必须为正数：负数会冲减总额（绕开优惠字段的隐性打折），非数字会得到 NaN 小计
      const qty = Number(item.quantity)
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new AppError('数量必须大于0')
      }
      const subtotal = Math.round(qty * unitFen)
      total += subtotal
      await tx.repairItem.create({
        data: {
          workOrderId: orderId,
          type: item.type,
          name: item.name,
          quantity: qty,
          unitPrice: unitFen,
          subtotal,
          remark: item.remark,
          source: 'quote'
        }
      })
    }

    await tx.workOrder.update({
      where: { id: orderId },
      data: {
        status: 'pending_quote',
        updatedAt: new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1)),
        quoteAmount: total,
        discount: disc,
        // 检测结果独立持久化（此前该字段被直接丢弃，页面用客户诉求回充）
        inspection: inspection || null
      }
    })
  })

  return NextResponse.json({ success: true, total })
})
