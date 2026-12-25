# Quy tắc cho agent — dự án Mèo Nổ

Game thẻ bài Mèo Nổ (Exploding Kittens) chơi trên trình duyệt, 2–5 người, có chơi với máy và chơi online.
Người dùng là người Việt: **trả lời, chữ trên giao diện và chú thích trong code đều bằng tiếng Việt**.
Cài đặt trên máy mới, chạy, tunnel, hiện trạng dự án và việc còn dở: xem [PROCESS.md](PROCESS.md).

## Cấu trúc (npm workspaces)

| Gói | Vai trò |
|---|---|
| `packages/engine` | Luật chơi thuần: reducer `applyAction(state, action, {rng, now})` + `tick` / `nextDeadline`, góc nhìn từng người `getPlayerView`, bot `chooseBotAction`. Không I/O, không DOM. |
| `packages/protocol` | Kiểu tin nhắn client ↔ server. |
| `packages/server` | Node + `ws`: `Hub` / `Room`, chạy engine, bot, máy chơi thay khi mất kết nối, lưu phiên vào `data/`. |
| `packages/worker` | Cloudflare Workers + Durable Object (`GameHub`): dùng lại `Hub` của `packages/server` với WebSocket Hibernation, lưu trạng thái vào SQLite và phục vụ client tĩnh (`wrangler.jsonc`). |
| `packages/client` | React 19 + Vite. Chơi với máy (`session/local.ts` chạy engine ngay trên trình duyệt) và online (`session/online.ts`). |

**Server là nguồn sự thật duy nhất.** Client chỉ hiển thị `PlayerView` và gửi ý định (`Intent`). Mọi luật (lá nào đánh được, mục tiêu hợp lệ…) lấy từ helper của engine (`view.ts`), **không tự viết lại luật ở client**.

## Lệnh

```bash
npm test            # vitest: engine + server
npm run build       # build engine + client, typecheck server + worker
npm start           # server :8787, phục vụ luôn client đã build
npm run dev:client  # Vite :5173 (hot reload)
npm run dev:server
npm run dev:cf      # chạy thử Cloudflare Worker + Durable Object trên máy
npm run deploy      # build và đẩy lên Cloudflare Workers (wrangler deploy)
npm run cf:types    # sinh lại type binding sau khi sửa wrangler.jsonc
```

- Typecheck nhanh client: `npx tsc --noEmit -p packages/client`.
- Sửa `engine`, `config/*.json` hoặc `server` thì **phải khởi động lại server**. Sửa client chỉ cần `npm run build` rồi tải lại trang.
- Bàn mẫu để thử giao diện (chỉ có ở bản dev): `http://localhost:5173/?sandbox=<tên>&bots=<số máy>`. Các tên có sẵn: `many`, `nope`, `target`, `blind`, `blindbomb`, `bomb`, `defuse`, `favor`, `seer`, `combo`, `cards`, `cards2`, `doom` (xem `client/src/screens/Sandbox.tsx`).

## Nguyên tắc viết code (bắt buộc)

1. **Luôn dùng lại hàm chung.** Trước khi viết mới, tìm xem đã có hàm hay component làm việc đó chưa. Logic xuất hiện **lần thứ 2** thì tách thành hàm hoặc component dùng chung, không chép.
2. **Phần dùng chung phải có base.** Component nền dùng chung, các màn hình chỉ ghép lại. Đừng tạo bản sao gần giống.
3. **Tách util khi cần.** Hàm tiện ích không gắn với một màn hình cụ thể thì đưa vào file util; mỗi file gom các hàm cùng chủ đề.
4. **Không dùng số hay chuỗi "ma thuật".** Giá trị dùng nhiều chỗ hoặc có ý nghĩa (ngưỡng px, thời gian ms, tỉ lệ…) thì đặt `const` có tên viết HOA kèm chú thích, ở đầu module hoặc file hằng số. Luật và thông số game nằm trong `engine/config/*.json`, không viết cứng ở code.
5. **Chú thích ngắn bằng tiếng Việt, giải thích *vì sao*.** Không chú thích *cái gì* khi code đã tự nói rõ.
6. Viết theo phong cách code xung quanh: cách đặt tên, mật độ chú thích, kiểu TS chặt (không `any` nếu tránh được).

### Đồ dùng chung đã có — dùng lại, đừng viết lại

