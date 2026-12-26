import { DEFAULT_RULES, mergeRules } from '@meo-no/engine';
import type { RoomInfo } from '@meo-no/protocol';
import { useState } from 'react';
import { BOT_NAMES, LOCAL_ME_ID, localBotId, type BotSpeed } from '../session/localConfig';
import { Lobby } from './Online';
import { DEFAULT_CHOICE, fromRules, toOverrides, type RuleChoice } from './RuleOptions';

/** Vào phòng chờ chơi với máy là có sẵn chừng này máy; thêm / bớt ngay trong phòng. */
const DEFAULT_LOCAL_BOTS = 1;

/**
 * Phòng chờ chơi với máy: dùng lại đúng giao diện phòng chờ online (ghế, 🤖 Thêm máy, ✕ bớt máy, luật phòng, Bắt đầu)
 * với một phòng dựng ngay trên máy — không cần chọn trước số máy.
 */
export interface LocalSetupValue {
  bots: number;
  rules: RuleChoice;
  speed: BotSpeed;
}

export function LocalSetup({
  name,
  initial,
  onStart,
  onBack,
}: {
  name: string;
  /** Thiết lập ván trước (rời ván quay lại phòng chờ). */
  initial?: LocalSetupValue;
  onStart: (bots: number, rules: RuleChoice, speed: BotSpeed) => void;
  onBack: () => void;
}) {
  const [bots, setBots] = useState(initial?.bots ?? DEFAULT_LOCAL_BOTS);
  const [speed, setSpeed] = useState<BotSpeed>(initial?.speed ?? 'normal');
  const [rules, setRules] = useState<RuleChoice>(initial?.rules ?? DEFAULT_CHOICE);
  const room: RoomInfo = {
    code: '',
    hostId: LOCAL_ME_ID,
    isPublic: false,
    maxPlayers: BOT_NAMES.length + 1,
    status: 'LOBBY',
    rules: mergeRules(DEFAULT_RULES, toOverrides(rules)),
    gameId: null,
    players: [
      { id: LOCAL_ME_ID, name: name.trim() || 'Bạn', status: 'READY', online: true, isBot: false, isHost: true },
      ...BOT_NAMES.slice(0, bots).map((n, i) => ({ id: localBotId(i), name: n, status: 'READY' as const, online: true, isBot: true, isHost: false })),
    ],
  };
  return (
    <Lobby
      room={room}
      myId={LOCAL_ME_ID}
      local={{ speed, onSpeed: setSpeed }}
      onReady={() => {}}
      onStart={() => onStart(bots, rules, speed)}
      onAddBot={() => setBots((b) => Math.min(BOT_NAMES.length, b + 1))}
      onRemoveBot={() => setBots((b) => Math.max(0, b - 1))}
      onRules={(o) => setRules(fromRules(mergeRules(DEFAULT_RULES, o)))}
      onLeave={onBack}
    />
  );
}
