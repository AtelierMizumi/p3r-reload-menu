# Báo Cáo Pháp Y Render, Shader & Input — Đối Chiếu P3R Ground Truth vs Hiện Trạng (`2026-11-26`)

> **Mục đích tài liệu:** Tài liệu kiểm toán kỹ thuật chi tiết mọi sai lệch về **input (chuột/bàn phím/glyph)**, **preload**, **shader mặt nước 2 lớp**, **hard drop shadow**, **font**, **tỉ lệ/bo góc UI** và **lỗi riêng trên từng màn hình**, dùng làm **Bug Report Backlog** chuẩn cho turn thực thi kế tiếp. Không sửa mã nguồn trong turn báo cáo này.

---

## 1. Phạm Vi & Nguồn Bằng Chứng Đối Chiếu

- **5 cặp ảnh đối chiếu render (`1920x1080`)** trong `$P3R_EXTRACT_DIR` (`4d6x1CIgLSc`):
  - `002090.png` — **Stats / Party List**
  - `001506.png` — **Persona List** (`Black Frost`)
  - `000652.png` — **Item Menu** (`Consumable Items`)
  - `000984.png` — **Equip Menu** (`Outenta Mitsuyo`)
  - `008045.png` — **System → Config** (`Game System Settings`)
- **3 ảnh chụp trực tiếp trên live browser:**
  - Cận cảnh gương ở **Party / Stats** (khung gương & mắt Makoto tách rời khỏi gương và che ngón tay).
  - Màn hình chính **Root** (vệt cyan gắt do `waveMesh` + `WaterLight` mất blur/alpha ở góc phải trên).
  - Màn hình **Calendar** (chớp/treo các ô trắng khi chưa preload texture màn hình con).
- **Mã nguồn & Asset UE5 đối chiếu trực tiếp:**
  - `src/engine/input.ts`, `src/generated/input.ts`, `src/screens/shared/keyhelp.ts`, `src/app.ts`
  - `src/screens/shared/backdrop.ts`, `src/render/uim.ts`, `src/render/materials.ts`, `src/render/chara3d.ts`, `src/render/text.ts`
  - `src/screens/{stats,item,equip,persona,system,calendar}/index.ts`
  - Dữ liệu trích xuất: `DT_CampCommonParam` (`src/generated/params.ts`), `DT_CampCharaLookAdjust` (`src/generated/lookAdjust.ts`), `UIM_UI_Camp_Top_WaterLight_a/b_00..29`, `MM_UI_Camp_Wave` (`camp_wave.frag.glsl`), `MM_UI_Camp_Config_BG` (`camp_config_bg.frag.glsl`), `PLG_UI_Camp`, `T_UI_Camp_Status_Character_Glass_*`, `_Win64/SPR_UI_Keyhelp_Camp_Button`.

---

## 2. Nhóm P0 — Tương Tác Chuột/Bàn Phím, Auto-Switch Glyph & Preload

### `BUG-INPUT-01` — Không Thể Điều Khiển Menu Bằng Chuột
- **Hiện trạng mã nguồn:**
  - `src/engine/input.ts:239-244` chỉ đăng ký 4 event listener trên `window`: `keydown`, `keyup`, `gamepadconnected`, `gamepaddisconnected`.
  - Không có bất kỳ xử lý `pointermove`, `pointerdown`, `pointerup`, `wheel`, hay `contextmenu` nào trên `<canvas>` hoặc `window`.
  - Tất cả 10 screen module hiện tại chỉ nhận `Action` rời rạc (`up`/`down`/`left`/`right`/`confirm`/`cancel`), chưa có cấu trúc hit-test vùng tương tác (tọa độ 1920×1080 quy đổi từ `canvas.getBoundingClientRect()`).
- **Yêu cầu sửa:**
  - Thêm bộ chuyển đổi tọa độ viewport → logical `1920x1080` + event `pointermove` (hover tự di chuyển cursor tới hàng/thẻ tương ứng kèm phát âm thanh move), `pointerdown` chuột trái (click chọn & xác nhận khi đang hover hoặc vào sub-menu), chuột phải (`contextmenu` → `cancel` quay lại), và `wheel` (scroll danh sách Item/Skill/Persona/Social Link/Config/Dictionary).

### `BUG-INPUT-02` — Bàn Phím Thiếu Phím Phổ Thông Để Thao Tác Menu
- **Nguyên nhân gốc:**
  - `src/generated/input.ts:267-420` trích xuất thẳng mapping debug/mặc định từ UE `DefaultInput.ini`:
    - `PM_LU/LD/LL/LR`: `W` / `S` / `A` / `D`
    - `PM_RD` (`confirm`): **`L`**
    - `PM_RR` (`cancel`): **`SpaceBar`**
    - `PM_RU` (`detail`): **`O`** | `PM_RL` (`bgToggle`): **`K`**
    - `PM_L1/R1`: **`Z`** / **`M`** | `PM_L2/R2`: **`X`** / **`Comma`** | `PM_OPTION`: **`E`**
  - Người dùng PC mở web không thể bấm `ArrowUp`/`ArrowDown`/`ArrowLeft`/`ArrowRight`, `Enter`, `Escape`, `Backspace`, `Q`/`E` (tab `L`/`R`), hay `Tab`/`F`/`R` để thao tác.
