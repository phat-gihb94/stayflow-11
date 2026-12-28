// Package schema nhúng migration vào file chạy, nên máy chủ không cần cài goose.
package schema

import "embed"

//go:embed *.sql
var FS embed.FS
