import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Package,
  ReceiptText,
  Scissors,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from 'lucide-react'

export type NavigationGroup = 'Tổng quan' | 'Khách & dịch vụ' | 'Kho sản phẩm' | 'Nhân sự' | 'Thu chi' | 'Trợ lý' | 'Hệ thống'

export type NavigationItem = {
  label: string
  to: string
  Icon: LucideIcon
  description: string
  group: NavigationGroup
}

/** Keep every existing route available, but present it in a small set of clear work areas. */
export const navigation: NavigationItem[] = [
  { group: 'Tổng quan', label: 'Tổng quan', to: '/', Icon: ChartNoAxesCombined, description: 'Tình hình salon và những việc cần chú ý.' },
  { group: 'Khách & dịch vụ', label: 'Lịch hẹn', to: '/appointments', Icon: CalendarDays, description: 'Lịch hẹn, khách vãng lai, thời lượng và tiền đặt cọc.' },
  { group: 'Khách & dịch vụ', label: 'Khách hàng', to: '/customers', Icon: Users, description: 'Hồ sơ khách hàng và lịch sử dịch vụ.' },
  { group: 'Khách & dịch vụ', label: 'Quy trình làm tóc', to: '/workflow', Icon: Scissors, description: 'Các công đoạn dịch vụ, phân công và nhật ký thực hiện.' },
  { group: 'Khách & dịch vụ', label: 'Danh mục dịch vụ', to: '/services', Icon: Scissors, description: 'Dịch vụ, thời lượng, giá và định mức vật tư.' },
  { group: 'Kho sản phẩm', label: 'Sản phẩm & vật tư', to: '/inventory', Icon: Package, description: 'Sản phẩm, nhập hàng, tồn kho và vật tư tiêu hao.' },
  { group: 'Nhân sự', label: 'Nhân viên', to: '/employees', Icon: Users, description: 'Hồ sơ nhân sự, ca làm và chính sách hoa hồng.' },
  { group: 'Thu chi', label: 'Đơn dịch vụ & thu ngân', to: '/pos', Icon: ReceiptText, description: 'Lập đơn, hóa đơn, thanh toán và hoàn tiền.' },
  { group: 'Thu chi', label: 'Thu chi & báo cáo', to: '/reports', Icon: ChartNoAxesCombined, description: 'Theo dõi tiền thu, chi phí và kết quả kinh doanh.' },
  { group: 'Trợ lý', label: 'ENA – Trợ lý điều hành', to: '/assistant', Icon: Sparkles, description: 'Phân tích hoạt động salon và nhắc việc chủ động.' },
  { group: 'Hệ thống', label: 'Sao lưu & khôi phục', to: '/backup', Icon: ShieldCheck, description: 'Sao lưu mã hóa, kiểm tra toàn vẹn và khôi phục dữ liệu.' },
  { group: 'Hệ thống', label: 'Thiết bị', to: '/devices', Icon: ShieldCheck, description: 'Thiết bị được duyệt và trạng thái kết nối.' },
  { group: 'Hệ thống', label: 'Hướng dẫn sử dụng', to: '/guide', Icon: BookOpen, description: 'Hướng dẫn thao tác trong ứng dụng.' },
  { group: 'Hệ thống', label: 'Cài đặt', to: '/settings', Icon: Settings, description: 'Thông tin salon và tùy chọn vận hành.' },
]

export const navigationGroupOrder: NavigationGroup[] = [
  'Tổng quan',
  'Khách & dịch vụ',
  'Kho sản phẩm',
  'Nhân sự',
  'Thu chi',
  'Trợ lý',
  'Hệ thống',
]

export const navigationGroups = navigationGroupOrder.map(group => ({
  group,
  items: navigation.filter(item => item.group === group),
}))
