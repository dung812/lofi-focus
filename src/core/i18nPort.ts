/**
 * Lõi (core) không chứa chuỗi hiển thị. Hàm nào cần câu chữ nhận một `Translate` từ giao diện
 * (lib/i18n), hoặc trả về key để giao diện tự dịch. Danh sách key lõi dùng nằm ở keys.ts và được test
 * đối chiếu với vi.ts / en.ts.
 */
export type TranslateParams = Record<string, string | number>;
export type Translate = (key: string, params?: TranslateParams) => string;
