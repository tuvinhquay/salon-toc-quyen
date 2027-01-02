import { ChartNoAxesCombined, Package, Scissors, Users, Sparkles, ReceiptText, Settings, CalendarDays, BookOpen, ShieldCheck, type LucideIcon } from 'lucide-react'

export type NavigationGroup = 'Tổng quan' | 'Quản lý salon' | 'Doanh thu' | 'Trợ lý' | 'Hệ thống'
export type NavigationItem = { label:string; to:string; Icon:LucideIcon; description:string; group:NavigationGroup }

/** Keep every legacy route registered; the compact primary menu is exported separately. */
export const navigation:NavigationItem[]=[
 {group:'Tổng quan',label:'Tổng quan',to:'/',Icon:ChartNoAxesCombined,description:'Doanh thu, hoạt động và tình hình salon.'},
 {group:'Hệ thống',label:'Hướng dẫn sử dụng',to:'/guide',Icon:BookOpen,description:'Hướng dẫn thao tác trong ứng dụng.'},
 {group:'Hệ thống',label:'Lịch hẹn',to:'/appointments',Icon:CalendarDays,description:'Lịch hẹn và khách đặt lịch.'},
 {group:'Hệ thống',label:'Khách hàng',to:'/customers',Icon:Users,description:'Hồ sơ khách hàng và lịch sử dịch vụ.'},
 {group:'Quản lý salon',label:'Phân công công đoạn',to:'/workflow',Icon:Scissors,description:'Giao từng công đoạn cho nhân viên và theo dõi tiến độ.'},
 {group:'Quản lý salon',label:'Nhân viên',to:'/employees',Icon:Users,description:'Danh sách nhân viên đang làm việc.'},
 {group:'Quản lý salon',label:'Danh mục dịch vụ',to:'/services',Icon:Scissors,description:'Cắt, gội, uốn, nhuộm, phục hồi và các dịch vụ salon.'},
 {group:'Quản lý salon',label:'Sản phẩm & vật tư',to:'/inventory',Icon:Package,description:'Thêm, sửa, ẩn sản phẩm và theo dõi tồn kho.'},
 {group:'Doanh thu',label:'Đơn dịch vụ & thu ngân',to:'/pos',Icon:ReceiptText,description:'Lập đơn và ghi nhận thanh toán.'},
 {group:'Doanh thu',label:'Thống kê doanh thu',to:'/reports',Icon:ChartNoAxesCombined,description:'Báo cáo ngày, tháng, quý, năm và biểu đồ.'},
 {group:'Hệ thống',label:'Thiết bị',to:'/devices',Icon:ShieldCheck,description:'Thiết bị được duyệt và trạng thái kết nối.'},
 {group:'Hệ thống',label:'Sao lưu & khôi phục',to:'/backup',Icon:ShieldCheck,description:'Sao lưu mã hóa và khôi phục dữ liệu.'},
 {group:'Trợ lý',label:'ENA – Trợ lý tiệm',to:'/assistant',Icon:Sparkles,description:'Trợ lý điều hành, tra cứu và hỗ trợ công việc.'},
 {group:'Hệ thống',label:'Cài đặt',to:'/settings',Icon:Settings,description:'Thông tin salon và tùy chọn vận hành.'},
]
export const navigationGroupOrder:NavigationGroup[]=['Tổng quan','Quản lý salon','Doanh thu','Trợ lý','Hệ thống']
export const navigationGroups=navigationGroupOrder.map(group=>({group,items:navigation.filter(item=>item.group===group)}))
/** Primary owner navigation: keep the daily workflow focused; legacy routes remain registered for existing data and internal links. */
export const primaryNavigationGroups=[
 {group:'Tổng quan',items:navigation.filter(item=>item.to==='/')},
 {group:'Công việc tiệm',items:[
  {...navigation.find(item=>item.to==='/pos')!,label:'Ghi nhận khách & thu tiền'},
  {...navigation.find(item=>item.to==='/services')!,label:'Dịch vụ & bảng giá'},
  {...navigation.find(item=>item.to==='/inventory')!,label:'Sản phẩm & vật tư'},
  {...navigation.find(item=>item.to==='/employees')!,label:'Nhân viên & lương'},
 ]},
 {group:'Thu / Chi',items:[navigation.find(item=>item.to==='/reports')!,navigation.find(item=>item.to==='/pos')!].filter((item,index)=>index===0)},
 {group:'Trợ lý',items:navigation.filter(item=>item.to==='/assistant')},
 {group:'Khác',items:navigation.filter(item=>['/appointments','/customers','/workflow','/guide','/settings','/devices','/backup'].includes(item.to))},
]
