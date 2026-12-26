import type { RoomInfo } from '@meo-no/protocol';
import { useState, type CSSProperties } from 'react';
import { Avatar } from '../game/art';
import { ExitButton } from '../game/ExitButton';
import { Stage } from '../game/LandscapeStage';
import { InAppNotice } from './InAppNotice';
import { Modal, RulesModal } from '../game/Modals';
import { SoundMenu } from '../game/MusicToggle';
import { DEFAULT_DECK, DEFAULT_DEFINITIONS } from '@meo-no/engine';
import { fromRules, RuleOptions, ruleSummary, toOverrides } from './RuleOptions';
import { Pills, SettingRow } from './Settings';
import { SPEED_OPTIONS, type BotSpeed } from '../session/localConfig';
import type { RuleOverrides } from '@meo-no/engine';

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

/** Tên dài hơn thế thì cắt bớt cho vừa ô ghế. */
const ROOM_NAME_MAX = 14;

/**
 * Phòng chờ — nằm ngang như bàn chơi (điện thoại cầm dọc thì tự xoay, xem LandscapeStage):
 * - Trên: số người, mã phòng, ổ khoá công khai / riêng tư (chủ phòng bấm để đổi); nút luật chơi, âm thanh, rời phòng.
 * - Giữa: các ghế (avatar to, trạng thái), ghế trống mờ; chủ phòng khoá / mở ghế trống để đổi số người tối đa.
 * - Dưới: luật phòng, Thêm máy, Mời bạn bè, nút chính (Bắt đầu / Sẵn sàng).
 */