| Nhu cầu | Ở đâu |
|---|---|
| Luật suy ra từ góc nhìn: `viewDef`, `isMyTurn`, `canPlaySingle`, `canNope`, `targetsFor`, `comboOptions`, `cardName`… | `engine/src/view.ts` |
| Helper trạng thái engine: `emit`, `getPlayer`, `takeFromHand`, `nextAlivePlayerId`… | `engine/src/context.ts` |
| Kiểm tra pha / quyền trong action | `engine/src/actions/guards.ts` |
| Hiệu ứng lá bài (registry) | `engine/src/effects/index.ts` |
| Báo hành động đã có hiệu lực (mọi hiệu ứng) | `emitResolved` trong `engine/src/effects/resolved.ts` |
| Lá bài, mặt sau, bụi sao | `client/src/game/Card.tsx` (`Card`, `CardBack`, `Sparks`) |
| Hình vẽ SVG (lá, avatar, mặt sau) — đã `memo` | `client/src/game/art.tsx` |
| Hộp thoại nền | `Modal` trong `client/src/game/Modals.tsx` |
| Ô cài đặt: nhóm, dòng, nút chọn, công tắc | `client/src/screens/Settings.tsx` (`SettingGroup`, `SettingRow`, `Pills`, `Toggle`) |
| Giờ theo server, dùng chung một bộ đếm giờ cho mọi đồng hồ | `useNow`, `secondsLeft` trong `client/src/game/useNow.ts` (**không tự `setInterval`**) |
| Đếm ngược: thanh / số giây | `client/src/game/Countdown.tsx`, `Seconds` trong `TableParts.tsx` |
| Avatar ghế + huy hiệu (bom, Che Mắt, ôm bom…), hiệu ứng Vả (`SlapFx`, `slapKey`) | `SeatAvatar`, `seatState`, `SlapFx` trong `TableParts.tsx`; tiếng tát `sfx.slap` |
| Toạ độ khi bàn chơi xoay 90° trên điện thoại | `client/src/game/stage.ts` (`toStageRect`, `toStagePoint`, `isRotated`) |
| Đo phần tử, lá bay, giảm chuyển động | `client/src/game/Flights.tsx` (`rectOf`, `FlightLayer`, `prefersReducedMotion`) |
| Kéo lá trong tay (lướt / kéo lên đánh / ấn giữ để xếp lại thứ tự) / kéo lá từ cọc | `client/src/game/useCardDrag.ts` (`ReorderHandlers`), `usePileDrag.ts` |
| Ngưỡng kéo, mép trên tay bài, chặn cuộn iOS, cuộn tay bài tới một lá | `client/src/game/pointer.ts` (`DRAG_THRESHOLD`, `handCardsTop`, `blockTouchScrollWhile`, `scrollHandTo`) |
| Gộp + sắp xếp tay bài | `groupHand` trong `client/src/game/hand.ts` |
| Nhãn dài (máy tính) / ngắn (điện thoại) | `Lbl` trong `client/src/game/Lbl.tsx` |
| Giữ màn hình sáng, báo trên tab | `useWakeLock`, `useTitleAlert` trong `client/src/game/useAttention.ts` |
| Tên người chơi, mô tả sự kiện | `client/src/game/describe.ts` |
| Âm thanh, rung | `client/src/game/sound.ts` (`sfx`, `haptic`, `noiseSource` có bộ đệm) |
| Nhận biết thiết bị: Zalo/Messenger, iPhone, Android, đã cài app | `client/src/utils/device.ts` |
| PWA: đăng ký service worker, nút cài app | `client/src/pwa.ts` (`setupPwa`, `usePwaInstall`), `screens/InstallApp.tsx` |

Util mới, không thuộc nhóm nào ở trên, đặt ở `client/src/utils/` (tạo thư mục khi cần). Hằng số dùng chung cho client đặt ở `client/src/constants.ts` (tạo khi cần).

## Thêm hoặc sửa lá bài

1. Định nghĩa lá trong `engine/config/cards.json`, số lượng trong `engine/config/deck.classic.json`.
2. Hiệu ứng là một file trong `engine/src/effects/`, đăng ký ở `effects/index.ts`. Kiểm tra hợp lệ ở `validate.ts`.
3. Dạy bot dùng lá ở `engine/src/bot.ts`.
4. Viết test trong `engine/test/`. Mô phỏng nhiều ván phải vẫn qua (bảo toàn số lá, không kẹt pha).
5. Client:
   - Vẽ hình ở `art.tsx`.
   - Viết câu mô tả sự kiện ở `describe.ts`.
   - Thêm hiệu ứng bay hoặc thông báo trong `GameTable.tsx` nếu cần.
   - Cập nhật luật chơi ở `RulesModal`.

