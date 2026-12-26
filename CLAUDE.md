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
- Bàn mẫu để thử giao diện (chỉ có ở bản dev): `http://localhost:5173/?sandbox=<tên>&bots=<số máy>`. Các tên có sẵn: `home` (màn chính, thêm `&notice=1`), `many`, `nope`, `target`, `blind`, `blindbomb`, `bomb`, `defuse`, `favor`, `seer`, `cards`, `cards2`, `doom` (xem `client/src/screens/Sandbox.tsx`).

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
| Hình vẽ SVG (lá, avatar, mặt sau) — đã `memo`; bom mèo đen dùng chung cho mọi lá bom (`CatBomb`), mắt tím Che Mắt (`HypnoEye`) | `client/src/game/art.tsx` |
| Hộp thoại nền | `Modal` trong `client/src/game/Modals.tsx` |
| Nút rời phòng / rời ván (viên thuốc hình cửa) | `ExitButton` trong `client/src/game/ExitButton.tsx` |
| Phòng chờ (online **và** chơi với máy — prop `local`; chủ phòng bấm ổ khoá đổi công khai, khoá / mở ghế để đổi số người tối đa — lệnh `set_room`), cấu hình máy local (`BOT_NAMES`, `LOCAL_ME_ID`, `SPEED_OPTIONS`) | `Lobby` trong `client/src/screens/Online.tsx`, `client/src/session/localConfig.ts` |
| Ô cài đặt: nhóm, dòng, nút chọn, công tắc | `client/src/screens/Settings.tsx` (`SettingGroup`, `SettingRow`, `Pills`, `Toggle`) |
| Giờ theo server, dùng chung một bộ đếm giờ cho mọi đồng hồ | `useNow`, `secondsLeft` trong `client/src/game/useNow.ts` (**không tự `setInterval`**) |
| Đếm ngược: thanh / số giây | `client/src/game/Countdown.tsx`, `Seconds` trong `TableParts.tsx` |
| Hiệu ứng mọi tác động lên cọc bài (xáo, rút đáy, đảo đầu đuôi, xem trước, xếp lại, chèn lá, bom chồng) | loại + thời lượng `client/src/game/pileFx.ts`, hình `PileFx` trong `TableParts.tsx`, tiếng `sfx.deck`, gọi qua `playPileFx` trong `GameTable.tsx`. **Thêm lá mới đụng tới cọc bài thì phải gắn hiệu ứng ở đây.** |
| Avatar ghế + huy hiệu (bom, Che Mắt, ôm bom…), hiệu ứng Vả (`SlapFx`, `slapKey`) | `SeatAvatar`, `seatState`, `SlapFx` trong `TableParts.tsx`; tiếng tát `sfx.slap` |
| Màn nằm ngang (tự xoay khi cầm dọc). **Mọi màn đều phải đặt trong `Stage`** để cả app một chiều; màn nội dung dài dùng `<Stage scroll>` | `Stage` trong `client/src/game/LandscapeStage.tsx` |
| Toạ độ khi bàn chơi xoay 90° trên điện thoại | `client/src/game/stage.ts` (`toStageRect`, `toStagePoint`, `isRotated`) |
| Đo phần tử, lá bay, giảm chuyển động | `client/src/game/Flights.tsx` (`rectOf`, `FlightLayer`, `prefersReducedMotion`) |
| Kéo lá trong tay (lướt / kéo lên đánh / ấn giữ để xếp lại thứ tự) / kéo lá từ cọc | `client/src/game/useCardDrag.ts` (`ReorderHandlers`), `usePileDrag.ts` |
| Ngưỡng kéo, mép trên tay bài, chặn cuộn iOS, cuộn tay bài tới một lá | `client/src/game/pointer.ts` (`DRAG_THRESHOLD`, `handCardsTop`, `blockTouchScrollWhile`, `scrollHandTo`) |
| Gộp + sắp xếp tay bài; chỗ giữ cho lá kéo từ cọc thả vào giữa tay (`NEW_CARD_SLOT`, `fillNewSlot`) | `client/src/game/hand.ts` |
| Nhãn dài (máy tính) / ngắn (điện thoại) | `Lbl` trong `client/src/game/Lbl.tsx` |
| Giữ màn hình sáng, báo trên tab | `useWakeLock`, `useTitleAlert` trong `client/src/game/useAttention.ts` |
| Tên người chơi, mô tả sự kiện | `client/src/game/describe.ts` |
| Âm thanh, rung | `client/src/game/sound.ts` (`sfx`, `haptic`, `noiseSource` có bộ đệm, đường ra êm `softInput` cho tiếng nổ / bị loại) |
| Nhạc nền (2 bài Bossa / 8-bit, đổi trong menu 🔊) | `client/src/game/music.ts` (`TRACKS`, `setMusicTrack`), menu ở `MusicToggle.tsx` |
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
- Màn nằm ngang rất rộng nhưng thấp: **xếp nội dung thành cột cạnh nhau cho vừa một màn**, tránh bắt người chơi cuộn dọc.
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

