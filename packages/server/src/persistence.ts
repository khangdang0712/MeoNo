import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HubStorage, SavedState } from './hub';

const STATE_FILE = 'state.json';

/** Ghi nguyên tử: ghi file tạm rồi rename, tránh hỏng file khi server bị kill giữa chừng. */
export function saveState(dir: string, data: unknown): void {
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `${STATE_FILE}.tmp`);
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, join(dir, STATE_FILE));
}

export function loadState<T>(dir: string): T | null {
  const file = join(dir, STATE_FILE);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch (e) {
    console.error('[persistence] không đọc được state, bỏ qua:', e);
    return null;
  }
}

export function appendJsonLine(dir: string, file: string, record: unknown): void {
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, file), JSON.stringify(record) + '\n');
}

export function writeJsonLines(dir: string, file: string, records: unknown[]): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), records.map((r) => JSON.stringify(r)).join('\n') + '\n');
}

/** Lưu trữ trạng thái Hub ra thư mục trên đĩa (dùng cho bản server Node). */
export function createFileStorage(dir: string): HubStorage {
  return {
    load: () => loadState<SavedState>(dir),
    save: (data) => saveState(dir, data),
    recordGame: (record, log) => {
      appendJsonLine(dir, 'results.jsonl', record);
      writeJsonLines(`${dir}/games`, `${record.gameId}.jsonl`, log);
    },
  };
}