## Giao diện — điện thoại là ưu tiên số 1

- Người chơi chủ yếu mở link trong **Zalo / Messenger trên iPhone**. Trình duyệt trong các app này khoá màn hình dọc, nên khi cầm dọc cả bàn chơi được **xoay 90° bằng CSS** (`html.rotated`).
  - Đo vị trí phải dùng `toStageRect` / `toStagePoint` hoặc `offset*`, **không dùng thẳng** `getBoundingClientRect` hay `clientX/Y`.
- Bố cục điện thoại dùng **một bộ quy tắc duy nhất** `html.compact …`. Lớp `compact` được bật (xem `stage.ts`) khi điện thoại xoay ngang thật **hoặc** khi bàn chơi đang xoay bằng CSS. **Không** viết lại quy tắc điện thoại trong `@media` hay dưới `html.rotated`. `html.rotated` chỉ dành cho bản thân việc xoay (`.game-stage`, chiều cao hộp thoại).
- Thao tác chạm:
  - Dùng pointer events.
  - Tự xử lý cuộn hoặc kéo khi bàn chơi đang xoay (vì `touch-action` hiểu theo trục màn hình thật).
  - Chặn `touchmove` khi đang kéo (iOS không luôn tôn trọng `touch-action`).
  - Phân biệt chạm nhẹ với kéo bằng ngưỡng px đặt thành hằng số.
- Kiểm tra mọi thay đổi giao diện ở 3 cỡ: điện thoại dọc `375×812` (tự xoay), điện thoại ngang `844×390` (hoặc `812×375`), máy tính.
- **Không dùng `scrollIntoView`** trong bàn chơi: nó cuộn cả các khung bên ngoài và đẩy lệch cả bàn (lá trong tay cố ý chìm dưới mép màn hình). Cuộn tay bài bằng `scrollHandTo`. Bàn chơi dùng `overflow: clip` để code không cuộn được.
- Thảm giữa bàn giữ cố định, không để thông báo làm thảm co giãn. Ưu tiên báo bằng hình (vầng sáng, huy hiệu trên avatar, con dấu trên lá) hơn là bảng chữ.

## PWA (cài như app)

- File tĩnh nằm ở `client/public/`: `manifest.webmanifest`, `sw.js`, các biểu tượng. Biểu tượng sinh bằng script PIL; muốn đổi hình thì vẽ lại cả 4 file với đúng kích thước.
- `sw.js`:
  - Trang HTML lấy từ mạng trước, mất mạng thì dùng bản đã lưu.
  - File `/assets/*` (tên có mã băm) lưu một lần rồi dùng lại mãi.
  - Không đụng tới `/ws`.
- Chỉ đăng ký service worker ở **bản build** (`import.meta.env.PROD`), bản dev không đăng ký.
- Đổi cách lưu bộ đệm (vd thêm loại file mới) thì **tăng `CACHE`** trong `sw.js` (`meo-no-v1` → `v2`) để máy người chơi xoá bộ đệm cũ.

## Hiệu năng

- Hiệu ứng chạy liên tục (`infinite`) **chỉ được đổi `transform` / `opacity`**. Muốn nhấp nháy bóng sáng thì đặt `box-shadow` tĩnh lên một lớp `::before`/`::after` rồi đổi `opacity` của lớp đó. Không tạo hiệu ứng trên `box-shadow`, `filter` hay kích thước.
- Hình SVG nặng (mặt lá, avatar) phải `memo`. So sánh theo mã lá vì `PlayerView` đến mới mỗi lần cập nhật.
- Màn hình hoặc phần lớn ít dùng thì tải động (`React.lazy` / `import()`), như `App.tsx` đang làm với bàn chơi và bộ sưu tập lá.

## Trước khi báo xong

1. `npx tsc --noEmit -p packages/client` và `npm test` (nếu đụng engine hoặc server).
2. `npm run build`.
3. Mở bàn mẫu `?sandbox=...` ở các cỡ màn hình liên quan, xem tận mắt (ảnh chụp hoặc đo DOM).
4. Nhắc người dùng có cần khởi động lại server hay chỉ cần tải lại trang.

## Không được

- Viết lại luật chơi ở client, hoặc tin dữ liệu client gửi lên mà server không kiểm tra lại.
- Sửa tay thư mục `dist/` hay `server/data/`.
- Chép code hoặc CSS thay vì tách phần dùng chung. Để lại hàm, CSS hay biến không còn dùng sau khi thay đổi.
