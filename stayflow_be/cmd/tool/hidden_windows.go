package main

import (
	"os/exec"
	"syscall"
)

// hidden cho database chạy trong cửa sổ ẩn riêng. Dùng chung cửa sổ với app thì đóng cửa sổ là database hỏng giữa chừng.
func hidden(cmd *exec.Cmd) {
	const createNoWindow = 0x08000000
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
}
