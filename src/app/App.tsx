import { useEffect, useState } from 'react'
import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { ArrowLeft, LogOut, Menu, Settings, Scissors, ShieldCheck, X } from 'lucide-react'
import { navigation, primaryNavigationGroups } from './navigation'
import type { NavigationItem } from './navigation'
import { useAuth } from '../auth/AuthProvider'
import { CustomersPage, ServicesPage } from './OwnerModules'
import { EmployeesPage, InventoryPage } from './EmployeeInventoryPages'
import { PosPage, ReportsPage } from './PosReportsPages'
import { BackupPage, DevicesPage } from './DeviceBackupPages'
import { AssistantPage } from './AssistantPage'
import { FloatingAssistant } from './FloatingAssistant'
import { SettingsPage } from './SettingsPage'
import { DashboardPage as MetricsDashboardPage } from './DashboardPage'
import { AppointmentsPage, WorkflowPage } from './AppointmentWorkflow'
import { GuidePage } from './GuidePage'
import { TermuxServerConnection } from './TermuxServerConnection'
function DashboardPage(){return <MetricsDashboardPage/>}
function ModulePage({item}:{item:NavigationItem}){if(item.to==='/guide')return <GuidePage/>;if(item.to==='/settings')return <SettingsPage/>;if(item.to==='/customers')return <CustomersPage/>;if(item.to==='/services')return <ServicesPage/>;if(item.to==='/appointments')return <AppointmentsPage/>;if(item.to==='/workflow')return <WorkflowPage/>;if(item.to==='/employees')return <EmployeesPage/>;if(item.to==='/inventory')return <InventoryPage/>;if(item.to==='/pos')return <PosPage/>;if(item.to==='/reports')return <ReportsPage/>;if(item.to==='/devices')return <><DevicesPage/><TermuxServerConnection/></>;if(item.to==='/backup')return <BackupPage/>;if(item.to==='/assistant')return <AssistantPage/>;const Icon=item.Icon;return <section className="module-page"><div className="module-symbol"><Icon size={28}/></div><small>KHU VỰC CHỦ TIỆM · CÁC CHỨC NĂNG DỰ KIẾN</small><h2>{item.label}</h2><p>{item.description}</p><span className="module-status">Chưa triển khai</span><div className="notice"><ShieldCheck/><div><b>Module chưa được kích hoạt</b><p>Chức năng này chỉ mở sau khi nghiệp vụ, phân quyền và kiểm thử tương ứng hoàn tất. Không có dữ liệu demo hoặc thao tác giả.</p></div></div></section>}
function RootLayout(){
 const pathname=useRouterState({select:s=>s.location.pathname}),current=navigation.find(x=>x.to===pathname)??navigation[0],{user,error:authError,logOut}=useAuth(),accountEmail=user?.email??'Tài khoản chủ tiệm'
 const [drawerOpen,setDrawerOpen]=useState(false)
 useEffect(()=>{setDrawerOpen(false)},[pathname])
 useEffect(()=>{
  if(!drawerOpen)return
  const onKeyDown=(event:KeyboardEvent)=>{if(event.key==='Escape')setDrawerOpen(false)}
  window.addEventListener('keydown',onKeyDown)
  return()=>window.removeEventListener('keydown',onKeyDown)
 },[drawerOpen])
 return <main className="shell">
  {drawerOpen&&<button type="button" className="nav-drawer-backdrop" aria-label="Đóng danh sách chức năng" onClick={()=>setDrawerOpen(false)}/>}
  <aside className={'sidebar'+(drawerOpen?' drawer-open':'')} aria-label="Danh sách chức năng" aria-hidden={!drawerOpen}>
   <div className="sidebar-topline">
    <Link to="/" className="brand" aria-label="TÓC QUYỀN - Tổng quan" onClick={()=>setDrawerOpen(false)}><span className="mark"><Scissors/></span><span><b>TÓC QUYỀN</b><small>SALON MANAGEMENT</small></span></Link>
    <button type="button" className="drawer-close" aria-label="Đóng danh sách chức năng" onClick={()=>setDrawerOpen(false)}><X size={20}/></button>
   </div>
   <p className="muted-label">CÁC CHỨC NĂNG</p>
   <nav className="desktop-nav" aria-label="Tất cả chức năng">{primaryNavigationGroups.map(({group,items})=><details className="nav-group" key={group} open={current.group===group}><summary>{group}<span>{items.length}</span></summary><div className="nav-group-links">{items.map(({label,to,Icon})=><Link key={to} to={to as never} className={pathname===to?'selected':''} aria-current={pathname===to?'page':undefined} onClick={()=>setDrawerOpen(false)}><Icon size={18}/><span>{label}</span>{pathname===to&&<i/>}</Link>)}</div></details>)}</nav>
   <div className="profile"><span className="avatar">{(user?.displayName??accountEmail).slice(0,1).toUpperCase()}</span><div><b>{user?.displayName??'Chủ salon'}</b><small>{accountEmail}</small></div><Link to={"/settings" as never} className="logout-button" aria-label="Cài đặt tài khoản" title="Cài đặt tài khoản" onClick={()=>setDrawerOpen(false)}><Settings size={17}/></Link></div>
  </aside>
  <section className="main">
   <header><div className="header-title-group"><button type="button" className="nav-toggle" aria-label="Mở danh sách chức năng" aria-expanded={drawerOpen} onClick={()=>setDrawerOpen(true)}><Menu size={20}/></button><div><h1>{current.label}</h1><small className="header-subtitle">TÓC QUYỀN · QUẢN LÝ TIỆM</small></div></div><div className="header-actions">{pathname!=='/'&&<Link to="/" className="page-back-link"><ArrowLeft size={17}/> Về màn hình chính</Link>}<span className="offline">Dữ liệu lưu trên thiết bị</span><Link to={"/settings" as never} className="account-settings-link">Google: {accountEmail}</Link><button type="button" className="header-logout-button" onClick={()=>void logOut()}><LogOut size={16}/> Đăng xuất</button></div></header>
   <div className="content">{authError&&<p className="form-error" role="alert">{authError}</p>}<Outlet/></div>
  </section>
  <FloatingAssistant/>
 </main>
}
export {DashboardPage,ModulePage,RootLayout}
