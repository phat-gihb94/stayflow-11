#!/usr/bin/env bash
# Cài và chạy StayFlow 11 bằng một file. Chạy lại bao nhiêu lần cũng được, không ghi đè dữ liệu hay khóa.
#   ./scripts/stayflow.sh doctor   kiểm tra máy còn thiếu gì, không thay đổi gì
#   ./scripts/stayflow.sh setup    cài lần đầu: tạo khóa, bật PostgreSQL, Redis và MinIO, tạo tài khoản, build
#   ./scripts/stayflow.sh start    chạy ở http://127.0.0.1:8080 (Ctrl+C để dừng)
#   ./scripts/stayflow.sh dev      chạy khi đang sửa code, giao diện ở http://localhost:5173
#   ./scripts/stayflow.sh update   build lại sau khi sửa hoặc lấy code mới
#   ./scripts/stayflow.sh backup   sao lưu ngay
#   ./scripts/stayflow.sh status   xem phần nào đang chạy
#   ./scripts/stayflow.sh stop     tắt PostgreSQL, Redis và MinIO, giữ nguyên dữ liệu
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
BE=stayflow_be FE=stayflow_fe

say() { printf '\n\033[1;32m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null || die "Chưa có $1. Tải tại $2"; }

check() {
  need go https://go.dev/dl
  need node https://nodejs.org
  need make "gói build-essential (Ubuntu) hoặc Xcode Command Line Tools (macOS)"
  need docker https://docs.docker.com/get-docker
  docker info >/dev/null 2>&1 || die "Docker chưa chạy. Mở Docker Desktop hoặc chạy: sudo systemctl start docker"
  [ "$(node -p 'Number(process.versions.node.split(".")[0])')" -ge 22 ] || die "Cần Node.js 22 trở lên, máy đang có $(node -v)"
}
ready() { [ -f $BE/config/local.yaml ] || die "Chưa cài. Chạy: ./scripts/stayflow.sh setup"; make -s -C $BE init >/dev/null; } # init chỉ bổ sung mục còn thiếu, không đổi khóa cũ
build() {
  say "Build máy chủ và giao diện"
  make -s -C $BE build
  [ $FE/node_modules -nt $FE/package-lock.json ] || npm --prefix $FE ci --no-fund --no-audit
  npm --prefix $FE run build --silent
}

# Chỉ đọc và báo. Không in giá trị nào trong local.yaml.
doctor() {
  local bad=0 v p who
  ok() { printf '  \033[32mĐạt\033[0m    %s\n' "$*"; }
  no() { printf '  \033[31mThiếu\033[0m  %s\n' "$*"; bad=1; }
  note() { printf '  \033[33mLưu ý\033[0m  %s\n' "$*"; }
  say "Phần mềm cần có"
  if v=$(go env GOVERSION 2>/dev/null); then ok "Go ${v#go} (cần $(awk '$1=="go"{print $2}' $BE/go.mod), bản cũ hơn thì Go tự tải thêm)"; else no "Go: https://go.dev/dl"; fi
  if v=$(node -v 2>/dev/null); then v=${v#v}; if [ "${v%%.*}" -ge 22 ]; then ok "Node.js $v"; else no "Node.js đang là $v, cần 22 trở lên: https://nodejs.org"; fi; else no "Node.js 22 trở lên: https://nodejs.org"; fi
  for p in npm make curl; do if command -v $p >/dev/null; then ok "$p"; else no "$p"; fi; done
  if ! command -v docker >/dev/null; then no "Docker: https://docs.docker.com/get-docker"
  elif ! docker info >/dev/null 2>&1; then no "Docker đã cài nhưng chưa chạy, hoặc tài khoản này chưa có quyền dùng"
  elif ! docker compose version >/dev/null 2>&1; then no "Docker Compose v2 (lệnh docker compose)"
  else ok "Docker $(docker version --format '{{.Server.Version}}')"; fi
  say "Đã cài tới đâu"
  if [ -f $BE/config/local.yaml ]; then ok "Có config/local.yaml"; else note "Chưa có config/local.yaml, setup sẽ tạo"; fi
  if [ -d $FE/node_modules ]; then ok "Đã tải thư viện giao diện"; else note "Chưa tải thư viện giao diện, setup sẽ tải"; fi
  if [ -x $BE/bin/server ] && [ -f $FE/dist/index.html ]; then ok "Đã build"; else note "Chưa build, setup sẽ build"; fi
  say "Cổng mạng"
  for p in 5440:PostgreSQL 6390:Redis 9100:MinIO 9101:"MinIO quản trị" 8080:"Máy chủ" 5173:"Giao diện dev"; do
    who=${p#*:} p=${p%%:*}
    if (exec 3<>/dev/tcp/127.0.0.1/"$p") 2>/dev/null; then note "$p ($who) đang có chương trình dùng. Đúng nếu StayFlow đang chạy"; else ok "$p ($who) còn trống"; fi
  done
  echo
  if [ $bad = 0 ]; then echo "Máy đủ điều kiện."; else echo "Cài các mục Thiếu rồi chạy lại ./scripts/stayflow.sh doctor. Cách cài: documents/SETUP.md"; return 1; fi
}

case "${1:-help}" in
  doctor) doctor ;;
  setup)
    check
    if [ -f $BE/config/local.yaml ]; then say "Đã có config/local.yaml, giữ nguyên"; else say "Tạo khóa và mật khẩu ngẫu nhiên"; make -s -C $BE init; fi
    say "Bật PostgreSQL, Redis và MinIO"; make -s -C $BE db
    build
    say "Tạo tài khoản và phòng ban đầu (đã có thì bỏ qua)"; make -s -C $BE seed
    say "Xong. Chạy: ./scripts/stayflow.sh start"
    echo "Cất một bản khóa mã hóa (encryption_key trong $BE/config/local.yaml) ở nơi khác. Mất khóa là không mở được bản sao lưu."
    ;;
  start)
    ready; make -s -C $BE db
    [ -x $BE/bin/server ] && [ -f $FE/dist/index.html ] || build
    say "Mở http://127.0.0.1:8080, trang quản lý ở http://127.0.0.1:8080/manage"
    cd $BE && exec ./bin/server
    ;;
  dev)
    ready; make -s -C $BE db
    trap 'kill 0' EXIT
    make -s -C $BE dev & npm --prefix $FE run dev & wait
    ;;
  update) ready; check; make -s -C $BE db; build; say "Xong. Khởi động lại máy chủ để dùng bản mới." ;;
  backup) ready; make -s -C $BE backup ;;
  status)
    make -s -C $BE db-status 2>/dev/null || echo "Docker chưa chạy hoặc chưa cài đặt."
    if curl -fsS -m 3 -o /dev/null http://127.0.0.1:8080/api/v1/public/property 2>/dev/null; then echo "Máy chủ StayFlow: đang chạy"; else echo "Máy chủ StayFlow: đang tắt"; fi
    ;;
  stop) make -s -C $BE db-down; say "Đã tắt. Dữ liệu vẫn còn." ;;
  *) sed -n '2,10p' scripts/stayflow.sh | sed 's/^# \{0,1\}//' ;;
esac
