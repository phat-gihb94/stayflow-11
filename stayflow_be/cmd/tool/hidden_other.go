//go:build !windows

package main

import (
	"os/exec"
	"syscall"
)

// hidden tách database khỏi cửa sổ dòng lệnh, để Ctrl+C không tắt nó trước máy chủ.
func hidden(cmd *exec.Cmd) { cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true} }
