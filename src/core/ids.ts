/** ID ngắn, đủ duy nhất cho 1 người dùng; dùng làm khóa để gộp dữ liệu giữa 2 máy sau này. */
export function newId(): string {
  const t = Date.now().toString(36);
  let r = '';
  for (let i = 0; i < 10; i++) r += Math.floor(Math.random() * 36).toString(36);
  return `${t}${r}`;
}
