/** Nhãn nút có 2 bản: đầy đủ (máy tính) và ngắn (điện thoại chật) — CSS chọn bản nào hiện. */
export function Lbl({ long, short }: { long: string; short: string }) {
  return (
    <>
      <span className="lbl-long">{long}</span>
      <span className="lbl-short">{short}</span>
    </>
  );
}
