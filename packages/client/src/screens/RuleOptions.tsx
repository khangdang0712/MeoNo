import type { RuleOverrides, RuleSet } from '@meo-no/engine';
import { useState } from 'react';
import { SettingGroup, SettingRow, Toggle } from './Settings';

/** Luật người chơi được chỉnh: lá Chặn + thời gian mỗi lượt. Mọi luật khác (Vả cộng dồn, số bom, lá mèo, máy mức Khó…) theo mặc định của engine. */
export interface RuleChoice {
  nope: boolean;
  reactionSec: number;
  turnSec: number;
}

export const DEFAULT_CHOICE: RuleChoice = { nope: true, reactionSec: 4, turnSec: 20 };

export function toOverrides(c: RuleChoice): RuleOverrides {
  return {
    nope: { enabled: c.nope, reactionWindowMs: c.reactionSec * 1000 },
    timeouts: { turnMs: c.turnSec * 1000 },
  };
}

/** Luật của phòng (từ server) → các lựa chọn trên giao diện. */
export function fromRules(r: RuleSet): RuleChoice {
  return {
    nope: r.nope.enabled,
    reactionSec: Math.round(r.nope.reactionWindowMs / 1000),
    turnSec: Math.round(r.timeouts.turnMs / 1000),
  };
}

/** Tóm tắt luật trên một dòng (nút Luật phòng ở phòng chờ). */
export function ruleSummary(c: RuleChoice): string {
  return [c.nope ? `Chặn ${c.reactionSec}s` : 'Không Chặn', c.turnSec ? `${c.turnSec}s/lượt` : 'không giới hạn giờ'].join(' · ');
}

/** Các tuỳ chọn luật người chơi chỉnh được (hộp Luật phòng ở phòng chờ). */
export function RuleOptions({ value, onChange }: { value: RuleChoice; onChange: (v: RuleChoice) => void }) {
  const set = (patch: Partial<RuleChoice>) => onChange({ ...value, ...patch });
  return (
    <SettingGroup title="Luật chơi">
      <SettingRow label="Lá Chặn" hint={value.nope ? 'Thời gian để phản hồi khi có người đánh bài' : 'Không dùng lá Chặn'}>
        {value.nope && (
          <select className="set-select" value={value.reactionSec} onChange={(e) => set({ reactionSec: Number(e.target.value) })} aria-label="Thời gian phản hồi Chặn">
            {[3, 4, 5, 7, 10].map((s) => (
              <option key={s} value={s}>
                {s} giây
              </option>
            ))}
          </select>
        )}
        <Toggle label="Dùng lá Chặn" checked={value.nope} onChange={(nope) => set({ nope })} />
      </SettingRow>
      <SettingRow label="Thời gian mỗi lượt" hint="Hết giờ thì tự rút bài">
          <select className="set-select" value={value.turnSec} onChange={(e) => set({ turnSec: Number(e.target.value) })} aria-label="Thời gian mỗi lượt">
            {[0, 15, 20, 30, 45, 60].map((s) => (
              <option key={s} value={s}>
                {s ? `${s} giây` : 'Không giới hạn'}
              </option>
            ))}
          </select>
      </SettingRow>
    </SettingGroup>
  );
}
