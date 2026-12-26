# Quy trình chuyển dự án Mèo Nổ sang máy khác

Tài liệu này dành cho việc mang dự án sang máy mới rồi chạy và phát triển tiếp. Đọc từ trên xuống, mỗi bước có lệnh copy chạy được.

> Quy tắc viết code cho agent (Claude Code, Codex…) nằm ở [CLAUDE.md](CLAUDE.md). Hướng dẫn chơi và luật nằm ở [README.md](README.md).

---

## 0. Tóm tắt nhanh

| Máy cũ | Máy mới |
|---|---|
| 1. Sao lưu code (git push **hoặc** nén thư mục) | 1. Cài Node ≥ 20 (khuyên dùng 24) |
| 2. Sao lưu `packages/server/data/` nếu muốn giữ phòng và lịch sử ván | 2. Lấy code về, chép lại `data/` (nếu có) |
| 3. (Tuỳ chọn) chép bộ nhớ Claude Code | 3. `npm install` → `npm run build` → `npm test` → `npm start` |
| | 4. Mở `http://localhost:8787`. Muốn chơi qua Internet thì chạy `cloudflared` (mục 4) |

Máy hiện tại đã chạy thử với: **Node v24.21.0, npm 11.19.0, cloudflared 2026.10.0**, hệ điều hành Linux.

---

## 1. Trên máy cũ: sao lưu

> Code đã được đưa lên GitHub: **<https://github.com/khangdang0712/MeoNo>** (nhánh `main`). Trước khi rời máy cũ, đẩy nốt các thay đổi mới nhất (cách A). Dữ liệu phòng (`server/data`) không có trên git; muốn giữ thì chép riêng (mục 1.3).

### Cách A: đưa lên Git (khuyên dùng, giữ được lịch sử thay đổi)

Repo đã nối sẵn với `origin` = `https://github.com/khangdang0712/MeoNo`. Mỗi lần muốn đẩy thay đổi mới, chạy trong thư mục dự án:

```bash
git add -A
```

```bash
git commit -m "Mô tả thay đổi"
```

```bash
git push
```

`.gitignore` đã loại sẵn `node_modules`, `dist`, `packages/server/data` và `*.log`. Dữ liệu phòng **không** lên git; muốn giữ thì làm thêm mục 1.3.

### Cách B: nén thư mục (không cần tài khoản git)

Chạy ở thư mục **cha** của `meo-no`. Lệnh này bỏ qua phần tải lại được (`node_modules`, `dist`):

```bash
tar --exclude='node_modules' --exclude='dist' -czf meo-no.tar.gz meo-no
```

File nén chỉ vài MB, chép sang máy mới bằng USB, Google Drive, `scp`… tuỳ ý. Mặc định file nén **có kèm** `packages/server/data` (xem 1.3).

### 1.3. Dữ liệu server (tuỳ chọn)

`packages/server/data/` (khoảng 1MB) chứa:

- `state.json`: các phòng và phiên đang mở (người chơi vào lại được sau khi server khởi động lại).
- `results.jsonl`: lịch sử kết quả các ván.
- `games/`: nhật ký từng ván.

Không cần thì bỏ qua: server mới sẽ tự tạo lại thư mục trống. Có cần thì chép nguyên thư mục này sang đúng vị trí đó trên máy mới.

### 1.4. Bộ nhớ của Claude Code (tuỳ chọn)

Các quy tắc quan trọng đã nằm trong `CLAUDE.md` nên **không bắt buộc**. Nếu muốn mang theo bộ nhớ (vd nguyên tắc "luôn dùng hàm chung, base, util, const"), chép thư mục:

```bash
ls ~/.claude/projects/
```

Tìm thư mục ứng với đường dẫn dự án (hiện là `-home-dev01-claude-session-backup`), chép thư mục `memory/` bên trong sang chỗ tương ứng trên máy mới. Trên máy mới, tên thư mục ứng với đường dẫn mới của dự án.

