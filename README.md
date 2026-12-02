# Lofi Focus

Ứng dụng web (PWA) nhẹ, chạy local-first: cảnh lofi (video ngày/đêm/mưa, có thể tự đổi theo giờ máy), nhạc theo mood, bộ trộn
16 âm thanh nền (kéo âm mưa thì cảnh chuyển sang mưa), preset và liên kết chia sẻ mix, pomodoro, việc cần làm, thống kê,
sao lưu, gói media dùng ngoại tuyến, và đồng bộ giữa PC, điện thoại và tablet bằng mã chia sẻ (không cần tài khoản).

Stack: Svelte 5 + Vite + TypeScript. Mục tiêu thiết bị: PC (Chrome), Samsung S24 Ultra, HUAWEI MatePad 11.5 (tỉ lệ 3:2).

## Chạy thử

```bash
pnpm install
pnpm dev                # mở http://localhost:5173 ; trong mạng LAN dùng địa chỉ "Network" để thử trên điện thoại/tablet
pnpm build && pnpm preview   # bản production (PWA/service worker chỉ hoạt động ở bản này)
pnpm build:public       # bản để deploy: bỏ các pack chỉ-dùng-local (cảnh và bản ghi lofi.co) khỏi dist/
pnpm dev:public         # chạy dev đúng nội dung của bản public (âm nền do app tự tạo, không có cảnh lofi.co)
pnpm verify             # kiểm tra kiểu, lint, định dạng, unit test, build
pnpm exec playwright install chromium && pnpm test:e2e   # test giao diện 4 kích thước màn hình
```

Đồng bộ cần một server nhỏ (Cloudflare Pages Function + D1) trong `functions/` và `worker/`; chưa deploy thì app vẫn dùng bình
thường, màn Đồng bộ chỉ báo lỗi. Thử server thật ở máy mình (không cần tài khoản): xem cuối mục "Share-code sync" trong
`docs/ARCHITECTURE.md`. Các bước đưa lên Cloudflare: `docs/DEPLOY.md`; kiểm tra sau khi đưa lên: `pnpm smoke https://<địa-chỉ>`.

Trên điện thoại/tablet: mở **Cài đặt → Kiểm tra thiết bị** để xem kích thước khung nhìn thật, rồi gửi kết quả lại để chỉnh bố cục.

## Tài liệu

- `AGENTS.md` — quy tắc cho coding agent (tiếng Anh)
- `docs/AGENT_BRIEF.md` — trạng thái hiện tại + việc của phase kế tiếp
- `docs/ARCHITECTURE.md` — kiến trúc và quyết định kỹ thuật
- `docs/PLAN.md` — kế hoạch 5 phase (`docs/PLAN_FULL.md` — bản đầy đủ)
- `docs/prompts/` — prompt cho từng phase (PHASE_2 đến PHASE_4 đã xong, PHASE_5 = deploy kế tiếp)
- `docs/MANUAL_TESTS.md` — danh sách kiểm tra thủ công trên máy thật (âm thanh, màn hình khóa, nền…)

## Asset

Video, nhạc và âm nền lấy từ lofi.co (pack `lofi-co-legacy`), chỉ dùng cá nhân. Đã tối ưu và commit trong `public/assets`.
Phiên bản app và ngày dựng hiện ở cuối màn Cài đặt; nguồn asset liệt kê trong Cài đặt → Nhạc và giấy phép.
Muốn tạo lại từ file gốc: `pnpm assets --src <thư mục assets gốc>` (cần ffmpeg).

## deploy

Mỗi lần sửa code xong:
pnpm verify
pnpm build:public
npx wrangler@4 pages deploy dist --project-name deskloop --branch main --commit-dirty=true
pnpm smoke https://deskloop.pages.dev

App đã cài sẽ hiện "Có phiên bản mới", bấm vào để cập nhật.
