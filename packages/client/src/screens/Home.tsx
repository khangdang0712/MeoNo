import { DEFAULT_DECK, DEFAULT_DEFINITIONS, DEFAULT_RULES } from '@meo-no/engine';
import { useState } from 'react';
import { Card } from '../game/Card';
import { RulesModal } from '../game/Modals';
import { InstallApp } from './InstallApp';

export type HomeAction = 'local' | 'create' | 'join' | 'quick' | 'gallery';

export function Home({ name, onName, onAction, onlineAvailable, notice }: { name: string; onName: (n: string) => void; onAction: (a: HomeAction) => void; onlineAvailable: boolean; notice?: string }) {
  const [rules, setRules] = useState(false);
  const def = (id: string) => DEFAULT_DEFINITIONS.find((d) => d.id === id)!;
  return (
    <div className="screen home">
      <div className="hero">
        <div className="hero-cards" aria-hidden="true">
          <Card def={def('defuse')} className="hero-card h1" />
          <Card def={def('exploding_kitten')} className="hero-card h2" />
          <Card def={def('nope')} className="hero-card h3" />
        </div>
        <h1 className="logo">Mèo Nổ</h1>
        <p className="tagline">Rút bài, né bom, chơi khăm bạn bè. Người cuối cùng còn sống sẽ thắng!</p>
      </div>
      <div className="panel">
        <label className="field">
          <span>Tên hiển thị</span>
          <input value={name} maxLength={20} onChange={(e) => onName(e.target.value)} placeholder="Nhập tên của bạn" />
        </label>
        {notice && <p className="notice">{notice}</p>}
        <div className="menu">
          <button className="btn btn-primary btn-big" onClick={() => onAction('quick')} disabled={!onlineAvailable || !name.trim()}>
            ⚡ Ghép trận nhanh
          </button>
          <button className="btn btn-big" onClick={() => onAction('create')} disabled={!onlineAvailable || !name.trim()}>
            ＋ Tạo phòng
          </button>
          <button className="btn btn-big" onClick={() => onAction('join')} disabled={!onlineAvailable || !name.trim()}>
            🔑 Vào phòng bằng mã
          </button>
          <button className="btn btn-big" onClick={() => onAction('local')}>
            🤖 Chơi với máy
          </button>
          <div className="row-gap">
            <button className="btn btn-ghost" onClick={() => setRules(true)}>
              📖 Luật chơi
            </button>
            <button className="btn btn-ghost" onClick={() => onAction('gallery')}>
              🃏 Xem bộ bài
            </button>
          </div>
          <InstallApp />
        </div>
        {!onlineAvailable && <p className="muted small">Không kết nối được máy chủ — bạn vẫn có thể chơi với máy.</p>}
      </div>
      {rules && <RulesModal definitions={DEFAULT_DEFINITIONS} rules={DEFAULT_RULES} deckCardIds={DEFAULT_DECK.cards.filter((e) => e.count > 0).map((e) => e.cardId)} onClose={() => setRules(false)} />}
    </div>
  );
}
