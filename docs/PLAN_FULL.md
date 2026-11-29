# Lofi Focus — Plan triển khai (Svelte 5 PWA)

Nov 29, 2026 · @dung

## Quyết định đã chốt

Bản đầu là web app local-first viết bằng Svelte 5, responsive trên mobile, cài được như PWA. Dữ liệu nằm trên máy và đồng bộ giữa PC với điện thoại qua một endpoint nhỏ (không tài khoản, không backend riêng) ở Phase 4. Source lofi cũ là tham chiếu về giao diện và ý tưởng; source Cà Chua là tham chiếu cho pomodoro, todo và thống kê. Toàn bộ code được viết lại.

| Hạng mục            | Quyết định                                                                                                                                                                    | Lý do                                                                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework           | Svelte 5 (runes) + Vite + TypeScript, SPA thuần, không dùng SvelteKit                                                                                                         | Biên dịch thành cập nhật DOM trực tiếp, không virtual DOM, runtime nhỏ, có sẵn transition và spring. App không cần SSR hay routing phức tạp                                                           |
| Chống lag animation | Chọn framework nhẹ chỉ là một phần; phần quyết định là kỷ luật animation (xem mục tiếp theo)                                                                                  | Lag thường đến từ paint, layout và giải mã video, không đến từ framework                                                                                                                              |
| Phạm vi bản đầu     | Scene, nhạc, mixer + pomodoro + todo (theo Cà Chua) + thống kê từ dữ liệu phiên + đồng bộ PC/điện thoại. Bỏ hẳn login, pricing, premium, contact, terms, tutorial dạng video  | Không có backend nên các phần này chỉ là giao diện giả                                                                                                                                                |
| Dữ liệu             | Local-first: IndexedDB cho todo và phiên, localStorage cho cài đặt. Không tài khoản. Đồng bộ PC và điện thoại ở Phase 4 bằng mã đồng bộ, qua một endpoint nhỏ trên Cloudflare | Chạy offline, đơn giản, riêng tư                                                                                                                                                                      |
| Asset               | Giữ asset gốc của lofi.co để dùng cá nhân. Mọi asset khai báo qua manifest, có cờ bật/tắt theo pack                                                                           | Phase sau thêm pack mới và tắt pack cũ chỉ cần đổi manifest, không sửa code                                                                                                                           |
| Scene               | 1 scene hiện có, gồm 4 video: ngày, đêm, mưa ngày, mưa đêm                                                                                                                    | Café và Desk là cải tiến thêm sau khi app hoàn thiện, không nằm trong các phase                                                                                                                       |
| Ngôn ngữ            | Tiếng Việt (mặc định) và tiếng Anh, đổi ngay trong UI                                                                                                                         | Theo yêu cầu                                                                                                                                                                                          |
| Tên app             | Tạm gọi là "Lofi Focus", thay logo GIF của lofi.co bằng wordmark chữ                                                                                                          | Tên chính thức quyết định sau                                                                                                                                                                         |
| Thiết bị mục tiêu   | Samsung S24 Ultra (điện thoại), HUAWEI MatePad 11.5 (tablet), máy tính                                                                                                        | Đây là các máy bạn dùng thật; mỗi nhóm có layout riêng (xem mục Thiết bị mục tiêu và responsive)                                                                                                      |
| Hosting             | Cloudflare Pages (gói miễn phí) cho web; Pages Function và D1 cho đồng bộ, cùng một domain \*.pages.dev. Mọi dịch vụ ngoài app đều chọn gói miễn phí                          | Chỉ dùng cá nhân nên chọn miễn phí; khi mở rộng sẽ chuyển sang nguồn tốt hơn. Giới hạn cần nhớ: 25 MiB mỗi file, 20.000 file mỗi site, 500 lượt build mỗi tháng; file lớn nhất của app hiện là 6,1 MB |

## Nguyên tắc sản phẩm và ngân sách animation

App phải "bấm là chill ngay" và giữ được 60 fps trên điện thoại tầm trung; mọi quyết định UI đều phải qua hai tiêu chí này.

**Nguyên tắc sản phẩm**

- Một chạm để bắt đầu: một màn hình duy nhất, nhạc phát ngay sau lần chạm đầu tiên.
- UI lùi lại khi đang tập trung: sau 5 giây không tương tác, header và dock mờ dần, chỉ còn scene và đồng hồ nhỏ.
- Nhớ trạng thái: mix âm thanh, scene, ngôn ngữ và phiên đang chạy sống sót qua reload.
- Hoạt động offline sau lần mở đầu tiên.

**Quy tắc animation (bắt buộc cho mọi component)**

- Chỉ animate `transform` và `opacity`. Không animate width, height, top, left, blur hay box-shadow.
- Không dùng `backdrop-filter` trên vùng đang chuyển động hoặc phủ lên video; panel dùng nền bán trong suốt đặc.
- Tối đa 2 video đang giải mã cùng lúc (cảnh hiện tại và cảnh đang crossfade); video ẩn thì `pause()`.
- Hiệu ứng hạt (nếu có) dùng một canvas, giới hạn DPR 1,5, dừng khi tab ẩn.
- Tôn trọng `prefers-reduced-motion` và có công tắc "Tiết kiệm pin" đổi video thành ảnh poster tĩnh.
- `will-change` chỉ đặt tạm thời trong lúc animation chạy.

**Mục tiêu đo được (kiểm ở Phase 4)**

- 60 fps khi mở/đóng panel trên điện thoại tầm trung, đo bằng Chrome DevTools Performance.
- JS ban đầu dưới 80 KB gzip (không tính asset media).
- LCP dưới 2,5 giây nhờ ảnh poster hiện trước khi video tải xong.
- Điểm Lighthouse PWA hợp lệ (cài được, chạy offline).

## Bố cục màn hình

Một màn hình full-bleed với scene làm nền; mọi tính năng là panel nổi mở từ dock, và trên điện thoại (và tablet dọc) các panel đổi thành bottom sheet. Không còn hack `transform: scale()` như source cũ; layout mobile được thiết kế riêng.

| Vùng             | Desktop                                                                                   | Mobile                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Nền              | Video full-bleed, `object-fit: cover`                                                     | Giống desktop, chỉnh `object-position` để giữ nhân vật trong khung dọc     |
| Header trái trên | Wordmark "Lofi Focus"                                                                     | Wordmark nhỏ                                                               |
| Góc phải trên    | Công tắc ngày/đêm, VI/EN, toàn màn hình, nút cài app                                      | Gộp vào menu "..."; nút toàn màn hình ẩn trên iOS Safari                   |
| Dock             | Cột icon dọc bên phải: Mixer, Focus, Lịch sử, Cài đặt (thêm Scene khi có hơn 1 scene)     | Thanh icon ngang dưới cùng, vùng chạm tối thiểu 44 px, tôn trọng safe-area |
| Player           | Thanh giữa-dưới: prev, play/pause, next, tên bài, mood hiện tại                           | Thanh mini ngay trên dock, chạm để mở rộng                                 |
| Chip đồng hồ     | Giữa-trên, chỉ hiện khi có phiên focus: thời gian còn lại, trạng thái                     | Như desktop, nhỏ hơn                                                       |
| Panel            | Cửa sổ nổi rộng 360 px cạnh dock, mở bằng scale + fade từ icon, mỗi lần một panel         | Bottom sheet kéo được, 3 mức: thu nhỏ, nửa màn hình, đầy                   |
| Chế độ immersive | Sau 5 giây không tương tác, header + dock + player mờ dần; di chuột hoặc chạm để hiện lại | Giống desktop, chạm vào nền để hiện lại                                    |

Mọi chiều cao dùng `dvh` thay `vh`, và mọi nút đều là `<button>` có nhãn truy cập (aria-label), điều hướng được bằng bàn phím.

## Thiết bị mục tiêu và responsive

App phải dùng tốt trên ba thiết bị bạn đang có, không chỉ "co giãn được". Mỗi nhóm có layout riêng; mọi phase đều nghiệm thu trên cả ba.

