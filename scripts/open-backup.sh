#!/usr/bin/env bash
# Mở bản sao lưu StayFlow (.sfb) ra file Excel để xem, file SQL để nạp vào database, và ảnh. Chỉ đọc bản sao lưu, không đụng dữ liệu đang chạy.
#   ./scripts/open-backup.sh                 mở bản mới nhất trên máy này
#   ./scripts/open-backup.sh <file.sfb>      mở một bản đã tải về, nhận cả đường dẫn kiểu Windows
#   ./scripts/open-backup.sh <file ảnh>      giải mã một ảnh tải từ bucket stayflow-files
#   ./scripts/open-backup.sh --clean         xóa mọi thứ đã giải mã
# Khóa lấy từ stayflow_be/config/local.yaml. Máy không có file đó thì chương trình hỏi khóa.
set -euo pipefail
here=$PWD
cd "$(dirname "${BASH_SOURCE[0]}")/../stayflow_be"
opened=data/opened

case "${1:-}" in
  -h | --help) sed -n '2,7p' ../scripts/open-backup.sh | sed 's/^# \{0,1\}//'; exit ;;
  --clean) rm -rf -- "$opened"; echo "Đã xóa các file đã giải mã. Bản sao lưu gốc vẫn còn."; exit ;;
  "")
    file=$(find data/backups -maxdepth 1 -name 'stayflow-*.sfb' 2>/dev/null | sort | tail -n 1)
    [ -n "$file" ] || { echo "Chưa có bản sao lưu nào trong stayflow_be/data/backups." >&2; exit 1; } ;;
  [A-Za-z]:\\*) file=$(wslpath -u "$1") ;;
  /*) file=$1 ;;
  *) file=$here/$1 ;;
esac
[ -f "$file" ] || { echo "Không thấy file: $file" >&2; exit 1; }

name=$(basename "$file" .sfb)
out=$opened/$name
echo "Đang mở $(basename "$file")…"
if command -v go >/dev/null; then go run ./cmd/tool open-backup "$file" "$out"; else ./bin/tool open-backup "$file" "$out"; fi

echo
echo "File đã giải mã nằm trong stayflow_be/$out, ai mở máy này cũng đọc được."
echo "Xem xong hãy xóa: ./scripts/open-backup.sh --clean"
# Mở thư mục kết quả nếu máy có giao diện.
if [ -t 1 ]; then
  if command -v explorer.exe >/dev/null; then explorer.exe "$(wslpath -w "$out")" || true
  elif command -v open >/dev/null; then open "$out"
  elif command -v xdg-open >/dev/null; then xdg-open "$out" >/dev/null 2>&1 || true; fi
fi
