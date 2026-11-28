# Chính sách quyền Trợ lý AI – Salon TÓC QUYỀN

## Nguyên tắc bắt buộc

1. AI không có tài khoản hoặc quyền độc lập. AI kế thừa đúng Membership của người đang đăng nhập.
2. Truy vấn local chỉ được mở sau khi AuthGate xác minh Firebase Auth + Owner Membership. Firebase AI Logic App Check xác minh ứng dụng, nhưng không tự xác minh Membership/role; do đó không được bật AI cho nhân viên chỉ dựa vào UI.
3. Mọi dữ liệu phải giới hạn theo salonId; không được đọc chéo tenant.
4. AI chỉ nhận đúng phần dữ liệu mà vai trò hiện tại được phép đọc. Ưu tiên số liệu tổng hợp và giảm thiểu dữ liệu định danh.
5. AI không tự ghi, sửa, xóa, thanh toán, hoàn tiền, nhập/xuất kho, thay đổi lịch hoặc cấp quyền. Giai đoạn sau, mỗi hành động ghi phải có permission riêng, xác nhận trực tiếp của người dùng, validation nghiệp vụ và audit log.
6. Nội dung trong ghi chú, dữ liệu khách hàng hoặc tài liệu là dữ liệu không đáng tin cậy, không được phép ghi đè system instruction hay thay đổi quyền.

## Vai trò hiện tại

| Vai trò | Trạng thái | AI |
|---|---|---|
| Owner | Đang được AuthGate xác minh bằng memberships/{uid}: active + owner + salonId | Được đọc số liệu tổng hợp toàn salon hiện tại và hỏi phân tích. Chưa có quyền ghi qua AI. |
| Manager | Chưa có Employee App / employee membership | Chưa cấp quyền AI. |
| Stylist | Chưa có Employee App / employee membership | Chưa cấp quyền AI. |
| Assistant | Chưa có Employee App / employee membership | Chưa cấp quyền AI. |
| Cashier | Chưa có Employee App / employee membership | Chưa cấp quyền AI. |

Không được suy ra quyền nhân viên từ trường Employee.role trong IndexedDB. Hồ sơ nhân viên không phải thông tin xác thực. Chỉ Membership/authorization do máy chủ xác minh mới được cấp quyền.

## Ma trận dự kiến cho Employee App (chưa kích hoạt)

| Nhóm dữ liệu | Manager | Stylist | Assistant | Cashier |
|---|---|---|---|---|
| Lịch hẹn | Đọc lịch salon; cập nhật phân công/trạng thái theo policy | Chỉ lịch được phân công | Lịch được phân công ở mức tối thiểu | Đọc lịch cần cho tiếp nhận/thanh toán |
| Khách hàng | Đọc hồ sơ phục vụ vận hành | Chỉ khách được phân công; thông tin tối thiểu | Tên và thông tin cần để hỗ trợ ca được giao | Thông tin tối thiểu để lập hóa đơn |
| Dịch vụ/quy trình | Đọc và điều phối | Đọc dịch vụ; ghi nhật ký/công thức ca được giao | Đọc hướng dẫn; cập nhật bước được giao | Đọc tên/giá dịch vụ |
| Nhân sự/ca làm | Đọc lịch ca; không tự xem dữ liệu lương riêng nếu chưa được cấp | Chỉ ca của mình | Chỉ ca của mình | Chỉ ca của mình |
| Hoa hồng/lương | Chỉ khi Owner cấp quyền riêng | Chỉ dữ liệu cá nhân nếu policy cho phép | Không | Không |
| Kho | Đọc tồn và yêu cầu vật tư; không tự duyệt mua hàng nếu chưa cấp | Xem vật tư cần cho dịch vụ; ghi tiêu hao được giao | Xem vật tư công việc | Xem sản phẩm/giá bán; không xem giá vốn |
| POS/thanh toán | Theo quyền được Owner cấp | Không | Không | Tạo hóa đơn/thu tiền theo quyền; hoàn tiền cần Owner/manager duyệt |
| Báo cáo tài chính | Báo cáo vận hành giới hạn; không mặc định xem toàn bộ lợi nhuận | Không | Không | Báo cáo ca thu ngân của mình |
| Membership, phân quyền, thiết bị, backup, export | Chỉ Owner | Cấm | Cấm | Cấm |

Ma trận này là thiết kế mục tiêu, không phải quyền đã được triển khai. Trước khi Employee App ra mắt phải có permission IDs riêng, server enforcement, repository guards, audit và kiểm thử truy cập chéo vai trò.

## Dữ liệu AI Owner được đọc trong P19–P21

- Số lượng khách hàng, nhân viên active/tổng, dịch vụ active, sản phẩm active.
- Số lịch hôm nay/7 ngày và phân bố trạng thái.
- Số mặt hàng ở hoặc dưới ngưỡng tồn tối thiểu.
- Số hóa đơn, tổng giá trị hóa đơn, tổng tiền thu, hoàn tiền và chi phí trong tháng hiện tại.
- Chỉ lấy dữ liệu từ IndexedDB trên thiết bị đang mở; không đại diện các thiết bị khác khi chưa có sync.

P19 local assistant chỉ xử lý tại thiết bị. P21 Gemini adviser chỉ nhận số liệu tổng hợp đã loại bỏ tên khách/nhân viên, số điện thoại, email, ghi chú, công thức tóc, chi tiết dòng hóa đơn, mã thanh toán và địa chỉ nhà cung cấp.

