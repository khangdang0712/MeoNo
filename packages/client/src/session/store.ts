import type { PlayerView, ViewEvent } from '@meo-no/engine';
import { describeEvent } from '../game/describe';
import type { LogEntry, SessionSnapshot } from './types';

const MAX_LOG = 120;

/** Kho trạng thái phía client cho useSyncExternalStore. */
export class SnapshotStore {
  private snap: SessionSnapshot = { view: null, log: [], lastBatch: { id: 0, events: [] }, clockOffset: 0, presence: {} };
  private listeners = new Set<() => void>();
  private logId = 0;

  getSnapshot = (): SessionSnapshot => this.snap;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  protected update(patch: Partial<SessionSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Nhận view mới + các event đã chiếu cho người xem này. */
  protected receive(view: PlayerView, events: ViewEvent[], extra: Partial<SessionSnapshot> = {}) {
    const entries: LogEntry[] = [];
    for (const e of events) {
      const d = describeEvent(view, e);
      if (d) entries.push({ id: ++this.logId, ...d });
    }
    const log = entries.length ? [...this.snap.log, ...entries].slice(-MAX_LOG) : this.snap.log;
    this.update({
      view,
      log,
      lastBatch: events.length ? { id: this.snap.lastBatch.id + 1, events } : this.snap.lastBatch,
      ...extra,
    });
  }

  protected resetLog() {
    this.snap = { ...this.snap, log: [] };
  }
}
