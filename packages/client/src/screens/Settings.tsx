import type { ReactNode } from 'react';

/** Nhóm tuỳ chọn có tiêu đề nhỏ, các hàng nằm trong một khung bo góc. */
export function SettingGroup({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="set-group">
      <h3>
        {title}
        {action}
      </h3>
      <div className="set-list">{children}</div>
    </section>
  );
}

/** Một hàng tuỳ chọn: tên (+ ghi chú nhỏ) bên trái, nút điều khiển bên phải. */
export function SettingRow({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="set-control">{children}</div>
    </div>
  );
}

/** Nhóm nút chọn một (dạng viên thuốc) thay cho ô thả xuống khi ít lựa chọn. */
export function Pills<T extends string | number>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="pills" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={v === value} className={v === value ? 'is-on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

/** Công tắc bật/tắt. */
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`switch ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)} />;
}
