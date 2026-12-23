import { useEffect, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowDownRight, ArrowUpRight, ChartNoAxesCombined, Package, Plus, RefreshCw, Scissors, Sparkles, Users, Wallet } from 'lucide-react'
import { useOwnerContext } from '../auth/OwnerContext'
import { listEmployees, listProducts, listPayments, listRefunds, listExpenses } from '../db/repositories'
import type { Employee, Expense, Payment, Product, Refund } from '../db/types'
import { formatVnd } from '../lib/format'

type Period='day'|'month'|'quarter'|'year'
type Data={employees:Employee[];products:Product[];payments:Payment[];refunds:Refund[];expenses:Expense[]}
const empty:Data={employees:[],products:[],payments:[],refunds:[],expenses:[]}
const periodLabels:Record<Period,string>={day:'Hôm nay',month:'Tháng này',quarter:'Quý này',year:'Năm nay'}
const palette=['#b9945b','#1d5a49','#7b8d7a','#d5bfa0','#8a6b50','#a9b9ac']
function rangeFor(period:Period,now=new Date()){
 const start=period==='day'?new Date(now.getFullYear(),now.getMonth(),now.getDate()):period==='month'?new Date(now.getFullYear(),now.getMonth(),1):period==='quarter'?new Date(now.getFullYear(),Math.floor(now.getMonth()/3)*3,1):new Date(now.getFullYear(),0,1)
 const end=period==='day'?new Date(now.getFullYear(),now.getMonth(),now.getDate()+1):period==='month'?new Date(now.getFullYear(),now.getMonth()+1,1):period==='quarter'?new Date(now.getFullYear(),Math.floor(now.getMonth()/3)*3+3,1):new Date(now.getFullYear()+1,0,1)
 return {start:start.getTime(),end:end.getTime()}
}
function inRange(value:string,start:number,end:number){const t=Date.parse(value);return Number.isFinite(t)&&t>=start&&t<end}
function bucketsFor(period:Period,data:Data,now=new Date()){
 const slots:Array<{label:string;start:number;end:number}>=[]
 if(period==='day'){
  for(let h=7;h<=21;h+=2){const start=new Date(now.getFullYear(),now.getMonth(),now.getDate(),h).getTime();slots.push({label:String(h).padStart(2,'0')+'h',start,end:start+2*3600000})}
 }else if(period==='month'){
  const endDay=new Date(now.getFullYear(),now.getMonth()+1,0).getDate()
  for(let d=1;d<=endDay;d+=Math.ceil(endDay/6)){const start=new Date(now.getFullYear(),now.getMonth(),d).getTime();const next=Math.min(endDay+1,d+Math.ceil(endDay/6));slots.push({label:d+'-'+(next-1),start,end:new Date(now.getFullYear(),now.getMonth(),next).getTime()})}
 }else if(period==='quarter'){
  const first=Math.floor(now.getMonth()/3)*3
  for(let i=0;i<3;i++){const start=new Date(now.getFullYear(),first+i,1).getTime();slots.push({label:'T'+(first+i+1),start,end:new Date(now.getFullYear(),first+i+1,1).getTime()})}
 }else{
  for(let i=0;i<12;i++){const start=new Date(now.getFullYear(),i,1).getTime();slots.push({label:'T'+(i+1),start,end:new Date(now.getFullYear(),i+1,1).getTime()})}
 }
 return slots.map(slot=>({
  ...slot,
  income:data.payments.filter(x=>x.status!=='void'&&inRange(x.paidAt,slot.start,slot.end)).reduce((n,x)=>n+x.amountVnd,0),
  expenses:data.expenses.filter(x=>inRange(x.paidAt,slot.start,slot.end)).reduce((n,x)=>n+x.amountVnd,0),
 }))
}
export function DashboardPage(){
 const actor=useOwnerContext()
 const [data,setData]=useState<Data>(empty)
 const [busy,setBusy]=useState(true)
 const [error,setError]=useState('')
 const [period,setPeriod]=useState<Period>('month')
 async function reload(){setBusy(true);setError('');try{const [employees,products,payments,refunds,expenses]=await Promise.all([listEmployees(actor),listProducts(actor),listPayments(actor),listRefunds(actor),listExpenses(actor)]);setData({employees,products,payments,refunds,expenses})}catch(e){setError(e instanceof Error?e.message:'Không tải được dữ liệu salon.')}finally{setBusy(false)}}
 useEffect(()=>{void reload()},[actor.salonId,actor.actorId,actor.deviceId])
 const range=rangeFor(period)
 const totals=useMemo(()=>{
  const payments=data.payments.filter(x=>x.status!=='void'&&inRange(x.paidAt,range.start,range.end))
  const refunds=data.refunds.filter(x=>inRange(x.refundedAt,range.start,range.end))
  const expenses=data.expenses.filter(x=>inRange(x.paidAt,range.start,range.end))
  const income=payments.reduce((n,x)=>n+x.amountVnd,0),refunded=refunds.reduce((n,x)=>n+x.amountVnd,0),spent=expenses.reduce((n,x)=>n+x.amountVnd,0)
  const byCategory=expenses.reduce<Record<string,number>>((a,x)=>{a[x.category]=(a[x.category]??0)+x.amountVnd;return a},{})
  return {income,refunded,spent,net:income-refunded-spent,byCategory:Object.entries(byCategory).sort((a,b)=>b[1]-a[1])}
 },[data,range.start,range.end])
 const bars=useMemo(()=>bucketsFor(period,data),[period,data])
 const maxBar=Math.max(1,...bars.flatMap(x=>[x.income,x.expenses]))
 const pieTotal=totals.byCategory.reduce((n,x)=>n+x[1],0)
 let cumulative=0
 const pieStops=totals.byCategory.slice(0,6).map(([name,value],i)=>{const start=cumulative;cumulative+=value/Math.max(1,pieTotal)*100;return palette[i%palette.length]+' '+start+'% '+cumulative+'%'})
 const pieBackground=pieStops.length?'conic-gradient('+pieStops.join(',')+')':'conic-gradient(#dce4dd 0% 100%)'
 const activeEmployees=data.employees.filter(x=>x.status==='active').length
 const activeProducts=data.products.filter(x=>x.active).length
 return <section className="work-page premium-dashboard">
  <div className="salon-welcome">
   <div><span className="eyebrow">TÓC QUYỀN · SALON & HAIR STUDIO</span><h2>Không gian điều hành</h2><p>{new Date().toLocaleDateString('vi-VN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})} · Chào mừng bạn trở lại.</p></div>
   <button className="subtle-button" onClick={()=>void reload()} disabled={busy}><RefreshCw size={15}/> Làm mới</button>
  </div>
  {error&&<p className="form-error" role="alert">{error}</p>}
  <div className="salon-shortcuts">
   <Link to={'/inventory' as never}><Package/><span><b>Sản phẩm</b><small>Thêm · sửa · quản lý</small></span><Plus/></Link>
   <Link to={'/services' as never}><Scissors/><span><b>Dịch vụ</b><small>Danh mục & bảng giá</small></span><Plus/></Link>
   <Link to={'/workflow' as never}><Users/><span><b>Phân công</b><small>Giao việc cho nhân viên</small></span><Plus/></Link>
   <Link to={'/pos' as never}><Wallet/><span><b>Tạo đơn</b><small>Ghi nhận thanh toán</small></span><Plus/></Link>
  </div>
  <section className="salon-finance-panel">
   <div className="salon-section-heading"><div><span className="eyebrow">BỨC TRANH TÀI CHÍNH</span><h3>Doanh thu & dòng tiền</h3></div><div className="salon-period-tabs">{(['day','month','quarter','year'] as Period[]).map(p=><button key={p} className={period===p?'active':''} onClick={()=>setPeriod(p)}>{p==='day'?'Ngày':p==='month'?'Tháng':p==='quarter'?'Quý':'Năm'}</button>)}</div></div>
   <p className="salon-period-caption">{periodLabels[period]} · Số liệu thực tế được ghi nhận trên thiết bị.</p>
   <div className="salon-kpi-grid">
    <article className="salon-kpi primary"><span><ArrowDownRight/> DOANH THU ĐÃ THU</span><strong>{busy?'Đang tải…':formatVnd(totals.income)}</strong><small>Tiền thanh toán hợp lệ</small></article>
    <article className="salon-kpi"><span><ArrowUpRight/> CHI PHÍ</span><strong>{busy?'—':formatVnd(totals.spent)}</strong><small>Khoản chi đã ghi nhận</small></article>
    <article className="salon-kpi"><span><Wallet/> HOÀN KHÁCH</span><strong>{busy?'—':formatVnd(totals.refunded)}</strong><small>Khoản hoàn tiền</small></article>
    <article className="salon-kpi"><span><ChartNoAxesCombined/> CÒN LẠI SAU THU CHI</span><strong>{busy?'—':formatVnd(totals.net)}</strong><small>Chưa trừ giá vốn & nghĩa vụ thuế</small></article>
   </div>
   <div className="salon-charts-grid">
    <section className="salon-chart-card"><div className="salon-chart-title"><div><b>Thu và chi theo thời gian</b><small>{period==='day'?'Theo khung giờ':period==='month'?'Theo từng giai đoạn trong tháng':period==='quarter'?'Theo tháng trong quý':'Theo tháng trong năm'}</small></div><span className="chart-legend"><i/> Thu <i className="expense-dot"/> Chi</span></div>
     <div className="salon-bar-chart">{bars.map((b,i)=><div className="salon-bar-slot" key={b.label}><div className="salon-bars"><span className="income-bar" style={{height:(b.income/maxBar*100)+'%'}} title={'Thu '+formatVnd(b.income)}/><span className="expense-bar" style={{height:(b.expenses/maxBar*100)+'%'}} title={'Chi '+formatVnd(b.expenses)}/></div><small>{b.label}</small></div>)}</div>
    </section>
    <section className="salon-chart-card salon-pie-card"><div className="salon-chart-title"><div><b>Cơ cấu chi phí</b><small>Theo danh mục đã ghi nhận</small></div></div><div className="salon-pie-layout"><div className="salon-donut" style={{background:pieBackground}}><div><b>{formatVnd(pieTotal)}</b><small>Tổng chi</small></div></div><div className="salon-pie-legend">{totals.byCategory.slice(0,6).map(([name,value],i)=><div key={name}><i style={{background:palette[i%palette.length]}}/><span>{name}</span><b>{Math.round(value/Math.max(1,pieTotal)*100)}%</b></div>)}{!totals.byCategory.length&&<small>Chưa có khoản chi trong kỳ.</small>}</div></div></section>
   </div>
   <p className="salon-finance-note">“Còn lại sau thu chi” là dòng tiền tham khảo: doanh thu đã thu trừ hoàn tiền và chi phí đã ghi. Không tự động coi đây là lợi nhuận kế toán.</p>
   <Link className="salon-more-link" to={'/reports' as never}>Xem báo cáo chi tiết ngày · tháng · quý · năm →</Link>
  </section>
  <div className="salon-bottom-summary"><article><Package/><span><small>SẢN PHẨM ĐANG KINH DOANH</small><b>{activeProducts}</b></span><Link to={'/inventory' as never}>Quản lý</Link></article><article><Users/><span><small>NHÂN VIÊN ĐANG HOẠT ĐỘNG</small><b>{activeEmployees}</b></span><Link to={'/employees' as never}>Danh sách</Link></article><article className="salon-ena-card"><Sparkles/><span><small>TRỢ LÝ ĐIỀU HÀNH</small><b>ENA luôn sẵn sàng hỗ trợ</b></span><Link to={'/assistant' as never}>Mở ENA</Link></article></div>
 </section>
}