- **Yêu cầu sửa:**
  - Bổ sung **PC Ergonomic Keyboard Alias Layer** trong `src/engine/input.ts` (giữ nguyên toàn bộ UE raw key và `actionAliases` để không ảnh hưởng replay deterministic & timeline):
    - Điều hướng: `ArrowUp`→`up`, `ArrowDown`→`down`, `ArrowLeft`→`left`, `ArrowRight`→`right` (song song `W/S/A/D`).
    - Xác nhận / Hủy: `Enter`→`confirm`, `Escape`/`Backspace`→`cancel`.
    - Chuyển Tab (`L`/`R`, `ZL`/`ZR`): `Q`→`prevTab`, `E`→`nextTab` (và `1`/`3` hoặc `[`/`]` cho `prevSubTab`/`nextSubTab`).
    - Chi tiết / Option: `F`/`Tab`→`detail`.

### `BUG-INPUT-03` — Không Tự Chuyển Glyph Bàn Phím/Chuột Khi Đang Dùng KBM
- **Hiện trạng & Bằng chứng Asset Sẵn Có:**
  - `src/screens/shared/keyhelp.ts:43,125-126` đang hardcode cứng sprite sheet tay cầm Xbox:
    - `SPR_UI_Keyhelp_Camp_Button_XSX` (`Confirm = B`, `Back = A`, `LB/RB`, `Y/X`, `Menu`).
  - Trong `$P3R_EXTRACT_DIR` thực tế **đã trích xuất sẵn** đủ 4 bộ platform glyph:
    - `$P3R_EXTRACT_DIR/raw/textures/Xrd777/UI/KeyHelp/Platforms/_Win64/T_UI_Keyhelp_Camp_Button_00_texture.png` (+ `SPR_UI_Keyhelp_Camp_Button.json`)
    - `_PS4`, `_PS5`, `_XSX`.
  - `input.ts` chưa phát ra trạng thái thiết bị đầu vào hiện hoạt (`activeInputDevice: 'kbm' | 'gamepad'`).
- **Yêu cầu sửa:**
  - Theo dõi `activeInputDevice` (`'kbm' | 'gamepad'`) trong `src/engine/input.ts`: bất kỳ `keydown`/`pointerdown`/`wheel` hợp lệ nào chuyển ngay sang `'kbm'`; bất kỳ nút/axis gamepad nào vượt deadzone chuyển sang `'gamepad'`.
  - Đăng ký & gen texture `_Win64` KeyHelp (kèm fallback label badge rõ ràng `Enter` / `Esc` / `Q` / `E` / `F` nếu `_Win64/SPR_UI_Keyhelp_Camp_Button.json` `SprDatas` chỉ có header rỗng — kiểm tra thực tế cho thấy `_Win64/SPR_UI_Keyhelp_Camp_Button.json` có `len(SprDatas) == 1` với `sprs: 0`, nên cần cắt UV trực tiếp từ `T_UI_Keyhelp_Camp_Button_00_texture.png` của `_Win64` hoặc vẽ keycap chuẩn P3R theo tọa độ texture).
  - Cập nhật đồng bộ tất cả nhãn header `L` / `R` (`stats`, `equip`, `item`, `persona`, `calendar`, `socialLink`) để tự đổi giữa `Q`/`E` (chuột/phím) và `LB`/`RB` (Xbox gamepad).

### `BUG-LOAD-01` — Chớp / Thiếu Asset Ô Trắng Khi Vào Màn Hình Con (`Calendar`)
- **Nguyên nhân gốc:**
  - Khi người dùng truy cập bản deploy trước commit `fe17460`, `src/app.ts:unsubTransition` không hề gọi `preloadState(to.subStateId)` hay `screen.preload(to.subStateId)`, làm toàn bộ màn hình con vào ở trạng thái chưa tải texture (hiện các hộp đa giác màu trơn trắng/đỏ/vàng như ảnh `Calendar` user chụp).
  - Commit `fe17460` đã bổ sung preload trong `src/app.ts:unsubTransition`, nhưng vẫn còn **2 lỗ hổng**:
    1. `preload` chạy bất đồng bộ fire-and-forget nên trong vài trăm mili-giây đầu lúc mạng chậm, màn hình mới vẫn có thể render khung hình chưa có texture (chớp ô trắng). Cần gate/loading state hoặc giữ frame trước + hiện spinner tối giản cho đến khi `preloadPromise` lần đầu của screen đó resolve, hoặc pre-warm màn hình lân cận sau boot idle.
    2. Trong `src/screens/calendar/index.ts:1446`, biến `preloaded = true` được gán **trước** khi `await Promise.all(...)` chạy xong (`try { ... } catch {}`), nên nếu lần fetch đầu gặp lỗi mạng tạm thời, màn hình bị kẹt trạng thái đã preload vĩnh viễn và không bao giờ tải lại ảnh.

---

## 3. Nhóm P0/P1 — Kiến Trúc Shader & Hiệu Ứng Toàn Cục

### `BUG-SHADE-01` — Lỗi Hiệu Ứng 2 Lớp Mặt Nước (`WaterLight_a/b` & `Wave`) Ở Menu Chính & Backdrop Chung
- **Đối chiếu ảnh gốc vs Render:**
  - Ở **Root** (ảnh user chụp & `ground-truth`), mặt nước gốc gồm **2 lớp ánh sáng nước mềm (`WaterLight_a`, `WaterLight_b`) phủ mịn, mờ nhẹ toàn phần trên mặt nước, hòa quyện tự nhiên vào cảnh lớp học**.
  - Render hiện tại cho thấy **một khối đa giác cyan gắt, sắc cạnh, nhấp nháy giật cục theo chu kỳ (`NamiOneFrame = 5`)** ở vùng góc phải trên, trông như vật thể lỗi vỡ hình.