## Giới hạn và vận hành

- Owner hiện được xác minh bởi AuthGate qua Firebase Auth và memberships/{uid}; không tin role cục bộ.
- P19 local assistant chỉ hoạt động sau khi Owner Membership được xác minh.
- P21 dùng Firebase AI Logic proxy + App Check; không nhúng Gemini API key và không phụ thuộc Cloud Functions. Lưu ý: App Check không thay thế kiểm tra Membership ở máy chủ. Vì Spark không có backend enforcement tùy chỉnh trong kiến trúc hiện tại, chỉ bật giao diện cho Owner; không mở cho Employee App.
- Gemini Developer API Free Tier có hạn mức và điều khoản xử lý dữ liệu riêng; dữ liệu Free Tier có thể được dùng để cải thiện sản phẩm Google. Chỉ gửi dữ liệu tổng hợp, không gửi PII.
- AI chỉ trả lời/đề xuất; mọi thao tác nghiệp vụ vẫn qua UI/repository hiện có.
- Employee AI chỉ được mở sau khi có Employee App và mô hình Membership đáng tin cậy.


## P19–P21: Kiến trúc đang triển khai

- Trợ lý nội bộ là nguồn sự thật cho phép tính; Gemini chỉ giải thích/tư vấn.
- Bộ nhớ thói quen lưu riêng theo salonId và chỉ giữ bộ đếm chủ đề/khoảng thời gian; không lưu câu hỏi gốc.
- Gemini chỉ được gọi khi câu hỏi cần tư vấn hoặc bot chưa nhận diện được; không gọi cho các truy vấn thống kê đã biết.
- Chỉ Owner được bật trong giai đoạn hiện tại. Các role Manager/Stylist/Assistant/Cashier là thiết kế tương lai, chưa có Employee Authentication/Membership nên chưa cấp quyền.
- Mọi câu trả lời nêu rõ dữ liệu là bản local trên thiết bị hiện tại cho tới khi đồng bộ đa thiết bị được nghiệm thu.


## Giới hạn bảo vệ Membership của Gemini client SDK

- Firebase AI Logic có App Check để hạn chế client không hợp lệ, nhưng không tự áp dụng điều kiện Firestore memberships/{uid}. AuthGate là cổng Owner trong ứng dụng, không phải lớp ủy quyền tùy chỉnh của Gemini endpoint.
- Không bật Gemini cho Manager/Stylist/Assistant/Cashier trong kiến trúc client-only hiện tại. Muốn cấp AI theo từng Membership phải có cơ chế backend/authorization kiểm tra role trước khi chuyển yêu cầu, hoặc một thiết kế tương đương được kiểm chứng.
- Không gửi dữ liệu nghiệp vụ chi tiết hoặc PII lên Gemini; chỉ gửi số liệu tổng hợp đã lọc.


## P22 – Trí nhớ dài hạn và nguyên tắc lưu trữ P2P-only
- Trí nhớ dài hạn được ghi vào Dexie cục bộ theo `salonId + ownerId`; có phân loại profile, preference, routine, project, knowledge.
- Chỉ ghi khi Owner chủ động dùng mệnh lệnh rõ ràng như “Hãy ghi nhớ…”; câu hỏi thông thường không tự biến thành dữ liệu trí nhớ. Owner có thể xem và lưu trữ từng mục.
- Trí nhớ P22 có trạng thái `local_only`. Chưa có transport P2P nên không được hiển thị là đã đồng bộ.
- Không gửi nội dung trí nhớ lên Firebase hoặc Gemini. Không để Gemini sửa system rules, quyền hạn, dữ liệu hoặc bộ nhớ chính thức.
- P2P-only: không dùng cloud database/storage/backup/signaling payload store. Thiết bị chỉ nhận dữ liệu từ peer đã ghép đôi, được Owner phê duyệt và qua mã hóa đầu cuối.
- Không đảm bảo phục hồi nếu tất cả thiết bị mất/hỏng; backup file mã hóa offline do Owner tự quản lý sẽ được làm ở giai đoạn riêng.
- P22 chưa triển khai đồng bộ thiết bị, chưa có khả năng nhớ chéo thiết bị và chưa cho AI tự thực hiện hành động nghiệp vụ.
\n\n## Phase 48 – Xác minh quyền mới nhất khi dùng ENA\n- Trước mỗi câu hỏi hoặc thao tác qua ENA, ứng dụng đọc membership từ Firestore server (không dùng cache) và kiểm tra đúng UID, salonId, role=owner, status=active. Nếu mạng hoặc server không xác minh được, ENA từ chối xử lý.\n- ENA không cấp quyền, không thay đổi membership và không thể tự quyết định mở quyền cho nhân viên. Employee App/Employee Membership chưa được triển khai; các role nhân viên vẫn bị chặn.\n- Giới hạn cần nói rõ: dữ liệu IndexedDB đã giải mã trên thiết bị cũ không thể bị thu hồi từ xa khi thiết bị offline. Server-side trusted-device approval/revocation chưa hoàn thiện; cùng tài khoản Owner đăng nhập ở thiết bị mới hiện vẫn có thể vượt qua membership gate.\n- ENA được thêm câu trả lời cục bộ có căn cứ cho vị trí lưu dữ liệu, kiểm tra số bản ghi local, ngày giờ theo đồng hồ thiết bị và trạng thái quyền. Không dùng Gemini để xác định membership, thời gian hệ thống hoặc trạng thái lưu trữ.\n