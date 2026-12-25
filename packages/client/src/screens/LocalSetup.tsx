import { useState } from 'react';
import type { BotSpeed } from '../session/local';
import { BotLevelRow, DEFAULT_CHOICE, RuleOptions, type RuleChoice } from './RuleOptions';
import { Pills, SettingGroup, SettingRow } from './Settings';

const SPEEDS: [BotSpeed, string][] = [
  ['slow', 'Chậm'],
  ['normal', 'Vừa'],
  ['fast', 'Nhanh'],
];

export function LocalSetup({ onStart, onBack }: { onStart: (bots: number, rules: RuleChoice, speed: BotSpeed) => void; onBack: () => void }) {
  const [bots, setBots] = useState(3);
  const [speed, setSpeed] = useState<BotSpeed>('normal');
  const [rules, setRules] = useState<RuleChoice>(DEFAULT_CHOICE);
  return (
    <div className="screen">
      <div className="panel setup-panel">
        <h2>Chơi với máy</h2>
        <SettingGroup title="Đối thủ">
          <SettingRow label="Số máy" hint={`Tổng cộng ${bots + 1} người chơi`}>
            <Pills
              label="Số đối thủ máy"
              value={bots}
              options={[1, 2, 3, 4].map((n) => [n, String(n)] as [number, string])}
              onChange={setBots}
            />
          </SettingRow>
          <SettingRow label="Tốc độ">
            <Pills label="Tốc độ của máy" value={speed} options={SPEEDS} onChange={setSpeed} />
          </SettingRow>
          <BotLevelRow value={rules} onChange={setRules} />
        </SettingGroup>
        <RuleOptions value={rules} onChange={setRules} />
        <div className="setup-actions">
          <button className="btn btn-primary btn-big" onClick={() => onStart(bots, rules, speed)}>
            Bắt đầu
          </button>
          <button className="btn btn-ghost" onClick={onBack}>
            Quay lại
          </button>
        </div>
      </div>
    </div>
  );
}