---

## 2. Trên máy mới: cài đặt

### 2.1. Công cụ cần có

- **Node.js ≥ 20** (khuyên dùng 24 LTS) kèm npm ≥ 10: <https://nodejs.org> hoặc `nvm`.
- **git**, nếu dùng cách A.
- **cloudflared**, nếu muốn cho bạn bè chơi qua Internet (mục 4).

Kiểm tra:

```bash
node -v
```

```bash
npm -v
```

### 2.2. Lấy code về

Cách A (git):

```bash
git clone https://github.com/khangdang0712/MeoNo.git meo-no
```

Cách B (file nén):

```bash
tar -xzf meo-no.tar.gz
```

Sau đó vào thư mục dự án:

```bash
cd meo-no
```

### 2.3. Cài thư viện, build, kiểm tra

```bash
npm install
```

```bash
npm run build
```

```bash
npm test
```

`npm test` phải qua hết: hiện tại là **194 test engine + 28 test server**. Có test hỏng nghĩa là môi trường chưa đúng; thường do Node quá cũ.

---

## 3. Chạy

### 3.1. Chạy để chơi

```bash
npm start
```

Mở `http://localhost:8787`. Server vừa phục vụ giao diện đã build, vừa chạy WebSocket ở `/ws`.

- **Cùng mạng Wi-Fi**: các máy khác mở `http://<IP-máy-này>:8787`. Xem IP bằng `ip addr` (Linux), `ipconfig` (Windows) hoặc `ifconfig` (macOS). Nhớ mở cổng 8787 trên tường lửa nếu có.
- **Cổng 8787 đang bận**: chạy ở cổng khác:

```bash
PORT=8788 npm start
```

### 3.2. Chạy để phát triển (tự tải lại khi sửa code)

Chạy server và client ở **hai terminal riêng**:

```bash
npm run dev:server
```

```bash
npm run dev:client
```

Mở `http://localhost:5173`. Vite tự chuyển tiếp `/ws` sang server ở 8787.

- Bàn mẫu để thử giao diện (chỉ có ở chế độ dev): `http://localhost:5173/?sandbox=many&bots=4`. Danh sách bàn mẫu xem trong `CLAUDE.md`.
- Sửa `packages/engine`, `engine/config/*.json` hoặc `packages/server` thì phải **khởi động lại server**. Sửa client chỉ cần tải lại trang (khi dev) hoặc `npm run build` (khi chạy `npm start`).

### 3.3. Biến môi trường của server

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `8787` | Cổng HTTP/WebSocket |
| `HOST` | `0.0.0.0` | Địa chỉ lắng nghe (mặc định cho cả mạng LAN vào) |
| `DATA_DIR` | `packages/server/data` | Nơi lưu phòng và kết quả; để rỗng thì không lưu |
| `STATIC_DIR` | `packages/client/dist` | Thư mục giao diện đã build |
| `AUTOPILOT_AFTER_MS` | `5000` | Mất kết nối giữa ván quá ngần này thì máy chơi thay |
| `LOBBY_GRACE_MS` | `30000` | Mất kết nối ở phòng chờ quá ngần này thì bị đưa ra khỏi phòng |
| `FORFEIT_AFTER_MS` | `90000` | Mất kết nối giữa ván quá ngần này thì bị xử thua |
| `RESTART_GRACE_MS` | `20000` | Ân hạn cho người chơi kết nối lại sau khi server khởi động lại |

---

## 4. Cho bạn bè chơi qua Internet (Cloudflare Tunnel)

Cài `cloudflared`: <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/>. Rồi, **trong lúc `npm start` đang chạy**, mở terminal khác:

```bash
cloudflared tunnel --url http://localhost:8787
```

Lệnh in ra một link dạng `https://<tên-ngẫu-nhiên>.trycloudflare.com`; gửi link đó cho bạn bè (mở được cả trong Zalo/Messenger).

