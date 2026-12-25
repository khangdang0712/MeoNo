import type { RoomInfo } from '@meo-no/protocol';
import { useState } from 'react';
import { Avatar } from '../game/art';
import { RulesModal } from '../game/Modals';
import { DEFAULT_DECK, DEFAULT_DEFINITIONS } from '@meo-no/engine';
import { BOT_LEVEL_NAME, BotLevelRow, DEFAULT_CHOICE, fromRules, RuleOptions, ruleSummary, toOverrides, type RuleChoice } from './RuleOptions';
import { Pills, SettingGroup, SettingRow, Toggle } from './Settings';
import type { RuleOverrides } from '@meo-no/engine';

export function CreateRoom({ onCreate, onBack }: { onCreate: (maxPlayers: number, isPublic: boolean, rules: RuleOverrides) => void; onBack: () => void }) {
  const [max, setMax] = useState(5);
  const [isPublic, setPublic] = useState(false);
  const [rules, setRules] = useState<RuleChoice>(DEFAULT_CHOICE);
  return (
    <div className="screen">
      <div className="panel setup-panel">
        <h2>Tạo phòng</h2>
        <SettingGroup title="Phòng">
          <SettingRow label="Số người tối đa">
            <Pills label="Số người tối đa" value={max} options={[2, 3, 4, 5].map((n) => [n, String(n)] as [number, string])} onChange={setMax} />
          </SettingRow>
          <SettingRow label="Phòng công khai" hint="Cho người lạ vào bằng Ghép trận nhanh">
            <Toggle label="Phòng công khai" checked={isPublic} onChange={setPublic} />
          </SettingRow>
          <BotLevelRow value={rules} onChange={setRules} />
        </SettingGroup>
        <RuleOptions value={rules} onChange={setRules} />
        <div className="setup-actions">
          <button className="btn btn-primary btn-big" onClick={() => onCreate(max, isPublic, toOverrides(rules))}>
            Tạo phòng
          </button>
          <button className="btn btn-ghost" onClick={onBack}>
            Quay lại
          </button>
        </div>
      </div>
    </div>
  );
}

export function JoinRoom({ initialCode, onJoin, onBack }: { initialCode: string; onJoin: (code: string) => void; onBack: () => void }) {
  const [code, setCode] = useState(initialCode);
  const valid = code.trim().length >= 4;
  return (
    <div className="screen">
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onJoin(code);
        }}
      >
        <h2>Vào phòng</h2>
        <label className="field">
          <span>Mã phòng</span>
          <input className="code-input" value={code} maxLength={8} autoFocus onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="ABCDE" />
        </label>
        <div className="row-gap">
          <button className="btn btn-primary btn-big" type="submit" disabled={!valid}>
            Vào phòng
          </button>
          <button className="btn" type="button" onClick={onBack}>
            Quay lại
          </button>
        </div>
      </form>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  WAITING: 'Chưa sẵn sàng',
  READY: 'Sẵn sàng',
  PLAYING: 'Đang chơi',
  DISCONNECTED: 'Mất kết nối',
  ELIMINATED: 'Đã nổ',
  WINNER: 'Thắng',
  LEFT: 'Đã rời',
};

