# Nhà Văn Desktop v0.1.0 — Windows x64
Ứng dụng sáng tác tiếng Việt, dùng trực tiếp lõi Go NhaVan (giữ nguyên Coordinator/Host, Architect, Writer, Editor, Arbiter cùng Store). Không cần Docker, Go, Node hay model cục bộ trên máy người dùng khi cài bản đóng gói.

## Sử dụng
1. Tải trình cài đặt `NhaVan-v0.1.0-windows-x64-setup.exe` từ [bản phát hành Desktop](https://github.com/xulytiengviet/nhavan/releases/tag/desktop-v0.1.0) sau khi CI phát hành thành công. Kiểm tra SHA-256 đi kèm.
2. Mở Nhà Văn. Tạo khóa API tại [DeepSeek Platform](https://platform.deepseek.com/api_keys). Dán khóa trong Cấu hình DeepSeek, chọn Kiểm tra & lưu. API có thể phát sinh chi phí; mặc định duyệt từng chương tránh chạy tự động ngoài ý muốn.
3. Tạo tác phẩm, nhập ý tưởng, thể loại, hướng diễn biến, số chương mục tiêu (ví dụ 500). Khởi tạo truyện, theo dõi dàn ý và hoạt động. Duyệt & viết chương sau hoặc bỏ chọn duyệt để chạy cuốn chiếu. Dùng Viết tiếp để khôi phục; tạm dừng khi cần.
4. Chọn chương để đọc bản đã lưu. Gửi chỉ đạo, xem dữ liệu và xuất toàn bộ truyện TXT/EPUB. Các tác phẩm tách biệt theo thư mục UUID trong hồ sơ người dùng. Không xóa dữ liệu khi gỡ ứng dụng.

## Kiến trúc
- `cmd/nhavan-desktop`: giao thức JSON Lines qua stdin/out kết nối trực tiếp `host.Host` và bundle `assets.LoadWithLanguage`, không gọi shell, không nhân đôi thuật toán.
- `desktop-nhavan`: Electron sandbox, API qua tiến trình chính, kết nối chính thức DeepSeek (OpenAI-compatible), mô hình mặc định `deepseek-flash`, lựa chọn theo vai trò. Kiểm tra khóa và danh sách model qua GET /models. Mã hóa khóa bằng Electron safeStorage (DPAPI trên Windows), truyền khóa qua stdin khi mở phiên, không ghi vào cấu hình Go.
- Quy hoạch cuộn, phục bút, tóm tắt, kiểm duyệt, checkpoint và xuất sách sử dụng lõi hiện có; giao diện không hứa rằng chất lượng 500 chương đã được kiểm nghiệm thực tế.
- Tiếng Việt mặc định cho giao diện và đầu ra. Thông báo chi tiết gốc từ Host có thể còn tiếng Trung/Anh; UI dịch nhãn chức năng, không tự dịch dữ liệu chẩn đoán.
- DeepSeek API **khác DeepSeek Harness** (SDK preview). Bản v0.1.0 sử dụng Host của NhaVan làm môi trường tác nhân và tương thích API DeepSeek. Chưa tích hợp SDK Harness chính thức. JSON Lines bridge là ranh giới tích hợp mở: init / start / resume / review / next / pause / steer / sync / export / snapshot / close. Không chạy công cụ tùy ý của mô hình.

## Build Windows (PowerShell, Node + Go)
Từ gốc repo:
```powershell
go test ./cmd/nhavan-desktop
New-Item -ItemType Directory -Force desktop-nhavan/bin
go build -trimpath -ldflags "-s -w" -o desktop-nhavan/bin/nhavan-engine.exe ./cmd/nhavan-desktop
cd desktop-nhavan
npm install --no-audit --no-fund
npm test
npm run build:windows
```
CI chạy kiểm thử Go, Node, kiểm tra executable --selftest, đóng gói NSIS, và tạo SHA-256. Không có chữ ký Authenticode ở bản này; Windows SmartScreen có thể cảnh báo. Cần xác nhận checksum và nguồn đáng tin trước khi cài.

## Nguồn và giấy phép
- NhaVan: [xulytiengviet/nhavan](https://github.com/xulytiengviet/nhavan); file LICENSE tại commit nền là Apache 2.0 (README cũ ghi MIT không nhất quán). Giữ nguyên giấy phép.
- [FreeSeekApp](https://github.com/WikG1018/FreeSeekApp), commit `06060fa12fd9511757d69e9c427d3cda32bbe37a`: tái sử dụng `desktop/windowState.cjs`, giao thức IPC cô lập/contextIsolation và quy trình đóng gói NSIS được điều chỉnh từ `scripts/build-windows.mjs`. Giấy phép MIT gốc đi kèm trong vendor. Giao diện mới độc lập, không sao chép thương hiệu hoặc giao diện FreeSeek. Không tái dùng toàn bộ ứng dụng chat.
- Tài liệu: https://api-docs.deepseek.com/ và https://api-docs.deepseek.com/api/list-models/
