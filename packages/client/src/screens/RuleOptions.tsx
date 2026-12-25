import type { RuleOverrides, RuleSet } from '@meo-no/engine';
import { useState } from 'react';
import { Pills, SettingGroup, SettingRow, Toggle } from './Settings';

export interface RuleChoice {
  nope: boolean;
  reactionSec: number;
  combos: boolean;
  stacking: boolean;
  turnSec: number;
  extraBombs: number;
  /** Số Gỡ Boom xáo thêm vào cọc (ngoài 1 lá chia cho mỗi người). */
  extraDefuses: number;
  /** Độ thông minh của máy (bot và máy chơi thay người mất kết nối). */
  botLevel: 'normal' | 'hard' | 'brutal';
}

/** combos: bật thì 20 lá mèo thường vào bộ bài và được đánh combo cặp / bộ ba (mặc định tắt). */
export const DEFAULT_CHOICE: RuleChoice = { nope: true, reactionSec: 4, combos: false, stacking: true, turnSec: 20, extraBombs: 0, extraDefuses: 0, botLevel: 'normal' };

export function toOverrides(c: RuleChoice): RuleOverrides {
  return {
    nope: { enabled: c.nope, reactionWindowMs: c.reactionSec * 1000 },
    combos: { pair: c.combos, threeOfAKind: c.combos },
    attack: { stacking: c.stacking },
    timeouts: { turnMs: c.turnSec * 1000 },
    extraBombs: c.extraBombs,
    extraDefusesInDrawPile: c.extraDefuses,
    botLevel: c.botLevel,
  };
}

/** Luật của phòng (từ server) → các lựa chọn trên giao diện. */
export function fromRules(r: RuleSet): RuleChoice {
  return {
    nope: r.nope.enabled,
    reactionSec: Math.round(r.nope.reactionWindowMs / 1000),
    combos: r.combos.pair || r.combos.threeOfAKind,
    stacking: r.attack.stacking,
    turnSec: Math.round(r.timeouts.turnMs / 1000),
    extraBombs: r.extraBombs ?? 0,
    extraDefuses: typeof r.extraDefusesInDrawPile === 'number' ? r.extraDefusesInDrawPile : 0,
    botLevel: r.botLevel ?? 'normal',
  };
}

export const BOT_LEVEL_NAME: Record<RuleChoice['botLevel'], string> = { normal: 'Vừa', hard: 'Khó', brutal: 'Hủy diệt' };

export const BOT_LEVEL_HINT: Record<RuleChoice['botLevel'], string> = {
  normal: 'Chơi bình thường',
  hard: 'Nhớ vị trí bom, giấu bom hiểm, Chặn gắt',
  brutal: 'Như Khó + thỉnh thoảng nhìn lén lá trên cùng (hồi chiêu 3 lượt)',
};

/** Hàng chọn độ thông minh của máy (dùng ở màn Chơi với máy và Tạo phòng). */
export function BotLevelRow({ value, onChange }: { value: RuleChoice; onChange: (v: RuleChoice) => void }) {
  return (
    <SettingRow label="Độ thông minh" hint={BOT_LEVEL_HINT[value.botLevel]}>
      <Pills
        label="Độ thông minh của máy"
        value={value.botLevel}
        options={[
          ['normal', 'Vừa'],
          ['hard', 'Khó'],
          ['brutal', 'Hủy diệt'],
        ]}
        onChange={(botLevel) => onChange({ ...value, botLevel })}
      />
    </SettingRow>
  );
}

