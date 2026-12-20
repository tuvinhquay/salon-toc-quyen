import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useOwnerContext } from '../auth/OwnerContext'
import { addPayment, closeCashSession, createExpense, getSalesReport, listCashSessions, listExpenses, listInvoices, listPayments, listRefunds, openCashSession, refundPayment, saveTaxPolicy } from '../db/repositories'
import type { CashSession, Expense, Invoice, Payment, Refund } from '../db/types'
import { formatVnd } from '../lib/format'
import { buildInvoicePrintHtml, type SalonInvoiceProfile } from '../lib/invoice-print'
import { RevenueChart } from './RevenueChart'
import { ServiceOrderBuilder } from './ServiceOrderBuilder'
function Field({label,children}:{label:string;children:ReactNode}){return <label className="field"><span>{label}</span>{children}</label>}
function ErrorText({value}:{value:string|null}){return value?<p className="form-error" role="alert">{value}</p>:null}
function localDate(d:Date){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function iso(v:string){return new Date(v).toISOString()}
export function PosPage(){
 const actor=useOwnerContext();const [invoices,setInvoices]=useState<Invoice[]>([]);const [payments,setPayments]=useState<Payment[]>([]);const [refunds,setRefunds]=useState<Refund[]>([]);const [expenses,setExpenses]=useState<Expense[]>([]);const [sessions,setSessions]=useState<CashSession[]>([]);const [error,setError]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [salonProfile,setSalonProfile]=useState<SalonInvoiceProfile>({name:'TÓC QUYỀN · SALON & HAIR STUDIO',tagline:'Chăm sóc và tạo kiểu tóc chuyên nghiệp',address:'',phone:'',email:'',taxCode:'',bankName:'',bankAccount:'',aftercareNote:'Giữ nếp tóc theo hướng dẫn của stylist. Vui lòng liên hệ salon nếu cần tư vấn chăm sóc sau dịch vụ.'});const [profileSaved,setProfileSaved]=useState(false)
 const [float,setFloat]=useState('0');const [counted,setCounted]=useState('0')
 const [taxName,setTaxName]=useState('VAT');const [taxRate,setTaxRate]=useState('0');const [inclusive,setInclusive]=useState(false);const [taxFrom,setTaxFrom]=useState(()=>localDate(new Date()))
 const [paymentInvoice,setPaymentInvoice]=useState('');const [paymentMethod,setPaymentMethod]=useState<'cash'|'bank_transfer'|'card'|'other'>('cash');const [paymentAmount,setPaymentAmount]=useState('');const [refundPaymentId,setRefundPaymentId]=useState('');const [refundAmount,setRefundAmount]=useState('');const [refundMethod,setRefundMethod]=useState<'cash'|'bank_transfer'|'card'|'other'>('cash');const [refundReason,setRefundReason]=useState('')
 const [expenseCategory,setExpenseCategory]=useState('Tiền thuê mặt bằng');const [expenseCustomCategory,setExpenseCustomCategory]=useState('');const [expenseCustomCategories,setExpenseCustomCategories]=useState<string[]>([]);const [newExpenseCategory,setNewExpenseCategory]=useState('');const [expenseAmount,setExpenseAmount]=useState('');const [expenseMethod,setExpenseMethod]=useState<'cash'|'bank_transfer'|'card'|'other'>('cash')
 async function reload(){const r=await Promise.all([listInvoices(actor),listPayments(actor),listRefunds(actor),listExpenses(actor),listCashSessions(actor)]);setInvoices(r[0]);setPayments(r[1]);setRefunds(r[2]);setExpenses(r[3]);setSessions(r[4]);}
 useEffect(()=>{void reload().catch(e=>setError(String(e)))},[actor])
 useEffect(()=>{try{const saved=localStorage.getItem('salon-invoice-profile:'+actor.salonId);if(saved)setSalonProfile(current=>({...current,...JSON.parse(saved)}))}catch{setError('Không đọc được thông tin salon trên hóa đơn.')}},[actor.salonId])
 useEffect(()=>{try{const saved=localStorage.getItem('salon-expense-categories:'+actor.salonId);if(saved){const parsed=JSON.parse(saved);if(Array.isArray(parsed))setExpenseCustomCategories(parsed.filter((item):item is string=>typeof item==='string'&&item.trim().length>0).slice(0,100))}}catch{setError('Không đọc được danh mục khoản chi đã lưu trên thiết bị.')}},[actor.salonId])
 const openSession=sessions.find(s=>s.status==='open')
 async function action(fn:()=>Promise<unknown>){setBusy(true);setError(null);try{await fn();await reload()}catch(e){setError(e instanceof Error?e.message:'Thao tác không thành công.')}finally{setBusy(false)}}

 function saveSalonProfile(e:FormEvent){e.preventDefault();try{localStorage.setItem('salon-invoice-profile:'+actor.salonId,JSON.stringify(salonProfile));setProfileSaved(true);setError(null)}catch{setError('Không lưu được thông tin salon trên thiết bị.')}}
 function printInvoice(invoice:Invoice){const printWindow=window.open('','_blank','width=900,height=720');if(!printWindow){setError('Trình duyệt đã chặn cửa sổ in. Hãy cho phép cửa sổ bật lên rồi thử lại.');return}printWindow.document.open();printWindow.document.write(buildInvoicePrintHtml(invoice,payments,salonProfile,refunds));printWindow.document.close();printWindow.focus();window.setTimeout(()=>{try{printWindow.print()}catch{setError('Không mở được hộp thoại in.')}},350)}
 async function saveTax(e:FormEvent){e.preventDefault();await action(async()=>{await saveTaxPolicy(actor,{name:taxName,ratePercent:Number(taxRate),inclusive,effectiveFrom:iso(taxFrom),active:true})})}
 async function pay(e:FormEvent){e.preventDefault();await action(async()=>{await addPayment(actor,{invoiceId:paymentInvoice,method:paymentMethod,amountVnd:Number(paymentAmount),paidAt:new Date().toISOString(),reference:''});setPaymentAmount('')})}
 async function refund(e:FormEvent){e.preventDefault();await action(async()=>{await refundPayment(actor,{paymentId:refundPaymentId,amountVnd:Number(refundAmount),method:refundMethod,reason:refundReason,refundedAt:new Date().toISOString()});setRefundAmount('');setRefundReason('')})}
 async function expense(e:FormEvent){e.preventDefault();const category=expenseCategory==='Khác'?expenseCustomCategory.trim():expenseCategory;if(!category){setError('Vui lòng nhập tên khoản chi khác.');return}await action(async()=>{await createExpense(actor,{category,amountVnd:Number(expenseAmount),method:expenseMethod,paidAt:new Date().toISOString(),notes:''});if(expenseCategory==='Khác'&&!expenseCustomCategories.includes(category)){const next=[...expenseCustomCategories,category].slice(0,100);setExpenseCustomCategories(next);localStorage.setItem('salon-expense-categories:'+actor.salonId,JSON.stringify(next))}setExpenseAmount('');setExpenseCustomCategory('')})}
 return <section className="work-page"><div className="work-intro"><div><small>P08 · THU NGÂN & HÓA ĐƠN</small><h2>Thu ngân & hóa đơn</h2><p>Phát hành hóa đơn, thanh toán, hoàn tiền, chi phí và đóng ca.</p></div><button className="subtle-button" onClick={()=>void reload()}>Làm mới</button></div><ErrorText value={error}/>

 <form className="work-form" onSubmit={saveSalonProfile}><h3>Thông tin salon hiển thị trên hóa đơn</h3><div className="form-grid"><Field label="Tên salon"><input required value={salonProfile.name} onChange={e=>{setSalonProfile(v=>({...v,name:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Slogan / tagline"><input value={salonProfile.tagline} onChange={e=>{setSalonProfile(v=>({...v,tagline:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Địa chỉ"><input value={salonProfile.address} onChange={e=>{setSalonProfile(v=>({...v,address:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Điện thoại salon"><input value={salonProfile.phone} onChange={e=>{setSalonProfile(v=>({...v,phone:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Email"><input type="email" value={salonProfile.email} onChange={e=>{setSalonProfile(v=>({...v,email:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Mã số thuế (nếu có)"><input value={salonProfile.taxCode} onChange={e=>{setSalonProfile(v=>({...v,taxCode:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Ngân hàng"><input value={salonProfile.bankName} onChange={e=>{setSalonProfile(v=>({...v,bankName:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Số tài khoản"><input value={salonProfile.bankAccount} onChange={e=>{setSalonProfile(v=>({...v,bankAccount:e.target.value}));setProfileSaved(false)}}/></Field><Field label="Ghi chú chăm sóc sau dịch vụ"><textarea rows={3} value={salonProfile.aftercareNote} onChange={e=>{setSalonProfile(v=>({...v,aftercareNote:e.target.value}));setProfileSaved(false)}}/></Field></div><button className="primary-button" type="submit">Lưu thông tin salon</button>{profileSaved&&<p className="success-message">Đã lưu thông tin salon trên thiết bị này để in hóa đơn.</p>}<small>Thông tin này lưu cục bộ theo salon trên thiết bị hiện tại.</small></form>
 <div className="work-form"><h3>Ca thu ngân</h3>{openSession?<><p className="record-note">Ca đang mở từ {new Date(openSession.openedAt).toLocaleString('vi-VN')} · Tiền đầu ca {formatVnd(openSession.openingFloatVnd)}</p><form onSubmit={e=>{e.preventDefault();void action(async()=>{await closeCashSession(actor,{cashSessionId:openSession.id,countedCashVnd:Number(counted),closedAt:new Date().toISOString(),notes:''})})}}><div className="form-grid"><Field label="Tiền mặt kiểm đếm (VND)"><input type="number" min="0" step="1" required value={counted} onChange={e=>setCounted(e.target.value)}/></Field></div><button className="primary-button" disabled={busy}>Đóng ca và đối soát</button></form></>:<form onSubmit={e=>{e.preventDefault();void action(async()=>{await openCashSession(actor,{openingFloatVnd:Number(float),openedAt:new Date().toISOString(),notes:''})})}}><Field label="Tiền đầu ca (VND)"><input type="number" min="0" step="1" required value={float} onChange={e=>setFloat(e.target.value)}/></Field><button className="primary-button" disabled={busy}>Mở ca thu ngân</button></form>}</div>
 <form className="work-form" onSubmit={e=>void saveTax(e)}><h3>Thiết lập thuế áp dụng</h3><div className="form-grid"><Field label="Tên chính sách"><input required value={taxName} onChange={e=>setTaxName(e.target.value)}/></Field><Field label="Thuế suất (%)"><input type="number" min="0" max="100" step="0.01" required value={taxRate} onChange={e=>setTaxRate(e.target.value)}/></Field><Field label="Hiệu lực từ"><input type="datetime-local" required value={taxFrom} onChange={e=>setTaxFrom(e.target.value)}/></Field><Field label="Cách tính"><select value={inclusive?'inclusive':'exclusive'} onChange={e=>setInclusive(e.target.value==='inclusive')}><option value="exclusive">Cộng thuế vào giá</option><option value="inclusive">Giá đã gồm thuế</option></select></Field></div><button className="primary-button" disabled={busy}>Lưu chính sách thuế</button><small>Chính sách mới áp dụng cho hóa đơn phát hành từ thời điểm hiệu lực.</small></form>
  <ServiceOrderBuilder onSaved={reload}/>
 <form className="work-form" onSubmit={e=>void pay(e)}><h3>Ghi nhận thanh toán</h3><div className="form-grid"><Field label="Hóa đơn còn dư"><select required value={paymentInvoice} onChange={e=>setPaymentInvoice(e.target.value)}><option value="">Chọn hóa đơn</option>{invoices.filter(i=>i.status==='issued'||i.status==='partially_paid').map(i=><option key={i.id} value={i.id}>{i.invoiceNumber} · còn {formatVnd(i.totalVnd-i.amountPaidVnd)}</option>)}</select></Field><Field label="Phương thức"><select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value as typeof paymentMethod)}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></Field><Field label="Số tiền (VND)"><input type="number" min="1" step="1" required value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></Field></div><button className="primary-button" disabled={busy||!paymentInvoice||(paymentMethod==='cash'&&!openSession)}>Ghi nhận thanh toán</button></form>
 <form className="work-form" onSubmit={e=>void refund(e)}><h3>Hoàn tiền</h3><div className="form-grid"><Field label="Khoản thanh toán"><select required value={refundPaymentId} onChange={e=>setRefundPaymentId(e.target.value)}><option value="">Chọn khoản đã thu</option>{payments.filter(p=>p.status!=='refunded'&&p.status!=='void').map(p=><option key={p.id} value={p.id}>{invoices.find(i=>i.id===p.invoiceId)?.invoiceNumber??'Hóa đơn'} · {formatVnd(p.amountVnd)}</option>)}</select></Field><Field label="Số tiền hoàn (VND)"><input type="number" min="1" step="1" required value={refundAmount} onChange={e=>setRefundAmount(e.target.value)}/></Field><Field label="Phương thức hoàn"><select value={refundMethod} onChange={e=>setRefundMethod(e.target.value as typeof refundMethod)}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></Field><Field label="Lý do"><input required value={refundReason} onChange={e=>setRefundReason(e.target.value)}/></Field></div><button className="primary-button" disabled={busy||!refundPaymentId||(refundMethod==='cash'&&!openSession)}>Xác nhận hoàn tiền</button></form>
 <form className="work-form" onSubmit={e=>void expense(e)}><h3>Ghi chi phí</h3><div className="form-grid"><Field label="Nhóm chi phí"><select value={expenseCategory} onChange={e=>setExpenseCategory(e.target.value)}><option>Tiền thuê mặt bằng</option><option>Tiền điện</option><option>Tiền nước</option><option>Internet</option><option>Lương nhân viên</option><option>Hoa hồng nhân viên</option><option>Marketing, quảng cáo</option><option>Sửa chữa, bảo trì</option><option>Dụng cụ, thiết bị</option><option>Vận chuyển</option><option>Thuế, lệ phí</option><option>Phần mềm, điện thoại</option><option>Phúc lợi, ăn uống</option><option>Chi phí vật tư dùng ngay</option>{expenseCustomCategories.map(category=><option key={category} value={category}>{category}</option>)}<option>Khác</option></select></Field>{expenseCategory==='Khác'&&<Field label="Tên khoản chi"><input required maxLength={120} value={expenseCustomCategory} onChange={e=>setExpenseCustomCategory(e.target.value)} placeholder="Nhập tên khoản chi"/></Field>}<Field label="Số tiền (VND)"><input type="number" min="1" step="1" required value={expenseAmount} onChange={e=>setExpenseAmount(e.target.value)}/></Field><Field label="Phương thức"><select value={expenseMethod} onChange={e=>setExpenseMethod(e.target.value as typeof expenseMethod)}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></Field></div><div className="expense-category-tools"><Field label="Thêm danh mục riêng"><input maxLength={80} value={newExpenseCategory} onChange={e=>setNewExpenseCategory(e.target.value)} placeholder="Ví dụ: Giặt khăn, nước uống"/></Field><button type="button" className="subtle-button" onClick={()=>{const name=newExpenseCategory.trim();if(!name||expenseCustomCategories.some(x=>x.toLocaleLowerCase()===name.toLocaleLowerCase()))return;const next=[...expenseCustomCategories,name].slice(0,100);setExpenseCustomCategories(next);localStorage.setItem('salon-expense-categories:'+actor.salonId,JSON.stringify(next));setExpenseCategory(name);setNewExpenseCategory('')}}>+ Thêm danh mục</button></div>{expenseCustomCategories.length>0&&<div className="expense-category-list"><small>Danh mục riêng · Xóa khỏi lựa chọn không làm mất giao dịch cũ</small>{expenseCustomCategories.map(category=><span key={category}>{category}<button type="button" aria-label={'Xóa danh mục '+category} onClick={()=>{const next=expenseCustomCategories.filter(x=>x!==category);setExpenseCustomCategories(next);localStorage.setItem('salon-expense-categories:'+actor.salonId,JSON.stringify(next));if(expenseCategory===category)setExpenseCategory('Tiền thuê mặt bằng')}}>×</button></span>)}</div>}<button className="primary-button" disabled={busy||(expenseMethod==='cash'&&!openSession)}>Lưu chi phí</button></form>
 <div className="record-list"><h3>Hóa đơn gần đây</h3>{invoices.slice().reverse().map(i=><article className="record" key={i.id}><div><b>{i.invoiceNumber} · {i.customerNameSnapshot}</b><p>{new Date(i.issuedAt).toLocaleString('vi-VN')} · {i.status}</p><small>{formatVnd(i.totalVnd)} · Đã thu {formatVnd(i.amountPaidVnd)}</small></div><div className="record-actions"><button type="button" className="subtle-button" onClick={()=>printInvoice(i)}>Xem / In hóa đơn</button></div></article>)}{invoices.length===0&&<p className="empty-state">Chưa có hóa đơn.</p>}</div>
 <div className="record-list"><h3>Giao dịch và chi phí</h3>{payments.slice().reverse().slice(0,10).map(p=><article className="record" key={p.id}><div><b>Thu {formatVnd(p.amountVnd)}</b><p>{p.method} · {new Date(p.paidAt).toLocaleString('vi-VN')}</p></div></article>)}{refunds.slice().reverse().slice(0,10).map(r=><article className="record" key={r.id}><div><b>Hoàn {formatVnd(r.amountVnd)}</b><p>{r.reason}</p></div></article>)}{expenses.slice().reverse().slice(0,10).map(x=><article className="record" key={x.id}><div><b>Chi {formatVnd(x.amountVnd)}</b><p>{x.category}</p></div></article>)}</div>
 </section>
}
export type RevenueBucket = { label: string; collected: number; refunded: number; expenses: number }
export function buildRevenueBuckets(payments: Payment[], expenses: Expense[], refunds: Refund[], startAt: string, endAt: string): RevenueBucket[] {
 const startDate = new Date(startAt)
 const endDate = new Date(endAt)
 if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) || endDate <= startDate) return []
 const monthMode = endDate.getTime() - startDate.getTime() > 45 * 86400000
 const keyOf = (value: string) => {
  const d = new Date(value)
  if (!Number.isFinite(d.getTime())) return ''
  const year = d.getFullYear(), month = String(d.getMonth()+1).padStart(2,'0'), day = String(d.getDate()).padStart(2,'0')
  return monthMode ? year+'-'+month : year+'-'+month+'-'+day
 }
 const buckets = new Map<string, RevenueBucket>()
 const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), monthMode ? 1 : startDate.getDate())
 const endIncludesPartialPeriod = endDate.getDate() > 1 || endDate.getHours() > 0 || endDate.getMinutes() > 0 || endDate.getSeconds() > 0
 const endCursor = monthMode ? new Date(endDate.getFullYear(), endDate.getMonth() + (endIncludesPartialPeriod ? 1 : 0), 1) : new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + (endDate.getHours() > 0 || endDate.getMinutes() > 0 || endDate.getSeconds() > 0 ? 1 : 0))
 for (let guard=0; cursor < endCursor && guard<400; guard++) {
  const key = keyOf(cursor.toISOString())
  const label = monthMode ? cursor.toLocaleDateString('vi-VN',{month:'short',year:'2-digit'}) : cursor.toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit'})
  buckets.set(key,{label,collected:0,refunded:0,expenses:0})
  if (monthMode) cursor.setMonth(cursor.getMonth()+1); else cursor.setDate(cursor.getDate()+1)
 }
 for (const row of payments) { const key=keyOf(row.paidAt); const bucket=buckets.get(key); if(bucket&&row.status!=='void') bucket.collected+=row.amountVnd }
 for (const row of refunds) { const key=keyOf(row.refundedAt); const bucket=buckets.get(key); if(bucket) bucket.refunded+=row.amountVnd }
 for (const row of expenses) { const key=keyOf(row.paidAt); const bucket=buckets.get(key); if(bucket) bucket.expenses+=row.amountVnd }
 return [...buckets.values()]
}
export type ReportRange = { startAt: string; endAt: string }
export function getDefaultReportRange(now=new Date()):ReportRange{
 const from=new Date(now.getFullYear(),now.getMonth()-4,1)
 const to=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
 return {startAt:localDate(from),endAt:localDate(to)}
}
export function ReportsPage(){
 const actor=useOwnerContext()
 const [initialRange]=useState(()=>getDefaultReportRange())
 const [start,setStart]=useState(initialRange.startAt)
 const [end,setEnd]=useState(initialRange.endAt)
 const [report,setReport]=useState<{invoiceCount:number;grossSalesVnd:number;collectedVnd:number;refundedVnd:number;expensesVnd:number;netCollectedVnd:number;retailProductCostVnd:number;serviceConsumablesCostVnd:number;estimatedCommissionVnd:number;taxAssessedVnd:number}|null>(null)
 const [buckets,setBuckets]=useState<RevenueBucket[]>([])
 const [error,setError]=useState<string|null>(null)
 const [busy,setBusy]=useState(false)
 function setPreset(period:'today'|'month'|'quarter'|'year'|'fiveMonths'){
  const current=new Date()
  let from:Date,to:Date
  if(period==='today'){from=new Date(current.getFullYear(),current.getMonth(),current.getDate());to=new Date(current.getFullYear(),current.getMonth(),current.getDate()+1)}
  else if(period==='month'){from=new Date(current.getFullYear(),current.getMonth(),1);to=new Date(current.getFullYear(),current.getMonth()+1,1)}
  else if(period==='quarter'){const first=Math.floor(current.getMonth()/3)*3;from=new Date(current.getFullYear(),first,1);to=new Date(current.getFullYear(),first+3,1)}
  else if(period==='year'){from=new Date(current.getFullYear(),0,1);to=new Date(current.getFullYear()+1,0,1)}
  else{const range=getDefaultReportRange(current);from=new Date(range.startAt);to=new Date(range.endAt)}
  const nextStart=localDate(from),nextEnd=localDate(to)
  setStart(nextStart);setEnd(nextEnd)
  void loadRange(nextStart,nextEnd)
 }
 const loadRange=useCallback(async(startValue:string,endValue:string)=>{
  setBusy(true);setError(null)
  try{
   const startIso=iso(startValue),endIso=iso(endValue)
   if(Date.parse(endIso)<=Date.parse(startIso))throw new Error('Ngày kết thúc phải sau ngày bắt đầu.')
   const [summary,paymentRows,expenseRows,refundRows]=await Promise.all([getSalesReport(actor,startIso,endIso),listPayments(actor),listExpenses(actor),listRefunds(actor)])
   setReport(summary)
   setBuckets(buildRevenueBuckets(paymentRows.filter(row=>row.paidAt>=startIso&&row.paidAt<endIso),expenseRows.filter(row=>row.paidAt>=startIso&&row.paidAt<endIso),refundRows.filter(row=>row.refundedAt>=startIso&&row.refundedAt<endIso),startIso,endIso))
  }catch(e){setError(e instanceof Error?e.message:'Không tải được báo cáo.');setReport(null);setBuckets([])}finally{setBusy(false)}
 },[actor.salonId,actor.actorId,actor.deviceId])
 async function load(e?:FormEvent){e?.preventDefault();await loadRange(start,end)}
 useEffect(()=>{void loadRange(initialRange.startAt,initialRange.endAt)},[loadRange,initialRange])
 const hasChartData=buckets.some(row=>row.collected>0||row.refunded>0||row.expenses>0)
 return <section className="work-page">
  <div className="work-intro"><div><small>P09 · BÁO CÁO</small><h2>Báo cáo thu chi</h2><p>Xem tiền trên hóa đơn, tiền tiệm đã thu, tiền hoàn lại và các khoản chi. Giá vốn, vật tư dịch vụ, hoa hồng và nghĩa vụ thuế cần được hạch toán riêng trước khi xác định lợi nhuận.</p></div></div>
  <div className="report-presets"><span>Xem nhanh:</span><button type="button" className="subtle-button" onClick={()=>setPreset('fiveMonths')}>5 tháng gần nhất</button><button type="button" className="subtle-button" onClick={()=>setPreset('today')}>Hôm nay</button><button type="button" className="subtle-button" onClick={()=>setPreset('month')}>Tháng này</button><button type="button" className="subtle-button" onClick={()=>setPreset('quarter')}>Quý này</button><button type="button" className="subtle-button" onClick={()=>setPreset('year')}>Năm nay</button></div>
  <form className="work-form" onSubmit={e=>void load(e)}>
   <div className="form-grid"><Field label="Từ ngày"><input type="datetime-local" required value={start} onChange={e=>setStart(e.target.value)}/></Field><Field label="Đến trước ngày"><input type="datetime-local" required value={end} onChange={e=>setEnd(e.target.value)}/></Field></div>
   <button className="primary-button" disabled={busy}>{busy?'Đang tổng hợp…':'Xem báo cáo'}</button><ErrorText value={error}/>
  </form>
  {report&&<>
   <div className="cards">
    <article className="card report-net-card"><small>DÒNG TIỀN RÒNG</small><h3>{formatVnd(report.netCollectedVnd)}</h3><p>Tiền đã thu − tiền hoàn − các khoản chi đã ghi nhận. Chưa trừ giá vốn, vật tư, hoa hồng và thuế; không phải lợi nhuận.</p></article>
    <article className="card"><small>ĐÃ THU</small><h3>{formatVnd(report.collectedVnd)}</h3></article>
    <article className="card"><small>TỔNG TIỀN HÓA ĐƠN</small><h3>{formatVnd(report.grossSalesVnd)}</h3></article>
    <article className="card"><small>SỐ HÓA ĐƠN</small><h3>{report.invoiceCount}</h3></article>
    <article className="card"><small>ĐÃ HOÀN TIỀN</small><h3>{formatVnd(report.refundedVnd)}</h3></article>
    <article className="card"><small>CÁC KHOẢN ĐÃ CHI</small><h3>{formatVnd(report.expensesVnd)}</h3></article><article className="card"><small>GIÁ VỐN HÀNG BÁN</small><h3>{formatVnd(report.retailProductCostVnd)}</h3></article><article className="card"><small>VẬT TƯ TIÊU HAO DỊCH VỤ</small><h3>{formatVnd(report.serviceConsumablesCostVnd)}</h3></article><article className="card"><small>HOA HỒNG ƯỚC TÍNH</small><h3>{formatVnd(report.estimatedCommissionVnd)}</h3><p>Theo chính sách đang hiệu lực và các dòng dịch vụ đã gán nhân viên; chưa phải số đã chi.</p></article><article className="card"><small>THUẾ GHI TRÊN HÓA ĐƠN</small><h3>{formatVnd(report.taxAssessedVnd)}</h3><p>Tổng snapshot thuế trước đối soát hoàn tiền và nghĩa vụ thuế thực tế.</p></article>
   </div>
   <p className="record-note">Lưu ý: giao dịch kho cũ dùng mã “consumption” chưa thể xác định là bán lẻ hay tiêu hao dịch vụ, nên không tự động đưa vào hai khoản giá vốn mới để tránh phân loại sai dữ liệu lịch sử.</p>
   <section className="work-form revenue-chart">
    <div className="list-heading"><div><h3>Tiền thu và các khoản chi</h3><p className="record-note">Xem theo từng ngày hoặc từng tháng tùy khoảng thời gian.</p></div></div>
    {!hasChartData?<p className="empty-state report-empty">Không có giao dịch trong khoảng này. Nếu bạn vừa tạo dữ liệu mẫu, hãy chọn “5 tháng gần nhất”.</p>:<RevenueChart buckets={buckets} totals={{collected:report.collectedVnd,refunded:report.refundedVnd,expenses:report.expensesVnd,net:report.netCollectedVnd}}/>}
   </section>
  </>}
 </section>
}