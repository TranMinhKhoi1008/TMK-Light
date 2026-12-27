# Security Policy — TMK Light

## Phiên bản được hỗ trợ (Supported Versions)

| Phiên bản | Hỗ trợ cập nhật bảo mật |
| --- | --- |
| `0.1.x` | :white_check_mark: Có |
| `< 0.1.0` | :x: Không |

## Báo cáo lỗ hổng bảo mật (Reporting a Vulnerability)

Nếu bạn phát hiện lỗ hổng bảo mật hoặc vấn đề an toàn trong **TMK Light**, vui lòng **không** đăng công khai trong mục Issues.

Hãy báo cáo riêng qua **GitHub Security Advisories**:
- Truy cập: https://github.com/TranMinhKhoi1008/TMK-Light/security/advisories/new
- Cung cấp mô tả ngắn gọn, các bước tái hiện, phiên bản app và hệ điều hành (Linux / Windows / macOS).

Chúng tôi sẽ xác nhận đã tiếp nhận và phản hồi sớm nhất có thể, đồng thời phát hành bản vá trong bản cập nhật kế tiếp.

## Nguyên tắc bảo mật & quyền riêng tư

- **Hoạt động hoàn toàn offline:** TMK Light xử lý ảnh trực tiếp trên máy người dùng (Rust + WebGL2), không tải ảnh lên máy chủ bên thứ ba và không thu thập dữ liệu đo lường (telemetry).
- **Non-destructive:** Ứng dụng không bao giờ ghi đè lên file ảnh gốc. Các thông số chỉnh sửa được lưu riêng trong file sidecar `.lumalite.json` và catalog tự động sao lưu.
- **Xác minh file tải về:** Luôn tải bản cài đặt và bản portable từ trang [GitHub Releases](https://github.com/TranMinhKhoi1008/TMK-Light/releases/latest) chính thức và đối chiếu mã kiểm tra `SHA-256` đi kèm từng file.
- **Kiểm tra thư viện bên thứ ba:** Toàn bộ dependency (npm, Rust crates, LibRaw) được rà soát giấy phép trong [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
