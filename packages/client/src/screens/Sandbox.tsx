import { createGame, createGameConfig, getPlayerView, seededRng } from '@meo-no/engine';
import { useState } from 'react';
import { GameTable } from '../game/GameTable';
import { ReorderFuture } from '../game/Modals';
import { LocalSession } from '../session/local';
import { Home } from './Home';

/**
 * Màn giả lập CHỈ DÙNG KHI DEV (?sandbox=reorder): dựng ván bằng engine thật rồi đặt thẳng vào
 * một pha cần thử, để kiểm tra giao diện mà không phải chờ rút được lá ngẫu nhiên.
 */
export function Sandbox({ name }: { name: string }) {
  const [round, setRound] = useState(0);
  // Màn chính (không cần rời phòng đang ở): ?sandbox=home, thêm &notice=1 để xem dòng thông báo. Chỉ để xem — bấm nút nào cũng về trang thật
  if (name === 'home') return <Home name="Bạn" onName={() => {}} onAction={() => location.assign('/')} onlineAvailable notice={new URLSearchParams(location.search).has('notice') ? 'Bạn đã bị đưa ra khỏi phòng do mất kết nối quá lâu.' : undefined} />;
  const { state } = createGame(createGameConfig(), [{ id: 'me', name: 'Bạn' }, { id: 'bot', name: 'Bé Na' }], { gameId: 'sandbox', rng: seededRng(7), now: Date.now() });
  if (name === 'reorder') {
    const top = state.drawPile.slice(0, 5);
    state.phase = 'AWAITING_REORDER';
    state.reorder = { playerId: 'me', count: top.length, deadline: Date.now() + 600_000 };
    const view = getPlayerView(state, 'me');
    return (
      <div className="screen">
        <ReorderFuture
          key={round}
          view={view}
          offset={0}
          onConfirm={(order) => {
            console.info('[sandbox] thứ tự gửi đi:', order.map((iid) => top.find((c) => c.iid === iid)?.cardId).join(','));
            setRound((r) => r + 1);
          }}
        />
      </div>
    );
  }
  if (name === 'blind' || name === 'blindbomb' || name === 'target' || name === 'cards' || name === 'cards2' || name === 'nope' || name === 'doom' || name === 'favor' || name === 'seer' || name === 'defuse' || name === 'bomb' || name === 'many') return <TableSandbox name={name} />;
  return <div className="screen">Sandbox không biết "{name}"</div>;
}

