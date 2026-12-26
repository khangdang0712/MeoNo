# Mèo Nổ — game thẻ bài online 2–5 người

Bản dựng game Mèo Nổ theo tài liệu thiết kế `duuduu_village_mafia_kittens_game_design.md`. Có chơi với máy trên trình duyệt và chơi online nhiều người, với **server là nguồn sự thật duy nhất**.

> Tên lá, bố cục lá bài và bàn chơi được đối chiếu với ảnh chụp game Làng DuuDuu mà người dùng cung cấp. Ảnh **không có chữ mô tả luật**, nên hiệu ứng của từng lá là bộ luật nền tự cấu hình (cột "Hiệu ứng" bên dưới), có thể khác bản gốc. Mọi hình minh họa được vẽ mới bằng SVG, không dùng asset của DuuDuu hay Exploding Kittens.

## Chạy nhanh

Yêu cầu: Node ≥ 20 (đã thử với Node 24), npm ≥ 10.

```bash
npm install
```

```bash
npm run build
```

```bash
npm start
```

Mở `http://localhost:8787`. Server phục vụ luôn client đã build, WebSocket nằm ở `/ws`.

**Chế độ phát triển** (hot reload) — chạy hai lệnh ở hai terminal:

```bash
npm run dev:server
```

```bash
npm run dev:client
```

Mở `http://localhost:5173`; Vite chuyển tiếp `/ws` sang server ở cổng 8787.

**Thử nhiều người chơi trên một máy:** mở các tab với `?p=1`, `?p=2`… (mỗi giá trị là một danh tính riêng). Có thể gửi liên kết mời dạng `?room=MÃPHÒNG`. Xem toàn bộ bộ bài tại `?gallery`.

**Test:**

```bash
npm test
```

### Biến môi trường của server

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | 8787 | Cổng HTTP + WebSocket |
| `DATA_DIR` | `packages/server/data` | Nơi lưu trạng thái (để rỗng = không lưu) |
| `STATIC_DIR` | `packages/client/dist` | Client đã build |
| `FORFEIT_AFTER_MS` | 90000 | Mất kết nối giữa ván quá lâu → xử thua |
| `LOBBY_GRACE_MS` | 30000 | Mất kết nối ở phòng chờ quá lâu → rời phòng |
| `RESTART_GRACE_MS` | 20000 | Sau khi restart, mọi đồng hồ đang chạy được gia hạn tối thiểu |

## Cấu trúc

```
packages/
  engine/     Luật chơi thuần TypeScript, không phụ thuộc UI/mạng
    config/   cards.json (định nghĩa lá), deck.classic.json (số lượng), rules.default.json (luật)
    src/      setup, turn, bombs, actions/*, effects/* (mỗi hiệu ứng một file), view (chiếu riêng tư), bot
    test/     125 test: từng hiệu ứng, chuỗi Chặn, Mèo Nổ/Gỡ/Giữ Boom, rời ván, timeout, mô phỏng 360 ván
  protocol/   Kiểu message WebSocket dùng chung client/server
  server/     Node + ws: phòng, lobby, ghép trận, guest session, reconnect, lưu đĩa, bot phía server
    test/     22 test tích hợp với WebSocket thật
  client/     React + Vite: trang chủ, tạo/vào phòng, phòng chờ, bàn chơi, bộ sưu tập bài
```

## Kiến trúc và đồng bộ

- **Engine thuần:** `applyAction(state, action, {rng, now}) → {state, events}` và `tick(state, now)` cho timeout. State là JSON, nên lưu đĩa và gửi qua mạng được. Mọi luật kiểm tra ở đây; vi phạm thì ném `RuleError` có mã lỗi.
- **Server authoritative:** client chỉ gửi *ý định* (`{t:'action', requestId, expectedVersion, action}`). Server áp vào engine, rồi gửi cho **từng người** một snapshot đã chiếu riêng (`getPlayerView`), kèm event đã lọc phần riêng tư. Không bao giờ gửi chồng rút hay bài của người khác.
- **Chống gian lận và lệch trạng thái:**
  - `requestId`: gửi lặp thì nhận lại đúng kết quả cũ, không xử lý lần hai.
  - `expectedVersion`: action cũ bị từ chối (`STALE_VERSION`).
  - Lá Chặn dùng `actionId + depth`, để hai người Chặn cùng lúc không vô tình hủy lẫn nhau.
  - Mỗi lô event có `seq`; client bỏ qua message cũ. Vì message nào cũng chứa snapshot đầy đủ, mất một message cũng không lệch trạng thái.
  - Xáo bài bằng `crypto.getRandomValues` phía server.
