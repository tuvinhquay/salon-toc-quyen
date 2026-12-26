import { salonDb } from './database'
import type { ActorContext, InventoryLot, StockMovement } from './types'

const makeId = () => crypto.randomUUID()
const timestamp = () => new Date().toISOString()

/**
 * Reconcile physical stock against the current lot balance.
 * Corrections are represented as immutable stock movements; historical
 * movements are never edited or deleted.
 */
export async function adjustInventoryToPhysicalCount(
  actor: ActorContext,
  input: { productId: string; countedQuantity: number; reason: string; unitCostVnd?: number },
) {
  if (!actor.salonId.trim() || !actor.actorId.trim() || !actor.deviceId.trim()) {
    throw new Error('Thiếu ngữ cảnh salon/người thao tác/thiết bị.')
  }
  if (!input.productId.trim() || !Number.isFinite(input.countedQuantity) ||
      input.countedQuantity < 0 || input.countedQuantity > 1_000_000) {
    throw new Error('Số lượng kiểm kê không hợp lệ.')
  }
  const reason = input.reason.trim()
  if (reason.length < 3 || reason.length > 500) throw new Error('Cần ghi rõ lý do điều chỉnh kho.')
  if (input.unitCostVnd !== undefined && (!Number.isInteger(input.unitCostVnd) || input.unitCostVnd < 0 || input.unitCostVnd > 10_000_000_000)) {
    throw new Error('Giá vốn điều chỉnh không hợp lệ.')
  }

  const product = await salonDb.products.get(input.productId)
  if (!product || product.salonId !== actor.salonId) throw new Error('Không tìm thấy sản phẩm trong salon.')
  const lots = await salonDb.inventoryLots.where('[salonId+productId]')
    .equals([actor.salonId, product.id]).toArray()
  const currentQuantity = lots.reduce((sum, lot) => sum + lot.quantityRemaining, 0)
  const weightedCost = currentQuantity > 0
    ? Math.round(lots.reduce((sum, lot) => sum + lot.quantityRemaining * lot.unitCostVnd, 0) / currentQuantity)
    : undefined
  const unitCostVnd = input.unitCostVnd ?? weightedCost ?? 0
  const delta = input.countedQuantity - currentQuantity
  if (delta > 0 && unitCostVnd <= 0) throw new Error('Cần nhập giá vốn cho phần tồn kho tăng khi mặt hàng chưa có tồn để tính giá bình quân.')
  if (delta === 0) return { productId: product.id, currentQuantity, countedQuantity: input.countedQuantity, delta: 0, movements: [] as StockMovement[] }

  const at = timestamp()
  const movements: StockMovement[] = []
  await salonDb.transaction('rw', salonDb.inventoryLots, salonDb.stockMovements, salonDb.auditEvents, async () => {
    const freshLots = await salonDb.inventoryLots.where('[salonId+productId]')
      .equals([actor.salonId, product.id]).toArray()
    const freshQuantity = freshLots.reduce((sum, lot) => sum + lot.quantityRemaining, 0)
    if (freshQuantity !== currentQuantity) throw new Error('Tồn kho vừa thay đổi. Vui lòng tải lại số liệu rồi kiểm kê lại.')
    if (delta > 0) {
      const lotId = makeId()
      const lot: InventoryLot = {
        id: lotId, salonId: actor.salonId, productId: product.id, supplierId: null,
        purchaseOrderId: null, lotCode: 'COUNT-' + at.slice(0, 10) + '-' + lotId.slice(0, 8),
        receivedAt: at, expiresAt: null, quantityReceived: delta, quantityRemaining: delta,
        unitCostVnd, status: 'active', createdAt: at, updatedAt: at, revision: 1,
        createdBy: actor.actorId, updatedBy: actor.actorId, deviceId: actor.deviceId,
      }
      const movement: StockMovement = {
        id: makeId(), salonId: actor.salonId, productId: product.id, lotId,
        movementType: 'adjustment', direction: 'in', quantity: delta, unitCostVnd,
        occurredAt: at, sourceId: null, notes: 'Kiểm kê tăng: ' + reason,
        createdAt: at, updatedAt: at, revision: 1, createdBy: actor.actorId,
        updatedBy: actor.actorId, deviceId: actor.deviceId,
      }
      await salonDb.inventoryLots.add(lot)
      await salonDb.stockMovements.add(movement)
      movements.push(movement)
    } else {
      let remaining = Math.abs(delta)
      const orderedLots = freshLots
        .filter((lot) => lot.quantityRemaining > 0)
        .sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999') ||
          a.receivedAt.localeCompare(b.receivedAt))
      for (const lot of orderedLots) {
        if (remaining <= 0) break
        const quantity = Math.min(remaining, lot.quantityRemaining)
        const nextQuantity = lot.quantityRemaining - quantity
        const updatedLot: InventoryLot = {
          ...lot, quantityRemaining: nextQuantity, status: nextQuantity === 0 ? 'depleted' : lot.status,
          updatedAt: at, revision: lot.revision + 1, updatedBy: actor.actorId, deviceId: actor.deviceId,
        }
        const movement: StockMovement = {
          id: makeId(), salonId: actor.salonId, productId: product.id, lotId: lot.id,
          movementType: 'adjustment', direction: 'out', quantity, unitCostVnd: lot.unitCostVnd,
          occurredAt: at, sourceId: null, notes: 'Kiểm kê giảm: ' + reason,
          createdAt: at, updatedAt: at, revision: 1, createdBy: actor.actorId,
          updatedBy: actor.actorId, deviceId: actor.deviceId,
        }
        await salonDb.inventoryLots.put(updatedLot)
        await salonDb.stockMovements.add(movement)
        movements.push(movement)
        remaining -= quantity
      }
      if (remaining > 0) throw new Error('Tồn kho thay đổi trong lúc kiểm kê. Vui lòng tải lại và thực hiện lại.')
    }
    await salonDb.auditEvents.add({
      id: makeId(), salonId: actor.salonId, entityType: 'stock_movement',
      entityId: movements[0].id, action: 'created', occurredAt: at,
      actorId: actor.actorId, deviceId: actor.deviceId,
      summary: 'Điều chỉnh kiểm kê ' + product.name + ': ' + currentQuantity + ' → ' +
        input.countedQuantity + ' ' + product.unit + '. ' + reason,
    })
  })

  const verifiedLots = await salonDb.inventoryLots.where('[salonId+productId]')
    .equals([actor.salonId, product.id]).toArray()
  const verifiedQuantity = verifiedLots.reduce((sum, lot) => sum + lot.quantityRemaining, 0)
  if (verifiedQuantity !== input.countedQuantity) {
    throw new Error('Đã ghi điều chỉnh nhưng số tồn đọc lại không khớp; cần kiểm tra nhật ký kho.')
  }
  return { productId: product.id, currentQuantity, countedQuantity: verifiedQuantity, delta, movements }
}
