# Phase 57 — kiểm thử khi chỉ có điện thoại

## Điều kiện hiện tại
Không có PC để chạy hub chính hoặc diễn tập PC mất mạng/quay lại. Trong giai đoạn này:
- GitHub Actions kiểm tra typecheck, lint, unit tests, Termux protocol tests và production build.
- Android + Termux có thể chạy Node server và kiểm thử lưu trữ bền vững, khởi động lại tiến trình, kết nối LAN trên điện thoại.
- Android/iPhone trình duyệt/PWA kiểm tra giao diện, đăng nhập, trạng thái mạng, đồng bộ foreground và khôi phục sau khi đóng/mở app.
- iOS/Android PWA không được coi là tiến trình máy chủ luôn chạy nền. Không tuyên bố takeover tự động khi app bị hệ điều hành suspend/kill.

## Những gì kiểm thử điện thoại có thể chứng minh
1. File lease store giữ dữ liệu sau khi tạo instance mới (mô phỏng restart).
2. CAS trong cùng tiến trình không cấp hai lease cho cùng epoch.
3. Dữ liệu lỗi không bị âm thầm ghi đè/reset.
4. HTTPS/WSS, Google login và giao diện mobile hoạt động trên trình duyệt thật khi có preview.
5. Local-first data vẫn đọc được khi offline và đồng bộ lại khi kết nối trở lại.

## Những gì chưa thể chứng minh khi không có PC
- PC hub hoạt động lâu dài và tự phục hồi.
- PC/mobile cùng tham gia một hệ thống lease phân tán.
- PC mất mạng thật rồi mobile takeover, sau đó PC quay lại mà không split-brain.
- Hành vi nền dài hạn của app trên từng mẫu iPhone/Android.
- Hiệu năng/khôi phục với dữ liệu salon thực tế quy mô lớn.

## Ràng buộc an toàn của FileWriterLeaseStore
`termux-server/file-writer-lease-store.mjs` là adapter lưu trữ bền vững cho một tiến trình Node duy nhất. Nó hỗ trợ restart và serialize compare-and-swap trong tiến trình đó. Nó KHÔNG phải distributed consensus, không tự fencing được một máy chủ độc lập khác và không được dùng làm nguồn thẩm quyền duy nhất cho failover đa thiết bị.

## Nghiệm thu
Chỉ đánh dấu failover đa thiết bị đạt khi có coordinator nhất quán dùng chung, xác minh Firebase ID token + membership phía server, journal/ack bền vững và diễn tập PC/Android/iPhone trên thiết bị thật. Dữ liệu nghiệp vụ chỉ mở sau khi hoàn thành kiểm thử tenant isolation và khôi phục.
