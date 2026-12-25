// ---------- Cấu hình bài & luật (data-driven) ----------

/** passive = lá có tác dụng khi nằm trên tay, không cần đánh (ví dụ Giữ Boom). */
/** imploding = Mèo Hố Đen: lần đầu rút thì lật ngửa đặt lại cọc, lần hai rút là bị loại (Gỡ Boom không cứu được). */
export type CardCategory = 'exploding' | 'imploding' | 'defuse' | 'action' | 'reaction' | 'cat' | 'passive' | 'hidden';
export type TargetType = 'none' | 'player';

export interface CardDefinition {
  id: string;
  name: string;
  displayName: string;
  description: string;
  category: CardCategory;
  targetType: TargetType;
  playableDuringOwnTurn: boolean;
  playableOutOfTurn: boolean;
  /** Có thể bị lá Chặn (Nope) hủy hay không. */
  nopeable: boolean;
  /** Có thể dùng trong combo cặp / bộ ba (nếu luật combo bật). */
  comboable: boolean;
  /** Tên handler trong effects registry; "none" = không có hiệu ứng khi đánh đơn lẻ. */
  effectHandler: string;
  artKey: string;
  params?: Record<string, number>;
  /** Màu khung lá bài. */
  color?: string;
  /** Màu chữ tiêu đề (mặc định = color). */
  titleColor?: string;
  /** Tiêu đề in to trên lá (mặc định = displayName viết hoa). */
  title?: string;
  /** Hai dòng "biệt danh" vui dưới tiêu đề, ví dụ ["Quả dưa", "CHUỘT"]. */
  flavor?: string[];
  flavorAlign?: 'left' | 'right';
  /** Huy hiệu nhỏ trên mặt bài để phân biệt biến thể (ví dụ "3", "5" cho Tiên Tri). */
  badge?: string;
  /** true = tên lá đã đối chiếu với ảnh chụp game thật (hiệu ứng vẫn có thể là giả định). */
  observed?: boolean;
}

export interface DeckEntry {
  cardId: string;
  count: number;
}

export interface DeckConfig {
  id: string;
  name: string;
  cards: DeckEntry[];
}

export interface RuleSet {
  minPlayers: number;
  maxPlayers: number;
  /** Số lá (không tính Gỡ Bom) chia cho mỗi người. */
  handSize: number;
  defusePerPlayer: number;
  explodingCount: { mode: 'playersMinus'; value: number } | { mode: 'fixed'; value: number };
  /**
   * Thêm 1 Mèo Nổ cho mỗi lá Giữ Boom trong ván: số bom bị "ôm" khỏi cọc không bao giờ vượt quá số lá
   * Giữ Boom, nên cọc luôn còn ≥ (số người còn sống − 1) quả bom → ván chắc chắn kết thúc trước khi cọc hết.
   */
  extraBombPerHolder?: boolean;
  /** Thêm Mèo Nổ cho ván kịch tính hơn. */
  extraBombs?: number;
  /**
   * 'byPlayers' (mặc định): bộ bài đầy đủ dành cho maxPlayers người; ít người hơn thì mỗi loại lá thường
   * được giữ theo tỉ lệ (số người + 1) / (maxPlayers + 1), tối thiểu 1 lá mỗi loại. 'none': luôn dùng cả bộ.
   */
  deckScaling?: 'byPlayers' | 'none';
  /** Số Gỡ Bom còn lại được trộn vào chồng rút: "all" hoặc tối đa N lá. */
  /** Số Gỡ Boom xáo thêm vào chồng rút sau khi chia mỗi người defusePerPlayer lá (giới hạn bởi số lá còn lại). */
  extraDefusesInDrawPile: 'all' | number;
  firstPlayer: 'random' | 'firstSeat';
  nope: { enabled: boolean; reactionWindowMs: number };
  attack: { extraTurns: number; stacking: boolean };
  combos: { pair: boolean; threeOfAKind: boolean };
  /**
   * Khi cọc rút hết (không xảy ra nếu đủ Mèo Nổ — xem validateConfig): 'endTurnWithoutDraw' = không làm gì
   * thêm (mặc định, không bao giờ xáo lại bộ bài); 'reshuffleDiscard' = luật tùy chọn xáo lại chồng bỏ.
   */
  emptyDrawPile: 'reshuffleDiscard' | 'endTurnWithoutDraw';
  eliminatedHand: 'discard' | 'removeFromGame';
  /**
   * bombMs: thời gian bom "đập" trên avatar trước khi nổ — người rút phải tự bấm Gỡ Boom trong khoảng này.
   * 0 = xử lý ngay (tự dùng Gỡ Boom nếu có, không thì nổ).
   */
  timeouts: { turnMs: number; favorMs: number; defuseMs: number; reorderMs?: number; bombMs?: number };
  /**
   * Độ thông minh của máy (bot và máy chơi thay người mất kết nối). Mặc định 'normal'.
   * 'brutal' (Hủy diệt): ngoài chơi tối ưu như 'hard', máy còn được nhìn lén lá trên cùng của cọc —
   * mỗi bot 1 lần rồi hồi chiêu BOT_PEEK_COOLDOWN lượt của chính nó.
   */
  botLevel?: 'normal' | 'hard' | 'brutal';
}