- **4 Bug Nguyên Nhân Gốc Đã Xác Nhận Trong Code:**
  1. **Mất hoàn toàn Vertex Color & Vertex Alpha của UIM (`src/render/uim.ts:62-64`):**
     - Hàm `buildStaticAttributes` bỏ qua buffer màu đỉnh gốc của file UIM và gán cứng `colors.fill(1)`. Các mesh `UIM_UI_Camp_Top_WaterLight_a_00..29` dùng alpha/color ở đỉnh biên để làm mềm mép lưới; việc ép về `(1, 1, 1, 1)` khiến cả hình khối đa giác bật sáng gắt sắc cạnh.
  2. **`backdrop.ts` Không Bật `vertexColors` & Bỏ Qua `NamiAlpha` / `NamiGaussType`:**
     - `DT_CampCommonParam` (`src/generated/params.ts:1441-1795`) quy định rõ:
       - `NamiAlpha = 0.05`
       - `NamiGaussType = "EUIGaussType::VeryWeak1"`
       - `NamiOneFrame = 5`
       - `NamiTopAColor = #4BD3FFFF` (`scale 0.75`, `ofsY -150`) và `NamiTopBColor = #3200D4F1` (`scale 1.0`, `ofsY -120`).
     - Trong `src/screens/shared/backdrop.ts:231-248`: `waterAMat` và `waterBMat` dùng `THREE.MeshBasicMaterial` **không bật `vertexColors: true`**, không áp dụng `NamiAlpha = 0.05` trực tiếp vào shader/alpha tổng, và **không có bất kỳ pass Gaussian blur (`VeryWeak1`) nào** sau khi render `waterAScene` & `waterBScene`.
  3. **`updateGeometryAt` Sai Topology + Nhảy Khung Rời Rạc (`src/render/uim.ts:81-91`, `backdrop.ts:431`):**
     - `waterAPlayers[wlIndex]` chuyển qua lại giữa 30 asset UIM riêng biệt (`_00`..`_29`), mỗi frame có thể có `indices` / `uv` khác nhau. Nhưng `uim.ts:83` chỉ rebuild static attributes khi `posAttr.count !== def.vertexNum` — nếu 2 frame liên tiếp vô tình cùng `vertexNum` nhưng khác `indices`/`uv`, lưới bị nối tam giác bậy (vỡ hình).
     - `wlIndex = Math.floor(elapsedCamp / namiOneFrame) % wlCount` nhảy cóc cứng mỗi 5 frame không fade/cross-blend theo `NamiAlpha`.
  4. **`waveMesh` Tại `(960, 540)` Lật Trục & Cháy Sáng (`src/screens/shared/backdrop.ts:199-209`):**
     - `waveMesh` dùng `MM_UI_Camp_Wave` (`camp_wave.frag.glsl`) kết hợp `AdditiveBlending` + `waveMesh.scale.set(1, -1, 1)` tại tâm `(960, 540)` nhưng chưa kiểm chuẩn UV/vertex alpha từ `UIM_UI_Camp_In`/`Loop_L`, cộng dồn độ sáng cyan gắt vào vùng góc trên.
- **Cách khắc phục kiến trúc:**
  - Trích xuất đủ màu đỉnh RGBA của UIM vào `generated/uim.ts` và render trong `uim.ts` với `vertexColors: true`; sửa `updateGeometryAt` cập nhật đầy đủ `index`, `uv`, `color` (hoặc cache 30 `BufferGeometry` riêng thay vì ghi đè chung 1 object).
  - Thêm pass Gaussian blur `VeryWeak1` lên target riêng chứa `waterBScene` + `waterAScene` trước khi composite `NamiAlpha` vào `RT_UI_Camp_Temp1`, và hiệu chỉnh lại `waveMat` (`camp_wave.frag.glsl`).

### `BUG-SHADE-02` — Thiếu Hệ Thống Hard Drop Shadow Toàn Cục
- **Bằng chứng đối chiếu 5 cặp ảnh:**
  - `000984` (Equip): Phía sau máy MP3, dây tai nghe và lưng Makoto có **bóng đổ cứng (hard drop shadow) màu xám xanh đậm lệch về bên phải-dưới (~35–45px)** tách nhân vật khỏi nền trắng/xanh. Render hiện tại **không có bóng này**.
  - `002090` (Stats), `001506` (Persona), `000652` (Item), `008045` (Config): Chữ tiêu đề ngắn (`Check Status`), nhãn `Guide` ở góc phải dưới, các thanh danh sách đang chọn/chưa chọn và nút KeyHelp ở game gốc đều có hard shadow rõ nét; render hiện tại chữ `Guide` dính bệt vào text trắng (`008045`) hoặc thiếu shadow tách nền.
- **Nguyên nhân:** Hiện tại chỉ duy nhất màn hình `socialLink` tự triển khai `charaShadowOffsetX/Y`, còn `chara3d.ts` và lớp compositing UI (`root`, `skill`, `item`, `equip`, `stats`, `system`, `persona`) hoàn toàn chưa có pass Hard Drop Shadow.
- **Cách khắc phục:**
  - Bổ sung tham số `dropShadow?: { offsetX: number; offsetY: number; color: RgbaTuple; opacity: number }` trong `chara3d` blit shader (`CHARA_MASK_FRAG` / pass shadow trước pass nhân vật chính bằng cách sample lại `uCharaTex.a` tại `vUv - shadowOffsetUv`) — **cực kỳ rẻ (0 extra 3D draw calls)** và cho ra bóng cứng chính xác theo từng sợi dây tai nghe & thân nhân vật!
  - Chuẩn hóa helper vẽ text/card có hard shadow cho `Guide`, header banner và list bars trên các screen dùng chung.