- **Kết nối lại:**
  - Danh tính là token khách lưu trong trình duyệt. Kết nối lại bằng token thì nhận ngay snapshot mới nhất.
  - Mất kết nối giữa ván quá `FORFEIT_AFTER_MS` thì bị xử là rời ván. Đến lượt người đang mất kết nối thì đồng hồ lượt tự rút bài cho họ.
- **Server restart:** phòng, ván đang chơi và session được ghi nguyên tử vào `DATA_DIR/state.json`. Khi khởi động lại, server khôi phục, gia hạn các đồng hồ và chờ người chơi kết nối lại. Kết quả mỗi ván ghi vào `results.jsonl`, event log từng ván ghi vào `games/<gameId>.jsonl`.

Ánh xạ pha với tài liệu: `ACTION_WINDOW` (TURN_START/ACTION_WINDOW), `REACTION_WINDOW` (chờ Chặn), `AWAITING_FAVOR`, `AWAITING_REORDER`, `DEFUSE_PLACEMENT` (DEFUSE_WINDOW), `GAME_OVER`. Các bước DRAW/EXPLODING_CHECK/ELIMINATION/NEXT_TURN diễn ra tức thời và phát event.

## Bộ bài mặc định (74 lá)

Số lượng là **số mẫu**, sửa trong `deck.classic.json`. Logic không hard-code số lượng. Cột "Ảnh" = tên lá đã thấy trong ảnh chụp game thật.

| Lá | id | Số lá | Ảnh | Hiệu ứng (bộ luật nền) |
|---|---|---|---|---|
| Mèo Nổ (KABOOM) | `exploding_kitten` | 4 | ✓ | Rút phải: Giữ Boom → Gỡ Boom → bị loại. Số lá trong ván = số người − 1 |
| Gỡ Boom | `defuse` | 6 | ✓ | Tự dùng khi rút phải bom; bí mật đặt bom lại vị trí tùy chọn |
| Giữ Boom | `hold_bomb` | 2 | — | Lá bị động: ôm bom trên tay mà không nổ (1 lá = 1 quả). Mất lá khi đang ôm → nổ/gỡ. Cọc hết → bom về cọc, lá Giữ Boom bị bỏ |
| Chặn! | `nope` | 5 | — | Hủy hành động vừa đánh; Chặn được cả lá Chặn; cửa sổ phản hồi có đếm giờ |
| Vả 1 Cái / Vả 2 Cái | `attack` / `attack_2` | 3 / 4 | ✓ | Hết lượt không rút; người sau phải thực hiện 1 / 2 lượt, **cộng dồn** số lượt còn nợ |
| Qua Lượt | `skip` | 4 | ✓ | Bỏ một lượt không rút |
| Đổi Chiều | `reverse` | 4 | ✓ | Đảo chiều vòng chơi và bỏ một lượt |
| Rút Lá Đít | `draw_bottom` | 4 | ✓ | Kết thúc lượt bằng cách rút lá dưới cùng |
| Boom Nguyên Tử | `atomic_bomb` | 2 | — | Đưa mọi Mèo Nổ trong cọc lên trên cùng (phần còn lại được xáo), rồi hết lượt. Cả bàn thấy "💣×N trên cùng" |
| Cướp Bài | `favor` | 4 | ✓ | Chọn người chơi; người đó tự chọn một lá đưa cho bạn |
| Xáo Bài | `shuffle` | 4 | — | Xáo cọc bài |
| Tiên Tri (3 lá) / (5 lá) | `see_the_future` / `see_the_future_5` | 4 / 2 | ✓ / — | Bí mật xem 3 / 5 lá trên cùng |
| Xếp Lại (5 lá) | `alter_the_future` | 2 | — | Bí mật xem và sắp xếp lại 5 lá trên cùng |
| 5 lá mèo thường | `cat_*` | 5 × 4 | — | Không có trong bộ bài hiện tại (luật combo cặp/bộ ba tắt, giao diện không còn chỗ bật) |

