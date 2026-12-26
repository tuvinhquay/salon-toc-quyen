# Salon TÓC QUYỀN

Owner-first salon management PWA. Giai đoạn hiện tại triển khai giao diện và nghiệp vụ dành cho Owner.

## Stack
React 19, TypeScript strict, Vite, Tailwind CSS, TanStack, Dexie/IndexedDB, Firebase Authentication, Firestore membership metadata, Cloudflare Worker (Gemini), PWA.

## Local development
```bash
npm ci
cp .env.example .env.local
npm run dev
```

## Kiến trúc hiện tại
- Chủ tiệm đăng nhập bằng Google cá nhân; lần đầu có thể tạo salon riêng.
- Firestore Rules yêu cầu salon và membership được tạo trong cùng một batch, gắn với UID Google đang đăng nhập. Client không thể tự đổi role hoặc ghi đè membership.
- Dữ liệu kinh doanh và trí nhớ trợ lý lưu local-first trong IndexedDB theo salonId + Owner UID; chưa đồng bộ đa thiết bị.
- ENA xử lý nghiệp vụ và dữ liệu salon trên thiết bị. Gemini được gọi qua Cloudflare Worker; Worker xác minh Firebase ID token và membership Owner qua quyền đọc chính membership của người dùng. Gemini API key chỉ nằm trong Worker Secret, không nhúng vào frontend/APK. Worker không lưu dữ liệu salon.
- Ứng dụng không sử dụng Cloud Functions.

## Kiểm tra
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Xem [ROADMAP](docs/ROADMAP.md), [hướng dẫn triển khai](docs/DEPLOYMENT.md), [triển khai ENA Cloudflare Worker](docs/ena-cloudflare-worker.md) và [lịch sử phiên](docs/sessions/LICH_SU_PHIEN_LAM_VIEC.md).
