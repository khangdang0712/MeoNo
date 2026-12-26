import { Stage } from './game/LandscapeStage';
import { lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal } from './game/Modals';
import { MusicToggle } from './game/MusicToggle';
import { Home, type HomeAction } from './screens/Home';
import { LocalSetup, type LocalSetupValue } from './screens/LocalSetup';
import { JoinRoom, Lobby } from './screens/Online';
import { toOverrides } from './screens/RuleOptions';
import type { LocalSession } from './session/local';
import { getOnlineClient, storageKey } from './session/online';

type Screen = 'home' | 'local-setup' | 'local-game' | 'join' | 'gallery';

function loadName(): string {
  try {
    return localStorage.getItem(storageKey('name')) ?? '';
  } catch {
    return '';
  }
}

// Tải dần: trang chủ mở nhanh (nhất là trong Zalo / mạng yếu); bàn chơi, bộ sưu tập lá, máy chơi chỉ tải khi cần
const loadTable = () => import('./game/GameTable');
const GameTable = lazy(() => loadTable().then((m) => ({ default: m.GameTable })));
const Gallery = lazy(() => import('./screens/Gallery').then((m) => ({ default: m.Gallery })));
const Sandbox = lazy(() => import('./screens/Sandbox').then((m) => ({ default: m.Sandbox })));
const loadLocal = () => import('./session/local');
// Máy rảnh thì tải sẵn bàn chơi + máy chơi → bấm vào ván là có ngay
const idle = (cb: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 3000 }) : setTimeout(cb, 1500));
idle(() => {
  void loadTable();
  void loadLocal();
});

const params = new URLSearchParams(location.search);
const roomParam = params.get('room')?.toUpperCase() ?? '';

