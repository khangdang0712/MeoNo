import { lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Modal } from './game/Modals';
import { InAppNotice } from './screens/InAppNotice';
import { MusicToggle } from './game/MusicToggle';
import { Home, type HomeAction } from './screens/Home';
import { LocalSetup } from './screens/LocalSetup';
import { CreateRoom, JoinRoom, Lobby } from './screens/Online';
import { toOverrides } from './screens/RuleOptions';
import type { LocalSession } from './session/local';
import { getOnlineClient, storageKey } from './session/online';

type Screen = 'home' | 'local-setup' | 'local-game' | 'create' | 'join' | 'gallery';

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
  const online = getOnlineClient(() => nameRef.current.trim() || 'Mèo ẩn danh');
  const os = useSyncExternalStore(online.subscribeState, online.getState);
  const snap = useSyncExternalStore(online.subscribe, online.getSnapshot);
  const [notice, setNotice] = useState<string | undefined>();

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

  const onlineContext = !!os.room || screen === 'create' || screen === 'join';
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

  if (screen === 'gallery') return <Gallery onBack={() => goHome()} />;
  // Màn giả lập để kiểm tra giao diện — chỉ có khi chạy dev, bị loại khỏi bản build
  if (import.meta.env.DEV && params.get('sandbox')) return <Sandbox name={params.get('sandbox')!} />;

  // ----- Chế độ local -----
  if (screen === 'local-game' && local)
    return <GameTable session={local} onExit={() => goHome()} onPlayAgain={() => local.restart()} playAgainLabel="Chơi ván mới" exitLabel="Về trang chủ" />;
  if (screen === 'local-setup')
    return (
      <LocalSetup
        onBack={() => goHome()}
        onStart={(bots, rules, speed) => {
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
    // Ván kết thúc → bảng kết quả hiện vài giây rồi server tự đưa cả phòng về phòng chờ
    const showTable = room.status !== 'LOBBY';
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
            onPlayAgain={() => {
              if (room.status === 'FINISHED') online.returnToLobby();
            }}
            playAgainLabel="Về phòng chờ"
            lobbyAt={room.lobbyAt}
          />
          {errorModal}
        </>
      );
    return (
      <>
        {banner}
        <InAppNotice />
        <MusicToggle className="music-fab" />
        <Lobby
          room={room}
          myId={os.playerId}
          onReady={(r) => online.setReady(r)}
          onStart={() => online.start()}
          onAddBot={() => online.addBot()}
          onRemoveBot={(id) => online.removeBot(id)}
          onRules={(rules) => online.setRules(rules)}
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
    if (a === 'create') setScreen('create');
    if (a === 'join') setScreen('join');
    if (a === 'quick') online.quickMatch();
    if (a === 'gallery') setScreen('gallery');
  };

  return (
    <>
      {banner}
      <InAppNotice />
      <MusicToggle className="music-fab" />
      {screen === 'create' ? (
        <CreateRoom onBack={() => goHome()} onCreate={(max, isPublic, rules) => online.createRoom(max, isPublic, rules)} />
      ) : screen === 'join' ? (
        <JoinRoom initialCode={roomParam} onBack={() => goHome()} onJoin={(code) => online.joinRoom(code)} />
      ) : (
        <Home name={name} onName={setName} onAction={onHome} onlineAvailable={os.conn === 'open'} notice={notice} />
      )}
      {errorModal}
    </>
  );
}