### `BUG-SHADE-03` — Lỗi Font Rơi Về Serif Mặc Định (`Persona`, `Equip`, `System/Config`)
- **Bằng chứng trên render:**
  - `001506` (`Persona`): Chữ `Lv 40 · Black Frost` render bằng font **Serif (có chân)** thay vì Sans-serif `FOT-SkipPro-E`.
  - `000984` (`Equip`): Tên trang bị đang chọn `Outenta Mitsuyo` render bằng Sans (`FOT-SkipPro-E`), còn toàn bộ chữ trắng chưa chọn (`Daft Jacket`, `Warrior's Boots`, `Life Sash`, `SEES Uniform`, `Medium likelihood...`) bị rơi về **Serif**!
  - `008045` (`Config`): `Game System Settings` và câu mô tả rơi về **Serif**.
- **2 Bug Nguyên Nhân Gốc Đã Xác Nhận:**
  1. **`src/screens/persona/data.ts:434-437` + `src/screens/persona/index.ts:354`:**
     - `resolveFontFamily()` viết: `fonts['Font_FOT-SkipPro-E']` — tra key ở **root object `fonts`** (chỉ có `adjustments`, `assets`, `faces`, `styles`!) thay vì `fonts.faces['FOT-SkipPro-E']`. Kết quả trả về `'sans-serif'`. Sau đó `persona/index.ts:354` ghép chuỗi **`"${fontFamily}"` → `"sans-serif"`** (đặt trong ngoặc kép!), khiến trình duyệt Linux/Chromium hiểu là tên family riêng `"sans-serif"` không tồn tại và fallback về font mặc định hệ thống (**DejaVu Serif**!).
  2. **Race Condition Chưa Đợi `loadBootFonts()` Trong `equip`, `persona`, `system`:**
     - `equip/index.ts:621` và `system/helpers.ts` tự tạo `textTextureCache` riêng biệt, caching key không chứa trạng thái font đã load (`document.fonts`). Nếu bất kỳ text nào được đo/vẽ trước khi `FOT-SkipPro-E.otf` (`9.66 MB`) nạp xong, text đó bị cache vĩnh viễn dưới dạng fallback Serif!
- **Cách khắc phục:** Sửa `resolveFontFamily()`, xóa chuỗi bọc ngoặc kép quanh generic family, và **thống nhất 100% 10 màn hình** gọi `await loadBootFonts()` trong `preload()` + dùng `src/render/text.ts` (hoặc clear `textTextureCache` trên `document.fonts.ready`).

### `BUG-UI-01` — Hình Dạng Pill Bo Tròn Quá Đà & Tỉ Lệ Thanh Menu Chưa Chuẩn
- **Nhận xét đối chiếu:**
  - Ở game gốc (`001506` Persona, `000652` Item), các nhãn Arcana (`Temper.`, `Fool`, `Hiero.`) và hộp số lượng (`× 16`, `× 1`) là **hình chữ nhật bo góc nhỏ (`4–6px`), cạnh thẳng vuông vắn và mảnh thanh thoát**. Render hiện tại hiển thị **bo bán nguyệt tròn xoe** do scale bất đối xứng sprite pill (`pillScaleX: 0.68, pillScaleY: 0.84` ở Persona; `qtyPillSpriteIndex: 192` với `qtyPillScaleX: 1.08, qtyPillScaleY: 0.92` ở Item).
  - Nhiều polygon nền/thanh chọn bị sai tỉ lệ & hình khối so với bản gốc (`Stats` thanh party dài hơn ~80px; `Equip` header trắng trên và đường chéo trắng phải quá dày; `Config` thanh chọn trắng là quad nghiêng thay vì thanh ngang bo nhẹ góc phải trên + viền đỏ mỏng; `Persona` white wedge phía trên trùm lên số `42` của hàng đầu tiên).

---

## 4. Phân Tích Chi Tiết Từng Màn Hình (5 Cặp Ảnh So Sánh)

### 4.1 Party / Stats (`002090` + Ảnh Cận Cảnh Gương `cf26a411`)