## Lỗi hay sai (đã từng gặp — đọc trước khi sửa)

- **Chen `case` mới vào giữa nhóm `case` dùng chung một `return`** (`server/src/validate.ts`, `hub.ts`): các lệnh phía trên nhóm sẽ rơi xuống nhánh mới và bị chặn (từng làm hỏng `quick_match`, `leave_room`). Đặt `case` có xử lý riêng **trước** nhóm.
- **Bỏ một cài đặt / tính năng mà chỉ bỏ giao diện**: phải dọn trọn đường đi — `RuleChoice` / `toOverrides` / `fromRules`, tin nhắn trong `protocol`, `validate.ts` (`sanitizeRules`), `hub.ts`, `room.ts`, test server, CSS, bàn mẫu trong `Sandbox.tsx`, danh sách bàn mẫu và bảng "Đồ dùng chung" ở file này.
- **Thêm trường vào `RoomInfo`**: phòng chờ chơi với máy tự dựng `RoomInfo` ở `screens/LocalSetup.tsx` — nhớ điền ở đó.
- **Rời ván online ≠ rời phòng**: rời ván là `step_away` (máy chơi thay, bấm "Vào chơi tiếp" để quay lại, không bị loại); rời phòng (`leave_room`) giữa ván mới bị loại. Đừng nhập hai đường này làm một.
- **Đổi chỗ nút ở góc bàn chơi**: bảng bật ra (vd `.sound-pop`) phải mở về phía còn chỗ, và nút ở góc trên phải rộng hơn thì xem lại `--seat-pad` của hàng đối thủ.
- **Thử ở trình duyệt mô phỏng**: đổi cỡ màn xong phải `window.dispatchEvent(new Event('resize'))` thì `html.rotated` / `html.compact` mới cập nhật. Lỗi Vite trong console ghi "from an earlier page load" là của lần tải cũ (lúc đang sửa dở), tải lại trang rồi xem lại.
- **Thử phòng online trên server dev xong phải rời phòng**, đừng để sót phòng công khai cho Ghép trận nhanh nhặt phải.
- **Hình vẽ phải là thiết kế riêng của game**: không chép nhân vật / chiêu thức / biểu tượng của tác phẩm có bản quyền (vd mắt Rinnegan, Rasengan) — lấy cảm hứng rồi vẽ khác hẳn.
- **Sửa engine hoặc server rồi deploy**: Worker dùng lại `Hub` của `packages/server`, nên mọi thay đổi server/protocol chỉ lên mạng sau `npm run deploy`; server dev cục bộ thì tự khởi động lại (`tsx watch`).

## Không được

- Viết lại luật chơi ở client, hoặc tin dữ liệu client gửi lên mà server không kiểm tra lại.
- Sửa tay thư mục `dist/` hay `server/data/`.
- Chép code hoặc CSS thay vì tách phần dùng chung. Để lại hàm, CSS hay biến không còn dùng sau khi thay đổi.
