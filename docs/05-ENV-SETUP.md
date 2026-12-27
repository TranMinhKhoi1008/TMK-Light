# 05 — Hướng Dẫn Cài Môi Trường Máy Dev (CaramOS / Ubuntu 24.04)

## 1. Kết quả kiểm tra máy ngày `2026-12-22`
- **OS:** CaramOS 1.5.4.12 Cinnamon (Ubuntu 24.04 `noble` base, `x86_64`)
- **Phần cứng:** RAM `7.6 GiB` (~`3.5 GiB` trống)
- **ĐÃ CÓ:** `gcc 13.3.0`, `pkg-config 1.8.1`, `cmake 3.28.3`, `git 2.43.0`, `libssl-dev`, `libheif-dev` (có aom/de265), runtime `libwebkit2gtk-4.1-0`, runtime `libraw23t64`
- **CÒN THIẾU:** `node` / `npm`, `rustc` / `cargo`, và các gói `-dev` cho Tauri v2 + LibRaw

## 2. Các lệnh cần chạy trên terminal của bạn (cần mạng & `sudo`)

### Bước 1: Cài các gói hệ thống cho Tauri v2 & LibRaw
```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libxdo-dev \
  patchelf \
  libraw-dev \
  curl build-essential
```

### Bước 2: Cài Rust & Cargo (`rustup`)
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"
rustc -V && cargo -V
```

### Bước 3: Cài Node.js LTS (khuyên dùng qua `nvm` hoặc NodeSource)
```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source "$HOME/.nvm/nvm.sh"
nvm install --lts
node -v && npm -v
```

### Bước 4: Sau khi cài xong
Quay lại báo cho AI: *"đã cài xong môi trường, tiếp tục M0"*. AI sẽ tự khởi tạo `package.json`, `vite`, `tauri v2` ngay trong cấu trúc thư mục hiện tại và chạy kiểm tra cửa sổ app.