| Hạng mục | Game gốc (`ground-truth/002090.png`) | Render hiện tại (`renders/002090.png` & live close-up) | Nguyên nhân kỹ thuật trong code |
|---|---|---|---|
| **Gương vỡ & khuôn mặt phản chiếu (`BUG-STATS-01`)** | Phần mặt phản chiếu (trán, mắt phải, tóc mái) nằm **chính xác bên trong mảnh gương** Makoto cầm; **4 ngón tay trên của bàn tay trái Makoto nằm ĐÈ PHÍA TRƯỚC viền gương**; màu phản chiếu có sắc xanh xám-chàm độ tương phản cao, viền sáng mảnh. | Ở `002090` & cận cảnh live: khung hình thang `glassCutout` bị **trượt lên cao tách khỏi lòng gương thật**, **chặn đè cắt ngang làm biến mất 4 ngón tay trên của Makoto**, phía trên dư một mảng trống xám lệch hẳn khỏi tay cầm gương! | `src/screens/stats/index.ts:1130-1141` đặt `glassCutout.polygon` (`y: 224..386`) & `T_UI_Camp_Status_Character_Glass_0001.png` (`texX: 980, texY: 208`) là một lớp 2D vẽ **SAU** `heroStage` (`glassSprScene`), không khớp biến hình theo pose/bone gương của `PC0051` và không có stencil/depth cutout bảo vệ phần ngón tay ở tiền cảnh. |
| **Độ sáng / trắng bệch toàn màn & seam dọc (`BUG-STATS-02`)** | Nền vùng nhân vật là **xanh dương nước sâu (đậm & rực)**; vòng chữ `STATS` uốn cong mờ vừa phải nằm **phía sau** làm nổi bật Makoto trắng sắc nét và màu đen sâu của hốc tóc/cà vạt. | Toàn bộ nửa phải màn hình bị **bạc trắng / lóa nhạt hẳn**, thấy rõ một **đường cắt thẳng đứng tại `x ≈ 1140`** chia 2 độ sáng khác nhau; chữ `STATS` vòng ngoài nổi đè làm đục nền; ruy-băng áo & hốc tóc bị mất độ sâu đen. | `stats/index.ts:955` set `STATS_BG_TARGET` làm `backdropTexture` cho `heroStage`, trong khi `underPlgScene` vẽ `Status_SenterCircleBG` (`circleCenterWhite`), `Status_STATUS`, `Status_OutsideCircle` phủ sáng thẳng vào `STATS_BG_TARGET`, vừa làm cháy trắng vùng lấy mẫu của shader nhân vật (`MM_CH_Camp_OpMk`) vừa tạo seam quanh mép quad/circle tại `x ≈ 1140`. |
| **Chip `L Check Status R` (`BUG-STATS-03`)** | Dải xám-tím đậm xoay góc chuẩn, chữ `L` và `R` dạng **outline block lớn màu trắng có viền đen sắc nét**, mũi tên `<` đỏ nằm tách rõ khỏi dải trắng thanh `Makoto`, chữ `Check Status` xoay cùng góc với băng rôn và căn ngay cạnh `< L`. | Dải băng rôn có góc/độ rộng hơi lệch, `L` & `R` là text Sans mỏng không viền trắng-đen kiểu badge game, mũi tên `<` đỏ (`x: 890`) đâm chồng sát mép thanh `Makoto` (`barRightTopX: 844`), không có badge outline. | `stats-layout.json` (`topBanner`) đặt `barRightTopX: 844` quá dài sang phải và `stats/index.ts:1117-1119` vẽ `'L'`/`'R'` bằng `FONT_ID_SKIP` (FOT-SkipPro-E) không viền/không dùng đúng keyhelp badge sprite, `bumperFontSize: 74` + vị trí `arrow` chưa khớp gốc. |
| **Tỉ lệ danh sách Party & tiền cảnh (`BUG-STATS-04`)** | Thanh tên dài vừa (~765px), hẹp & nhọn hơn; trước ngực Makoto có các mảnh vỡ tam giác đen/xanh nhỏ bay nổi. | Thanh Party rộng dư tới `x = 844`, tạo khoảng chèn sát vào khu vực banner; thiếu các mảnh vỡ tiền cảnh phía trước ngực Makoto. | `stats-layout.json`: `partyList.barRightTopX: 844, barRightBotX: 830` cần thu về ~765/750 và bổ sung polygon shard tiền cảnh. |

### 4.2 Item Menu (`000652`)

| Hạng mục | Game gốc (`ground-truth/000652.png`) | Render hiện tại (`renders/000652.png`) | Nguyên nhân kỹ thuật trong code |
|---|---|---|---|
| **Sắc độ nhân vật chìm dưới nước (`BUG-ITEM-01`)** | Makoto nằm **chìm dưới đáy nước sâu**, thân/mặt có sắc xanh chàm tối (`#06296b`) **đậm tối hơn nền nước xung quanh**, chỉ có viền nét vẽ đen và rim nhẹ, tạo chiều sâu tách lớp với chữ menu trắng/cyan phía trên. | Makoto render **sáng ngang/sáng hơn nền nước xung quanh**, da mặt & viền xanh lơ bật sáng làm giảm tương phản với chữ danh sách `Consumable Items`. | `data/measurements/item-layout.json` (`hero.silDark`, `silLight`) và `src/render/chara3d.ts:570-582` (`uItemSilMode`) đang `mix(bgLin * 0.15, itemDeep, 0.88)` cộng sáng rim và nhận shader `litBand` quá cao thay vì áp tối/multiply đậm dưới màu nền nước. |
| **Sai bộ chân dung & hộp đen Party (`BUG-ITEM-02`)** | Chân dung 10 thành viên dùng bộ **chân dung cắt rộng + bóng nền màu đồng bộ (`Item` style)** lồng gọn vào thanh đen; vị trí nhãn `PARTY` / `NAVI` nằm mượt trên nền màu xanh nước, **không có khối hộp chữ nhật đen thò xuống dưới chữ**. | Dùng chung `portraitStartSpriteIndex: 14, portraitScale: 0.54` (ảnh cắt chặt của Stats/Skill) nên đầu/cằm bị cắt khác gốc; phía dưới `PARTY` (Akihiko, Mitsuru, Shinjiro) & `NAVI` (Fuuka) bị lộ phần đầu hộp đen ở mép trái. | `data/measurements/item-layout.json`: cần đối chiếu lại `SPR_UI_Camp` để chọn đúng index bộ chân dung Item + shadow backing, đồng thời chỉnh polygon/bar `barX: 168` và role badge anchor. |
| **Vị trí dọc `Consumable Items` (`BUG-ITEM-03`)** | Thanh chọn trắng `Life Stone` nằm **thấp hẳn dưới mép dải trắng trên cùng (~30px khoảng đệm nền xanh)**, danh sách 8 dòng căn cân đối trong nửa giữa phải. | Thanh trắng `Life Stone` bị đẩy cao lên **`startY: 243`**, gần như chạm/dính vào vùng trắng nền phía trên. | `data/measurements/item-layout.json`: `list.startY: 243`, `cursorTopOffset: -2` cần hiệu chỉnh tăng Y xuống đúng tọa độ gốc (`~295–305px` theo đo ảnh gốc). |
| **Pill số lượng, màu chữ, Scrollbar (`BUG-ITEM-04`)** | Hộp `× 16` là **hình chữ nhật bo góc rất nhẹ**, chữ item chưa chọn (`Medicine`, `Tiny Healthy Tomato`...) màu **cyan sáng** nổi bật trên nền xanh; màn có ≤ 8 món hiển thị scrollbar chuẩn hoặc chỉ hiện khi đủ trang, `LB`/`RB` theo thiết bị. | Hộp `× 16` bị bo đầu tròn như viên con nhộng (`qtyPillSpriteIndex: 192` với scale ngắn), chữ item chưa chọn dùng màu trắng hơi mảnh, **thiếu hoàn toàn scrollbar ở mép phải**. | Cần chỉnh shape/9-slice pill số lượng cho vuông vắn hơn, dùng đúng bảng màu `unselectedCyan`, kiểm tra điều kiện render scrollbar ở `src/screens/item/index.ts:978-1007` (hiện đang ẩn khi `<= 8` dòng trong khi fixture/ảnh gốc có scrollbar). |

