# Cách làm một trigger trong GD Place

## 0. Chuẩn bị
- Xin ảnh chụp bảng setup và bảng help của trigger đó trong Geometry Dash thật. Không đoán bố cục.
- Mã thuộc tính của file GD: tra trong tài liệu / thư viện (ví dụ gói `gmdkit`), chỉ đọc làm dữ liệu.

## 1. Dữ liệu của trigger (object)
| Trường | Ý nghĩa |
| --- | --- |
| `startMode` | group (hoặc kênh) mà trigger tác động |
| `group` | group của chính trigger (spawn, stop dùng cái này) |
| `trig` | danh sách số, cách nhau bằng dấu phẩy, tối đa 32 số |
| `controlId` | Control ID, để Stop chọn riêng từng trigger |

- Mỗi giá trị nằm ở một "slot" cố định trong `trig`. Chỉ thêm slot ở cuối, không đổi nghĩa slot cũ.
- Đọc/ghi: `ReadTrig` / `WriteTrig` (`src/editor/trigValues.ts`), trong game dùng `o.TriggerValue(slot, mặc định)`.

## 2. Bảng setup
- Trigger đơn giản: thêm một mục vào `TRIGGER_FORMS` (`src/editor/triggerForms.ts`), bảng được vẽ tự động
  bởi `CommandTriggerPopup.svelte` (số, lựa chọn, checkbox, easing, màu, activation).
- Trigger có bố cục riêng: tạo popup riêng như `StopTriggerPopup`, `PulseTriggerPopup`, `RotateTriggerPopup`,
  đặt vị trí bằng `GDAt` (tâm) và `GDTick` (checkbox), rồi thêm vào chỗ chọn popup trong Editor.
- Khoá popup theo `{#key TriggerTarget.id}` (khoá theo cả object sẽ làm popup tạo lại mỗi lần sửa).
- Số trên trigger ngoài editor: `TriggerLabelText` (`src/editor/triggerNames.ts`). Kênh đặc biệt hiện bằng chữ
  (`ChannelName`; ô nhập dùng `GDGroupId channel`).

## 3. Chạy trong playtest (`src/editor/playtestRun.ts`)
1. Đọc object thành `GEvent` (thêm `kind` mới nếu cần; loại không cần group thì thêm vào `GROUPLESS`).
2. Xử lý trong `fireGroup`; hiệu ứng kéo dài thì lưu state và cập nhật theo `dt`.
3. State phải mang `Source` (`owns`, `control`) và tôn trọng `paused` để Stop dừng / tạm dừng được.
4. Xoá state và trả lại giá trị gốc khi thoát playtest hoặc chơi lại.
5. Touch / Spawn / Multi: khai báo `activation` trong `TRIGGER_FORMS`.

## 4. File GD
- Xuất: `triggerKeys` trong `src/editor/exportGmd.ts`.
- Nhập: `TriggerFields` trong `src/editor/importLevel.ts`.

## 5. Server (`worker/index.js`)
- Kiểm tra `validateObject` nhận được giá trị mới (độ dài object, số lượng số trong `trig`, giới hạn `startMode`).
- Đổi worker thì phải deploy lại.

## 6. Kiểm tra trước khi báo xong
- `npm run build`.
- `npx wrangler dev`, đặt trigger qua API (để chắc server nhận), playtest và chụp hai ảnh cách nhau để thấy chuyển động.
- Mở bảng setup, thử bằng chuột (bấm và kéo).
- Xuất rồi nhập lại file GD, so sánh giá trị.