export interface GameConfig {
  definitions: CardDefinition[];
  deck: DeckConfig;
  rules: RuleSet;
}

/** Ghi đè một phần luật (deep partial cho các nhóm con). */
export type RuleOverrides = Partial<
  Omit<RuleSet, 'nope' | 'attack' | 'combos' | 'timeouts'> & {
    nope: Partial<RuleSet['nope']>;
    attack: Partial<RuleSet['attack']>;
    combos: Partial<RuleSet['combos']>;
    timeouts: Partial<RuleSet['timeouts']>;
  }
>;

// ---------- Trạng thái ván ----------

export interface CardInstance {
  /** id duy nhất của lá vật lý trong ván. */
  iid: string;
  /** id của CardDefinition. */
  cardId: string;
  /** Mèo Hố Đen đã bị lật ngửa (ai cũng thấy nó nằm ở đâu trong cọc). */
  faceUp?: boolean;
}

export type PlayerStatus = 'PLAYING' | 'ELIMINATED' | 'WINNER' | 'LEFT';

export interface PlayerState {
  id: string;
  name: string;
  status: PlayerStatus;
  hand: CardInstance[];
}

/**
 * Ánh xạ với tài liệu: TURN_START/ACTION_WINDOW → ACTION_WINDOW;
 * RESOLVING_ACTION (chờ phản hồi Chặn) → REACTION_WINDOW;
 * DRAW_PHASE/EXPLODING_CHECK/ELIMINATION/NEXT_TURN là chuyển tiếp tức thời (phát event);
 * DEFUSE_WINDOW → DEFUSE_PLACEMENT; GAME_OVER giữ nguyên.
 */
export type Phase =
  | 'ACTION_WINDOW'
  | 'REACTION_WINDOW'
  | 'AWAITING_FAVOR'
  | 'AWAITING_REORDER'
  | 'BOMB_TICKING'
  | 'DEFUSE_PLACEMENT'
  /** Đào Sâu: người đánh đã xem lá trên cùng, chọn lấy lá đó hay lá kế tiếp. */
  | 'AWAITING_DIG'
  /** Dọn Rác: mọi người còn bài chọn 1 lá để xáo vào cọc. */
  | 'AWAITING_GARBAGE'
  | 'GAME_OVER';

export interface PendingAction {
  actionId: string;
  actorId: string;
  kind: 'card' | 'combo';
  cardId: string;
  cards: CardInstance[];
  effectHandler: string;
  targetId?: string;
  requestedCardId?: string;
  /** Chuỗi Chặn theo thứ tự; số lẻ = hành động gốc bị hủy. */
  nopes: { playerId: string; iid: string }[];
  /** Người đã bấm "Bỏ qua" kể từ lá gần nhất trong chuỗi. */
  passed: string[];
  deadline: number;
}