### 4.3 System → Config (`008045`)

| Hạng mục | Game gốc (`ground-truth/008045.png`) | Render hiện tại (`renders/008045.png`) | Nguyên nhân kỹ thuật trong code |
|---|---|---|---|
| **Vùng Cobalt đậm phủ đến giữa & vát chéo xuống phải (`BUG-CONFIG-01`)** | Khối nền xanh đậm `#0d193d` kéo rộng vượt **giữa màn hình (`x ≈ 1080` ở mép trên)** rồi **nghiêng chéo sang phải xuống đáy (`x ≈ 1400+`)**, bao bọc trọn phần nửa thân & đầu Makoto. | `BlueBoard` chỉ phủ **~36% chiều ngang bên trái (`x ≈ 700`)**, ngắn hơn một nửa so với bản gốc, để lộ gần như toàn bộ phần giữa-phải là ảnh lớp học sáng trưng! | `system-layout.json` đặt `blueBoard: { x: 0, y: 540, scale: 1.0 }`. Trong `PLG_UI_Camp`, `BlueBoard` có `minX: -899, maxX: 699` (chiều rộng ~1598px!), đặt tại `x: 0` tức phần lớn hình nằm **âm ngoài mép trái màn hình**! Cần dịch `blueBoard.x` sang phải (theo đo đạc PLG gốc ~`+580..+720px`) để mép chéo phải vươn qua giữa màn hình tới `x ≈ 1080..1420`. |
| **Makoto bị sáng rực nhạt màu (`BUG-CONFIG-02`)** | Vì phần lớn thân Makoto nằm trên nền Cobalt tối `#0d193d`, shader `MM_CH_Camp_OpMk` lấy màu nền đậm nên áo, tóc và tay chuyển sang **đen-xanh đậm tương phản rất cao**, phần chữ `CONFIG` trắng phía dưới cắt sắc nét vào thân. | Toàn thân, áo khoác, quần của Makoto lấy màu **xanh dương rất sáng (lớp học)** và gần như trong suốt sáng lóa lên trên nền nước. | **Lỗi kiến trúc nghiêm trọng ở `src/screens/system/index.ts:357`:** `charaStage.setBackdropTexture(ctx.getTargetTexture(BACKDROP_FINAL_TARGET))` truyền trực tiếp nền lớp học sáng từ `backdrop`, **bỏ qua hoàn toàn `BlueBoard` (`plgBgScene`) và `MM_UI_Camp_Config_BG`**! Phải composite nền `backdrop` + `Config_BG` + `BlueBoard` vào một `CONFIG_BG_TARGET` riêng rồi mới truyền `CONFIG_BG_TARGET` vào `charaStage.setBackdropTexture(...)`. |
| **Bỏ quên `MM_UI_Camp_Config_BG` & `uHeroMaskTex` (`BUG-CONFIG-03`)** | Có lớp shading chuyển sắc đặc trưng của `CA_UI_Camp_Config` + mask Gaussian mịn quanh ngực/vai Makoto (`T_UI_HeroGaussMaskConfig.png`). | Shader `MM_UI_Camp_Config_BG` (`camp_config_bg.frag.glsl`) đã được viết nhưng **không được add vào scene nào**; `CHARA_MASK_FRAG` (`src/screens/system/index.ts:89-102`) nhận `uHeroMaskTex` nhưng trả thẳng `chara.rgb, chara.a` mà **không hề đọc mask hay clip**! | Cần ghép pass `MM_UI_Camp_Config_BG` lên `CONFIG_BG_TARGET` và thực thi masking thật từ `uHeroMaskTex` + `uClipTopX/uClipBotX` trong `CHARA_MASK_FRAG`. |
| **Framing Makoto, Glow MP3 & Mảnh kính (`BUG-CONFIG-04`)** | Thân Makoto gọn hơn, vai/tay nằm vừa phía trên dải `CONFIG` trắng, quanh máy MP3 trong bàn tay phát **hào quang cyan rực**, có vài mảnh kính nhỏ bay quanh. | Makoto quá to/cao hơn, cánh tay phải thõng dài **đâm xuống cắt ngang qua dòng chữ `Which do you want to change?`**, thiếu ánh sáng cyan quanh MP3 và thiếu mảnh kính. | Cần kiểm tra lại offset/camera row `Config` (`DT_CampCommonParam` / `system-layout.json`) và thêm quad additive glow bám socket máy MP3. |
| **`Guide` đè chữ, thanh chọn & Font (`BUG-CONFIG-05`)** | Thanh chọn `Game System Settings` là dải trắng chữ nhật vát nhẹ 1 cạnh, viền đỏ hồng sát mép trên; `Guide` nằm gọn góc trái dưới của cụm `Which do you want to change?` + đường kẻ ngang trắng; font Sans chuẩn. | `Guide` bị đặt trùng lên ngay chữ `"do you"`, thiếu đường kẻ ngang; thanh chọn dùng hình bình hành vát xéo quá gắt; text dùng font **Serif**. | Chỉnh `guide` anchor trong `system-layout.json`, đổi geometry pill danh sách Config, sửa font (`BUG-SHADE-03`). |

