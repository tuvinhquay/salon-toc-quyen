import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Bell, ChartNoAxesCombined, CheckCircle2, ChevronDown, Clock3, FileText, Package, Plus, Printer, Search, ShieldAlert, Scissors, UserPlus, Users, Wifi, X } from 'lucide-react'
import { useOwnerContext } from '../auth/OwnerContext'
import { listCustomers, listEmployees, listInvoices, listProducts, listServices, listTaxPolicies } from '../db/repositories'
import type { Customer, Employee, Invoice, Product, Service, TaxPolicy } from '../db/types'

type Section = 'work' | 'stats'
type Period = 'day' | 'month' | 'quarter' | 'year'
type WorkLine = { key: string; kind: 'service' | 'product'; referenceId: string; label: string; quantity: number; unitPriceVnd: number; unitCostVnd: number }
const money = (value: number) => Math.round(value).toLocaleString('vi-VN') + ' ₫'
const safeText = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c] ?? c))
function customCost(product: Product) {
  const fields = product.customFields ?? {}
  const raw = fields['Giá vốn'] ?? fields['Giá nhập'] ?? fields['Chi phí'] ?? ''
  const parsed = Number(String(raw).replace(/[^\d.-]/g, ''))
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}
function taxFor(subtotal: number, policy?: TaxPolicy) {
  if (!policy || policy.ratePercent <= 0) return 0
  return Math.round(policy.inclusive ? subtotal * policy.ratePercent / (100 + policy.ratePercent) : subtotal * policy.ratePercent / 100)
}
function invoiceLinesForEmployee(invoices: Invoice[], employeeId: string) {
  return invoices.filter(invoice => invoice.status !== 'void' && invoice.lines.some(line => line.employeeId === employeeId)).map(invoice => ({
    invoice,
    lines: invoice.lines.filter(line => line.employeeId === employeeId),
  }))
}
function dateBucket(date: Date, period: Period) {
  if (period === 'day') return String(date.getHours()).padStart(2, '0') + ':00'
  if (period === 'month') return String(date.getDate())
  return date.toLocaleDateString('vi-VN', { month: 'short' })
}
function makeBuckets(period: Period, now: Date) {
  if (period === 'day') return Array.from({ length: 13 }, (_, i) => ({ key: String(i + 8).padStart(2, '0') + ':00', label: String(i + 8) + 'h' }))
  if (period === 'month') return Array.from({ length: now.getDate() }, (_, i) => ({ key: String(i + 1), label: String(i + 1) }))
  if (period === 'quarter') {
    const start = Math.floor(now.getMonth() / 3) * 3
    return Array.from({ length: now.getMonth() - start + 1 }, (_, i) => { const d = new Date(now.getFullYear(), start + i, 1); return { key: d.toLocaleDateString('vi-VN', { month: 'short' }), label: d.toLocaleDateString('vi-VN', { month: 'short' }) } })
  }
  return Array.from({ length: 12 }, (_, i) => { const d = new Date(now.getFullYear(), i, 1); return { key: d.toLocaleDateString('vi-VN', { month: 'short' }), label: d.toLocaleDateString('vi-VN', { month: 'short' }) } })
}
function inPeriod(value: string, period: Period, now: Date) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return false
  if (period === 'day') return d.toDateString() === now.toDateString()
  if (period === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
  if (period === 'quarter') return d.getFullYear() === now.getFullYear() && Math.floor(d.getMonth() / 3) === Math.floor(now.getMonth() / 3)
  return d.getFullYear() === now.getFullYear()
}

