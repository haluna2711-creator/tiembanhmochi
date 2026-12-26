/**
 * Vị trí căn ảnh poster được ghi ngay sau link ảnh, dạng "…/anh.jpg#pos=30-50"
 * (30% ngang, 50% dọc). Phần sau dấu # không gửi lên máy chủ ảnh và không cần thêm cột trong database.
 */
const POS = /#pos=(\d{1,3})-(\d{1,3})$/;

export function parsePoster(url: string) {
  const m = url.match(POS);
  const clamp = (v: string) => Math.min(100, Number(v));
  return { src: url.replace(POS, ""), x: m ? clamp(m[1]) : 50, y: m ? clamp(m[2]) : 50 };
}

export function withPosition(url: string, x: number, y: number) {
  const src = url.replace(POS, "");
  const rx = Math.round(x);
  const ry = Math.round(y);
  return rx === 50 && ry === 50 ? src : `${src}#pos=${rx}-${ry}`;
}

/**
 * Ảnh ngang đặt vào khung dọc 2:3 bị cắt hai bên, nên phải tải bản rộng hơn khung (16:9 ≈ 2,7 lần)
 * thì mới không bị bể. Hàm này nhân phần kích thước trong `sizes`, giữ nguyên điều kiện màn hình.
 */
export function widerSizes(sizes: string) {
  return sizes
    .split(",")
    .map((part) => part.replace(/(\d+)(px|vw)\s*$/, (_, n, unit) => `${Math.round(Number(n) * 2.7)}${unit}`))
    .join(",");
}