### 4.4 Persona List (`001506`)

| Hạng mục | Game gốc (`ground-truth/001506.png`) | Render hiện tại (`renders/001506.png`) | Nguyên nhân kỹ thuật trong code |
|---|---|---|---|
| **Z-Index chữ `DAWN OF A NEW TALE` (`BUG-PERSONA-01`)** | Dòng chữ `DAWN OF A NEW TALE` màu xanh cyan bán trong suốt nằm **PHÍA TRƯỚC** thân `Black Frost` (che nhẹ lên vùng bụng/đùi Persona). | `DAWN OF A NEW TALE` nằm **PHÍA SAU** `Black Frost`, bị thân Persona màu đen che khuất mất một nửa chữ. | `src/screens/persona/index.ts:322-331` đăng ký `persona-arcana-word` ở thứ tự lớp **2**, trước `persona-chara3d` ở lớp **5**. Cần đưa `persona-arcana-word` ra **SAU `persona-chara3d`** với blend thích hợp (Normal/Additive opacity). |
| **Shading Black Frost tối đen bệt (`BUG-PERSONA-02`)** | `Black Frost` có độ sáng rõ ở đỉnh mũ tím (rim trắng/hồng), gò má xám nhạt, bàn tay tách khối và **nền bên trong miệng rực đỏ/vàng** nổi rõ 2 răng nanh trắng. | Thân và mũ `Black Frost` tối đen gần như bệt thành khối đen, mất chi tiết bóng khối trên mũ, tay và mắt/miệng tối hơn rõ rệt. | `src/render/chara3d.ts` (nhánh `desc.kind === 'persona'`): cần bổ sung ánh sáng môi trường/fill & specular/rim riêng cho `PersonaCapture`, kiểm tra gamma tuyến tính albedo & emissive bên trong miệng. |
| **Arcana Pill, White Wedge, Confetti & Font (`BUG-PERSONA-03`)** | Pill Arcana (`Temper.`, `Fool`) là **hộp chữ nhật bo góc nhẹ, thanh mảnh**; tên các Persona chưa chọn màu **cyan sáng**; white wedge phía trên nhỏ, **không cắt vào chữ `42 · Seiryu`**; thanh trắng đang chọn thẳng phía trái dưới; có các mảnh confetti hồng/cam bay; font Sans `FOT-SkipPro-E`. | Pill bị bo tròn quá đà; chữ chưa chọn màu trắng; white wedge trên tụt sâu đè cắt ngang đỉnh số `42`; thanh chọn trắng kéo đuôi nhọn dài xuống góc dưới trái; font bị rơi về **Serif**; thiếu confetti hồng/cam. | Sửa `resolveFontFamily()` (`BUG-SHADE-03`), cập nhật `persona-layout.json` (tỉ lệ wedge, pill, màu `listTextCyan`, thanh chọn không đuôi vát thừa) và bổ sung pass confetti. |

### 4.5 Equip Menu (`000984`)

