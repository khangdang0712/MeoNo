/** Hình cửa mở + mũi tên đi ra (nét theo màu chữ). */
function ExitIcon() {
  return (
    <svg viewBox="0 0 24 24" width="1.15em" height="1.15em" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20H13" />
      <path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5" />
    </svg>
  );
}

/**
 * Nút rời dùng chung (phòng chờ + bàn chơi): viên thuốc tối mờ, hình cửa + chữ ngắn — khác hẳn các nút vuông màu
 * để không bấm nhầm. Vị trí do className bên ngoài quyết định.
 */
export function ExitButton({ label, title, onClick, className = '' }: { label: string; title: string; onClick: () => void; className?: string }) {
  return (
    <button className={`exit-btn ${className}`} onClick={onClick} aria-label={title} title={title}>
      <ExitIcon />
      <span>{label}</span>
    </button>
  );
}