- Link **đổi mỗi lần** chạy lại `cloudflared`, khi đó gửi lại link mới. Link cũ sẽ báo **lỗi 1033**.
- Lỗi 1033 lúc đang chơi: mạng của máy chạy server bị rớt. Tunnel thường tự nối lại sau vài giây, người chơi chỉ cần tải lại trang.
- Muốn link cố định thì cần tên miền gắn với tài khoản Cloudflare để tạo *named tunnel* (`cloudflared tunnel create …`).

### 4.1. Cài như app (PWA)

- Phải mở game qua **HTTPS** (link `https://….trycloudflare.com` hoặc tên miền riêng). Link IP LAN `http://…` không cài được.
- **Android / máy tính (Chrome, Edge)**: bấm nút **📲 Cài app lên máy** ở cuối trang chủ.
- **iPhone (Safari)**: bấm nút đó để xem hướng dẫn, hoặc làm luôn **Chia sẻ → Thêm vào MH chính → Thêm**.
- Trong Zalo / Messenger không cài được, phải mở link bằng Safari / Chrome trước.
- App đã cài gắn với đúng địa chỉ lúc cài. Link trycloudflare đổi thì phải cài lại; muốn cài một lần dùng mãi thì cần link cố định.

### 4.2. Tự đẩy lên Cloudflare Workers (link cố định, chơi 24/7 không cần bật máy)

Dự án đã cấu hình sẵn **Cloudflare Workers + Durable Objects (SQLite) + Static Assets** ở [wrangler.jsonc](wrangler.jsonc) và `packages/worker/`. Tài khoản Cloudflare **gói miễn phí (Free)** dùng được đầy đủ cả giao diện lẫn phòng chơi online (WebSocket).

