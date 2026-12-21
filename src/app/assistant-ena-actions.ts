import type { CustomerInput, ProductInput } from '../db/schema'
import type { Product } from '../db/types'

/** Parse only explicitly supplied customer fields. */
export function parseCustomerCreateCommand(prompt: string): CustomerInput | null {
  const match = prompt.match(/(?:thêm|tạo|lập|đăng ký)\s+(?:mới\s+)?khách hàng(?:\s+mới)?\s+(.+?)(?=,?\s*(?:sđt|số điện thoại|điện thoại|email|ghi chú)(?:\s|[:=]|$)|$)/i)
  if (!match) return null
  const fullName = match[1].trim().replace(/[,.\s]+$/, '')
  if (fullName.length < 2) return null
  const phoneLabelPresent = /(?:sđt|số điện thoại|điện thoại)\s*[:=]?/i.test(prompt)
  const phoneMatch = prompt.match(/(?:sđt|số điện thoại|điện thoại)\s*[:=]?\s*([+()\d .-]{8,})/i)
  const phone = phoneMatch ? phoneMatch[1].trim() : ''
  const phoneDigits = phone.replace(/\D/g, '')
  if (phoneLabelPresent && (!phoneMatch || phoneDigits.length < 9 || phoneDigits.length > 11)) return null
  const emailMatch = prompt.match(/email\s*[:=]?\s*([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})/i)
  const notesMatch = prompt.match(/(?:ghi chú|ghi chu)\s*[:=]?\s*(.+)$/i)
  return { fullName, phone, email: emailMatch?.[1] ?? '', notes: notesMatch?.[1]?.trim() ?? '', groupIds: [], customFields: {} }
}

/** Supports an exact customer-name match plus one explicit phone-number change. */
export function parseCustomerPhoneUpdate(prompt: string): { name: string; phone: string } | null {
  const normalized = prompt.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
  if (!/(sua|cap nhat|doi(?: thong tin)?)/.test(normalized) || !/khach hang/.test(normalized)) return null
  const nameMatch = prompt.match(/khách hàng\s+(.+?)(?=,?\s*(?:đổi|cập nhật|thành|sđt|số điện thoại)(?:\s|[:=]|$))/i)
  const phoneMatch = prompt.match(/(?:sđt|số điện thoại)(?:\s+mới)?\s*(?:thành|là|[:=])?\s*([+()\d .-]{8,})/i)
  if (!nameMatch || !phoneMatch) return null
  const phone = phoneMatch[1].trim()
  const digits = phone.replace(/\D/g, '')
  if (digits.length < 9 || digits.length > 11) return null
  return { name: nameMatch[1].trim().replace(/[,.\s]+$/, ''), phone }
}

export type ParsedProductCreateCommand = {
  input: ProductInput
  quantity: number | null
  unitCostVnd: number | null
}

const normalizeVietnamese = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')

/** Parse an explicitly requested standalone stock-out of a named salon material. */
export function parseMaterialConsumptionCommand(prompt: string, products: Product[]): { product: Product; quantity: number; serviceName: string } | null {
  const normalized = normalizeVietnamese(prompt)
  const explicitAction = /(ghi nhan|xuat kho|tru kho)/.test(normalized)
    || (/(da dung|su dung|tieu hao)/.test(normalized) && /\d/.test(prompt))
  if (!explicitAction) return null
  const quantityMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:chai|hũ|hu|tuýp|tuyt|kg|g|ml|lít|lit|cái|cai)?/i)
  const quantity = quantityMatch ? Number(quantityMatch[1].replace(',', '.')) : NaN
  if (!Number.isFinite(quantity) || quantity <= 0) return null
  const serviceMatch = prompt.match(/(?:cho dịch vụ|cho dich vu|trong dịch vụ|trong dich vu|dùng cho|dung cho|cho)\s+(.+)$/i)
  const serviceName = (serviceMatch?.[1] ?? '').trim().replace(/^(?:dịch vụ|dich vu)\s+/i, '').replace(/[,.\s]+$/, '')
  if (serviceName.length < 2) return null
  const matches = products.filter(product => product.active && normalized.includes(normalizeVietnamese(product.name)))
  if (matches.length !== 1) return null
  const requestedUnit = quantityMatch?.[2]
  if (requestedUnit && normalizeVietnamese(requestedUnit) !== normalizeVietnamese(matches[0].unit)) return null
  return { product: matches[0], quantity, serviceName }
}