export function App() {
  const [screen, setScreen] = useState<Screen>(roomParam ? 'join' : params.has('gallery') ? 'gallery' : 'home');
  const [name, setName] = useState(loadName);
  const nameRef = useRef(name);
  nameRef.current = name;
  const [local, setLocal] = useState<LocalSession | null>(null);
  /** Thiết lập ván chơi với máy gần nhất — rời ván về phòng chờ thì giữ nguyên số máy, luật, tốc độ. */
  const lastLocal = useRef<LocalSetupValue | undefined>(undefined);
  const online = getOnlineClient(() => nameRef.current.trim() || 'Mèo ẩn danh');
  const os = useSyncExternalStore(online.subscribeState, online.getState);
  const snap = useSyncExternalStore(online.subscribe, online.getSnapshot);
  const [notice, setNotice] = useState<string | undefined>();
  /** Online: đã rời bàn giữa ván (máy chơi thay) → ở phòng chờ tới khi bấm Vào chơi tiếp hoặc ván kết thúc. */
  const [waitInLobby, setWaitInLobby] = useState(false);
  const roomStatus = os.room?.status;
  // Cả phòng đã về phòng chờ (hoặc đã rời phòng) → thôi trạng thái chờ
  useEffect(() => {
    if (roomStatus !== 'PLAYING' && roomStatus !== 'FINISHED') setWaitInLobby(false);
  }, [roomStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey('name'), name);
    } catch {
      /* bỏ qua */
    }
  }, [name]);

  // Đổi tên → báo server (sau khi người dùng ngừng gõ)
  useEffect(() => {
    const t = setTimeout(() => online.rename(), 600);
    return () => clearTimeout(t);
  }, [name, online]);

  useEffect(() => {
    if (os.leftReason === 'kicked') setNotice('Bạn đã bị đưa ra khỏi phòng do mất kết nối quá lâu.');
    if (os.leftReason === 'closed') setNotice('Phòng đã đóng.');
  }, [os.leftReason]);

  const goHome = (n?: string) => {
    local?.stop();
    setLocal(null);
    setNotice(n);
    setScreen('home');
    if (roomParam) history.replaceState(null, '', location.pathname + location.search.replace(/[?&]room=[^&]*/, '').replace(/^&/, '?'));
  };

  const onlineContext = !!os.room || screen === 'join';
  const banner = !onlineContext ? null : os.conn === 'reconnecting' || os.conn === 'connecting' ? (
      <div className="conn-banner">Mất kết nối — đang kết nối lại…</div>
    ) : os.conn === 'replaced' ? (
      <div className="conn-banner">
        Phiên này đang mở ở tab khác.{' '}
        <button className="btn btn-ghost" onClick={() => online.reconnectNow()}>
          Dùng ở đây
        </button>
      </div>
    ) : null;

  const errorModal = os.error && (
    <Modal title="Không thực hiện được" onClose={() => online.clearError()}>
      <p>{os.error.message}</p>
      <button className="btn btn-primary btn-block" onClick={() => online.clearError()}>
        OK
      </button>
    </Modal>
  );

  if (screen === 'gallery')
    return (
      <Stage scroll>
        <Gallery onBack={() => goHome()} />
      </Stage>
    );
  // Màn giả lập để kiểm tra giao diện — chỉ có khi chạy dev, bị loại khỏi bản build
  if (import.meta.env.DEV && params.get('sandbox')) return <Sandbox name={params.get('sandbox')!} />;

  // ----- Chế độ local -----
  if (screen === 'local-game' && local)
    return (
      <GameTable
        session={local}
        onExit={() => goHome()}
        onBackToLobby={() => {
          local.stop();
          setLocal(null);
          setScreen('local-setup');
        }}
        onPlayAgain={() => local.restart()} playAgainLabel="Chơi ván mới"
        exitLabel="Về trang chủ"
      />
    );
  if (screen === 'local-setup')
    return (
      <LocalSetup
        name={name}
        initial={lastLocal.current}
        onBack={() => goHome()}
        onStart={(bots, rules, speed) => {
          lastLocal.current = { bots, rules, speed };
          void loadLocal().then(({ LocalSession }) => {
            setLocal(new LocalSession({ humanName: name.trim() || 'Bạn', botCount: bots, rules: toOverrides(rules), speed }));
            setScreen('local-game');
          });
        }}
      />
    );

  // ----- Chế độ online: phòng do server quyết định -----
  const room = os.room;
  if (room) {
    const view = snap.view;
    // Ván kết thúc → bảng kết quả hiện vài giây rồi server tự đưa cả phòng về phòng chờ.
    // Rời bàn giữa ván: chờ ở phòng chờ, máy chơi thay mình; bấm "Vào chơi tiếp" để quay lại bàn.
    const showTable = room.status !== 'LOBBY' && !waitInLobby;
    if (showTable && view)
      return (
        <>
          {banner}
          <GameTable
            session={online}
            roomCode={room.code}
            onExit={() => {
              online.leaveRoom();
              goHome();
            }}
            onBackToLobby={() => {
              if (room.status === 'FINISHED') online.returnToLobby();
              else {
                online.stepAway(true);
                setWaitInLobby(true);
              }
            }}
            onPlayAgain={() => {
              if (room.status === 'FINISHED') online.returnToLobby();
            }}
            playAgainLabel="Về phòng chờ"
            leaveNote="Máy sẽ chơi thay bạn trong lúc bạn ở phòng chờ. Muốn chơi lại thì bấm “Vào chơi tiếp” ở phòng chờ."
            lobbyAt={room.lobbyAt}
          />
          {errorModal}
        </>
      );
    return (
      <>
        {banner}
        <Lobby
          room={room}
          myId={os.playerId}
          onWatch={
            room.status !== 'LOBBY' && view
              ? () => {
                  online.stepAway(false);
                  setWaitInLobby(false);
                }
              : undefined
          }
          onReady={(r) => online.setReady(r)}
          onStart={() => online.start()}
          onAddBot={() => online.addBot()}
          onRemoveBot={(id) => online.removeBot(id)}
          onRules={(rules) => online.setRules(rules)}
          onRoom={(change) => online.setRoom(change)}
          onLeave={() => {
            online.leaveRoom();
            goHome();
          }}
        />
        {errorModal}
      </>
    );
  }

  const onHome = (a: HomeAction) => {
    setNotice(undefined);
    if (a === 'local') setScreen('local-setup');
    if (a === 'create') online.createRoom();
    if (a === 'join') setScreen('join');
    if (a === 'quick') online.quickMatch();
    if (a === 'gallery') setScreen('gallery');
  };

  return (
    <>
      {banner}
      {/* Màn chính có nút 🔊 riêng trên thanh góc; vào phòng dùng nút nổi (trong sân khấu để xoay cùng màn) */}
      {screen === 'join' ? (
        <Stage>
          <MusicToggle className="music-fab" />
          <JoinRoom initialCode={roomParam} onBack={() => goHome()} onJoin={(code) => online.joinRoom(code)} />
        </Stage>
      ) : (
        <Home name={name} onName={setName} onAction={onHome} onlineAvailable={os.conn === 'open'} notice={notice} />
      )}
      {errorModal}
    </>
  );
}