export function EmployeeWorkspacePreview() {
  const actor = useOwnerContext()
  const [section, setSection] = useState<Section>('work')
  const [period, setPeriod] = useState<Period>('month')
  const [search, setSearch] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [taxPolicies, setTaxPolicies] = useState<TaxPolicy[]>([])
  const [employeeId, setEmployeeId] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [workLines, setWorkLines] = useState<WorkLine[]>([])
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setLoading(true)
    Promise.all([listCustomers(actor), listServices(actor), listProducts(actor), listEmployees(actor), listInvoices(actor), listTaxPolicies(actor)])
      .then(([c, s, p, e, i, t]) => {
        if (!alive) return
        setCustomers(c); setServices(s.filter(x => x.active)); setProducts(p.filter(x => x.active)); setEmployees(e.filter(x => x.status === 'active')); setInvoices(i); setTaxPolicies(t)
        setEmployeeId(current => current || e.find(x => x.status === 'active')?.id || '')
      })
      .catch(cause => { if (alive) setError(cause instanceof Error ? cause.message : 'Không đọc được dữ liệu salon.') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [actor])

  const employee = employees.find(item => item.id === employeeId)
  const activeTax = useMemo(() => taxPolicies.filter(x => x.active && x.effectiveFrom <= new Date().toISOString() && (!x.effectiveTo || x.effectiveTo > new Date().toISOString())).sort((a,b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0], [taxPolicies])
  const customerResults = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('vi')
    return customers.filter(c => !q || c.fullName.toLocaleLowerCase('vi').includes(q) || (c.phone ?? '').includes(q)).slice(0, 60)
  }, [customers, search])
  const serviceResults = useMemo(() => services.filter(x => !search.trim() || x.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))), [services, search])
  const productResults = useMemo(() => products.filter(x => !search.trim() || x.name.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')) || (x.sku ?? '').toLowerCase().includes(search.trim().toLowerCase())), [products, search])

  const subtotal = workLines.reduce((sum, line) => sum + line.quantity * line.unitPriceVnd, 0)
  const internalCost = workLines.reduce((sum, line) => sum + line.quantity * line.unitCostVnd, 0)
  const tax = taxFor(subtotal, activeTax)
  const total = activeTax?.inclusive ? subtotal : subtotal + tax
  function addService(service: Service) {
    setWorkLines(lines => [...lines, { key: crypto.randomUUID(), kind: 'service', referenceId: service.id, label: service.name, quantity: 1, unitPriceVnd: service.priceVnd, unitCostVnd: 0 }])
  }
  function addProduct(product: Product) {
    setWorkLines(lines => [...lines, { key: crypto.randomUUID(), kind: 'product', referenceId: product.id, label: product.name, quantity: 1, unitPriceVnd: product.salePriceVnd ?? 0, unitCostVnd: customCost(product) }])
  }
  function updateQuantity(key: string, quantity: number) {
    setWorkLines(lines => lines.map(line => line.key === key ? { ...line, quantity: Math.max(1, Math.min(99, quantity)) } : line))
  }
  function printDraft() {
    if (!selectedCustomer || workLines.length === 0) return
    const profile = (() => { try { return JSON.parse(localStorage.getItem('salon-invoice-profile:' + actor.salonId) ?? '{}') as { name?: string; address?: string; phone?: string; taxCode?: string } } catch { return {} } })()
    const rows = workLines.map((line, index) => '<tr><td>'+(index+1)+'</td><td>'+safeText(line.label)+'<small>'+(line.kind === 'service' ? 'Dịch vụ' : 'Sản phẩm')+'</small></td><td>'+line.quantity+'</td><td>'+safeText(money(line.unitPriceVnd))+'</td><td>'+safeText(money(line.quantity * line.unitPriceVnd))+'</td></tr>').join('')
    const html = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Hóa đơn xem trước</title><style>body{font:14px Arial;color:#30243a;margin:32px}h1{color:#692c82}small{display:block;color:#777;margin-top:4px}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}tfoot td{text-align:right;font-weight:bold}.total{font-size:20px;color:#692c82}@media print{button{display:none}}</style></head><body><h1>'+safeText(profile.name ?? 'SalonQuyen')+'</h1><p>'+safeText(profile.address ?? '')+'<br>'+safeText(profile.phone ?? '')+'</p><h2>Hóa đơn nháp · '+safeText(selectedCustomer.fullName)+'</h2><p>Nhân viên: '+safeText(employee?.fullName ?? 'Chưa chọn nhân viên')+'</p><table><thead><tr><th>#</th><th>Nội dung</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><td colspan="4">Tạm tính</td><td>'+safeText(money(subtotal))+'</td></tr><tr><td colspan="4">Thuế '+(activeTax ? activeTax.ratePercent+'%' : '0%')+(activeTax?.inclusive ? ' (đã gồm)' : '')+'</td><td>'+safeText(money(tax))+'</td></tr><tr><td colspan="4" class="total">TỔNG THANH TOÁN</td><td class="total">'+safeText(money(total))+'</td></tr></tfoot></table><p>Hóa đơn nháp – chưa lưu và chưa đồng bộ.</p><button onclick="window.print()">In / Lưu PDF</button></body></html>'
    const win = window.open('', '_blank', 'width=850,height=700')
    if (!win) { setError('Trình duyệt đã chặn cửa sổ in. Cho phép popup rồi thử lại.'); return }
    win.document.open(); win.document.write(html); win.document.close(); win.focus(); win.setTimeout(() => win.print(), 250)
  }

  const employeeInvoices = employeeId ? invoiceLinesForEmployee(invoices, employeeId) : []
  const now = new Date()
  const periodInvoices = employeeInvoices.filter(item => inPeriod(item.invoice.issuedAt, period, now))
  const periodLines = periodInvoices.flatMap(item => item.lines)
  const employeeTotal = periodLines.reduce((sum, line) => sum + line.totalVnd, 0)
  const employeeTax = periodLines.reduce((sum, line) => sum + line.taxVnd, 0)
  const customerCount = new Set(periodInvoices.map(item => item.invoice.customerId ?? item.invoice.customerNameSnapshot)).size
  const buckets = makeBuckets(period, now)
  const chartValues = buckets.map(bucket => {
    const amount = periodInvoices.reduce((sum, item) => sum + item.lines.filter(line => dateBucket(new Date(item.invoice.issuedAt), period) === bucket.key).reduce((n, line) => n + line.totalVnd, 0), 0)
    return { ...bucket, amount }
  })
  const maxChart = Math.max(1, ...chartValues.map(x => x.amount))

  return <main className="staff-preview">
    <aside className="staff-sidebar">
      <div className="staff-brand"><span className="staff-brand-mark"><Scissors size={23}/></span><div><b>SalonQuyen</b><small>STAFF WORKSPACE</small></div></div>
      <div className="staff-tenant"><span>KHÔNG GIAN SALON</span><b>Salon {actor.salonId.slice(0, 8)}</b></div>
      <nav aria-label="Hai mục chính của app nhân viên">
        <button className={section === 'work' ? 'active' : ''} onClick={() => setSection('work')}><Users size={18}/>Khách hàng & Công việc{section === 'work' && <i/>}</button>
        <button className={section === 'stats' ? 'active' : ''} onClick={() => setSection('stats')}><ChartNoAxesCombined size={18}/>Thống kê{section === 'stats' && <i/>}</button>
      </nav>
      <div className="staff-sidebar-bottom"><span className="staff-avatar">{employee?.fullName.slice(0,1) ?? 'N'}</span><div><b>{employee?.fullName ?? 'Chưa có nhân viên'}</b><small>{employee?.role ?? 'Chọn nhân viên xem trước'}</small></div></div>
    </aside>
    <section className="staff-main">
      <header className="staff-topbar">
        <div><small>ỨNG DỤNG NHÂN VIÊN · BẢN XEM TRƯỚC</small><h1>{section === 'work' ? 'Khách hàng & Công việc' : 'Thống kê công việc'}</h1></div>
        <div className="staff-top-actions"><span className="staff-preview-badge"><ShieldAlert size={14}/> Chưa kết nối đăng nhập nhân viên</span><button className="staff-icon-button" aria-label="Thông báo" title="Thông báo sẽ được kết nối sau"><Bell size={18}/></button></div>
      </header>
      <div className="staff-content">
        <div className="staff-preview-alert"><ShieldAlert size={17}/><span><b>Bản xem trước an toàn</b> · Đang đọc dữ liệu salon ở chế độ chỉ đọc bằng phiên Chủ tiệm. Chưa tạo khách, phát hành hóa đơn hoặc đồng bộ thay mặt nhân viên.</span></div>
        {error && <div className="staff-error" role="alert">{error}</div>}
        {loading ? <div className="staff-loading"><span className="staff-spinner"/> Đang đọc dữ liệu salon…</div> : section === 'work' ? <>
          <div className="staff-welcome-row"><div><span className="staff-eyebrow">SALONQUYEN · NHÂN VIÊN</span><h2>Xin chào, {employee?.fullName.split(' ')[0] ?? 'bạn'}!</h2><p>Chọn khách hàng, công đoạn và sản phẩm để tạo phiếu làm việc.</p></div><div className="staff-employee-picker"><label htmlFor="staff-preview-employee">Xem với nhân viên</label><select id="staff-preview-employee" value={employeeId} onChange={e => setEmployeeId(e.target.value)}><option value="">Chưa chọn</option>{employees.map(item => <option key={item.id} value={item.id}>{item.fullName}</option>)}</select></div></div>
          <div className="staff-search"><Search size={19}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm khách hàng, số điện thoại, dịch vụ, sản phẩm…"/>{search && <button onClick={() => setSearch('')} aria-label="Xóa tìm kiếm"><X size={16}/></button>}<kbd>⌕</kbd></div>
          <div className="staff-quick-metrics"><article><span className="metric-icon pink"><Users size={18}/></span><small>Khách hàng trong salon</small><strong>{customers.length.toLocaleString('vi-VN')}</strong><span className="metric-foot">Danh sách salon được phép truy cập</span></article><article><span className="metric-icon violet"><FileText size={18}/></span><small>Phiếu của nhân viên</small><strong>{employeeInvoices.length.toLocaleString('vi-VN')}</strong><span className="metric-foot">Theo nhân viên đang chọn</span></article><article><span className="metric-icon gold"><Clock3 size={18}/></span><small>Công đoạn đang dùng</small><strong>{services.length.toLocaleString('vi-VN')}</strong><span className="metric-foot">Danh mục do Chủ tiệm thiết lập</span></article></div>
          <div className="staff-work-grid">
            <section className="staff-panel staff-customer-panel"><div className="staff-panel-heading"><div><h3>Danh sách khách hàng</h3><p>Khách hàng thuộc salon hiện tại</p></div><button className="staff-outline-button" onClick={() => setShowAddCustomer(true)}><UserPlus size={16}/> Thêm khách</button></div>
              <div className="staff-customer-list">{customerResults.length ? customerResults.map(customer => <button key={customer.id} className={'staff-customer-row '+(selectedCustomer?.id === customer.id ? 'selected' : '')} onClick={() => setSelectedCustomer(customer)}><span className="staff-customer-avatar">{customer.fullName.slice(0,1).toUpperCase()}</span><span className="staff-customer-info"><b>{customer.fullName}</b><small>{customer.phone ?? 'Chưa có số điện thoại'}</small></span>{selectedCustomer?.id === customer.id ? <CheckCircle2 size={17}/> : <ArrowUpRight size={16}/>}</button>) : <div className="staff-empty"><Users size={25}/><b>Không tìm thấy khách hàng</b><span>Thử tên hoặc số điện thoại khác.</span></div>}</div>
            </section>
            <section className="staff-panel staff-catalog-panel"><div className="staff-panel-heading"><div><h3>Chọn công đoạn</h3><p>Giá lấy từ danh mục Chủ tiệm</p></div><Scissors size={19}/></div><div className="staff-service-list">{serviceResults.slice(0, 12).map(service => <button key={service.id} className="staff-service-card" onClick={() => addService(service)}><span className="staff-service-icon"><Scissors size={17}/></span><span><b>{service.name}</b><small>{service.durationMinutes} phút</small></span><strong>{money(service.priceVnd)}</strong><Plus size={15}/></button>)}</div><div className="staff-panel-heading staff-product-heading"><div><h3>Sản phẩm</h3><p>Giá bán theo danh mục salon</p></div><Package size={18}/></div><div className="staff-service-list">{productResults.slice(0, 8).map(product => <button key={product.id} className="staff-service-card" onClick={() => addProduct(product)}><span className="staff-service-icon product"><Package size={17}/></span><span><b>{product.name}</b><small>{product.unit}</small></span><strong>{money(product.salePriceVnd ?? 0)}</strong><Plus size={15}/></button>)}</div></section>
          </div>
          <section className="staff-panel staff-cart-panel"><div className="staff-panel-heading"><div><h3>Phiếu làm việc</h3><p>{selectedCustomer ? 'Khách: '+selectedCustomer.fullName : 'Chọn khách hàng trước khi lập phiếu'}</p></div><span className="staff-cart-count">{workLines.length} mục</span></div>{!selectedCustomer && <div className="staff-cart-hint">Chọn một khách hàng trong danh sách để chuẩn bị phiếu.</div>}{workLines.length === 0 ? <div className="staff-cart-empty">Chọn công đoạn hoặc sản phẩm ở phía trên để xem bảng tính tiền.</div> : <div className="staff-cart-lines">{workLines.map(line => <div className="staff-cart-line" key={line.key}><div className="staff-cart-line-name"><b>{line.label}</b><small>{line.kind === 'service' ? 'Dịch vụ' : 'Sản phẩm'} · {money(line.unitPriceVnd)}</small></div><div className="staff-quantity"><button onClick={() => updateQuantity(line.key, line.quantity - 1)} aria-label="Giảm số lượng">−</button><span>{line.quantity}</span><button onClick={() => updateQuantity(line.key, line.quantity + 1)} aria-label="Tăng số lượng">+</button></div><strong>{money(line.quantity * line.unitPriceVnd)}</strong><button className="staff-remove-line" onClick={() => setWorkLines(lines => lines.filter(x => x.key !== line.key))} aria-label="Xóa mục"><X size={15}/></button></div>)}</div>}
            <div className="staff-cart-summary"><div><span>Tạm tính</span><b>{money(subtotal)}</b></div><div><span>Thuế {activeTax ? activeTax.ratePercent+'%' : '0%'}{activeTax?.inclusive ? ' · đã gồm trong giá' : ''}</span><b>{money(tax)}</b></div><div><span>Chi phí sản phẩm đã có giá vốn</span><b>{money(internalCost)}</b></div><div className="staff-cart-total"><span>Tổng thanh toán</span><strong>{money(total)}</strong></div><small>Chi phí dịch vụ chưa có định mức vật tư sẽ được bổ sung trong bước nghiệp vụ tiếp theo.</small></div>
            <div className="staff-cart-actions"><button className="staff-secondary-button" onClick={() => {setWorkLines([]);setSelectedCustomer(null)}} disabled={!workLines.length && !selectedCustomer}>Xóa phiếu nháp</button><button className="staff-primary-button" onClick={printDraft} disabled={!selectedCustomer || workLines.length === 0}><Printer size={17}/> Xem trước / In hóa đơn nháp</button></div>
          </section>
          {showAddCustomer && <div className="staff-modal-backdrop" role="presentation" onClick={() => setShowAddCustomer(false)}><section className="staff-modal" role="dialog" aria-modal="true" aria-labelledby="staff-add-customer-title" onClick={e => e.stopPropagation()}><button className="staff-modal-close" onClick={() => setShowAddCustomer(false)} aria-label="Đóng"><X size={18}/></button><span className="staff-modal-icon"><UserPlus size={22}/></span><h3 id="staff-add-customer-title">Thêm khách hàng</h3><p>Form nhập liệu sẽ được bật khi đăng nhập nhân viên, quyền salon và đồng bộ được hoàn tất. Bản xem trước không ghi dữ liệu để tránh tạo nhầm hồ sơ.</p><button className="staff-primary-button" onClick={() => setShowAddCustomer(false)}>Đã hiểu</button></section></div>}
        </> : <>
          <div className="staff-welcome-row"><div><span className="staff-eyebrow">BÁO CÁO CÁ NHÂN</span><h2>Kết quả công việc</h2><p>Chỉ tổng hợp phiếu có gắn với nhân viên đang chọn.</p></div><div className="staff-employee-picker"><label htmlFor="staff-stats-employee">Nhân viên</label><select id="staff-stats-employee" value={employeeId} onChange={e => setEmployeeId(e.target.value)}><option value="">Chưa chọn</option>{employees.map(item => <option key={item.id} value={item.id}>{item.fullName}</option>)}</select></div></div>
          <div className="staff-period-tabs">{(['day','month','quarter','year'] as Period[]).map(value => <button key={value} className={period === value ? 'active' : ''} onClick={() => setPeriod(value)}>{value === 'day' ? 'Ngày' : value === 'month' ? 'Tháng' : value === 'quarter' ? 'Quý' : 'Năm'}</button>)}</div>
          <div className="staff-quick-metrics"><article><span className="metric-icon violet"><ChartNoAxesCombined size={18}/></span><small>Tổng tiền phiếu của bạn</small><strong>{money(employeeTotal)}</strong><span className="metric-foot">Theo kỳ đã chọn</span></article><article><span className="metric-icon pink"><Users size={18}/></span><small>Khách đã phục vụ</small><strong>{customerCount.toLocaleString('vi-VN')}</strong><span className="metric-foot">Khách duy nhất trong kỳ</span></article><article><span className="metric-icon gold"><FileText size={18}/></span><small>Phiếu có công việc của bạn</small><strong>{periodInvoices.length.toLocaleString('vi-VN')}</strong><span className="metric-foot">Không bao gồm tổng salon</span></article></div>
          <section className="staff-panel staff-chart-panel"><div className="staff-panel-heading"><div><h3>Giá trị công việc theo thời gian</h3><p>{period === 'day' ? 'Theo giờ hôm nay' : period === 'month' ? 'Theo ngày trong tháng' : period === 'quarter' ? 'Theo tháng trong quý' : 'Theo tháng trong năm'}</p></div><span className="staff-chart-legend"><i/> Phiếu của bạn</span></div><div className="staff-chart"><div className="staff-chart-y"><span>{money(maxChart)}</span><span>{money(maxChart/2)}</span><span>0 ₫</span></div><div className="staff-chart-bars">{chartValues.map(item => <div className="staff-chart-bar-wrap" key={item.key} title={item.label+': '+money(item.amount)}><div className="staff-chart-bar" style={{height: Math.max(item.amount ? 4 : 0, item.amount / maxChart * 100)+'%'}}/><small>{item.label}</small></div>)}</div></div></section>
          <div className="staff-work-grid staff-stats-grid"><section className="staff-panel"><div className="staff-panel-heading"><div><h3>Phân tích phiếu</h3><p>Chỉ các dòng đã gắn nhân viên</p></div><FileText size={18}/></div><div className="staff-stat-list"><div><span>Tiền dịch vụ & sản phẩm</span><b>{money(employeeTotal)}</b></div><div><span>Thuế trên các dòng phiếu</span><b>{money(employeeTax)}</b></div><div><span>Số khách</span><b>{customerCount}</b></div><div><span>Số phiếu</span><b>{periodInvoices.length}</b></div></div></section><section className="staff-panel"><div className="staff-panel-heading"><div><h3>Quyền riêng tư</h3><p>Phạm vi báo cáo nhân viên</p></div><ShieldAlert size={18}/></div><div className="staff-privacy-note"><CheckCircle2 size={18}/><p>Không hiển thị tổng doanh thu salon, doanh thu của người khác, chi phí hệ thống hoặc thông tin lương/hoa hồng nếu chưa được Chủ tiệm cấp quyền.</p></div></section></div>
        </>}
        <footer className="staff-footer"><span><Wifi size={14}/> Dữ liệu salon · IndexedDB cục bộ</span><span>Giao diện nhân viên · Phase 50</span></footer>
      </div>
    </section>
  </main>
}