function parseVnd(raw: string, unit?: string): number | null {
  const value = Number(raw.replace(/[.,\s]/g, ''))
  const multiplier = /^(triệu|trieu)$/i.test(unit ?? '') ? 1_000_000
    : /^(nghìn|nghin|ngàn|ngan|k)$/i.test(unit ?? '') ? 1000 : 1
  return Number.isSafeInteger(Math.round(value * multiplier)) && Number.isFinite(value) && value >= 0
    ? Math.round(value * multiplier)
    : null
}

/**
 * Accept natural Vietnamese requests such as:
 * "Em hãy thử tạo một sản phẩm mẫu về dầu gội đầu giá 258k".
 * SKU, opening quantity and unit cost are optional at draft time; the UI
 * collects the missing inventory details and always asks for confirmation.
 */
export function parseProductCreateCommand(prompt: string): ParsedProductCreateCommand | null {
  const priceMatch = prompt.match(/(?:giá(?:\s*bán)?|gia(?:\s*ban)?)\s*[:=]?\s*([\d][\d.,]*)\s*(triệu|trieu|nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd)?/i)
  const skuMatch = prompt.match(/(?:mã\s*(?:sku\s*)?|sku)\s*[:=]?\s*([a-z0-9-]+)/i)
  if (!priceMatch || priceMatch.index === undefined) return null

  let name = prompt.slice(0, priceMatch.index).trim()
  name = name.replace(/[,;]\s*(?:mã\s*(?:sku)?|sku|đơn vị|giá vốn|số lượng|tồn đầu)\b[\s\S]*$/i, '')
  name = name
    .replace(/^[\s,]*(?:(?:em|anh|chị|bạn)\s+)?(?:hãy\s+)?(?:thử\s+)?(?:giúp\s+(?:em|anh|mình)\s+)?(?:tạo|thêm|nhập|bổ sung)\s+/i, '')
    .replace(/^\s*(?:một|1)\s+/i, '')
    .replace(/^\s*(?:sản phẩm|mặt hàng|hàng hóa)\s+/i, '')
    .replace(/^\s*(?:mẫu|mới)\s+/i, '')
    .replace(/^\s*(?:về|tên)\s+/i, '')
    .replace(/\s+(?:mẫu|mới)$/i, '')
    .replace(/^[,\s]+|[,\s.]+$/g, '')
  // Remove a leading product descriptor left after stripping a command prefix.
  name = name.replace(/^(?:sản phẩm|mặt hàng|hàng hóa)\s+/i, '').trim()
  if (name.length < 2) return null

  const salePriceVnd = parseVnd(priceMatch[1], priceMatch[2])
  if (salePriceVnd === null) return null
  const costMatch = prompt.match(/giá vốn\s*[:=]?\s*([\d.,]+)\s*(triệu|trieu|nghìn|nghin|ngàn|ngan|k|đồng|dong|vnd)?/i)
  const quantityMatch = prompt.match(/(?:số lượng nhập ban đầu|số lượng nhập|nhập ban đầu|tồn đầu|số lượng)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i)
  const unitMatch = prompt.match(/đơn vị\s*(?:là|:)?\s*([a-zA-ZÀ-ỹ]+)\b/i)
  const unit = unitMatch?.[1]?.trim().toLocaleLowerCase('vi') ?? (/(hũ|hu|sáp|sap)/i.test(name) ? 'hũ' : 'chai')
  const unitCostVnd = costMatch ? parseVnd(costMatch[1], costMatch[2]) : null
  const quantity = quantityMatch ? Number(quantityMatch[1].replace(',', '.')) : null
  if (quantity !== null && (!Number.isFinite(quantity) || quantity <= 0)) return null

  const normalizedName = normalizeVietnamese(name)
  const category = /(keo|sap|gel|wax|xit)/.test(normalizedName) ? 'Tạo kiểu' : 'Chăm sóc tóc'
  return {
    input: {
      name,
      sku: skuMatch?.[1]?.trim().toUpperCase() ?? '',
      category,
      unit,
      salePriceVnd,
      trackingMode: 'lot',
      minimumStock: 0,
      active: true,
      customFields: {},
    },
    quantity,
    unitCostVnd,
  }
}