export interface GameState {
  gameId: string;
  version: number;
  turnNumber: number;
  status: 'PLAYING' | 'FINISHED';
  phase: Phase;
  players: PlayerState[];
  currentPlayerId: string;
  /** Chiều vòng chơi theo thứ tự ghế: 1 = xuôi, -1 = ngược (lá Đổi Chiều). */
  turnDirection: 1 | -1;
  /** Số lượt người hiện tại còn phải chơi (>1 khi bị Tấn Công). */
  turnsRemaining: number;
  underAttack: boolean;
  /** index 0 = lá trên cùng. */
  drawPile: CardInstance[];
  /**
   * Số lá trên cùng chồng rút mà CẢ BÀN đều biết chắc là Mèo Nổ (sau lá Boom Nguyên Tử).
   * Giảm khi có người rút từ trên, về 0 khi chồng rút bị xáo.
   */
  knownTopBombs: number;
  /** phần tử cuối = lá trên cùng. */
  discardPile: CardInstance[];
  removedFromGame: CardInstance[];
  pending: PendingAction | null;
  /** deadline null = không giới hạn thời gian (timeout = 0). */
  favor: { actorId: string; targetId: string; deadline: number | null } | null;
  /**
   * Đang chờ đặt lại Mèo Nổ sau khi Gỡ Boom. resume: 'endTurn' = do rút bài (xong thì hết lượt),
   * 'continue' = bị nổ ngoài lượt rút (mất Giữ Boom / nhận bom) → xong thì người đang có lượt chơi tiếp.
   */
  defuse: {
    playerId: string;
    kitten: CardInstance;
    deadline: number | null;
    resume?: 'endTurn' | 'continue';
    /** defuse = đặt lại Mèo Nổ sau Gỡ Boom (bí mật); bury = Chôn Bài (bí mật); implode = đặt lại Mèo Hố Đen (công khai). */
    kind?: 'defuse' | 'bury' | 'implode';
  } | null;
  /**
   * Bom đang "đập" trên avatar một người (BOMB_TICKING): người đó phải tự Gỡ Boom trước deadline,
   * hết giờ là nổ. resume giống defuse; reason: rút trúng / nhận từ người khác / mất Giữ Boom.
   */
  bomb?: {
    playerId: string;
    kitten: CardInstance;
    deadline: number | null;
    resume: 'endTurn' | 'continue';
    reason: 'drawn' | 'received' | 'unprotected';
  } | null;
  /** Người đang bị Che Mắt: bài trên tay bị úp với chính họ tới hết lượt kế tiếp của họ. */
  blinded?: string[];
  /** Đang chờ người chơi sắp xếp lại `count` lá trên cùng (lá Xếp Lại). */
  reorder: { playerId: string; count: number; deadline: number | null; shareWith?: string } | null;
  /** Hớt Tay Trên: targetId → người sẽ lấy lá kế tiếp mà target rút (công khai). */
  takers?: Record<string, string>;
  /** Đánh Dấu: các lá trên tay đang bị lật ngửa cho cả bàn thấy (tới khi rời khỏi tay người đó). */
  marks?: { iid: string; playerId: string }[];
  /** Đào Sâu đang chờ chọn. */
  dig?: { playerId: string; deadline: number | null } | null;
  /** Thấu Thị: những người sẽ được biết vị trí Mèo Nổ đang chờ / sắp được đặt lại. */
  clairvoyants?: string[];
  /** Dọn Rác đang chờ: ai chưa chọn lá, các lá đã nộp. */
  garbage?: { actorId: string; waiting: string[]; cards: CardInstance[]; deadline: number | null } | null;
  turnDeadline: number | null;
  winnerId: string | null;
  /** Thứ tự bị loại (người bị loại đầu tiên đứng đầu). */
  eliminationOrder: string[];
  actionCounter: number;
  config: GameConfig;
}

// ---------- Hành động (ý định từ client) ----------