/** Bàn chơi thật (LocalSession) được dựng sẵn vào một tình huống. */
function TableSandbox({ name }: { name: 'blind' | 'blindbomb' | 'target' | 'cards' | 'cards2' | 'nope' | 'doom' | 'favor' | 'seer' | 'defuse' | 'bomb' | 'many' }) {
  const [session] = useState(
    () =>
      new LocalSession({
        humanName: 'Bạn',
        botCount: Number(new URLSearchParams(location.search).get('bots')) || 2,
        rules: { timeouts: { turnMs: 0, defuseMs: 0, bombMs: 7000 } },
        devSetup: (s) => {
          s.currentPlayerId = 'you';
          if (name === 'blind') s.blinded = ['you'];
          if (name === 'target') {
            // Lượt mình, có Cướp Bài + Che Mắt để thử chọn mục tiêu bằng avatar
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = [...me.hand.slice(0, 3), { iid: 'sb-favor', cardId: 'favor' }, { iid: 'sb-blindfold', cardId: 'blindfold' }];
          }
          if (name === 'many') {
            // Tay bài rất nhiều lá, nhiều lá trùng → thử gộp chồng ×N và tự sắp xếp
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = ['defuse', 'attack', 'skip', 'nope', 'attack', 'favor', 'see_the_future', 'skip', 'defuse', 'shuffle', 'attack', 'nope', 'blindfold', 'skip', 'hold_bomb', 'reverse', 'draw_bottom', 'alter_the_future', 'targeted_attack', 'swap_hands', 'skip_all', 'mark'].map((id, i) => ({ iid: `sb-m${i}`, cardId: id }));
          }
          if (name === 'cards2') {
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = ['godcat', 'reveal_future', 'swap_hands', 'shuffle_now', 'clairvoyance'].map((id) => ({ iid: `sb-${id}`, cardId: id }));
          }
          if (name === 'nope') {
            // Bot đang có lượt biết lá trên cùng là bom → sẽ đánh Vả; mình cầm lá Chặn
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = [{ iid: 'sb-nope', cardId: 'nope' }, ...me.hand.slice(0, 3)];
            const bot = s.players.find((p) => p.id !== 'you')!;
            bot.hand = [{ iid: 'sb-attack', cardId: 'attack' }, ...bot.hand];
            const i = s.drawPile.findIndex((c) => c.cardId === 'exploding_kitten');
            s.drawPile.unshift(...s.drawPile.splice(i, 1));
            s.knownTopBombs = 1;
            s.currentPlayerId = bot.id;
          }
          if (name === 'seer') {
            // Bot kế tiếp sắp rút trúng Mèo Nổ; mình cầm Thấu Thị
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = [{ iid: 'sb-clairvoyance', cardId: 'clairvoyance' }, ...me.hand.slice(0, 3)];
            const i = s.drawPile.findIndex((c) => c.cardId === 'exploding_kitten');
            s.drawPile.unshift(...s.drawPile.splice(i, 1));
            s.currentPlayerId = s.players.find((p) => p.id !== 'you')!.id;
          }
          if (name === 'cards') {
            // Lượt mình, cầm đủ các lá mới; Mèo Hố Đen nằm trên cùng cọc
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = ['targeted_attack', 'personal_attack', 'ill_take_that', 'bury', 'dig_deeper', 'share_the_future', 'mark', 'garbage_collection', 'swap_top_bottom'].map((id) => ({ iid: `sb-${id}`, cardId: id }));
            const i = s.drawPile.findIndex((c) => c.cardId === 'imploding_kitten');
            if (i >= 0) s.drawPile.unshift(...s.drawPile.splice(i, 1));
          }
          if (name === 'blindbomb') {
            // Bị che, đang ôm bom nhờ Giữ Boom: đánh mò trúng Giữ Boom → bom đập, phải mò Gỡ Boom
            s.blinded = ['you'];
            const me = s.players.find((p) => p.id === 'you')!;
            const take = (id: string) => ({ iid: `sb-${id}`, cardId: id });
            me.hand = [take('hold_bomb'), take('exploding_kitten'), take('skip'), take('defuse'), take('nope')];
          }
          if (name === 'favor') {
            // Bot vừa Cướp Bài của mình: bàn tay mèo chìa ra chờ mình đưa lá
            const bot = s.players.find((p) => p.id !== 'you')!;
            s.currentPlayerId = bot.id;
            s.phase = 'AWAITING_FAVOR';
            s.favor = { actorId: bot.id, targetId: 'you', deadline: Date.now() + 15000 };
          }
          if (name === 'doom') {
            // Bom đang đập trên avatar mình mà không còn Gỡ Boom
            const me = s.players.find((p) => p.id === 'you')!;
            me.hand = me.hand.filter((c) => c.cardId !== 'defuse');
            const i = s.drawPile.findIndex((c) => c.cardId === 'exploding_kitten');
            const [kitten] = s.drawPile.splice(i, 1);
            s.phase = 'BOMB_TICKING';
            s.bomb = { playerId: 'you', kitten, deadline: Date.now() + 7000, resume: 'endTurn', reason: 'drawn' };
          }
          if (name === 'bomb') {
            const i = s.drawPile.findIndex((c) => c.cardId === 'exploding_kitten');
            const [kitten] = s.drawPile.splice(i, 1);
            s.phase = 'BOMB_TICKING';
            s.bomb = { playerId: 'you', kitten, deadline: Date.now() + 7000, resume: 'endTurn', reason: 'drawn' };
          }
          if (name === 'defuse') {
            const i = s.drawPile.findIndex((c) => c.cardId === 'exploding_kitten');
            const [kitten] = s.drawPile.splice(i, 1);
            s.phase = 'DEFUSE_PLACEMENT';
            s.defuse = { playerId: 'you', kitten, deadline: null, resume: 'endTurn' };
          }
        },
      }),
  );
  return <GameTable session={session} onExit={() => location.assign('/')} onBackToLobby={() => location.assign('/')} />;
}