Chỉ cần có **Node.js ≥ 20** và tài khoản [Cloudflare](https://dash.cloudflare.com):

```bash
npm install
```

```bash
npx wrangler login
```

*(Lệnh trên mở trình duyệt để đăng nhập Cloudflare — chỉ cần làm 1 lần duy nhất trên máy đó.)*

Sau đó đẩy game lên:

```bash
npm run deploy
```

Wrangler sẽ tự build giao diện, đóng gói Durable Object và in ra đường link dạng `https://meo-no.<tên-miền-phụ>.workers.dev`. Gửi link đó cho bạn bè mở chơi trực tiếp hoặc cài PWA lên màn hình chính.

- **Chạy thử bản Cloudflare trên máy trước khi đẩy**: `npm run dev:cf` (mở `http://localhost:8787`).
- **Tài khoản Cloudflare mới tinh**: nếu chưa từng tạo subdomain `*.workers.dev`, ở lần deploy đầu tiên Wrangler sẽ hỏi để tạo miễn phí (bấm `y`) hoặc vào Cloudflare Dashboard → *Workers & Pages* bật một lần.
- **Đổi tên địa chỉ web**: sửa trường `"name"` trong `wrangler.jsonc` rồi chạy lại `npm run deploy`.
- **Cập nhật phiên bản mới sau này**: chỉ cần `git pull && npm install && npm run deploy`.

---

## 5. Hiện trạng dự án (tới 2026-12-26)

Bản mới nhất đã đẩy lên GitHub (`main`) và Cloudflare Workers: <https://meo-no.meonogames.workers.dev>.

### Đã có

- Engine luật chơi đầy đủ:
  - Các lá cơ bản và mở rộng (Vả, Vả Chỉ Định, Qua Hết Lượt, Đổi Chiều, Che Mắt, Tráo Tay, Thấu Thị, Mèo Thần…).
  - Engine vẫn hỗ trợ combo lá mèo, bom / Gỡ Boom thêm, máy mức Vừa / Hủy diệt, nhưng **giao diện không còn cho chỉnh** — mọi ván dùng luật gốc, máy luôn mức **Khó**.
  - Máy chơi thay khi mất kết nối **và khi người chơi rời ván về phòng chờ**.
- Luật người chơi chỉnh được chỉ còn: **lá Chặn** (bật/tắt + số giây) và **thời gian mỗi lượt**, chỉnh ở nút "Luật phòng" trong phòng chờ. Máy chủ bỏ qua mọi luật khác client gửi lên.
- Online:
  - Bấm **Tạo phòng** là vào thẳng phòng chờ (riêng tư, đủ 5 ghế, luật gốc).
  - Trong phòng chờ, chủ phòng bấm **ổ khoá** trên thanh trên để đổi Riêng tư / Công khai; bấm **"Khoá" / "Mở khoá"** giữa ô ghế để đổi số người tối đa (tin `set_room`; không khoá được ghế có người, tối thiểu 2 ghế).
  - **Rời ván** giữa chừng: về phòng chờ, máy chơi thay (tin `step_away`), không bị loại; bấm **"▶ Vào chơi tiếp"** để quay lại bàn. **Rời phòng** giữa ván thì vẫn bị tính bỏ cuộc.
  - Tự về phòng chờ sau mỗi ván, lưu phòng qua lần khởi động lại.
- Chơi với máy: dùng **chung giao diện phòng chờ** với online (có sẵn 1 máy, 🤖 Thêm máy / ✕ bớt máy, tốc độ máy trong "Luật phòng"); rời ván thì về lại phòng chờ đó, giữ nguyên số máy và luật.
- Giao diện điện thoại:
  - Mọi màn đều nằm trong `Stage`, tự xoay ngang trong Zalo/Messenger (`html.rotated`), bố cục điện thoại gom về một bộ CSS `html.compact`.
  - Tay bài gộp lá trùng ×N, tự sắp xếp, lướt ngang có quán tính.
  - Kéo lá lên bàn để đánh; kéo lá từ cọc xuống tay để rút — **tay bài tách ra một khe đúng chỗ thả** rồi lá nhét vào.
  - Ấn giữ một lá rồi kéo ngang để tự xếp thứ tự tay bài; nút "↺ Tự xếp" để quay về tự sắp xếp.
  - PWA: cài lên màn hình chính như app, chơi với máy khi không có mạng; né tai thỏ iPhone (vùng an toàn).
  - Màn chính nằm ngang: trái là 3 lá + logo, phải là tên + các nút. Thông báo "mở bằng Chrome/Safari" trong Zalo là một viên nhỏ, bấm ✕ để tắt hẳn.
  - Phòng chờ: thanh trên (số người, mã phòng bấm để mời, ổ khoá, ❓ 🔊, nút **Rời phòng**), hàng ghế avatar to (ghế trống / ghế khoá), thanh dưới (Luật phòng, Thêm máy, Mời bạn bè, Bắt đầu/Sẵn sàng). Không có khung chat.
  - Bàn chơi: ❓ 🔊 ở **góc trên trái**, nút **Rời ván** ở **góc trên phải**. Nút rời dùng chung `ExitButton` (viên thuốc hình cửa).
  - Bố cục: đối thủ một hàng trên cùng uốn vòng cung nhẹ, thảm + 2 cọc ở giữa, mình góc dưới trái, tay bài chìm dưới mép (chọn lá thì nhô lên trọn lá); vầng vàng cho người đang tới lượt, vầng xanh lá cho người kế tiếp.
  - Hình lá bom: **mèo đen gian xảo** dùng chung cho Mèo Nổ, Giữ Boom, Bom Nguyên Tử (`CatBomb`). Lá bị Che Mắt: **mắt tím vòng tròn có dấu chân mèo** (`HypnoEye`), hết bị che thì sương tan mượt.
  - Thông báo "Tới lượt bạn!", rung (Android), giữ màn hình sáng, báo trên tab.
  - Mọi tác động lên cọc bài đều có hình + tiếng (xáo, Rút Lá Đít, Đảo Đầu Đuôi, Tiên Tri / Lộ Thiên Cơ / Đào Sâu, Xếp Lại, đặt lại bom, Boom Nguyên Tử).
  - Âm thanh nhẹ nhàng: bom nổ là "Bùm mềm vang", bị loại là "Bóng bay xì hơi"; nhạc nền 2 bài (Bossa / 8-bit, 95 nhịp/phút), đổi trong menu 🔊.
  - Hiệu ứng Vả: tay mèo tát vào avatar ("BỐP!") kèm tiếng tát.
  - Báo hiệu bằng hình thay cho bảng chữ: đồng hồ chờ Chặn, dấu "Bị chặn / Hiệu lực", huy hiệu trên avatar.
- Hiệu năng:
  - Hiệu ứng liên tục chỉ đổi `transform`/`opacity` (đo 60fps trên bàn mẫu).
  - Hình SVG được `memo`.
  - Một bộ đếm giờ dùng chung (`useNow`).
  - Tải dần phần bàn chơi.

### Chưa kiểm tra trên máy thật

Đã kiểm tra bằng trình duyệt mô phỏng, cần thử trên điện thoại thật:

- Rung, giữ màn hình sáng, báo trên tab.
- Kéo lá từ cọc, lướt tay bài, ấn giữ để xếp lá trên iPhone/Zalo.
- PWA: cài app, mở lại khi không có mạng và chơi với máy. Trình duyệt kiểm thử chặn service worker nên chưa thử được.
- Né tai thỏ (vùng an toàn) trên iPhone thật. Đã kiểm bằng giả lập kích thước tai thỏ.
- Độ to của tiếng tát (lá Vả).
- Phòng online nhiều người thật: rời ván → máy chơi thay → "Vào chơi tiếp"; khoá / mở ghế khi có người đang vào phòng.

### Ý tưởng đã đề xuất nhưng chưa làm

- Hướng dẫn lần đầu (gợi ý thao tác kéo/chạm cho người mới).
- Chạm dòng chữ chạy để xem 6–8 sự kiện gần nhất.
- Tăng cỡ chữ nhỏ (~11px) trên điện thoại.
- Link tunnel cố định (named tunnel).
- Rời hẳn phòng giữa ván cũng để máy chơi thay tới hết ván (hiện vẫn tính bỏ cuộc).
- Bộ sưu tập lá dạng hàng lướt ngang; khe tay bài khép mượt hơn khi lá rút về gộp vào chồng có sẵn.

### Ghi chú

- Code trên GitHub: <https://github.com/khangdang0712/MeoNo> (nhánh `main`).
- Thư mục làm việc gốc trên máy cũ là `/home/dev01/claude-session-backup/meo-no`.

---

## 6. Sự cố thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| `npm install` báo lỗi phiên bản | Nâng Node lên ≥ 20 (`node -v`) |
| `npm start` báo cổng đang bận | Tắt tiến trình đang dùng cổng 8787, hoặc `PORT=8788 npm start` |
| Mở trang thấy giao diện cũ | Chạy lại `npm run build`, tải lại trang (Ctrl+Shift+R) |
| Sửa luật / bot mà không thấy thay đổi | Khởi động lại server (`Ctrl+C` rồi `npm start`) |
| Bạn bè báo lỗi 1033 | Tunnel rớt hoặc link đã đổi. Xem terminal `cloudflared`, gửi lại link mới nếu đã chạy lại |
| Trong Zalo bàn chơi không xoay ngang | Bình thường: bàn tự xoay bằng CSS khi cầm dọc. Cầm ngang máy để chơi |
| App đã cài không thấy bản mới | Đóng hẳn app rồi mở lại (lần mở có mạng sẽ lấy bản mới) |
| Không thấy nút "Cài app" | Đang mở qua `http://` hoặc trong Zalo/Messenger. Mở link HTTPS bằng Safari / Chrome |
