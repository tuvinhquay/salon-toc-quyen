export function getFieldHelp(label:string):{purpose:string;example:string}{
 const key=label.toLocaleLowerCase('vi')
 if(key.includes('tên')||key.includes('họ và tên'))return {purpose:'Đặt tên để bạn dễ nhận ra dịch vụ, sản phẩm hoặc người cần quản lý.',example:'Ví dụ: Cắt tóc nữ hoặc Kem dưỡng tóc.'}
 if(key.includes('giá')||key.includes('tiền')||key.includes('vnd')||key.includes('số tiền'))return {purpose:'Nhập số tiền thực tế bằng đồng Việt Nam. Có thể gõ liền số, ứng dụng sẽ tự thêm dấu chấm.',example:'Ví dụ: nhập 150000 để hiển thị 150.000 ₫.'}
 if(key.includes('điện thoại'))return {purpose:'Chỉ nhập khi bạn cần lưu số để liên hệ. Khách vãng lai không cần điền.',example:'Ví dụ: 09xxxxxxxx.'}
 if(key.includes('email'))return {purpose:'Địa chỉ thư điện tử để liên hệ khi cần; có thể bỏ trống nếu không dùng.',example:'Ví dụ: ten@gmail.com.'}
 if(key.includes('thời gian')||key.includes('phút')||key.includes('ngày')||key.includes('giờ'))return {purpose:'Cho biết thời điểm hoặc khoảng thời gian dự kiến để tiệm sắp xếp công việc.',example:'Ví dụ: dịch vụ cắt tóc nữ khoảng 45 phút.'}
 if(key.includes('nhóm')||key.includes('danh mục'))return {purpose:'Giúp gom các mục cùng loại để tìm và xem báo cáo dễ hơn.',example:'Ví dụ: nhóm Chăm sóc tóc hoặc Tiền điện.'}
 if(key.includes('đơn vị'))return {purpose:'Cho biết cách đếm hoặc đo sản phẩm trong kho.',example:'Ví dụ: chai, hộp, tuýp hoặc cái.'}
 if(key.includes('mã'))return {purpose:'Mã riêng để phân biệt hàng hóa. Không có mã vẫn có thể lưu.',example:'Ví dụ: KEM-001.'}
 if(key.includes('số lượng')||key.includes('tồn'))return {purpose:'Ghi số món hiện có hoặc số món vừa nhập để theo dõi trong kho.',example:'Ví dụ: hiện có 12 chai.'}
 if(key.includes('nhân viên')||key.includes('người thực hiện'))return {purpose:'Chọn người trực tiếp làm dịch vụ hoặc nhận khoản tiền này.',example:'Ví dụ: chọn nhân viên Lan.'}
 if(key.includes('ghi chú')||key.includes('lý do'))return {purpose:'Ghi thêm điều cần nhớ; không cần nhập nếu không có thông tin đặc biệt.',example:'Ví dụ: khách yêu cầu giữ tóc dài phía sau.'}
 return {purpose:'Thông tin này giúp tiệm ghi nhận và quản lý công việc chính xác hơn. Nếu chưa cần, hãy để trống khi mục này không bắt buộc.',example:'Ví dụ: chỉ điền thông tin bạn đang có; không cần hỏi khách những điều không cần thiết.'}
}
