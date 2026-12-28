// Package apperr là lỗi hiện thẳng được cho người dùng. Lỗi khác chỉ ghi log, không lộ chi tiết.
package apperr

import "net/http"

type Error struct {
	Status  int
	Code    string
	Message string
	Fields  map[string]string
}

func (e *Error) Error() string { return e.Message }

func Bad(message string) *Error {
	return &Error{Status: http.StatusBadRequest, Code: "INVALID", Message: message}
}

func Field(name, message string) *Error {
	return &Error{Status: http.StatusBadRequest, Code: "INVALID", Message: message, Fields: map[string]string{name: message}}
}

// Confirm: thao tác hợp lệ nhưng cần người dùng xác nhận rồi gửi lại với cờ tương ứng.
func Confirm(flag, message string) *Error {
	return &Error{Status: http.StatusConflict, Code: "CONFIRM", Message: message, Fields: map[string]string{"confirm": flag}}
}

func Conflict(message string) *Error {
	return &Error{Status: http.StatusConflict, Code: "CONFLICT", Message: message}
}

var (
	NotFound     = &Error{Status: http.StatusNotFound, Code: "NOT_FOUND", Message: "Không tìm thấy dữ liệu."}
	Unauthorized = &Error{Status: http.StatusUnauthorized, Code: "UNAUTHORIZED", Message: "Phiên đăng nhập đã hết. Hãy đăng nhập lại."}
	Forbidden    = &Error{Status: http.StatusForbidden, Code: "FORBIDDEN", Message: "Bạn không có quyền thực hiện thao tác này."}
	MustChange   = &Error{Status: http.StatusForbidden, Code: "MUST_CHANGE_PASSWORD", Message: "Bạn cần đổi mật khẩu trước khi tiếp tục."}
	Stale        = &Error{Status: http.StatusConflict, Code: "STALE", Message: "Dữ liệu vừa được người khác thay đổi. Hãy tải lại trang rồi thử lại."}
	TooFast      = &Error{Status: http.StatusTooManyRequests, Code: "TOO_FAST", Message: "Bạn thao tác quá nhanh. Đợi khoảng một phút rồi thử lại."}
	TooMany      = &Error{Status: http.StatusTooManyRequests, Code: "TOO_MANY", Message: "Bạn đã thử quá nhiều lần. Hãy thử lại sau 15 phút."}
)
