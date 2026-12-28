package controller

import (
	"github.com/gin-gonic/gin"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
)

// GuestPage nhận mã trong thân request, không nằm trên URL, để mã không lọt vào nhật ký máy chủ.
func (h *Controller) GuestPage(c *gin.Context) {
	var in struct {
		Token string `json:"token" binding:"required,max=100"`
	}
	if bind(c, &in) {
		v, err := h.s.OpenGuestPage(c, in.Token, c.ClientIP())
		send(c, v, err)
	}
}

func (h *Controller) BookingRequest(c *gin.Context) {
	var in service.BookingRequestInput
	if bind(c, &in) {
		send(c, done, h.s.CreateBookingRequest(c, in, c.ClientIP()))
	}
}