export type GameAction =
  /** asCardId: lá Mèo Thần "hóa thân" thành lá hành động nào. */
  | { type: 'PLAY_CARD'; playerId: string; cardIid: string; targetId?: string; asCardId?: string }
  | {
      type: 'PLAY_COMBO';
      playerId: string;
      cardIids: string[];
      targetId: string;
      requestedCardId?: string;
    }
  /**
   * actionId/depth: hành động và độ dài chuỗi Chặn mà client đã thấy. Nếu lệch so với server
   * (ai đó vừa Chặn trước), lá Chặn bị từ chối để không vô tình hủy lá Chặn của đồng đội.
   */
  | { type: 'NOPE'; playerId: string; cardIid: string; actionId?: string; depth?: number }
  | { type: 'PASS_REACTION'; playerId: string; actionId?: string; depth?: number }
  | { type: 'DRAW'; playerId: string }
  | { type: 'DEFUSE_PLACE'; playerId: string; position: number | 'random' }
  | { type: 'GIVE_FAVOR'; playerId: string; cardIid: string }
  /**
   * Dùng Gỡ Boom cho quả bom đang đập trên avatar mình. cardIid = lá được chọn (bắt buộc khi bị
   * Che Mắt: phải mò đúng lá Gỡ Boom, chọn sai lá thì lá đó bị phí và bom vẫn đập).
   */
  | { type: 'DEFUSE'; playerId: string; cardIid?: string }
  /** Bom đang đập trên avatar mình mà không gỡ được: tự nổ luôn cho đỡ mất thời gian của cả bàn. */
  | { type: 'EXPLODE_NOW'; playerId: string }
  /** Thứ tự mới (iid, phần tử đầu = lá trên cùng) cho các lá đang được xếp lại. */
  | { type: 'REORDER_FUTURE'; playerId: string; order: string[] }
  /** Đào Sâu: lấy lá trên cùng vừa xem hay bỏ qua để lấy lá kế tiếp. */
  | { type: 'DIG_CHOICE'; playerId: string; take: 'top' | 'next' }
  /** Dọn Rác: chọn 1 lá trên tay để xáo vào cọc. */
  | { type: 'GIVE_GARBAGE'; playerId: string; cardIid: string }
  | { type: 'LEAVE'; playerId: string };

export type GameActionType = GameAction['type'];

// ---------- Sự kiện ----------

export type GameEventType =
  | 'GAME_STARTED'
  | 'TURN_STARTED'
  | 'CARD_PLAYED'
  | 'ACTION_PENDING'
  | 'NOPE_PLAYED'
  | 'ACTION_RESOLVED'
  | 'CARD_DRAWN'
  | 'EXPLODING_KITTEN_REVEALED'
  | 'DEFUSE_USED'
  | 'KITTEN_REINSERTED'
  | 'BOMB_HELD'
  | 'BOMB_EXPLODED'
  | 'PLAYER_BLINDED'
  | 'PLAYER_UNBLINDED'
  | 'BOMBS_ON_TOP'
  | 'PLAYER_ELIMINATED'
  | 'FAVOR_REQUESTED'
  | 'CARD_TRANSFERRED'
  | 'FUTURE_SEEN'
  | 'FUTURE_ALTERED'
  | 'DECK_SHUFFLED'
  | 'DISCARD_RESHUFFLED'
  | 'TIMEOUT'
  | 'TURNS_ADDED'
  | 'TAKER_SET'
  | 'CARD_MARKED'
  | 'TOP_BOTTOM_SWAPPED'
  | 'BURY_STARTED'
  | 'DIG_STARTED'
  | 'DIG_CHOSEN'
  | 'GARBAGE_STARTED'
  | 'GARBAGE_GIVEN'
  | 'GARBAGE_COLLECTED'
  | 'IMPLODING_REVEALED'
  | 'PLAYER_IMPLODED'
  | 'HANDS_SWAPPED'
  | 'GAME_FINISHED';

export interface GameEvent {
  type: GameEventType;
  /** Dữ liệu công khai, gửi cho mọi người. */
  data: Record<string, unknown>;
  /** Dữ liệu riêng tư theo playerId, chỉ gửi cho đúng người đó (gộp đè lên data). */
  private?: Record<string, Record<string, unknown>>;
}

export interface EngineContext {
  rng: Rng;
  now: number;
}

export interface ApplyOptions {
  /** Nếu có, action bị từ chối khi state.version khác (chống action cũ / race). */
  expectedVersion?: number;
}

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

export interface Rng {
  /** Số nguyên ngẫu nhiên đều trong [0, maxExclusive). */
  int(maxExclusive: number): number;
}
