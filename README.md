# Lofi Focus

Ứng dụng web (PWA) nhẹ, chạy local-first: cảnh lofi (video ngày/đêm/mưa), nhạc theo mood, bộ trộn 15 âm thanh nền
(kéo âm mưa thì cảnh chuyển sang mưa), sau này có pomodoro, todo và thống kê, đồng bộ giữa PC, điện thoại và tablet.

Stack: Svelte 5 + Vite + TypeScript. Mục tiêu thiết bị: PC (Chrome), Samsung S24 Ultra, HUAWEI MatePad 11.5 (tỉ lệ 3:2).

## Chạy thử

```bash
pnpm install
pnpm dev                # mở http://localhost:5173 ; trong mạng LAN dùng địa chỉ "Network" để thử trên điện thoại/tablet
pnpm build && pnpm preview   # bản production (PWA/service worker chỉ hoạt động ở bản này)
pnpm verify             # kiểm tra kiểu, lint, định dạng, unit test, build
pnpm exec playwright install chromium && pnpm test:e2e   # test giao diện 4 kích thước màn hình
```

Trên điện thoại/tablet: mở **Cài đặt → Kiểm tra thiết bị** để xem kích thước khung nhìn thật, rồi gửi kết quả lại để chỉnh bố cục.

## Tài liệu

- `AGENTS.md` — quy tắc cho coding agent (tiếng Anh)
- `docs/AGENT_BRIEF.md` — trạng thái hiện tại + việc của phase kế tiếp
- `docs/ARCHITECTURE.md` — kiến trúc và quyết định kỹ thuật
- `docs/PLAN.md` — kế hoạch 5 phase (`docs/PLAN_FULL.md` — bản đầy đủ)
- `docs/prompts/` — prompt cho từng phase (PHASE_2 đã xong, PHASE_3 kế tiếp)
- `docs/MANUAL_TESTS.md` — danh sách kiểm tra thủ công trên máy thật (âm thanh, màn hình khóa, nền…)

## Asset

Video, nhạc và âm nền lấy từ lofi.co (pack `lofi-co-legacy`), chỉ dùng cá nhân. Đã tối ưu và commit trong `public/assets`.
Muốn tạo lại từ file gốc: `pnpm assets --src <thư mục assets gốc>` (cần ffmpeg).