export function Lobby({
  room,
  myId,
  onReady,
  onStart,
  onAddBot,
  onRemoveBot,
  onRules,
  onLeave,
}: {
  room: RoomInfo;
  myId: string;
  onReady: (r: boolean) => void;
  onStart: () => void;
  onAddBot: () => void;
  onRemoveBot: (id: string) => void;
  onRules: (rules: RuleOverrides) => void;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [rules, setRules] = useState(false);
  const me = room.players.find((p) => p.id === myId);
  const isHost = room.hostId === myId;
  const choice = fromRules(room.rules);
  const others = room.players.filter((p) => !p.isBot && p.id !== room.hostId);
  const allReady = others.every((p) => p.status === 'READY');
  const allOnline = room.players.every((p) => p.online);
  const enough = room.players.length >= room.rules.minPlayers;
  const canStart = isHost && enough && allReady && allOnline;
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const startHint = !enough ? `Cần ít nhất ${room.rules.minPlayers} người (có thể thêm máy).` : !allReady ? 'Đang chờ mọi người sẵn sàng…' : !allOnline ? 'Có người đang mất kết nối…' : '';
  return (
    <div className="screen">
      <div className="panel">
        <div>
          <span className="muted small">Mã phòng {room.isPublic ? '(công khai)' : '(riêng tư)'}</span>
          <div className="room-code">{room.code}</div>
          <div className="row-gap">
            <button
              className="btn btn-ghost"
              onClick={() => {
                void navigator.clipboard?.writeText(link).then(() => setCopied(true));
              }}
            >
              {copied ? '✓ Đã chép liên kết' : '🔗 Chép liên kết mời'}
            </button>
            <button className="btn btn-ghost" onClick={() => setRules(true)}>
              📖 Luật phòng này
            </button>
          </div>
        </div>
        <ul className="lobby-list" aria-label="Người chơi trong phòng">
          {room.players.map((p) => (
            <li key={p.id}>
              <Avatar id={p.id} />
              <span className="lobby-name">
                {p.name}
                {p.id === myId ? ' (bạn)' : ''} {p.isHost && '👑'}
              </span>
              <span className={`chip ${p.status === 'READY' ? 'chip-good' : p.status === 'DISCONNECTED' ? 'chip-bad' : 'chip-muted'}`}>{p.isHost && p.status !== 'DISCONNECTED' ? 'Chủ phòng' : STATUS_LABEL[p.status]}</span>
              {isHost && p.isBot && (
                <button className="icon-btn" onClick={() => onRemoveBot(p.id)} aria-label={`Bỏ ${p.name}`}>
                  ✕
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: room.maxPlayers - room.players.length }, (_, i) => (
            <li key={`empty${i}`} className="lobby-empty">
              Chỗ trống
            </li>
          ))}
        </ul>
        {isHost ? (
          <>
            {/* Chủ phòng đổi luật ngay ở phòng chờ — người khác phải bấm Sẵn sàng lại */}
            <div className="set-list">
              <BotLevelRow value={choice} onChange={(c) => onRules(toOverrides(c))} />
            </div>
            <RuleOptions value={choice} onChange={(c) => onRules(toOverrides(c))} />
          </>
        ) : (
          <section className="set-group">
            <h3>Luật phòng (chủ phòng chọn)</h3>
            <div className="set-list">
              <div className="set-row">
                <div className="set-label">
                  <span>{ruleSummary(choice, true)}</span>
                  <small>Máy: {BOT_LEVEL_NAME[choice.botLevel]}. Chủ phòng đổi luật thì bạn cần bấm Sẵn sàng lại.</small>
                </div>
              </div>
            </div>
          </section>
        )}
        {isHost ? (
          <>
            <div className="row-gap">
              <button className="btn" onClick={onAddBot} disabled={room.players.length >= room.maxPlayers}>
                🤖 Thêm máy
              </button>
              <button className="btn btn-primary btn-big" onClick={onStart} disabled={!canStart}>
                Bắt đầu
              </button>
            </div>
            {startHint && <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>{startHint}</p>}
          </>
        ) : (
          <button className={`btn btn-big ${me?.status === 'READY' ? '' : 'btn-primary'}`} onClick={() => onReady(me?.status !== 'READY')}>
            {me?.status === 'READY' ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
          </button>
        )}
        <button className="btn btn-ghost" onClick={onLeave}>
          Rời phòng
        </button>
      </div>
      {rules && (
        <RulesModal
          definitions={DEFAULT_DEFINITIONS}
          rules={room.rules}
          // Tắt combo thì không có lá mèo thường trong bộ bài
          deckCardIds={DEFAULT_DECK.cards
            .filter((e) => e.count > 0 && (room.rules.combos.pair || room.rules.combos.threeOfAKind || DEFAULT_DEFINITIONS.find((d) => d.id === e.cardId)?.category !== 'cat'))
            .map((e) => e.cardId)}
          onClose={() => setRules(false)}
        />
      )}
    </div>
  );
}