/** Tóm tắt luật đang chọn trên một dòng (hiện khi phần Luật chơi đang gập). */
export function ruleSummary(c: RuleChoice, showTimer: boolean): string {
  return [
    c.nope ? `Chặn ${c.reactionSec}s` : 'Không Chặn',
    c.stacking ? 'Vả cộng dồn' : 'Vả không cộng dồn',
    c.extraBombs ? `+${c.extraBombs} Mèo Nổ` : '',
    c.extraDefuses ? `+${c.extraDefuses} Gỡ Boom` : '',
    showTimer ? (c.turnSec ? `${c.turnSec}s/lượt` : 'không giới hạn giờ') : '',
    c.combos ? 'có lá mèo & combo' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Các tuỳ chọn luật cơ bản cho phòng / ván local — mặc định gập lại, bấm để mở ra chỉnh. */
export function RuleOptions({ value, onChange, showTimer = true }: { value: RuleChoice; onChange: (v: RuleChoice) => void; showTimer?: boolean }) {
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<RuleChoice>) => onChange({ ...value, ...patch });
  if (!open)
    return (
      <section className="set-group">
        <h3>Luật chơi</h3>
        <button type="button" className="set-list set-collapsed" onClick={() => setOpen(true)} aria-expanded={false}>
          <span className="set-label">
            <span>{ruleSummary(value, showTimer)}</span>
            <small>Bấm để tuỳ chỉnh luật</small>
          </span>
          <span className="set-chevron" aria-hidden="true">
            ▾
          </span>
        </button>
      </section>
    );
  return (
    <SettingGroup
      title="Luật chơi"
      action={
        <button type="button" className="set-fold" onClick={() => setOpen(false)} aria-expanded={true}>
          Thu gọn ▴
        </button>
      }
    >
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
      <SettingRow label="Vả cộng dồn" hint="Bị Vả mà Vả lại thì người sau gánh cả số lượt còn nợ">
        <Toggle label="Lá Vả cộng dồn số lượt còn nợ" checked={value.stacking} onChange={(stacking) => set({ stacking })} />
      </SettingRow>
      <SettingRow label="Mèo Nổ thêm" hint="Mặc định: số người − 1, +1 cho lá Giữ Boom">
        <Pills
          label="Số Mèo Nổ thêm"
          value={value.extraBombs}
          options={[
            [0, 'Không'],
            [1, '+1'],
            [2, '+2'],
          ]}
          onChange={(extraBombs) => set({ extraBombs })}
        />
      </SettingRow>
      <SettingRow label="Gỡ Boom thêm" hint="Mỗi người luôn có 1 lá; thêm vào cọc để rút">
        <Pills
          label="Số Gỡ Boom thêm trong cọc"
          value={value.extraDefuses}
          options={[
            [0, 'Không'],
            [1, '+1'],
            [2, '+2'],
            [3, '+3'],
          ]}
          onChange={(extraDefuses) => set({ extraDefuses })}
        />
      </SettingRow>
      {showTimer && (
        <SettingRow label="Thời gian mỗi lượt" hint="Hết giờ thì tự rút bài">
          <select className="set-select" value={value.turnSec} onChange={(e) => set({ turnSec: Number(e.target.value) })} aria-label="Thời gian mỗi lượt">
            {[0, 15, 20, 30, 45, 60].map((s) => (
              <option key={s} value={s}>
                {s ? `${s} giây` : 'Không giới hạn'}
              </option>
            ))}
          </select>
        </SettingRow>
      )}
      <SettingRow label="Lá mèo thường & combo" hint={value.combos ? 'Ghép 2–3 lá mèo giống nhau để cướp bài' : 'Mặc định tắt'}>
        <Toggle label="Dùng lá mèo thường và combo" checked={value.combos} onChange={(combos) => set({ combos })} />
      </SettingRow>
      {value.combos && (
        <div className="rule-guide">
          Mèo Mướp, Mèo Mun, Tam Thể, Mèo Xiêm, Mèo Béo đánh lẻ không có tác dụng, phải ghép lá <i>giống nhau</i>:
          <ul>
            <li>
              <b>Cặp</b> (2 lá): chọn một người, rút <b>ngẫu nhiên</b> 1 lá trên tay họ.
            </li>
            <li>
              <b>Bộ ba</b> (3 lá): chọn một người và <b>gọi tên</b> 1 lá; họ có thì phải đưa.
            </li>
            <li>Bấm lá mèo → "Đánh cặp" / "Đánh bộ ba" → bấm avatar người muốn lấy bài. Combo cũng bị Chặn được.</li>
          </ul>
        </div>
      )}
    </SettingGroup>
  );
}
