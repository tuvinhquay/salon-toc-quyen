import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useOwnerContext } from '../auth/OwnerContext'
import { createInvoice, listCustomers, listEmployees, listProducts, listServices, listTaxPolicies } from '../db/repositories'
import type { Customer, Employee, Product, Service, TaxPolicy } from '../db/types'
import { formatVnd } from '../lib/format'

type LineType = 'service' | 'product' | 'custom'
type DraftLine = {
  id: string
  lineType: LineType
  referenceId: string
  employeeId: string
  description: string
  quantity: string
  unitPriceVnd: string
  discountVnd: string
  taxRatePercent: string
  taxInclusive: 'default' | 'inclusive' | 'exclusive'
  consumptions: Array<{ id: string; productId: string; quantity: string }>
}

function newLine(): DraftLine {
  return { id: crypto.randomUUID(), lineType: 'service', referenceId: '', employeeId: '', description: '', quantity: '1', unitPriceVnd: '0', discountVnd: '0', taxRatePercent: '', taxInclusive: 'default', consumptions: [] }
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>
}

export function ServiceOrderBuilder({ onSaved }: { onSaved: () => Promise<void> | void }) {
  const actor = useOwnerContext()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [taxPolicies, setTaxPolicies] = useState<TaxPolicy[]>([])
  const [invoiceNumber, setInvoiceNumber] = useState(() => 'HD-' + Date.now())
  const [customerId, setCustomerId] = useState('')
  const [lines, setLines] = useState<DraftLine[]>([newLine()])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function reloadOptions() {
    const [customerRows, serviceRows, productRows, employeeRows, taxRows] = await Promise.all([
      listCustomers(actor), listServices(actor), listProducts(actor), listEmployees(actor), listTaxPolicies(actor),
    ])
    setCustomers(customerRows)
    setServices(serviceRows.filter(row => row.active))
    setProducts(productRows.filter(row => row.active))
    setEmployees(employeeRows.filter(row => row.status === 'active'))
    setTaxPolicies(taxRows)
  }
  useEffect(() => { void reloadOptions().catch(cause => setError(cause instanceof Error ? cause.message : 'Không tải được danh mục salon.')) }, [actor.salonId, actor.actorId, actor.deviceId])

  const activeTax = useMemo(() => {
    const now = Date.now()
    return taxPolicies
      .filter(row => row.active && Date.parse(row.effectiveFrom) <= now && (!row.effectiveTo || Date.parse(row.effectiveTo) > now))
      .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom))[0] ?? null
  }, [taxPolicies])
  const rate = activeTax?.ratePercent ?? 0
  const inclusive = activeTax?.inclusive ?? false

  const totals = useMemo(() => {
    let subtotal = 0
    let discount = 0
    let tax = 0
    let total = 0
    for (const line of lines) {
      const quantity = Number(line.quantity)
      const price = Number(line.unitPriceVnd)
      const lineDiscount = Number(line.discountVnd)
      if (![quantity, price, lineDiscount].every(Number.isFinite) || quantity <= 0 || price < 0 || lineDiscount < 0) continue
      const gross = Math.round(quantity * price)
      const net = Math.max(0, gross - Math.min(gross, lineDiscount))
      subtotal += gross
      discount += Math.min(gross, lineDiscount)
      const lineRate = line.taxRatePercent.trim() ? Number(line.taxRatePercent) : rate
      const lineInclusive = line.taxInclusive === 'default' ? inclusive : line.taxInclusive === 'inclusive'
      const lineTax = Math.round(lineInclusive ? net * lineRate / (100 + lineRate) : net * lineRate / 100)
      tax += lineTax
      total += net + (lineInclusive ? 0 : lineTax)
    }
    return { subtotal, discount, tax, total }
  }, [lines, rate, inclusive])

  function updateLine(id: string, patch: Partial<DraftLine>) {
    setLines(current => current.map(line => line.id === id ? { ...line, ...patch } : line))
  }
  function selectReference(line: DraftLine, referenceId: string) {
    const item = line.lineType === 'service'
      ? services.find(row => row.id === referenceId)
      : products.find(row => row.id === referenceId)
    updateLine(line.id, {
      referenceId,
      description: item?.name ?? '',
      unitPriceVnd: String(line.lineType === 'service'
        ? (item as Service | undefined)?.priceVnd ?? 0
        : (item as Product | undefined)?.salePriceVnd ?? 0),
    })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!invoiceNumber.trim()) throw new Error('Vui lòng nhập mã đơn.')
      if (!lines.length) throw new Error('Đơn cần có ít nhất một dịch vụ hoặc sản phẩm.')
      const prepared = lines.map((line, index) => {
        const quantity = Number(line.quantity)
        const unitPriceVnd = Number(line.unitPriceVnd)
        const discountVnd = Number(line.discountVnd)
        if (line.lineType !== 'custom' && !line.referenceId) throw new Error('Dòng ' + (index + 1) + ': hãy chọn dịch vụ hoặc sản phẩm.')
        if (!line.description.trim()) throw new Error('Dòng ' + (index + 1) + ': hãy nhập mô tả.')
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPriceVnd) || unitPriceVnd < 0 || !Number.isFinite(discountVnd) || discountVnd < 0) {
          throw new Error('Dòng ' + (index + 1) + ': số lượng, đơn giá hoặc giảm giá không hợp lệ.')
        }
        if (discountVnd > Math.round(quantity * unitPriceVnd)) throw new Error('Dòng ' + (index + 1) + ': giảm giá không được vượt thành tiền.')
        return {
          lineType: line.lineType,
          referenceId: line.lineType === 'custom' ? null : line.referenceId,
          description: line.description.trim(),
          quantity,
          unitPriceVnd: Math.round(unitPriceVnd),
          discountVnd: Math.round(discountVnd),
          taxRatePercent: line.taxRatePercent.trim() ? Number(line.taxRatePercent) : undefined,
          taxInclusive: line.taxInclusive === 'default' ? undefined : line.taxInclusive === 'inclusive',
          employeeId: line.employeeId || null,
          consumptions: line.lineType === 'service' ? line.consumptions.filter(item => item.productId && Number(item.quantity) > 0).map(item => ({ productId: item.productId, quantity: Number(item.quantity) })) : [],
        }
      })
      const customer = customers.find(row => row.id === customerId)
      await createInvoice(actor, {
        invoiceNumber: invoiceNumber.trim(),
        customerId: customer?.id ?? null,
        customerNameSnapshot: customer?.fullName ?? 'Khách lẻ',
        customerPhoneSnapshot: customer?.phone ?? null,
        issuedAt: new Date().toISOString(),
        notes: '',
        lines: prepared,
      })
      setInvoiceNumber('HD-' + Date.now())
      setCustomerId('')
      setLines([newLine()])
      setNotice('Đã tạo đơn ' + invoiceNumber.trim() + ' với ' + prepared.length + ' dòng. Tồn kho sản phẩm bán được cập nhật theo lô.')
      await onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không tạo được đơn dịch vụ.')
    } finally {
      setBusy(false)
    }
  }

  return <form className="work-form service-order-builder" onSubmit={event => void submit(event)}>
    <div className="list-heading"><div><h3>Tạo đơn dịch vụ</h3><small>Một đơn có thể gồm nhiều công đoạn, mỗi công đoạn giao cho một nhân viên khác nhau.</small></div><button type="button" className="subtle-button" onClick={() => void reloadOptions()}>Làm mới danh mục</button></div>
    <div className="form-grid">
      <Field label="Mã đơn / mã hóa đơn"><input required value={invoiceNumber} onChange={event => setInvoiceNumber(event.target.value)} /></Field>
      <Field label="Khách hàng"><select value={customerId} onChange={event => setCustomerId(event.target.value)}><option value="">Khách lẻ</option>{customers.map(row => <option key={row.id} value={row.id}>{row.fullName}</option>)}</select></Field>
    </div>
    <div className="service-order-lines">
      {lines.map((line, index) => <article className="service-order-line" key={line.id}>
        <div className="list-heading"><b>Công đoạn / dòng {index + 1}</b>{lines.length > 1 && <button type="button" className="subtle-button" onClick={() => setLines(current => current.filter(row => row.id !== line.id))}>Bỏ dòng</button>}</div>
        <div className="form-grid">
          <Field label="Loại"><select value={line.lineType} onChange={event => updateLine(line.id, { lineType: event.target.value as LineType, referenceId: '', description: '', unitPriceVnd: '0' })}><option value="service">Dịch vụ / công đoạn</option><option value="product">Sản phẩm bán</option><option value="custom">Khoản thu khác</option></select></Field>
          {line.lineType !== 'custom' && <Field label={line.lineType === 'service' ? 'Chọn dịch vụ' : 'Chọn sản phẩm'}><select required value={line.referenceId} onChange={event => selectReference(line, event.target.value)}><option value="">Chọn từ danh mục</option>{(line.lineType === 'service' ? services : products).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>}
          <Field label="Nhân viên phụ trách dòng này"><select value={line.employeeId} onChange={event => updateLine(line.id, { employeeId: event.target.value })}><option value="">Chưa phân công</option>{employees.map(row => <option key={row.id} value={row.id}>{row.fullName}</option>)}</select></Field>
          <Field label="Tên công đoạn / mô tả"><input required value={line.description} onChange={event => updateLine(line.id, { description: event.target.value })} /></Field>
          <Field label="Số lượng"><input type="number" min="0.01" step="0.01" required value={line.quantity} onChange={event => updateLine(line.id, { quantity: event.target.value })} /></Field>
          <Field label="Đơn giá (VND)"><input type="number" min="0" step="1" required value={line.unitPriceVnd} onChange={event => updateLine(line.id, { unitPriceVnd: event.target.value })} /></Field>
          <Field label="Giảm giá dòng (VND)"><input type="number" min="0" step="1" required value={line.discountVnd} onChange={event => updateLine(line.id, { discountVnd: event.target.value })} /></Field><Field label="Thuế riêng (%) · bỏ trống dùng mặc định"><input type="number" min="0" max="100" step="0.01" value={line.taxRatePercent} onChange={event => updateLine(line.id, { taxRatePercent: event.target.value })} placeholder={String(rate)} /></Field><Field label="Cách tính thuế"><select value={line.taxInclusive} onChange={event => updateLine(line.id, { taxInclusive: event.target.value as DraftLine['taxInclusive'] })}><option value="default">Theo chính sách mặc định</option><option value="inclusive">Giá đã gồm thuế</option><option value="exclusive">Cộng thuế vào giá</option></select></Field>
        </div>
        {line.lineType === 'service' && <div className="service-consumptions"><b>Vật tư tiêu hao thực tế (không tính vào tiền bán)</b>{line.consumptions.map(item => <div className="form-grid" key={item.id}><Field label="Sản phẩm tiêu hao"><select value={item.productId} onChange={event => updateLine(line.id, { consumptions: line.consumptions.map(row => row.id === item.id ? { ...row, productId: event.target.value } : row) })}><option value="">Không chọn</option>{products.map(product => <option key={product.id} value={product.id}>{product.name} · {product.unit}</option>)}</select></Field><Field label="Lượng dùng"><input type="number" min="0.001" step="0.001" value={item.quantity} onChange={event => updateLine(line.id, { consumptions: line.consumptions.map(row => row.id === item.id ? { ...row, quantity: event.target.value } : row) })} /></Field><button type="button" className="subtle-button" onClick={() => updateLine(line.id, { consumptions: line.consumptions.filter(row => row.id !== item.id) })}>Bỏ</button></div>)}<button type="button" className="subtle-button" onClick={() => updateLine(line.id, { consumptions: [...line.consumptions, { id: crypto.randomUUID(), productId: '', quantity: '1' }] })}>+ Thêm vật tư đã dùng</button></div>}
        <small className="service-order-line-note">{line.lineType === 'product' ? 'Sản phẩm bán sẽ trừ tồn kho khi phát hành đơn.' : line.lineType === 'service' ? 'Có thể thêm nhiều công đoạn và giao từng công đoạn cho nhân viên khác nhau.' : 'Dùng cho khoản thu ngoài danh mục dịch vụ/sản phẩm.'}</small>
      </article>)}
    </div>
    <button type="button" className="subtle-button" onClick={() => setLines(current => [...current, newLine()])}>+ Thêm công đoạn / sản phẩm</button>
    <div className="service-order-total">
      <div><span>Tạm tính</span><b>{formatVnd(totals.subtotal)}</b></div>
      <div><span>Giảm giá</span><b>− {formatVnd(totals.discount)}</b></div>
      <div><span>{activeTax ? activeTax.name + ' (' + rate + '%)' : 'Thuế (chưa cấu hình)'}</span><b>{formatVnd(totals.tax)}</b></div>
      <div className="service-order-grand-total"><span>Tổng dự kiến</span><strong>{formatVnd(totals.total)}</strong></div>
      <small>{activeTax ? 'Mỗi dòng có thể dùng mức thuế riêng; nếu để mặc định sẽ áp dụng chính sách salon đang hiệu lực.' : 'Chưa có chính sách thuế mặc định. Bạn có thể nhập mức thuế riêng cho từng dòng sau khi xác minh với kế toán.'}</small>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    <button className="primary-button" disabled={busy}>{busy ? 'Đang tạo đơn…' : 'Tạo đơn và phát hành hóa đơn'}</button>
    <small>Hệ thống giữ nguyên giao dịch nguyên tử: nếu một sản phẩm bán không đủ tồn, toàn bộ hóa đơn sẽ không được tạo.</small>
  </form>
}
