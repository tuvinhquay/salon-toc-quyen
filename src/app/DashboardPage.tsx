import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowRight, CalendarDays, ChartNoAxesCombined, Clock3, Package, RefreshCw, Scissors, Sparkles, Users, Wallet } from 'lucide-react'
import { useOwnerContext } from '../auth/OwnerContext'
import { getSalesReport, listAppointments, listCustomers, listEmployees, listInventoryLots, listProducts } from '../db/repositories'
import type { Appointment, Customer, Employee, InventoryLot, Product } from '../db/types'
import { formatVnd } from '../lib/format'

type DashboardData={appointments:Appointment[];customers:Customer[];employees:Employee[];products:Product[];lots:InventoryLot[];revenue:number}
const empty:DashboardData={appointments:[],customers:[],employees:[],products:[],lots:[],revenue:0}
const dayStart=()=>{const d=new Date();d.setHours(0,0,0,0);return d}
const monthStart=()=>{const d=new Date();d.setDate(1);d.setHours(0,0,0,0);return d}
const shortcuts=[
 {to:'/pos',label:'Tạo đơn dịch vụ',detail:'Thanh toán & hóa đơn',Icon:Wallet,tone:'gold'},
 {to:'/reports',label:'Thu chi & báo cáo',detail:'Theo dõi dòng tiền',Icon:ChartNoAxesCombined,tone:'red'},
 {to:'/inventory',label:'Kho & vật tư',detail:'Sản phẩm, lô hàng, tồn kho',Icon:Package,tone:'purple'},
 {to:'/appointments',label:'Lịch hẹn',detail:'Lịch khách trong ngày',Icon:CalendarDays,tone:'green'},
 {to:'/employees',label:'Nhân viên',detail:'Hồ sơ & năng suất',Icon:Users,tone:'rose'},
 {to:'/assistant',label:'Hỏi ENA',detail:'Trợ lý điều hành salon',Icon:Sparkles,tone:'violet'},
]
export function DashboardPage(){
 const actor=useOwnerContext()
 const [data,setData]=useState<DashboardData>(empty)
 const [busy,setBusy]=useState(true)
 const [error,setError]=useState('')
 async function reload(){
  setBusy(true);setError('')
  try{
   const [appointments,customers,employees,products,lots,report]=await Promise.all([
    listAppointments(actor),listCustomers(actor),listEmployees(actor),listProducts(actor),listInventoryLots(actor),
    getSalesReport(actor,monthStart().toISOString(),new Date(Date.now()+1000).toISOString()),
   ])
   setData({appointments,customers,employees,products,lots,revenue:report.netCollectedVnd})
  }catch(e){setError(e instanceof Error?e.message:'Không tải được dữ liệu tổng quan.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{void reload()},[actor.salonId,actor.actorId,actor.deviceId])
 const start=dayStart().getTime(),end=start+86400000
 const today=data.appointments.filter(a=>Date.parse(a.startAt)>=start&&Date.parse(a.startAt)<end&&a.status!=='cancelled'&&a.status!=='no_show').sort((a,b)=>a.startAt.localeCompare(b.startAt))
 const activeEmployees=data.employees.filter(e=>e.status==='active').length
 const stock=data.products.map(p=>({product:p,quantity:data.lots.filter(l=>l.productId===p.id&&l.status==='active'&&(!l.expiresAt||Date.parse(l.expiresAt)>Date.now())).reduce((n,l)=>n+l.quantityRemaining,0)}))
 const lowStock=stock.filter(x=>x.quantity<=x.product.minimumStock)
 const now=new Date()
 return <section className="work-page premium-dashboard salon-dashboard">
  <section className="salon-welcome">
   <div><span className="eyebrow">TÓC QUYỀN · SALON & HAIR STUDIO</span><h2>Không gian điều hành</h2><p>{now.toLocaleDateString('vi-VN',{weekday:'long',day:'2-digit',month:'long',year:'numeric'})} · Chào mừng bạn trở lại.</p></div>
   <button className="subtle-button" onClick={()=>void reload()} disabled={busy}><RefreshCw size={15}/> Làm mới</button>
  </section>
  {error&&<p className="form-error" role="alert">{error}</p>}
  <section className="salon-shortcuts" aria-label="Truy cập nhanh">
   {shortcuts.map(({to,label,detail,Icon,tone})=><Link key={to} to={to as never} className={`salon-shortcut ${tone}`}><Icon/><span><b>{label}</b><small>{detail}</small></span><ArrowRight/></Link>)}
  </section>
  <section className="salon-finance-panel">
   <div className="salon-section-heading"><div><span className="eyebrow">TỔNG QUAN HOẠT ĐỘNG</span><h3>Tình hình salon</h3></div><Link className="salon-more-link" to={'/reports' as never}>Mở báo cáo <ArrowRight size={15}/></Link></div>
   <p className="salon-period-caption">Số liệu lấy trực tiếp từ dữ liệu salon trên thiết bị này.</p>
   <div className="salon-kpi-grid">
    <article className="salon-kpi primary"><span><Wallet size={17}/> DOANH THU THÁNG NÀY</span><strong>{busy?'Đang tải…':formatVnd(data.revenue)}</strong><small>Tiền đã thu sau hoàn tiền và khoản chi</small></article>
    <article className="salon-kpi"><span><CalendarDays size={17}/> LỊCH HẸN HÔM NAY</span><strong>{busy?'—':today.length}</strong><small>Lịch không bị hủy hoặc bỏ hẹn</small></article>
    <article className="salon-kpi"><span><Users size={17}/> NHÂN VIÊN HOẠT ĐỘNG</span><strong>{busy?'—':activeEmployees}</strong><small>{data.employees.length} hồ sơ nhân viên</small></article>
    <article className="salon-kpi"><span><Package size={17}/> SẢN PHẨM & VẬT TƯ</span><strong>{busy?'—':data.products.length}</strong><small>{lowStock.length} mặt hàng cần kiểm tra tồn</small></article>
   </div>
  </section>
  <section className="salon-lower-grid">
   <section className="salon-chart-card salon-appointments">
    <div className="salon-chart-title"><div><b>Lịch hẹn hôm nay</b><small>Danh sách theo giờ bắt đầu</small></div><Link to={'/appointments' as never}>Xem lịch <ArrowRight size={14}/></Link></div>
    {today.length?today.slice(0,6).map(a=><article className="salon-appointment-row" key={a.id}><span className="salon-time"><Clock3 size={14}/>{new Date(a.startAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})}</span><span className="salon-appointment-name"><b>{a.customerNameSnapshot}</b><small>{a.customerPhoneSnapshot||'Chưa có số điện thoại'}</small></span><span className="salon-appointment-status">{a.status==='confirmed'?'Đã xác nhận':a.status==='completed'?'Hoàn thành':'Đang chờ'}</span></article>):<p className="salon-empty">{busy?'Đang tải lịch hẹn…':'Hôm nay chưa có lịch hẹn.'}</p>}
   </section>
   <section className="salon-chart-card salon-stock-panel">
    <div className="salon-chart-title"><div><b>Cảnh báo tồn kho</b><small>Kiểm tra theo mức tồn tối thiểu</small></div><Link to={'/inventory' as never}>Quản lý kho <ArrowRight size={14}/></Link></div>
    {lowStock.length?lowStock.slice(0,5).map(({product,quantity})=><article className="salon-stock-row" key={product.id}><Package size={17}/><span><b>{product.name}</b><small>Còn {quantity} {product.unit} · Mức tối thiểu {product.minimumStock}</small></span><strong>{quantity<=0?'Hết hàng':'Sắp hết'}</strong></article>):<p className="salon-empty">{busy?'Đang kiểm tra tồn kho…':'Không có mặt hàng nào dưới mức tồn tối thiểu.'}</p>}
   </section>
  </section>
  <footer className="salon-dashboard-footer"><Sparkles size={17}/><span><b>ENA – Trợ lý điều hành</b><small>Hỗ trợ bạn theo dõi và vận hành salon mỗi ngày.</small></span><Link to={'/assistant' as never}>Trò chuyện <ArrowRight size={14}/></Link></footer>
 </section>
}