| Thiết bị                       | Màn hình                                                                                                                                                                       | Layout                                                                                                              | Lưu ý                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Samsung S24 Ultra (điện thoại) | Viewport CSS khoảng 412 px rộng, DPR 3,5 ([nguồn](https://screensizechecker.com/devices/android-viewport-sizes))                                                               | Dọc: bottom sheet 3 mức, dock ngang dưới, player mini                                                               | Tôn trọng safe-area và viền cong; trình duyệt Chrome hoặc Samsung Internet           |
| HUAWEI MatePad 11.5 (tablet)   | 11,5 inch, 2200 × 1440, 3:2, 120 Hz ([Huawei](https://consumer.huawei.com/ae-en/tablets/matepad-11-5/specs/)); viewport CSS chưa biết chính xác, sẽ đo trên máy thật ở Phase 1 | Ngang: panel nổi cạnh dock như desktop, chia cột cho Todo/Thống kê. Dọc: bottom sheet rộng tối đa 560 px, canh giữa | Máy chạy HarmonyOS 3.1 hoặc 4.2 tùy đời, thường không có Chrome; xem rủi ro bên dưới |
| Máy tính                       | Từ 1200 px trở lên                                                                                                                                                             | Layout desktop đã mô tả ở mục Bố cục màn hình                                                                       | Chuột và bàn phím; phím tắt cho phát/dừng, bắt đầu/dừng focus                        |

**Quy tắc responsive**

- Chọn layout theo chiều rộng viewport: dưới 600 px là điện thoại, 600–1199 px là tablet, từ 1200 px là desktop. Trong tablet và desktop, hướng ngang/dọc quyết định panel nổi hay bottom sheet.
- Cảm ứng tách khỏi kích thước: `@media (pointer: coarse)` làm vùng chạm tối thiểu 48 px và không phụ thuộc hover, kể cả khi MatePad ở chế độ ngang có chiều rộng rơi vào mức desktop.
- Chữ và khoảng cách dùng `clamp()` theo token; không có chỗ nào cố định theo pixel của một máy.
- Video: bản 720p cho điện thoại, bản 1080p cho tablet và desktop (màn MatePad 2200 × 1440 thừa sức). Màn 120 Hz không cần xử lý riêng vì mọi animation chỉ dùng transform và opacity.
- Trang "Kiểm tra thiết bị" (trong Cài đặt) hiển thị viewport, DPR, hướng màn hình và khả năng của trình duyệt: cài PWA, Wake Lock, Notification, Media Session, phát video 1080p. Dùng để đo MatePad và S24 Ultra thật ngay ở Phase 1.
- **Rủi ro riêng của MatePad.** Thiết bị Huawei không có dịch vụ Google nên [thường không có Chrome, chỉ có trình duyệt của hãng](https://support.mozilla.org/eu/questions/1332275); Huawei Browser [cài PWA theo kiểu QuickApp](https://firt.dev/notes/pwa). Còn HarmonyOS NEXT thì [không cài được PWA](https://intercom.help/progressier/en/articles/10036387-is-pwa-installation-available-on-devices-that-run-harmonyos). Vì vậy mọi tính năng phải có đường lùi: không cài được thì vẫn dùng như trang web, không có Wake Lock thì nhắc giữ màn hình sáng, không có Notification thì dùng chuông trong trang.

## Luồng feature chi tiết

App có 11 luồng, từ F0 đến F10; phần âm thanh/scene (F0–F3) là lõi kế thừa từ source cũ, phần Focus/Todo/Thống kê (F4–F6) thiết kế lại theo app Cà Chua của bạn, và F10 đồng bộ là phần mới.

### F0. Mở app lần đầu và "chạm để bắt đầu"

1. Tải app shell và ảnh poster của scene; video bắt đầu phát ngay ở chế độ muted (trình duyệt cho phép).
2. Lớp phủ "Chạm để bắt đầu" hiện lên, vì trình duyệt chặn âm thanh cho đến khi người dùng chạm. Chạm để mở khóa AudioContext, phát nhạc theo mood đã lưu (mặc định Sleepy), rồi lớp phủ mờ đi.
3. Từ lần sau, lớp phủ vẫn hiện (vẫn cần một chạm) và khôi phục toàn bộ mix đã lưu.
4. Lần đầu tiên có 3 gợi ý ngắn (coach mark) trỏ vào Mixer, Focus và công tắc ngày/đêm; thay cho 5 slide tutorial video của source cũ, hiện một lần và tắt được.

### F1. Scene: ngày/đêm và thời tiết

- Mỗi scene có 4 biến thể: ngày, đêm, mưa ngày, mưa đêm. Hai lớp video chồng nhau.
- Đổi biến thể = nạp video mới vào lớp đang ẩn, đợi sự kiện `canplay`, crossfade `opacity` khoảng 1,2 giây, xong thì `pause()` lớp cũ. Không còn `setTimeout` và không còn chớp đen như source cũ.
- Công tắc ngày/đêm giữ nguyên trạng thái thời tiết hiện tại, chỉ đổi ngày thành đêm và ngược lại. Có tùy chọn "Tự động theo giờ máy" trong Cài đặt (mặc định tắt).
- Mưa: âm "Mưa thành phố" từ 10% trở lên thì bật biến thể mưa, xuống dưới 5% thì tắt. Hai ngưỡng khác nhau (hysteresis) cộng với debounce 400 ms để kéo thanh trượt không làm cảnh nhấp nháy.
- Mỗi biến thể có ảnh poster; chế độ "Tiết kiệm pin" hoặc `prefers-reduced-motion` chỉ hiện poster.
- Video tạm dừng khi tab ẩn và chạy lại khi quay về.

### F2. Nhạc

- 3 mood: Sleepy (4 bài), Jazz (3 bài), Chill (3 bài). Chọn mood thì chuyển sang danh sách đó và phát.
- Hết bài tự chuyển bài kế (source cũ đặt `loop` nên không bao giờ tự chuyển), hết danh sách thì quay vòng. Có tùy chọn lặp một bài.
- Crossfade khoảng 2 giây giữa các bài và khi đổi mood, dùng gain node thay vì cắt cứng.
- Hiển thị tên bài, thanh tiến trình kéo được, thời gian, volume tổng. Ảnh bìa gấn cố định cho từng bài, dùng lại 4 icon footer cũ.
- Media Session API: tên bài và các nút play/pause/next/prev trên màn hình khóa và tai nghe.
- Lưu mood, bài hiện tại và volume. Không tự phát khi mở lại app, vì trình duyệt cấm; chờ chạm đầu tiên.

### F3. Mixer âm thanh nền

- 15 âm thanh, mỗi âm một slider 0–100, nhóm theo loại cho dễ tìm:

| Nhóm                   | Âm thanh                                             |
| ---------------------- | ---------------------------------------------------- |
| Thành phố và trong nhà | City traffic, People talking, Fan                    |
| Mưa và gió             | City rain, Forest rain, Summer storm, Blizzard, Wind |
| Nước                   | Waves, Ocean, River                                  |
| Rừng và lửa            | Forest, Birds, Fireplace, Campfire                   |

- Phát liền mạch (gapless) bằng Web Audio: `AudioBuffer` với `loop = true`, sửa lỗi khựng ở điểm nối loop của source cũ.
- Chỉ giải mã file khi kéo slider lên lần đầu. Về 0 quá 10 giây thì dừng và giải phóng source; source cũ vẫn chạy 15 stream kể cả khi volume bằng 0.
- Đổi volume bằng `setTargetAtTime` nên mượt, không bị "zipper noise" khi kéo nhanh.
- Nút "Tắt hết nền" và "Đặt lại"; mix được nhớ qua lần mở sau.
- Liên kết với scene hiện chỉ có mưa đổi hình (F1). Manifest cho phép khai báo thêm liên kết khác sau này mà không sửa code.

### F4. Focus (Pomodoro)

Lấy logic từ `timerLogic.ts` của Cà Chua (hàm thuần, đã có test). Có ba pha: focus, nghỉ ngắn, nghỉ dài; mỗi pha ở trạng thái chờ, chạy hoặc tạm dừng. Mặc định focus 25 phút, nghỉ ngắn 5 phút, nghỉ dài 15 phút sau mỗi 4 phiên focus; chỉnh được trong Cài đặt (focus 1–180, nghỉ ngắn 1–60, nghỉ dài 1–90, chu kỳ nghỉ dài 2–10 phút/phiên). Chỉ có pha focus hoàn thành mới tạo ra một "phiên" được ghi lại.

1. **Chọn việc đang làm (tùy chọn).** Bộ chọn chỉ liệt kê việc chưa xong, nhóm "Hôm nay" lên trước rồi đến "Việc khác", có ô tìm không phân biệt dấu. Có thể để trống để chạy phiên tự do, và đổi việc ngay giữa phiên: phiên được ghi vào việc đang được chọn tại lúc hoàn thành.
2. **Bắt đầu.** Chip đồng hồ hiện ở giữa-trên, giao diện chuyển sang immersive sau 5 giây. Tùy chọn "Tự phát nhạc khi bắt đầu focus" (mặc định bật nếu nhạc đang dừng).
3. **Tạm dừng, tiếp tục, bỏ qua, đặt lại.** Bỏ qua chuyển sang pha kế tiếp; đặt lại về trạng thái chờ. Cả hai đều không ghi phiên.
4. **Hết giờ pha focus.** Phát chuông, thông báo, rung (trên mobile), hiện lớp phủ chuyển pha (tùy chọn), ghi một phiên rồi sang nghỉ ngắn hoặc nghỉ dài theo chu kỳ. Hết nghỉ thì về focus; nghỉ dài xong thì chu kỳ về 0. Tùy chọn "Tự chuyển phiên" tự chạy pha kế mà không cần bấm.
5. **Ghi phiên.** Mỗi phiên là `id, taskId (có thể trống), startedAt, endedAt, durationSec`, bất biến sau khi ghi. Khác bản nháp đầu: không ghi phiên bị bỏ hoặc dừng sớm, để thống kê sạch và đồng bộ đơn giản.
6. **Đóng hoặc tải lại giữa phiên.** Trạng thái được lưu mỗi lần chuyển trạng thái và khôi phục khi mở lại. Nếu pha đã hết giờ lúc app đóng, nó được hoàn thành âm thầm (ghi phiên) và hiện "Phiên đã kết thúc X phút trước".
7. **Chế độ toàn màn hình.** Đồng hồ lật cỡ lớn phủ lên scene (như màn flip clock của Cà Chua), có nút vào/ra bằng Fullscreen API; bật keep-awake (Wake Lock) trong lúc chạy.

&#91;embedded content: state machine đồng hồ pomodoro · 4 trạng thái\]

Đồng hồ chỉ có 4 trạng thái; khi hết giờ focus nó ghi phiên rồi sang Nghỉ, và Nghỉ xong thì quay về Chờ trừ khi bật tự bắt đầu.

**Đồng hồ chính xác.** Không đếm lùi bằng `setInterval` (tab nền bị hạn chế nên sẽ chạy chậm). Phiên lưu mốc `endsAt`; mỗi lần vẽ tính `endsAt - now`, tick 250 ms khi tab hiển thị, tính lại ngay khi `visibilitychange`. Một Web Worker phụ trách hẹn giờ cho chuông khi tab nền. Wake Lock API giữ màn hình sáng khi đang focus (tùy chọn).

### F5. Todo

- **Hai loại việc.** "Hằng ngày": chọn các thứ trong tuần (T2–CN, lưu dạng bitmask); trạng thái xong lưu theo từng ngày nên tự reset ngày mai mà không phải sửa việc. "Thời vụ": có trạng thái Backlog, Cần làm, Đang làm, Đã xong.
- **Thuộc tính mỗi việc.** Tên, ghi chú, ưu tiên 3 mức, hạn (nhãn "Hôm nay / Ngày mai / Quá hạn N ngày"), ước lượng phút (tùy chọn, không ràng buộc với phiên), nhiều tag (tên không phân biệt hoa thường và dấu, 10 màu), checklist con (với việc hằng ngày, checklist cũng reset theo ngày).
- **Màn "Hôm nay" (mặc định).** Việc hằng ngày có lịch hôm nay, cộng việc thời vụ đang làm, đến hạn hôm nay, quá hạn hoặc vừa xong hôm nay; có thanh tiến độ x/y. Các bộ lọc khác: Hằng ngày, Thời vụ, Backlog; tìm không dấu; lọc theo tag; sắp xếp theo ưu tiên hoặc hạn.
- **Nhập nhanh.** Gõ tên rồi Enter là thêm việc; mỗi dòng có nút bắt đầu focus: chọn việc đó và mở Focus.
- **Tiến độ mỗi việc.** Số phiên và tổng thời gian tập trung (hôm nay và tổng), tính từ sessions theo taskId. Bỏ "ước lượng 1–8 pomodoro" của bản nháp đầu để theo Cà Chua (ước lượng bằng phút).
- **Lưu trữ và tái sử dụng.** Lưu trữ việc đã xong (thủ công, hoặc tự động sau N ngày nếu bật), có kho lưu trữ và nút "Tái sử dụng" để tạo bản sao. Xóa là xóa mềm (có toast "Hoàn tác" 5 giây), nên lịch sử phiên và thống kê vẫn hiện đúng tên việc đã xóa.
- **Bảng Kanban 4 cột** (Backlog, Cần làm, Đang làm, Đã xong) cho desktop; mobile dùng chip lọc trạng thái. Làm sau cùng trong Phase 3, được phép cắt nếu chậm. Đổi cột bằng nút/menu trước; kéo thả để sau.

### F6. Lịch sử và thống kê

- **Màn Thống kê (theo Cà Chua).** Ba ô: Hôm nay, Chuỗi ngày liên tiếp, Tổng. Bộ chuyển Tuần | Tháng kèm mũi tên kỳ trước/sau. Thẻ lớn: tổng thời gian tập trung của kỳ, phần trăm so với kỳ trước cùng độ dài, biểu đồ cột (SVG nhẹ). Mục "Theo tag" (việc có nhiều tag được tính đủ cho từng tag; có nhóm không tag và không gắn việc) và "Việc tập trung nhiều nhất" (gồm cả việc đã xóa hoặc lưu trữ).
- **Mở rộng cho web (đề xuất mới, không có ở Cà Chua).** Heatmap 12 tuần theo ngày; phân bố theo giờ trong ngày ("giờ vàng"); chuỗi dài nhất; trung bình mỗi ngày hoạt động. Tất cả tính từ bảng sessions, không cần dữ liệu mới.
- **Lịch sử.** Danh sách phiên theo ngày, mới nhất trước: giờ, thời lượng, việc. Xóa được một phiên ghi nhầm (xóa mềm).
- **Tính toán.** Hàm thuần như `stats.ts` của Cà Chua: ngày gom theo giờ địa phương trong JS, chuỗi ngày quét cửa sổ 400 ngày. Port nguyên cùng test.
- **Sao lưu.** Xuất/nhập JSON và CSV phiên. File JSON của web gộp theo id và bao gồm cả phiên, daily checks, preset và cài đặt (export của Cà Chua hiện không mang theo các phần này). Vẫn cần dù đã có đồng bộ, vì đây là bản sao ngoài dịch vụ.
- Xóa toàn bộ lịch sử cần xác nhận.

### F7. Preset và chia sẻ

- Lưu mix hiện tại (biến thể scene, mood, mức từng âm nền) thành preset có tên; chạm để áp dụng, các slider và crossfade chuyển mượt. Đây là phiên bản local của tính năng "Templates" trả phí trong lofi.co.
- Link chia sẻ: mã hóa mix vào URL hash (`#mix=...`); mở link sẽ khôi phục mix, không cần backend. Link chỉ chứa cấu hình mix, không chứa asset.
- Tùy chọn "Khi bắt đầu focus dùng preset X" và "Khi nghỉ dùng preset Y" (làm ở Phase 4).

### F8. Cài đặt

Ngôn ngữ (VI/EN), tiết kiệm pin, tự động ngày/đêm theo giờ máy, thông số pomodoro (gồm tự chuyển phiên, keep-awake, chuông, rung, lớp phủ chuyển pha, thông báo, tự lưu trữ việc xong sau N ngày), immersive tự động, đồng bộ (bật/tắt, mã đồng bộ, đồng bộ ngay, lần đồng bộ cuối), sao lưu/khôi phục, xóa dữ liệu, gói offline, phiên bản app và danh sách asset pack đang bật.

### F9. PWA và offline

- Cài đặt: nút "Cài app" khi trình duyệt phát `beforeinstallprompt` (Android, desktop); trên iOS hiển thị hướng dẫn "Thêm vào Màn hình chính".
- Offline: app shell, 4 video scene và poster được precache. Nhạc và âm nền cache khi nghe lần đầu; trong Cài đặt có nút "Tải gói offline" tải trước tất cả (có hiển thị dung lượng) và nút xóa cache.
- Cập nhật: có bản mới thì hiện toast "Có bản mới, tải lại"; không bao giờ tự reload khi đang trong phiên focus.
- Manifest: icon 192 và 512 có bản maskable, `display: standalone`, `theme_color` theo màu scene.
- Máy không cài được PWA (ví dụ MatePad nếu trình duyệt không hỗ trợ) vẫn dùng bình thường như trang web; mục "Kiểm tra thiết bị" trong Cài đặt cho biết máy đó hỗ trợ những gì.

### F10. Đồng bộ PC và điện thoại

**Có bắt buộc phải làm backend và database không?** Có, nếu muốn dữ liệu tự đồng bộ. PWA chạy riêng trên từng thiết bị, hai trình duyệt không nhìn thấy dữ liệu của nhau, nên cần một nơi trung gian giữ bản chung. Nhưng chỉ cần phần nhỏ nhất: một hàm serverless và một bảng dữ liệu, không server riêng, không tài khoản, không đăng nhập. Backend chỉ lưu và chuyển bản ghi; toàn bộ logic gộp dữ liệu nằm ở app.

| Phương án                             | Cách hoạt động                                                                               | Ưu điểm                                                                                                                                                                                                      | Nhược điểm                                                                                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Không backend: xuất/nhập file JSON | Xuất ở máy này, nhập ở máy kia (đã có ở F6)                                                  | Không tốn gì, không phụ thuộc dịch vụ                                                                                                                                                                        | Thủ công, dễ quên; chỉ dùng làm dự phòng                                                                                                                        |
| 2. Cloudflare Worker + D1 (đề xuất)   | Một Worker khoảng 100 dòng và một bảng SQL; app gửi thay đổi và hỏi "có gì mới từ lần trước" | Tự động, không đăng nhập. Gói free của D1 cho 5 triệu dòng đọc và 100.000 dòng ghi mỗi ngày, 5 GB lưu trữ ([bảng giá D1](https://developers.cloudflare.com/d1/platform/pricing/)), rất dư cho một người dùng | Phải tự viết Worker và deploy bằng wrangler; dữ liệu nằm ở Cloudflare                                                                                           |
| 3. Supabase hoặc Firebase             | Dùng dịch vụ database có sẵn                                                                 | Không phải viết server                                                                                                                                                                                       | Nhiều thứ thừa (auth, phân quyền). Supabase Free tạm dừng project sau 1 tuần ít hoạt động và giới hạn 2 project ([Supabase](https://supabase.com/docs/pricing)) |
| 4. Dexie Cloud                        | Gắn addon vào Dexie, đồng bộ tự động                                                         | Ít code nhất                                                                                                                                                                                                 | Gắn với đăng nhập OTP; gói free chỉ 3 production user ([Dexie](https://dexie.org/docs/cloud/dexie-cloud-addon)); phụ thuộc dịch vụ bên thứ ba                   |

Đề xuất phương án 2, giữ phương án 1 làm dự phòng. Vì web host trên Cloudflare Pages, endpoint đồng bộ chạy như một Pages Function cùng domain nên không cần cấu hình CORS; nếu sau này Pages Functions vướng giới hạn thì tách thành Worker riêng.

**Cách hoạt động**

- **Mã đồng bộ, không tài khoản.** Ở máy đầu tiên bấm "Bật đồng bộ": app sinh một mã ngẫu nhiên 128-bit, hiển thị dạng chữ và mã QR. Ở máy kia nhập mã hoặc quét QR. Mã chính là mật khẩu: ai có mã đọc và ghi được dữ liệu. Server chỉ lưu băm SHA-256 của mã làm khóa.
- **Dữ liệu nào đồng bộ.** Tasks, tag, liên kết task–tag, checklist, daily checks, sessions, preset và một bản ghi cho cài đặt pomodoro + ngôn ngữ. Không đồng bộ: mix đang phát, âm lượng, Tiết kiệm pin, đồng hồ đang chạy; mỗi thiết bị tự quản.
- **Giao thức.** Một endpoint `POST /sync` nhận `{ key, since, changes[] }`. Server upsert từng bản ghi nếu `updatedAt` mới hơn bản đang lưu, gán số `seq` tăng dần, rồi trả về mọi bản ghi có `seq` lớn hơn `since` cùng `cursor` mới. Client lưu `cursor` và gửi những bản ghi đánh dấu dirty.
- **Khi nào đồng bộ.** Khi mở app, khi tab trở lại hiển thị, 3 giây sau thay đổi cuối, khi có mạng lại, và nút "Đồng bộ ngay". Offline vẫn dùng bình thường, thay đổi dồn lại để gửi sau.
- **Xung đột và xóa.** Cùng một bản ghi sửa ở hai máy thì bản có `updatedAt` mới hơn thắng (hòa thì giữ bản đã có trên server), đúng cách gộp của Cà Chua. Sessions chỉ thêm nên không xung đột. Daily check dùng khóa ghép `taskId:date`. Xóa là xóa mềm (`deletedAt`) và lan sang máy kia. Lệch giờ giữa hai máy chỉ vài giây là chấp nhận được.
- **Ghép thiết bị mới.** Nhập mã thì kéo toàn bộ về và gộp với dữ liệu local theo id, không xóa gì của máy đó. Trước khi gộp có bản xem trước số bản ghi sẽ thêm vào mỗi bên.
- **Bảo mật ở mức tối thiểu theo yêu cầu.** HTTPS, không mã hóa đầu cuối, chỉ giới hạn kích thước request. Mất mã thì mất liên kết nhưng dữ liệu trên từng máy còn nguyên, tạo mã mới để ghép lại.
- **Giới hạn cần biết.** Gói free giới hạn 50 truy vấn D1 mỗi lần gọi Worker ([giới hạn D1](https://developers.cloudflare.com/d1/platform/limits)), nên ghi theo lô bằng batch và cắt request lớn thành nhiều lần. D1 tính phí theo số dòng quét nên bảng có index theo (khóa, seq) để mỗi lần kéo chỉ quét phần mới.
- **Ngoài phạm vi bản đầu.** Hiển thị đồng hồ đang chạy của máy này trên máy kia; đồng bộ mix đang phát; chỉnh sửa thời gian thực nhiều người.

```sql
CREATE TABLE records (
  sync_key   TEXT    NOT NULL,  -- SHA-256 của mã đồng bộ
  kind       TEXT    NOT NULL,  -- task | tag | taskTag | checklist | dailyCheck | session | preset | settings
  id         TEXT    NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  data       TEXT    NOT NULL,  -- JSON của bản ghi
  seq        INTEGER NOT NULL,  -- do server gán, tăng dần theo từng khóa
  PRIMARY KEY (sync_key, kind, id)
);
CREATE INDEX idx_records_seq ON records (sync_key, seq);
```

## Cải tiến sau khi app hoàn thiện: Café và Desk

**Quyết định:** Café và Desk không nằm trong 5 phase. Hết Phase 5, app đã hoàn thiện và dùng trọn vẹn với bộ Chill Vibes từ source hiện có; thêm Café, Desk hay scene khác chỉ là cải tiến cho đa dạng, làm khi nào bạn muốn. Riêng phần "Thiết kế để thêm scene mới không sửa code" vẫn làm ở Phase 1 vì nó nằm trong manifest; phần còn lại dưới đây để dành cho lúc đó.

Source cũ chỉ có video của 1 scene (Chill Vibes); Café, Forest House, Desk, Van và Ocean chỉ có ảnh thumbnail 374×223 để xem trước, và là nội dung trả phí của lofi.co nên không có video để lấy. Vì vậy app cần thiết kế sẵn để nhận scene mới ngay từ Phase 1, còn nguồn art thì cần bạn chọn hướng.

### Thiết kế để thêm scene mới không sửa code

- Mỗi scene khai báo trong manifest: `id`, `kind` (`video` hoặc `svg`), `pack`, tên i18n, thumbnail, `variants` (ngày, đêm, mưa ngày, mưa đêm, **tùy chọn**), `suggestedMix`, và màu nhấn cho theme.
- Biến thể thiếu thì có đường lùi: không có bản đêm thì phủ lớp tối màu xanh bằng `opacity` (không dùng CSS filter nặng); không có bản mưa thì dùng lớp mưa canvas dùng chung, nhẹ; thiếu cả hai thì ẩn công tắc ngày/đêm. Nhờ đó scene mua rẻ chỉ có 1 video loop vẫn dùng được. Lớp mưa canvas được chuyển từ backlog vào Phase 2.
- Scene picker: lưới thumbnail mở bằng animation, chọn thì crossfade. Scene chưa có asset hiện thumbnail mờ kèm nhãn "Sắp có" (dùng chính 5 thumbnail trong source) và không chọn được.
- Gợi ý mix theo scene, chỉ là nút "Áp dụng gợi ý", không tự đổi mix: Café gợi ý mood Jazz cùng People talking và City rain nhỏ; Desk gợi ý mood Chill cùng City traffic và Fan. Đây là giá trị mặc định đề xuất, chỉnh được trong manifest.

### Nguồn art cho Café và Desk

Các nguồn dưới đây lấy từ kết quả tìm kiếm ngày 29/11/2026, tôi chưa mở từng trang để đọc đầy đủ license; cần đọc license trước khi mua.

| Hướng                                                        | Mô tả                                                                                                                                                                                                | Chi phí                         | Lưu ý                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Mua video loop có bản quyền thương mại                    | Có nhiều loop nền lofi 1080p MP4 trên [Etsy](https://www.etsy.com/listing/4569951884) và loại quán café, phòng học trên [Adobe Stock](https://stock.adobe.com/contributor/212084908/lia)             | Khoảng 4 USD mỗi file trên Etsy | Nhiều license cấm phân phối lại file gốc ([ví dụ](https://www.getly.store/product/amber-hearth-animated-cozy-autumn-caf-loops-4k-phone-obs)); phát video cho người xem trong web app có thể bị xem là phân phối, nên nhắn người bán xác nhận được nhúng vào app |
| 2. Thuê họa sĩ làm loop riêng                                | Các gig trên [Fiverr](https://fiverr.com/karma_his/create-lofi-loop-animation-lofi-hiphop-animated-gif-chill-2d-loop-illustration) cam kết quyền thương mại đầy đủ, có cả cảnh desk và thành phố đêm | Tuỳ người, cần hỏi giá          | Ghi rõ trong đơn: dùng trong web app, cần biến thể ngày, đêm, mưa, quyền nhúng và phân phối                                                                                                                                                                     |
| 3. Tôi dựng scene gốc bằng SVG + CSS animation (`kind: svg`) | Café và Desk vẽ bằng code: mưa trên cửa sổ, hơi nước cốc cà phê, đèn nhấp nháy, rèm động; chỉ animate transform và opacity                                                                           | Miễn phí                        | Bản quyền sạch hoàn toàn, rất nhẹ (vài chục KB) và mượt; đổi lại là phong cách vector phẳng, kém chi tiết hơn tranh vẽ tay của lofi.co                                                                                                                          |
| 4. Asset CC0                                                 | [OpenGameArt](https://opengameart.org/content/animated-lofi-pixel-art-background-320x180) có nền pixel-art lofi giấy phép CC0, độ phân giải 320×180                                                  | Miễn phí                        | Phong cách pixel, không phải anime; phù hợp thêm 1 set khác biệt, không thay được Café và Desk                                                                                                                                                                  |

Khi bắt đầu làm sẽ chọn lại hướng. Hướng 3 vẫn là đề xuất mặc định vì miễn phí và nhẹ, sau đó có thể nâng chất lượng bằng hướng 1 hoặc 2. Hướng 3 sẽ không đạt độ đẹp như scene gốc; đây là bản dùng được, không phải bản thay thế họa sĩ.

### Backlog cải tiến khác

Không có thứ tự và không thuộc phase nào; chọn làm khi app đã dùng ổn định.

- Các scene mới (Café, Desk, scene khác) và tìm nguồn art, nhạc, âm thanh tốt hơn khi mở rộng cho nhiều người dùng.
- Thay asset lofi.co bằng pack có license: thêm pack vào manifest, tắt pack `lofi-co-legacy`, thêm trang Credits.
- Notes (notepad như lofi.co) và hotspot tương tác trong scene.
- Hiển thị đồng hồ đang chạy của máy này trên máy kia.
- Mã hóa đầu cuối cho đồng bộ, và tài khoản nếu chia sẻ cho người khác.

## Kiến trúc kỹ thuật

Kiến trúc chia theo tính năng, mỗi tính năng tự chứa logic thuần (không dính DOM, test được) tách khỏi phần giao diện Svelte, và mọi asset đi qua manifest.

| Lớp       | Lựa chọn                                                                                        | Ghi chú                                                               |
| --------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Build     | Vite, TypeScript strict, pnpm, Node LTS                                                         |                                                                       |
| UI        | Svelte 5 (runes)                                                                                | State dùng runes trong module `.svelte.ts`, không thêm thư viện state |
| Style     | CSS scoped trong component + CSS variables làm design token                                     | Không Tailwind, không `!important`                                    |
| Icon      | `unplugin-icons` (Iconify, inline SVG lúc build)                                                | Thay Font Awesome tải cả thư viện từ CDN                              |
| Font      | Tự host (Fontsource), subset latin + vietnamese                                                 | Offline được, hỗ trợ dấu tiếng Việt đầy đủ                            |
| Animation | Svelte `transition` / `motion` + CSS + Web Animations API                                       | Không GSAP; xem quy tắc animation ở trên                              |
| Audio     | Web Audio API, lớp mỏng tự viết                                                                 | Không cần Howler                                                      |
| Lưu trữ   | Dexie (IndexedDB) + localStorage có phiên bản schema                                            | Xem mục Mô hình dữ liệu                                               |
| i18n      | Module tự viết, từ điển TypeScript `vi.ts` + `en.ts`, `Intl` cho ngày, số, số nhiều             | Kiểu TypeScript ép hai ngôn ngữ cùng bộ key                           |
| PWA       | `vite-plugin-pwa` (Workbox), `RangeRequestsPlugin` cho media                                    | Safari cần range request để phát video/audio từ service worker        |
| Kiểm thử  | Vitest (timer, store, migration, i18n), Playwright smoke test, `svelte-check`, ESLint, Prettier |                                                                       |
| Đồng bộ   | Cloudflare Worker + D1, mã đồng bộ, last-write-wins theo từng bản ghi                           | Xem F10; chỉ bật ở Phase 4, app chạy đầy đủ khi không có nó           |

**Cấu trúc thư mục**

```text
lofi-focus/
  public/                 icon PWA, assets/ (video, poster, audio)
  src/
    main.ts, App.svelte
    content/              manifest asset: scenes.ts, tracks.ts, ambiences.ts, packs.ts
    core/                 logic thuần port từ Cà Chua + test: timer, stats, task, tag, checklist,
                          due, archive, board, focus-pick, transfer, dates, text, ids
    lib/
      audio/              engine.ts, music-player.svelte.ts, ambience-mixer.svelte.ts, media-session.ts
      scene/              SceneStage.svelte, scene-controller.svelte.ts
      focus/              timer.worker.ts, focus.svelte.ts, FocusPanel.svelte, FlipClock.svelte
      todo/               todo.svelte.ts, TodayView, TaskForm, Archive, Board
      history/            sessions.ts, StatsView.svelte, HistoryList.svelte
      presets/            presets.svelte.ts, share-link.ts
      sync/               sync-client.svelte.ts, change-tracker.ts, merge.ts, sync-code.ts
      data/               db.ts, settings.svelte.ts, migrations.ts, export-import.ts
      i18n/               index.svelte.ts, vi.ts, en.ts
      pwa/                register.ts, install.svelte.ts, wake-lock.ts, notify.ts
      ui/                 Dock, Panel, BottomSheet, Slider, IconButton, Toast
    styles/               tokens.css, base.css
  worker/                 sync-worker.ts, schema.sql, wrangler.toml (Cloudflare Worker + D1)
  scripts/                optimize-assets (ffmpeg), gen-icons
  tests/
  docs/                   ARCHITECTURE.md, PLAN.md, AGENT_BRIEF.md
```

**Quyết định thiết kế chính**

- **Audio engine.** Một `AudioContext` dùng chung. Nhạc phát qua thẻ `<audio>` nối bằng `MediaElementAudioSourceNode` (stream, không giải mã cả file 6 MB vào RAM), hai thẻ luân phiên để crossfade bằng gain. Âm nền đi theo đường `AudioBufferSourceNode` loop → gain riêng → bus nền → master.
- **Scene controller.** Máy trạng thái `{ngày | đêm} × {khô | mưa}`, hai lớp video A/B, crossfade `opacity`. Thêm scene mới chỉ là thêm mục vào manifest.
- **Timer.** `timer-machine.ts` là hàm thuần `(state, event, now) -> state`, test bằng Vitest không cần trình duyệt. `focus.svelte.ts` là lớp nối với tick, lưu trữ và thông báo.
- **Manifest và pack.** Mỗi track, âm nền, scene khai báo `id`, file, `pack`, khóa i18n. `packs.ts` chứa cờ `enabled` cho từng pack, ví dụ pack `lofi-co-legacy`; tắt pack là UI tự ẩn mọi mục thuộc pack đó.
- **Asset pipeline.** `scripts/optimize-assets` dùng ffmpeg: đổi tên thư mục `assests` và file có dấu cách, tạo poster WebP, video 1080p cho desktop và 720p cho mobile, nhạc nén về khoảng 160 kbps, âm nền đổi sang mono và xử lý điểm nối để loop liền mạch. File gốc (\~57 MB) giữ ngoài git hoặc dùng Git LFS; chốt ở Phase 1.
- **Logic lấy từ Cà Chua.** `src/core/` port nguyên 13 module thuần (khoảng 1.400 dòng) cùng test. Trong `lib/` của Cà Chua chỉ `notifications.ts` và `sound.ts` dính nền tảng (Expo, module native) nên phải viết lại bằng Notification API và Web Audio. Chuỗi tiếng Việt cứng ("Hôm nay", tên thứ) đưa qua i18n.
- **Đồng bộ là lớp phủ lên.** Mọi ghi dữ liệu đi qua một điểm để cập nhật `updatedAt` và đánh dấu dirty; app không bao giờ chờ mạng để hoạt động, nên bản không đồng bộ vẫn là bản đầy đủ.

## Mô hình dữ liệu

Dữ liệu nhỏ, cần đọc đồng bộ lúc khởi động (cài đặt, mix, đồng hồ đang chạy) nằm trong localStorage; dữ liệu tăng dần và cần truy vấn (task, tag, checklist, phiên, preset) nằm trong IndexedDB qua Dexie. Mô hình task, tag, checklist, phiên lấy từ Cà Chua (đã dùng id chuỗi, updatedAt và xóa mềm nên sẵn sàng để đồng bộ). Mọi thời điểm lưu dưới dạng epoch mili-giây UTC, riêng khóa ngày (YYYY-MM-DD) theo giờ địa phương.

| Dữ liệu        | Nơi lưu                                            | Trường chính                                                                                                                                                                                                               | Đồng bộ                                     |
| -------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| settings       | localStorage, khóa lofi:settings, có schemaVersion | language (vi/en), batterySaver, autoDayNight, autoImmersive, pomodoro { focusMin, shortMin, longMin, longEvery, autoStart, keepAwake, chime, vibration, overlay, notify, autoArchiveDays }, sync { enabled, code, cursor } | Chỉ nhóm pomodoro và ngôn ngữ (một bản ghi) |
| mix            | localStorage, khóa lofi:mix                        | sceneId, timeOfDay, mood, trackId, musicVolume, ambience (map id → mức 0–100)                                                                                                                                              | Không                                       |
| activeTimer    | localStorage, khóa lofi:active                     | phase (focus/short/long), status (idle/running/paused), durationMs, remainingMs, endAt, startedAt, cycle, taskId                                                                                                           | Không (bản đầu)                             |
| tasks          | IndexedDB                                          | id, title, note, kind (daily/seasonal), weekdays (bitmask), status (backlog/todo/doing/done), priority 0–2, dueDate, estimateMin, completedAt, archivedAt, createdAt, updatedAt, deletedAt                                 | Có                                          |
| tags, taskTags | IndexedDB                                          | tag: id, name, color; taskTag: taskId, tagId; đều có updatedAt, deletedAt                                                                                                                                                  | Có (taskTag khóa taskId:tagId)              |
| checklist      | IndexedDB                                          | id, taskId, title, doneOn (khóa ngày), position, updatedAt, deletedAt                                                                                                                                                      | Có                                          |
| dailyChecks    | IndexedDB                                          | taskId, date, done, updatedAt                                                                                                                                                                                              | Có (khóa taskId:date)                       |
| sessions       | IndexedDB, index theo endedAt và taskId            | id, taskId (có thể null), startedAt, endedAt, durationSec, updatedAt, deletedAt                                                                                                                                            | Có                                          |
| presets        | IndexedDB                                          | id, name, mix (bản sao của mix), createdAt, updatedAt, deletedAt                                                                                                                                                           | Có                                          |

- **Id.** Chuỗi do `newId()` của Cà Chua sinh (thời gian base36 + ngẫu nhiên), dùng làm khóa gộp giữa các máy; không dùng số tự tăng.
- **Xóa mềm.** Bản ghi đồng bộ có `updatedAt` (đổi mỗi lần sửa) và `deletedAt`. Dọn bản ghi xóa mềm cũ hơn 90 ngày, trừ việc còn phiên tham chiếu.
- **Một nguồn sự thật.** Tiến độ mỗi việc (số phiên, tổng phút) và mọi thống kê tính từ sessions theo taskId, không lưu riêng.
- **Di cư schema.** Mỗi khóa localStorage có schemaVersion, migrations.ts nâng từng bước và chỉ thêm không sửa (như Cà Chua); IndexedDB dùng version() của Dexie. Mọi migration có test với dữ liệu mẫu cũ.
- **Sao lưu.** File JSON có `format: "lofi-focus"`, version, exportedAt và toàn bộ dữ liệu đồng bộ; nhập lại thì gộp theo id và chạy migration nếu file cũ. Có thêm bộ nhập file xuất từ Cà Chua (`cachua-todo` v1) để chuyển danh sách todo cũ sang.
- Xin `navigator.storage.persist()` để trình duyệt ít khi tự xóa dữ liệu khi thiếu dung lượng.

## Các phase triển khai

Chia thành 5 phase. Phase 1 do tôi dựng nền trực tiếp; Phase 2–4 bạn giao cho coding agent, dùng prompt tôi viết sẵn (bằng tiếng Anh). Hết Phase 4 mọi tính năng đã hoàn thiện và đóng gói thành bản build dùng được. Phase 5 là deployment lên server để truy cập từ máy tính, điện thoại và tablet. Café, Desk và các cải tiến khác không thuộc phase nào (xem mục Cải tiến sau khi app hoàn thiện). Mỗi phase kết thúc bằng tiêu chí nghiệm thu đo được, kiểm trên cả S24 Ultra, MatePad 11.5 và máy tính.

### Phase 1. Nền móng (tôi thực hiện)

Mục tiêu: repo chạy được, có khung app, asset đã vào manifest, và bộ tài liệu để agent nắm trạng thái source.

1. Khởi tạo Vite + Svelte 5 + TypeScript strict, ESLint, Prettier, Vitest, Playwright, `svelte-check`; script pnpm `dev`, `build`, `preview`, `check`, `test`.
2. Design token (màu, spacing, radius, z-index, thời lượng và easing animation) và font tự host.
3. Chạy `optimize-assets`: đưa asset gốc vào `public/assets` với tên chuẩn, tạo poster và video 720p; viết manifest cho 1 scene (4 biến thể), 10 track, 15 âm nền; manifest scene hỗ trợ sẵn loại video/svg, biến thể tùy chọn và scene "Sắp có" lấy từ 5 thumbnail cũ.
4. Khung app: app shell, `SceneStage` hai lớp video crossfade ngày/đêm, lớp phủ "Chạm để bắt đầu", Dock, Panel và BottomSheet rỗng nhưng đã có animation mở/đóng, công tắc VI/EN.
5. i18n: module, `vi.ts`, `en.ts` cho khung hiện có, test đảm bảo hai ngôn ngữ cùng bộ key.
6. PWA tối thiểu: manifest, icon, service worker precache app shell, cài được.
7. Tài liệu trong repo (tiếng Anh, cho agent): `AGENTS.md` (quy tắc làm việc), `docs/ARCHITECTURE.md`, `docs/PLAN.md`, `docs/AGENT_BRIEF.md`.
8. Port logic thuần của Cà Chua sang `src/core/` cùng test (chạy trên Vitest); đưa chuỗi tiếng Việt cứng trong `dates.ts` và `focusLogic.ts` sang i18n.
9. Layout responsive cho ba nhóm thiết bị ngay từ khung app (điện thoại, tablet, desktop theo mục Thiết bị mục tiêu) và trang "Kiểm tra thiết bị"; bạn mở thử trên MatePad và S24 Ultra rồi gửi lại kết quả.

Nghiệm thu:

- `pnpm build`, `pnpm check`, `pnpm test` đều pass.
- Mở được trên Chrome desktop và mobile (DevTools); video ngày/đêm crossfade mượt, đổi ngôn ngữ tức thì.
- Cài được như PWA; Lighthouse PWA hợp lệ.
- Khung app hiển thị đúng ở ba kích thước chuẩn trong DevTools, và đã mở thử trên MatePad và S24 Ultra thật; kết quả trang Kiểm tra thiết bị được ghi lại cho các phase sau.

### Phase 2. Âm thanh và scene hoàn chỉnh (agent)

Mục tiêu: F0–F3 chạy đầy đủ, tốt hơn source cũ ở âm thanh và chuyển cảnh.

1. Audio engine dùng chung và mở khóa bằng lớp phủ "Chạm để bắt đầu".
2. Music player: mood, hàng chờ, tự chuyển bài, crossfade, tua, volume, Media Session.
3. Ambience mixer: 15 âm, loop gapless, giải mã lười, giải phóng khi im lặng, nút tắt hết/đặt lại.
4. Giao diện Mixer và Player (panel nổi trên desktop và tablet ngang, bottom sheet trên điện thoại và tablet dọc).
5. Liên kết mưa và scene (hysteresis), lớp mưa canvas dùng chung cho scene thiếu bản mưa, scene picker và nút "Áp dụng gợi ý mix", Tiết kiệm pin, tạm dừng video khi tab ẩn.
6. Lưu và khôi phục `mix`; coach mark lần đầu.

Nghiệm thu:

- Loop âm nền không nghe thấy khựng trên Chrome, Firefox, Safari.
- Đổi mood và bài không bị cắt đột ngột; kéo thanh mưa không làm cảnh chớp đen.
- Tải lại trang khôi phục đúng mix; điều khiển Media Session hoạt động trên Android.
- Unit test cho hàng chờ bài, logic mixer và hysteresis mưa.
- Mixer và Player dùng đúng layout từng nhóm thiết bị; thao tác bằng cảm ứng trên MatePad và S24 Ultra không bị chạm nhầm.

### Phase 3. Pomodoro, Todo và Thống kê (agent)

Mục tiêu: F4, F5, F6 chạy đầy đủ, lưu bền, dựa trên logic Cà Chua đã port ở Phase 1. Giao theo hai đợt để nghiệm thu từng đợt: 3A là Pomodoro và Todo, 3B là Thống kê và dữ liệu.

1. **3A. Timer.** `focus.svelte.ts` nối `core/timer` với lưu trữ, khôi phục khi mở lại, Web Worker, visibilitychange; ghi phiên vào IndexedDB khi hoàn thành pha focus. Focus panel, chip đồng hồ, immersive, màn toàn màn hình flip clock, bộ chọn việc.
2. **3A. Báo hiệu.** Chuông (Web Audio), Notification, rung, Wake Lock; tự phát nhạc khi bắt đầu; tự chuyển phiên.
3. **3A. Todo.** Nhập nhanh, việc hằng ngày và thời vụ, ưu tiên, hạn, tag, checklist, màn Hôm nay, tìm không dấu, lưu trữ và tái sử dụng, xóa mềm có hoàn tác; bảng Kanban làm cuối đợt (cắt được nếu chậm).
4. **3A. Dữ liệu.** Schema Dexie v1 (tasks, tags, taskTags, checklist, dailyChecks, sessions) cùng migrations; panel Cài đặt phần pomodoro.
5. **3B. Thống kê.** Ba ô, chuyển Tuần | Tháng có mũi tên kỳ trước/sau, so với kỳ trước, biểu đồ cột SVG, Theo tag, Việc tập trung nhiều nhất; phần mở rộng (heatmap 12 tuần, phân bố theo giờ, chuỗi dài nhất, trung bình mỗi ngày) trong tab "Chi tiết", cắt được nếu chậm.
6. **3B. Lịch sử và sao lưu.** Danh sách phiên theo ngày, xóa phiên ghi nhầm; xuất/nhập JSON (gộp theo id), xuất CSV, bộ nhập file `cachua-todo` v1 từ Cà Chua.

Nghiệm thu:

- Test `core/timer` phủ mọi chuyển trạng thái trong sơ đồ F4, kể cả tự chuyển phiên, nghỉ dài sau 4 phiên, và hoàn thành âm thầm khi mở lại sau khi đã quá giờ.
- Đóng và mở lại tab giữa phiên vẫn đúng giờ; lệch dưới 1 giây sau 25 phút khi tab ở nền.
- Việc hằng ngày tự reset sang ngày mới (test với giờ giả); xóa việc không làm mất phiên đã ghi; todo và cài đặt còn nguyên sau khi reload.
- Số liệu thống kê khớp với test của Cà Chua trên cùng dữ liệu mẫu; kỳ trước so sánh đúng cả khi qua tháng và qua năm; tính trên 10.000 phiên mẫu mất dưới 100 ms.
- Xuất rồi nhập lại cho kết quả giống hệt; nhập hai lần không nhân đôi dữ liệu.
- Focus, Todo và Thống kê dùng được trơn tru trên cả ba thiết bị, kể cả flip clock toàn màn hình ở MatePad.

### Phase 4. Đồng bộ, preset, hoàn thiện và đóng gói (agent)

Mục tiêu: nốt các tính năng còn lại (F7, F9, F10), tối ưu ba thiết bị, và đóng gói thành bản build sẵn sàng deploy. Hết phase này không còn tính năng nào dở dang.

1. **Đồng bộ (F10).** Thư mục `worker/`: endpoint `POST /sync` viết như Cloudflare Pages Function cùng domain, `schema.sql`, test với D1 local của wrangler. Lớp ghi nhận thay đổi (mọi nơi sửa dữ liệu cập nhật `updatedAt` và đánh dấu dirty), `sync-client` có debounce, retry, trạng thái; hàm gộp thuần `mergeRecords` kèm test.
2. **UI đồng bộ.** Trong Cài đặt: Bật đồng bộ, hiện mã và QR, nhập mã, xem trước khi ghép, Đồng bộ ngay, trạng thái lần cuối, Tắt đồng bộ.
3. **Preset và chia sẻ (F7).** Lưu và áp dụng preset, link `#mix=`, gán preset cho Focus và Nghỉ.
4. **PWA và offline (F9).** Gói offline, RangeRequestsPlugin, luồng cập nhật service worker, nút cài app và mục Kiểm tra thiết bị.
5. **Hoàn thiện ba thiết bị.** Rà responsive riêng cho S24 Ultra, MatePad 11.5 (dọc và ngang) và desktop; animation pass theo ngân sách ở trên; khả năng tiếp cận (bàn phím, aria, focus trap, độ tương phản); đường lùi cho các khả năng MatePad không có.
6. **Đóng gói.** Bản build production, tối ưu bundle và asset, Lighthouse, Playwright e2e cho các luồng chính, README và hướng dẫn sử dụng.

Nghiệm thu:

- Thêm việc và hoàn thành phiên ở máy này, mở máy kia thấy đủ sau vài giây khi có mạng; chiều ngược lại cũng đúng.
- Sửa cùng một việc ở hai máy khi offline rồi online lại: bản mới hơn thắng, không mất việc nào khác. Xóa ở một máy thì biến mất ở máy kia; phiên không bị nhân đôi sau nhiều lần đồng bộ; mất mạng giữa chừng không làm hỏng dữ liệu local.
- Lighthouse Performance từ 90 trở lên trên mô phỏng mobile, PWA hợp lệ; không có long task trên 50 ms khi mở hoặc đóng panel; JS ban đầu dưới 80 KB gzip.
- Chạy được offline sau khi tải gói; kiểm tay trên S24 Ultra Chrome, MatePad (trình duyệt bạn dùng) và desktop theo checklist; 60 fps khi mở/đóng panel trên S24 Ultra.
- `pnpm build`, `pnpm check`, `pnpm test` và Playwright đều pass.

### Phase 5. Deployment (tôi hướng dẫn, bạn thao tác, agent hỗ trợ)

Mục tiêu: app chạy trên internet qua HTTPS, mở được từ trình duyệt máy tính, điện thoại và tablet, toàn bộ dùng gói miễn phí.

1. Bạn tạo tài khoản Cloudflare (miễn phí) và đưa repo lên GitHub; tạo project Cloudflare Pages nối với repo, lệnh build `pnpm build`, tự deploy mỗi lần push nhánh chính. Địa chỉ mặc định dạng `*.pages.dev`.
2. Tạo database D1, chạy `schema.sql`, gắn binding cho Pages Function; kiểm tra endpoint `/sync` chạy trên domain thật.
3. Cấu hình `_headers`: cache dài cho file có hash, không cache service worker và `index.html`. Kiểm tra giới hạn của Pages: file lớn nhất phải dưới 25 MiB và tổng dưới 20.000 file (app hiện có file lớn nhất 6,1 MB).
4. Smoke test trên ba thiết bị thật: mở URL, cài PWA nơi trình duyệt cho phép, chạy offline, ghép máy bằng mã đồng bộ, chạy một phiên focus trọn vẹn.
5. Tài liệu `docs/DEPLOY.md`: các bước deploy, cách cập nhật, cách tạo lại mã đồng bộ.
6. Bạn dùng thật khoảng một tuần trên cả ba thiết bị, ghi lại lỗi; agent sửa trước khi coi là xong.

Nghiệm thu:

- URL công khai mở được và chạy đủ tính năng trên Chrome/Edge máy tính, S24 Ultra và MatePad 11.5.
- Đồng bộ chạy giữa cả ba thiết bị qua internet thật.
- Một tuần dùng liên tục không mất hay nhân đôi dữ liệu; mở app 8 tiếng liên tục không crash audio và không rò rỉ bộ nhớ rõ rệt.
- Chi phí vẫn bằng 0 và mức dùng nằm trong giới hạn miễn phí.

## Rủi ro và điểm cần lưu ý

Rủi ro lớn nhất nằm ở hành vi trình duyệt trên mobile (âm thanh nền, thông báo khi app bị đóng băng), không nằm ở lựa chọn framework. Nên ưu tiên kiểm thử trên Android Chrome; iOS Safari kiểm khi có thiết bị.

| Rủi ro                                                                                                            | Tác động                                                                            | Cách xử lý                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trình duyệt chặn âm thanh tự phát                                                                                 | Không có tiếng khi mở app                                                           | Lớp phủ "Chạm để bắt đầu" (F0)                                                                                                                                                         |
| App bị hệ điều hành đóng băng khi khóa màn hình; không có server push                                             | Chuông và thông báo hết phiên có thể trễ đến lúc mở lại app                         | Dùng mốc `endsAt` nên thời gian luôn đúng khi quay lại; nhạc đang phát và Wake Lock giữ app sống; ghi rõ giới hạn trong Cài đặt                                                        |
| Âm nền qua Web Audio có thể bị ngưng khi app xuống nền (đặc biệt iOS)                                             | Mất âm nền khi chuyển app                                                           | Nhạc chính dùng thẻ `<audio>` + Media Session; kiểm thử sớm ở Phase 2 và ghi kết quả                                                                                                   |
| File mp3 có padding ở đầu/cuối                                                                                    | Loop âm nền bị khựng dù dùng Web Audio                                              | Xử lý điểm nối trong pipeline, kiểm bằng tai trên 3 trình duyệt; dự phòng crossfade đuôi vào đầu                                                                                       |
| Video 1080p trên máy yếu                                                                                          | Giật, nóng máy, hao pin                                                             | Bản 720p cho mobile, tối đa 2 video giải mã, chế độ Tiết kiệm pin                                                                                                                      |
| Safari cần range request khi phát media từ service worker                                                         | Video/audio offline không phát được trên iOS                                        | `RangeRequestsPlugin` và cache file đầy đủ (không cache phần 206); kiểm thử riêng                                                                                                      |
| Asset gốc \~57 MB                                                                                                 | Gói offline nặng, nặng repo                                                         | Nén trong pipeline, hiển thị dung lượng trước khi tải gói offline, media gốc ngoài git hoặc Git LFS                                                                                    |
| Xóa dữ liệu trình duyệt = mất todo và lịch sử                                                                     | Mất dữ liệu nếu chưa bật đồng bộ hay sao lưu                                        | `navigator.storage.persist()`, xuất JSON, nhắc sao lưu định kỳ (tùy chọn)                                                                                                              |
| Asset lofi.co sẽ phải thay về sau                                                                                 | Phải sửa rải rác nếu gài cứng đường dẫn                                             | Mọi asset đi qua manifest và pack có cờ; thay asset chỉ đổi manifest (khi thay asset)                                                                                                  |
| Đồng bộ ghi đè nhầm khi đồng hồ hai máy lệch                                                                      | Mất một thay đổi nhỏ                                                                | Ghép theo updatedAt, chấp nhận lệch vài giây; có bản xem trước khi ghép thiết bị mới; vẫn có sao lưu JSON                                                                              |
| Lộ hoặc mất mã đồng bộ                                                                                            | Người có mã đọc và ghi được dữ liệu; mất mã thì mất liên kết giữa các máy           | Chấp nhận theo yêu cầu dùng cá nhân; mã dài 128-bit không đoán được; tạo mã mới và ghép lại được, dữ liệu trên máy không mất                                                           |
| Giới hạn gói free của Cloudflare D1 thay đổi hoặc bị áp dụng chặt hơn                                             | Đồng bộ ngừng; app vẫn chạy local                                                   | Mức dùng cá nhân rất thấp so với giới hạn; có xuất/nhập JSON dự phòng; Worker nhỏ nên chuyển sang nơi khác được                                                                        |
| MatePad 11.5 chạy HarmonyOS, thường không có Chrome; có thể không cài được PWA, thiếu Wake Lock hoặc Notification | Không cài như app; màn hình có thể tắt khi đang focus; không có thông báo hết phiên | Trang Kiểm tra thiết bị ở Phase 1 để biết sớm; thử Huawei Browser và trình duyệt cài thêm; mọi tính năng có đường lùi (dùng như trang web, nhắc giữ màn hình sáng, chuông trong trang) |
| Giới hạn gói miễn phí của Cloudflare Pages (25 MiB mỗi file, 20.000 file, 500 build mỗi tháng)                    | Deploy lỗi nếu thêm file lớn hoặc build quá nhiều                                   | File lớn nhất hiện 6,1 MB nên còn dư; pipeline asset kiểm kích thước trước khi deploy; chỉ deploy từ nhánh chính                                                                       |

## Bước tiếp theo

Sau khi bạn duyệt plan, tôi dựng Phase 1 rồi viết prompt tiếng Anh cho Phase 2.

1. Bạn đọc plan lần cuối và chốt, hoặc sửa trực tiếp chỗ cần đổi.
2. Tôi dựng Phase 1 (repo, khung app responsive, manifest, port logic Cà Chua, trang Kiểm tra thiết bị, tài liệu cho agent). Bạn mở thử trên MatePad và S24 Ultra rồi gửi lại kết quả.
3. Tôi viết docs/AGENT\_BRIEF.md và prompt tiếng Anh cho Phase 2: trạng thái source sau Phase 1, plan các phase sau, quy tắc làm việc, tiêu chí nghiệm thu, và yêu cầu agent báo cáo lại cho bạn bằng tiếng Việt.

Câu hỏi mở cần bạn trả lời:

- [ ] Tên app chính thức (tạm gọi là "Lofi Focus")
- [ ] Coding agent bạn dùng (Claude Code, Codex, Cursor hay khác) để viết AGENTS.md đúng định dạng
- [ ] Repo trên GitHub (cần để Cloudflare Pages tự deploy); tài khoản Cloudflare miễn phí cho Phase 5
- [ ] MatePad của bạn chạy HarmonyOS 3.1 hay 4.2 (Cài đặt > Giới thiệu về máy bảng) và bạn đang dùng trình duyệt nào trên đó
