import { CalendarDays, ClipboardList, ShieldCheck, Sparkles, Users } from 'lucide-react'

const capabilities = [
  { icon: CalendarDays, title: 'Lịch làm việc', description: 'Ca làm, lịch hẹn và công việc được phân công.' },
  { icon: Users, title: 'Khách hàng', description: 'Thông tin cần thiết để phục vụ khách trong phạm vi được cấp quyền.' },
  { icon: ClipboardList, title: 'Quy trình dịch vụ', description: 'Theo dõi từng bước thực hiện và trạng thái công việc.' },
  { icon: Sparkles, title: 'Thống kê cá nhân', description: 'Kết quả công việc của chính nhân viên, không phải báo cáo toàn salon.' },
]

export function EmployeeApp() {
  return (
    <main className="employee-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="TÓC QUYỀN Nhân viên">
          <span className="brand-mark">TQ</span>
          <span className="brand-copy"><strong>TÓC QUYỀN</strong><small>EMPLOYEE WORKSPACE</small></span>
        </a>
        <span className="secure-label"><ShieldCheck size={15} /> Không gian nhân viên</span>
      </header>

      <section className="welcome">
        <div className="eyebrow">SALON WORKSPACE · EMPLOYEE EDITION</div>
        <h1>Làm việc chủ động.<br /><span>Phục vụ tận tâm.</span></h1>
        <p className="intro">
          Không gian dành riêng cho đội ngũ salon. Tài khoản và quyền truy cập nhân viên
          sẽ được xác minh trước khi mở dữ liệu của salon.
        </p>
        <div className="setup-notice" role="status">
          <span className="notice-dot" />
          <div><strong>Nền tảng nhân viên độc lập đã được khởi tạo</strong><p>Đăng nhập Google, gửi yêu cầu tham gia và quy trình Owner phê duyệt sẽ được triển khai ở giai đoạn tiếp theo.</p></div>
        </div>
      </section>

      <section className="feature-section" aria-labelledby="feature-heading">
        <div className="section-heading"><div><span className="eyebrow">CÔNG CỤ LÀM VIỆC</span><h2>Mọi việc cần thiết, trong một nơi</h2></div></div>
        <div className="feature-grid">
          {capabilities.map(({ icon: Icon, title, description }, index) => (
            <article className="feature-card" key={title}>
              <span className="feature-icon"><Icon size={21} /></span>
              <span className="feature-index">0{index + 1}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="footer">
        <span>TÓC QUYỀN · EMPLOYEE APP</span>
        <span><ShieldCheck size={14} /> Dữ liệu chỉ mở sau khi được cấp quyền</span>
      </footer>
    </main>
  )
}
