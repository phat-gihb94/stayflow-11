// Package response: mọi API trả về cùng một dạng {code, message, data | fields}.
package response

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

type Body struct {
	Code    string            `json:"code"`
	Message string            `json:"message,omitempty"`
	Data    any               `json:"data,omitempty"`
	Fields  map[string]string `json:"fields,omitempty"`
}

func OK(c *gin.Context, data any) { c.JSON(http.StatusOK, Body{Code: "OK", Data: data}) }

func Fail(c *gin.Context, err error) {
	e := translate(err)
	if e == nil {
		zap.L().Error("lỗi không mong đợi", zap.String("path", c.FullPath()), zap.Error(err))
		e = &apperr.Error{Status: http.StatusInternalServerError, Code: "INTERNAL", Message: "Có lỗi xảy ra, dữ liệu chưa được lưu. Hãy thử lại."}
	}
	c.AbortWithStatusJSON(e.Status, Body{Code: e.Code, Message: e.Message, Fields: e.Fields})
}

func translate(err error) *apperr.Error {
	var app *apperr.Error
	if errors.As(err, &app) {
		return app
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.NotFound
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "23P01": // exclusion_violation
			switch pg.TableName {
			case "bookings":
				return apperr.Conflict("Phòng đã có người đặt trong khoảng ngày này.")
			case "room_blocks":
				return apperr.Conflict("Phòng đã bị khóa trong khoảng ngày này.")
			case "role_grants":
				return apperr.Conflict("Người này đã được ủy quyền trong khoảng ngày này. Hãy thu lại trước nếu muốn đổi.")
			}
		case "23505":
			switch pg.ConstraintName {
			case "bookings_one_stay_per_room":
				return apperr.Conflict("Phòng đang có khách ở, chưa trả phòng.")
			case "invoices_one_per_period":
				return apperr.Conflict("Kỳ này đã có hóa đơn. Hãy hủy hóa đơn cũ trước nếu muốn lập lại.")
			}
			return apperr.Conflict("Dữ liệu này đã tồn tại.")
		case "23503":
			return apperr.Bad("Dữ liệu liên quan không tồn tại hoặc đang được dùng.")
		}
	}
	return nil
}