Thêm lá mới gồm ba bước: (1) thêm định nghĩa vào `cards.json`, (2) nếu cần hiệu ứng mới thì thêm handler trong `engine/src/effects/` và đăng ký vào `effects/index.ts`, (3) thêm hình theo `artKey` trong `client/src/game/art.tsx`. `validateConfig` sẽ báo lỗi nếu cấu hình sai.

### Luật đáng chú ý (đều cấu hình được trong `rules.default.json` hoặc khi tạo phòng)

- Chia bài: mỗi người 1 Gỡ Boom + 7 lá; Mèo Nổ = số người − 1; Gỡ Boom thừa trộn vào cọc.
- Chặn: bật, cửa sổ phản hồi 4 giây; mọi người bỏ qua thì đóng sớm. Người không có lá Chặn được client tự bỏ qua.
- Đồng hồ: lượt 45 giây (hết giờ tự rút), đưa bài 15 giây, đặt bom 15 giây, xếp lại 20 giây.
- Cọc bài hết: xáo lại chồng bài đã đánh, **trừ** Mèo Nổ đã nổ và các lá Gỡ/Giữ Boom đã dùng. Nhờ vậy ván luôn kết thúc: mô phỏng cho thấy dài nhất khoảng 400 bước.
- Rời ván giữa chừng = bị loại (LEFT). Mọi lựa chọn đang chờ người đó được tự hoàn tất để ván không kẹt.

## Test so với checklist trong tài liệu (mục 12)

| Nhóm | Bao phủ bởi |
|---|---|
| Setup: 2/5 người, vượt giới hạn, chia bài, số Mèo Nổ, chỉ thấy bài mình | `engine/test/setup.test.ts`, `server/test/online.test.ts` (phòng 2/5 người, ROOM_FULL, kiểm tra từng byte gửi xuống không chứa bài người khác) |
| Lượt: đúng/sai lượt, rút kết thúc lượt, Qua Lượt, Vả + lượt bổ sung, lá không thuộc tay | `turn.test.ts`, `new-cards.test.ts` |
| Mèo Nổ/Gỡ Boom: cứu, bị loại, trừ Gỡ Boom, vị trí hợp lệ, không lộ vị trí, người bị loại không hành động | `exploding.test.ts`, `bombs.test.ts` |
| Realtime: cùng thứ tự event, không cộng/trừ bài hai lần, reconnect, chống gửi lặp, action cũ, request đồng thời | `online.test.ts` |
| Tình huống đặc biệt: thoát khi có lượt, mất mạng, chủ phòng thoát, hết giờ Chặn/đặt bom, cọc hết, server restart | `leave-timeout.test.ts`, `online.test.ts` |
| End game: một người sống, người thắng đúng, kết quả giống mọi client, chơi lại | `exploding.test.ts`, `online.test.ts` (ván đầy đủ 5 người thật, ván 2 người + 2 máy rồi chơi lại) |
| Bất biến tổng quát | `simulation.test.ts`: 360 ván bot với 6 biến thể luật, kiểm tra bảo toàn số lá, đủ bom để ván kết thúc, không ai ôm quá số Giữ Boom, thông tin "bom trên cùng" luôn đúng |

## Giới hạn hiện tại

- Hiệu ứng các lá thấy trong ảnh là **giả định**: Vả = Tấn Công cộng dồn, Cướp Bài = Xin Bài, Rút Lá Đít = rút dưới cùng. Khi có mô tả luật chính xác, chỉnh trong `cards.json` hoặc handler tương ứng.
- Chưa có tài khoản, xếp hạng, chat hay emoji (nằm ngoài phạm vi MVP của tài liệu). Nút 💬 trên bàn mở nhật ký ván.
- Lưu trữ là file JSON một tiến trình. Muốn chạy nhiều instance cần thay `persistence.ts` bằng DB/Redis.
- Bot dùng heuristic đơn giản, chỉ dựa trên thông tin công khai và trí nhớ của chính nó (Tiên Tri/Xếp Lại).