export function Lobby({
  room,
  myId,
  onReady,
  onStart,
  onAddBot,
  onRemoveBot,
  onRules,
  onLeave,
  onWatch,
  onRoom,
  local,
}: {
  room: RoomInfo;
  myId: string;
  onReady: (r: boolean) => void;
  onStart: () => void;
  onAddBot: () => void;
  onRemoveBot: (id: string) => void;
  onRules: (rules: RuleOverrides) => void;
  onLeave: () => void;
  /** Ván của phòng vẫn đang chạy (mình đã rời bàn, máy chơi thay): quay lại bàn chơi tiếp. Có giá trị = đang có ván. */
  onWatch?: () => void;
  /** Chủ phòng đổi công khai / riêng tư hoặc số ghế mở. Không truyền = không chỉnh được (chơi với máy). */
  onRoom?: (change: { isPublic?: boolean; maxPlayers?: number }) => void;
  /** Phòng chờ chơi với máy (dựng trên máy): không có mã phòng / mời bạn, thêm chọn tốc độ của máy trong luật phòng. */
  local?: { speed: BotSpeed; onSpeed: (s: BotSpeed) => void };
}) {
  const [copied, setCopied] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [editRules, setEditRules] = useState(false);
  const me = room.players.find((p) => p.id === myId);
  const isHost = room.hostId === myId;
  const choice = fromRules(room.rules);
  const others = room.players.filter((p) => !p.isBot && p.id !== room.hostId);
  const allReady = others.every((p) => p.status === 'READY');
  const allOnline = room.players.every((p) => p.online);
  const enough = room.players.length >= room.rules.minPlayers;
  const canStart = isHost && enough && allReady && allOnline;
  const full = room.players.length >= room.maxPlayers;
  /** Chủ phòng chỉnh được phòng (ổ khoá, ghế) — chỉ ở phòng chờ, không khi ván đang chạy. */
  const canEditRoom = isHost && !!onRoom && !onWatch;
  /** Tổng số ghế vẽ ra = tối đa của luật; ghế vượt quá số người tối đa của phòng là ghế khoá. */
  const seatCount = onRoom ? room.rules.maxPlayers : room.maxPlayers;
  const lockedSeats = seatCount - room.maxPlayers;
  /** Không khoá được ghế nữa khi số ghế mở đã bằng số người đang có (hoặc số người tối thiểu). */
  const canLock = room.maxPlayers > Math.max(room.players.length, room.rules.minPlayers);
  const link = `${location.origin}${location.pathname}?room=${room.code}`;
  const startHint = !enough ? `Cần ít nhất ${room.rules.minPlayers} người (thêm máy được)` : !allReady ? 'Đang chờ mọi người sẵn sàng…' : !allOnline ? 'Có người đang mất kết nối…' : '';
  // Mời bạn: điện thoại mở bảng chia sẻ (Zalo, Messenger…), không có thì chép liên kết
  const invite = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: 'Mèo Nổ', text: `Vào chơi Mèo Nổ với mình — phòng ${room.code}`, url: link });
    } catch {
      /* người chơi đóng bảng chia sẻ → chép liên kết */
    }
    await navigator.clipboard?.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Stage>
      <div className="lobby-room">
        <InAppNotice />
        <header className="lobby-top">
          <span className="lobby-chip" title="Số người trong phòng">
            👥 {room.players.length}/{room.maxPlayers}
          </span>
          {local ? (
            <span className="lobby-chip">🤖 Chơi với máy</span>
          ) : (
            <>
              <button className="lobby-chip lobby-code" onClick={() => void invite()} title="Chép liên kết mời">
                Phòng <b>{room.code}</b>
              </button>
              {canEditRoom ? (
                <button className="lobby-chip lobby-lock" onClick={() => onRoom({ isPublic: !room.isPublic })} title={room.isPublic ? 'Bấm để chuyển riêng tư' : 'Bấm để mở công khai (người lạ vào bằng Ghép trận nhanh)'}>
                  {room.isPublic ? '🔓 Công khai' : '🔒 Riêng tư'}
                </button>
              ) : (
                <span className="lobby-chip">{room.isPublic ? '🔓 Công khai' : '🔒 Riêng tư'}</span>
              )}
            </>
          )}
          <span className="lobby-top-gap" />
          <button className="hud-btn hud-rules" onClick={() => setShowRules(true)} aria-label="Luật chơi" title="Luật chơi">
            ?
          </button>
          <SoundMenu className="hud-btn hud-sound" />
          <ExitButton label="Rời phòng" title="Rời phòng" onClick={onLeave} />
        </header>

        <ul className="lobby-seats" aria-label="Người chơi trong phòng" style={{ '--cols': seatCount } as CSSProperties}>
          {room.players.map((p) => (
            <li key={p.id} className={`lobby-seat ${p.status === 'READY' ? 'is-ready' : ''} ${p.status === 'DISCONNECTED' ? 'is-off' : ''} ${p.id === myId ? 'is-me' : ''}`}>
              <span className="lobby-seat-name">
                {p.isHost && '👑 '}
                {p.name.length > ROOM_NAME_MAX ? `${p.name.slice(0, ROOM_NAME_MAX - 1)}…` : p.name}
              </span>
              <span className="lobby-seat-avatar">
                <Avatar id={p.id} />
              </span>
              <span className="lobby-seat-status">{p.isHost && p.status !== 'DISCONNECTED' ? 'Chủ phòng' : p.id === myId && p.status !== 'READY' ? 'Bạn' : STATUS_LABEL[p.status]}</span>
              {isHost && p.isBot && !onWatch && (
                <button className="lobby-seat-corner" onClick={() => onRemoveBot(p.id)} aria-label={`Bỏ ${p.name}`}>
                  ✕
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: room.maxPlayers - room.players.length }, (_, i) => (
            <li key={`empty${i}`} className="lobby-seat is-empty" aria-label="Chỗ trống">
              <span className="lobby-ghost" aria-hidden="true" />
              <span className="lobby-seat-status">Chỗ trống</span>
              {canEditRoom && canLock && (
                <button className="lobby-seat-toggle" onClick={() => onRoom({ maxPlayers: room.maxPlayers - 1 })} title="Khoá ghế này">
                  Khoá
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: lockedSeats }, (_, i) => (
            <li key={`locked${i}`} className="lobby-seat is-locked" aria-label="Ghế đã khoá">
              <span className="lobby-seat-lockicon" aria-hidden="true">
                🔒
              </span>
              <span className="lobby-seat-status">Đã khoá</span>
              {canEditRoom && (
                <button className="lobby-seat-toggle" onClick={() => onRoom({ maxPlayers: room.maxPlayers + 1 })} title="Mở lại ghế này">
                  Mở khoá
                </button>
              )}
            </li>
          ))}
        </ul>

        <footer className="lobby-bottom">
          {onWatch ? (
            // Đang có ván (mình đã rời bàn, máy chơi thay): chưa đổi luật / sẵn sàng được
            <>
              <p className="lobby-note">🤖 Ván đang diễn ra — máy đang chơi thay bạn. Bấm “Vào chơi tiếp” để tự chơi lại.</p>
              <button className="btn btn-big btn-primary" onClick={onWatch}>
                ▶ Vào chơi tiếp
              </button>
            </>
          ) : (
            <>
              <button className="lobby-rules" onClick={() => (isHost ? setEditRules(true) : setShowRules(true))} title={isHost ? 'Đổi luật phòng' : 'Xem luật phòng'}>
                <span className="lobby-rules-head">{isHost ? '⚙️ Luật phòng — bấm để đổi' : '📜 Luật phòng (chủ phòng chọn)'}</span>
                <span className="lobby-rules-text">
                  {ruleSummary(choice)}
                </span>
              </button>
              <span className="lobby-top-gap" />
              {isHost && (
                <button className="btn" onClick={onAddBot} disabled={full}>
                  🤖 Thêm máy
                </button>
              )}
              {!local && (
                <button className="btn" onClick={() => void invite()}>
                  {copied ? '✓ Đã chép liên kết' : '🔗 Mời bạn bè'}
                </button>
              )}
              <div className="lobby-main">
                {isHost ? (
                  <button className="btn btn-primary btn-big" onClick={onStart} disabled={!canStart}>
                    Bắt đầu
                  </button>
                ) : (
                  <button className={`btn btn-big ${me?.status === 'READY' ? '' : 'btn-primary'}`} onClick={() => onReady(me?.status !== 'READY')}>
                    {me?.status === 'READY' ? 'Hủy sẵn sàng' : 'Sẵn sàng'}
                  </button>
                )}
                {isHost && startHint && <small className="lobby-hint">{startHint}</small>}
              </div>
            </>
          )}
        </footer>
      </div>
      {editRules && (
        <Modal title="Luật phòng" onClose={() => setEditRules(false)}>
          {/* Chủ phòng đổi luật — người khác phải bấm Sẵn sàng lại */}
          {local && (
            <div className="set-list">
              <SettingRow label="Tốc độ của máy">
                <Pills label="Tốc độ của máy" value={local.speed} options={SPEED_OPTIONS} onChange={local.onSpeed} />
              </SettingRow>
            </div>
          )}
          <RuleOptions value={choice} onChange={(c) => onRules(toOverrides(c))} />
          {!local && <p className="muted small">Đổi luật thì người khác cần bấm Sẵn sàng lại.</p>}
          <button className="btn btn-primary btn-block" onClick={() => setEditRules(false)}>
            Xong
          </button>
        </Modal>
      )}
      {showRules && (
        <RulesModal
          definitions={DEFAULT_DEFINITIONS}
          rules={room.rules}
          // Bộ bài không dùng lá mèo thường
          deckCardIds={DEFAULT_DECK.cards.filter((e) => e.count > 0 && DEFAULT_DEFINITIONS.find((d) => d.id === e.cardId)?.category !== 'cat').map((e) => e.cardId)}
          onClose={() => setShowRules(false)}
        />
      )}
    </Stage>
  );
}
