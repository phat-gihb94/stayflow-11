.PHONY: help init db db-down db-status dev build seed sample clear-sample backup pull-backups move-files test lint gen vuln
GOBIN := $(shell go env GOPATH)/bin

help:            ## Xem các lệnh
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed 's/:.*## /\t/' | expand -t 16
init:            ## Tạo config/local.yaml (chạy một lần)
	go run ./cmd/tool init
db:              ## Bật PostgreSQL, Redis và MinIO
	go run ./cmd/tool compose up -d --wait
db-down:         ## Tắt PostgreSQL, Redis và MinIO, giữ dữ liệu
	go run ./cmd/tool compose down
db-status:       ## Xem PostgreSQL, Redis và MinIO có đang chạy không
	@go run ./cmd/tool compose ps --format 'table {{.Service}}\t{{.Status}}\t{{.Ports}}'
dev:             ## Chạy API ở http://127.0.0.1:8080
	go run ./cmd/server
build:           ## Tạo file chạy trong bin/
	CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o bin/ ./cmd/server ./cmd/tool
seed:            ## Tạo tài khoản và phòng ban đầu
	go run ./cmd/tool seed
sample:          ## Thêm dữ liệu mẫu
	go run ./cmd/tool sample
clear-sample:    ## Xóa dữ liệu mẫu
	go run ./cmd/tool clear-sample
backup:          ## Sao lưu ngay
	go run ./cmd/tool backup
pull-backups:    ## Tải bản sao lưu từ kho S3 về máy này
	go run ./cmd/tool pull-backups
move-files:      ## Chép ảnh đang nằm trong máy vào kho S3
	go run ./cmd/tool move-files
test:            ## Chạy mọi test (cần `make db`; dùng database riêng, không đụng dữ liệu thật)
	go test -parallel 6 ./...
lint:            ## Kiểm tra định dạng và lỗi thường gặp
	@test -z "$$(gofmt -l .)" || (gofmt -l . && exit 1)
	go vet ./...
gen:             ## Sinh lại internal/repository từ sql/queries
	$(GOBIN)/sqlc generate
vuln:            ## Tìm lỗ hổng trong thư viện
	$(GOBIN)/govulncheck ./...
