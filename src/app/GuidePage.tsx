import { useMemo, useState } from 'react'
import { BookOpen, Search, MessageCircleQuestion, ChevronDown, Lightbulb } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { guideTopics, normalizeGuideText } from './guide-content'

export function GuidePage() {
  const [search, setSearch] = useState('')
  const query = normalizeGuideText(search)
  const topics = useMemo(() => guideTopics.filter(topic => !query || normalizeGuideText([topic.title, topic.summary, ...topic.keywords, ...topic.steps, ...(topic.tips ?? [])].join(' ')).includes(query)), [query])
  return <section className="work-page owner-guide">
    <div className="work-intro"><div><small>TRỢ GIÚP · TÓC QUYỀN</small><h2>Hướng dẫn & giới thiệu</h2><p>Hướng dẫn bằng lời dễ hiểu, có ví dụ thực tế và cách xử lý khi bạn chưa biết phải làm gì.</p></div></div>
    <div className="guide-hero">
      <div className="guide-hero-icon"><BookOpen size={26}/></div>
      <div><h3>Quản lý salon từng bước, không cần rành công nghệ</h3><p>Bạn chỉ cần chọn đúng mục, điền thông tin và kiểm tra trước khi lưu. Ví dụ: muốn đặt lịch thì vào “Khách & dịch vụ” → “Lịch hẹn”. Nếu chưa hiểu, cứ hỏi ENA như đang hỏi một người đồng nghiệp.</p></div>
    </div>
    <div className="guide-quick-start">
      <h3>Bắt đầu nhanh – cứ làm từng việc một</h3>
      <ol>
        <li>Mở app và đăng nhập bằng đúng tài khoản Google của salon.</li>
        <li>Muốn ghi lịch cho khách: mở “Lịch hẹn”, chọn khách, chọn giờ và dịch vụ rồi bấm lưu.</li>
        <li>Muốn tính tiền: mở “Thu ngân”, thêm dịch vụ hoặc món khách mua, kiểm tra tổng tiền rồi tạo hóa đơn.</li>
        <li>Muốn biết tiệm thu và chi bao nhiêu: mở “Thu chi & báo cáo”, chọn hôm nay hoặc tháng này.</li>
        <li>Trước khi đổi điện thoại hoặc xóa app: vào “Sao lưu & khôi phục” để tạo bản sao dữ liệu.</li>
      </ol>
    </div>
    <div className="guide-quick-start developer-profile"><h3>Người phát triển ứng dụng</h3><p><strong>Q-89</strong> là người tạo và phát triển ứng dụng TÓC QUYỀN. Ứng dụng được xây dựng để giúp salon quản lý lịch hẹn, khách hàng, dịch vụ, nhân viên, kho sản phẩm và vật tư, thu ngân, thu chi, báo cáo; đồng thời có ENA để hướng dẫn và hỗ trợ người dùng.</p><p>Thông tin ngày sinh và giờ sinh của Q-89 chưa được cung cấp trong hồ sơ giới thiệu, vì vậy ENA sẽ không tự đoán. Bạn có thể hỏi ENA: “Ai phát triển app TÓC QUYỀN?”, “App này dùng để làm gì?” hoặc “ENA hỗ trợ được những việc nào?”.</p></div>\n    <div className="guide-quick-start"><h3>Ví dụ câu hỏi bạn có thể nói với ENA</h3><ul><li>“Mình muốn tạo lịch cho khách lúc 3 giờ chiều, chỉ mình nhé.”</li><li>“Khách mua dầu xả mang về thì nhập ở đâu?”</li><li>“Mình không lưu được hóa đơn, giúp mình kiểm tra từng bước.”</li><li>“Mình sợ mất dữ liệu khi đổi điện thoại, cần làm gì trước?”</li></ul></div>\n    <label className="guide-search"><Search size={18}/><input aria-label="Tìm trong hướng dẫn" value={search} onChange={event => setSearch(event.target.value)} placeholder="Tìm hướng dẫn: tạo lịch, lập hóa đơn, sao lưu…"/></label>
    <div className="guide-topic-heading"><div><h3>Hướng dẫn sử dụng các mục</h3><p>{topics.length} nội dung · Mở từng mục để xem cách làm</p></div></div>
    <div className="guide-topic-list">
      {topics.map(topic => <details className="guide-topic" key={topic.id}>
        <summary><span><strong>{topic.title}</strong><small>{topic.summary}</small></span><ChevronDown size={18}/></summary>
        <div className="guide-topic-content"><h4>Cách sử dụng</h4><ol>{topic.steps.map((step,index)=><li key={index}>{step}</li>)}</ol>{topic.tips?.length? <div className="guide-tips"><Lightbulb size={16}/><div><strong>Lưu ý</strong><ul>{topic.tips.map((tip,index)=><li key={index}>{tip}</li>)}</ul></div></div>:null}</div>
      </details>)}
      {topics.length===0&&<p className="empty-state">Chưa tìm thấy hướng dẫn phù hợp. Thử tìm bằng từ ngắn hơn, ví dụ “lịch hẹn” hoặc “kho”.</p>}
    </div>
    <div className="guide-bot-card"><div className="guide-hero-icon"><MessageCircleQuestion size={23}/></div><div><h3>Hỏi ENA – Trợ lý điều hành</h3><p>Bot đã được tích hợp nội dung hướng dẫn này. Bạn có thể nói: “Mình chưa hiểu màn hình này”, “Chỉ mình từng bước”, “Mình gặp lỗi này thì làm sao?” hoặc “Mình lo dữ liệu bị mất”. ENA sẽ ưu tiên giải thích dễ hiểu, hỏi lại khi thiếu thông tin và không tự ý xóa/sửa dữ liệu.</p><Link to={"/assistant" as never} className="guide-assistant-link">Mở Trợ lý AI để hỏi <span>→</span></Link></div></div>
    <p className="guide-limit-note">Lưu ý: dữ liệu salon được thiết kế lưu chính trong IndexedDB trên từng thiết bị. Firebase đảm nhiệm đăng nhập, kiểm tra quyền và điều phối đồng bộ, không phải kho dữ liệu salon chính. Giao thức mã hóa và quản lý thiết bị đã có nhưng kênh truyền đồng bộ thực tế chưa hoàn thiện; hãy sao lưu và xác nhận đồng bộ trước khi xóa dữ liệu hoặc ngừng sử dụng thiết bị cũ.</p>
  </section>
}
