import { DEFAULT_DECK, DEFAULT_DEFINITIONS } from '@meo-no/engine';
import { Card, CardBack } from '../game/Card';

/** Bộ sưu tập: xem từng lá bài cỡ lớn kèm mô tả và số lượng trong bộ bài mặc định. */
export function Gallery({ onBack }: { onBack: () => void }) {
  // Lá mèo thường chỉ dùng khi chủ phòng bật combo → mặc định không hiện trong bộ sưu tập
  const isCat = (id: string) => DEFAULT_DEFINITIONS.find((d) => d.id === id)?.category === 'cat';
  const count = (id: string) => (isCat(id) ? 0 : (DEFAULT_DECK.cards.find((c) => c.cardId === id)?.count ?? 0));
  return (
    <div className="screen gallery">
      <div className="gallery-head">
        <button className="btn" onClick={onBack}>
          ← Quay lại
        </button>
        <h2>Bộ bài ({DEFAULT_DECK.cards.reduce((a, c) => a + count(c.cardId), 0)} lá)</h2>
      </div>
      <div className="gallery-grid">
        <figure className="gallery-item">
          <CardBack size="lg" />
          <figcaption>
            <b>Mặt sau</b>
          </figcaption>
        </figure>
        {DEFAULT_DEFINITIONS.filter((d) => count(d.id) > 0).map((d) => (
          <figure key={d.id} className="gallery-item">
            <Card def={d} size="lg" />
            <figcaption>
              <b>
                {d.displayName} <span className="chip">×{count(d.id)}</span>
              </b>
              <span>{d.description}</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