| Hạng mục | Game gốc (`ground-truth/000984.png`) | Render hiện tại (`renders/000984.png`) | Nguyên nhân kỹ thuật trong code |
|---|---|---|---|
| **Thiếu Hard Drop Shadow & Mảnh Kính (`BUG-EQUIP-01`)** | Sau dây tai nghe, máy MP3 và thân Makoto có **bóng đổ cứng xám/xanh lệch phải ~40px**; trước ngực có vài mảnh kính sắc cạnh bay nổi. | **Không có bóng đổ** sau MP3/dây tai nghe/Makoto; không có mảnh kính bay. | Nối pass Hard Drop Shadow toàn cục (`BUG-SHADE-02`) cho `equip` và bổ sung polygon shard tiền cảnh. |
| **Shading Mặt & Tóc Makoto (`BUG-EQUIP-02`)** | Da mặt Makoto sáng **trắng tinh sắc nét**, vùng bóng tối ở mắt/cổ/tóc có mảng xanh-đen tách khối rõ. | Da mặt Makoto bị phủ **lớp tint xanh cyan toàn mặt** thay vì trắng sáng, vùng tối trên áo khoác bị nhạt xanh hơn bản gốc. | Kiểm tra tham số `Equip` trong `lookAdjust.ts` & cách `chara3d.ts` pha `uEnvFillColor` / `uPaintIntensity` lên phần material da mặt (`MI_*_Skin` không nên bị env tint cyan quá mức). |
| **Tỉ Lệ Dải Trắng, Font & `Guide` (`BUG-EQUIP-03`)** | Dải trắng header trên gọn (vừa khung `< L  Makoto  R >`); dải trắng chéo bên phải mảnh (~95px); toàn bộ tên trang bị chưa chọn (`Daft Jacket`...) màu **cyan Sans**; chữ `Guide` nằm trên vạch kẻ ngang bên dưới `Which equipment...`. | Header trắng trên dày & chiếm cao xuống gần mép nút `Weapon`; dải trắng chéo phải quá rộng (~200px+); chữ chưa chọn màu **trắng Serif**; thiếu đường kẻ ngang dưới `Guide`. | Điều chỉnh `equip-layout.json` (tọa độ polygon header/diagonal, màu `unselectedCyan`), sửa font pipeline (`BUG-SHADE-03`), và bổ sung đường kẻ `Guide`. |

---

## 5. Lộ Trình Xử Lý Bug Report (Dành Cho Turn Kế Tiếp)

Đề nghị chia thành **3 Wave tuần tự** theo mức độ ảnh hưởng nền tảng trước, màn hình cụ thể sau:

1. **Wave A (P0 — Core Interaction, Font & Shared Shaders):**
   - `BUG-INPUT-01` (Mouse hover / click / right-click cancel / wheel trên 10 màn hình).
   - `BUG-INPUT-02` (Bổ sung bộ phím PC chuẩn: Arrows, Enter, Esc/Backspace, Q/E, Tab/F).
   - `BUG-INPUT-03` (`activeInputDevice` tự động đổi glyph `_Win64` KBM ↔ `_XSX` Gamepad theo từng lần bấm).
   - `BUG-LOAD-01` (Sửa race preload ở `Calendar` & chặn render chớp khung trắng khi chuyển screen).
   - `BUG-SHADE-03` (Hợp nhất toàn bộ 10 màn hình dùng `loadBootFonts()` + `src/render/text.ts`, xóa triệt để lỗi rơi Serif).
   - `BUG-SHADE-01` (Khôi phục vertex color/alpha UIM + topology update, bật `NamiAlpha = 0.05` & pass blur `EUIGaussType::VeryWeak1`, hiệu chỉnh `waveMat`).
   - `BUG-SHADE-02` (Global Hard Drop Shadow cho 3D character RT & UI `Guide`/badges).

2. **Wave B (P1 — Lỗi Nghiêm Trọng Tại Config & Party/Stats):**
   - `BUG-CONFIG-01..05`: Kéo `BlueBoard` phủ quá giữa màn hình, tách `CONFIG_BG_TARGET` làm `backdropTexture` cho Makoto, nối `MM_UI_Camp_Config_BG` & `uHeroMaskTex`, chỉnh lại framing Makoto + glow MP3 + thanh chọn + `Guide`.
   - `BUG-STATS-01..04`: Căn khít mặt gương + tách ngón tay trên đè lên mặt gương (`PC0051` depth/stencil), khử whiteout & seam dọc `x ≈ 1140`, nâng chuẩn badge `L Check Status R`, thu gọn bar & thêm mảnh kính.

3. **Wave C (P1/P2 — Tinh Chỉnh Chi Tiết Item, Persona, Equip & UI Tỉ Lệ):**
   - `BUG-UI-01` (Chuẩn hóa shape chữ nhật bo góc nhẹ thay pill tròn ở Item/Persona/Config).
   - `BUG-ITEM-01..05` (Makoto chìm tối hơn nền nước, chân dung Item + bỏ hộp đen dư, hạ `startY`, scrollbar, chữ cyan).
   - `BUG-PERSONA-01..03` (Z-index `DAWN OF A NEW TALE` lên trước Black Frost, nâng lighting Black Frost, wedge/thanh chọn/confetti).
   - `BUG-EQUIP-01..03` (Skin mặt trắng, dải trắng mảnh, chữ cyan, shadow MP3/dây tai nghe).

### Tiêu Chí Nghiệm Thu Cho Mọi Wave Sau Khi Sửa
- Viết unit test TDD trước khi sửa từng nhóm (`input.test.ts`, `uim.test.ts`, `backdrop.test.ts`, screen unit tests).
- `pnpm exec tsc --noEmit`, `pnpm test`, `pnpm test:gates` (`6/6`), `uv run --project pipeline pytest` đạt PASS 100% (không hạ ngưỡng G4 hay thêm magic number/color).
- Chụp lại side-by-side 5 frame (`002090`, `001506`, `000652`, `000984`, `008045`) + frame `root` & `calendar`, kiểm tra trực quan bằng mắt qua `read_file` và đo SSIM tiến bộ rõ rệt trên từng màn hình.
- Kiểm chứng live Playwright thao tác thật bằng **chuột**, **bàn phím (`Arrows`/`Enter`/`Esc`/`Q`/`E`)**, và **gamepad** xác nhận KeyHelp tự chuyển glyph tức thì không lỗi console/HTTP.
