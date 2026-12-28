package controller

import (
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/response"
)

func (h *Controller) RoomDetail(c *gin.Context) {
	if id, ok := paramID(c); ok {
		v, err := h.s.GetRoomDetail(c, ActorOf(c), id)
		send(c, v, err)
	}
}

func (h *Controller) UploadRoomPhoto(c *gin.Context) {
	id, ok := paramID(c)
	if !ok {
		return
	}
	f, _, err := c.Request.FormFile("file")
	if err != nil {
		response.Fail(c, apperr.Bad(fmt.Sprintf("Hãy chọn ảnh, tối đa %d MB.", h.cfg.Storage.MaxUploadMB)))
		return
	}
	defer f.Close()
	send(c, done, h.s.AddRoomPhoto(c, ActorOf(c), id, f))
}

func (h *Controller) UploadSitePhoto(c *gin.Context) {
	f, _, err := c.Request.FormFile("file")
	if err != nil {
		response.Fail(c, apperr.Bad(fmt.Sprintf("Hãy chọn ảnh, tối đa %d MB.", h.cfg.Storage.MaxUploadMB)))
		return
	}
	defer f.Close()
	if c.Query("add") != "" {
		send(c, done, h.s.AddSiteSlide(c, ActorOf(c), c.Param("slot"), f))
		return
	}
	send(c, done, h.s.SetSitePhoto(c, ActorOf(c), c.Param("slot"), f))
}

func (h *Controller) DeleteSiteSlide(c *gin.Context) {
	send(c, done, h.s.DeleteSiteSlide(c, ActorOf(c), c.Param("id")))
}

func (h *Controller) ResetSitePhoto(c *gin.Context) {
	send(c, done, h.s.ResetSitePhoto(c, ActorOf(c), c.Param("slot")))
}

// SitePhoto: mã ảnh đổi mỗi lần thay ảnh, nên trình duyệt giữ lâu được.
func (h *Controller) SitePhoto(c *gin.Context) {
	data, mime, err := h.s.OpenSitePhoto(c, c.Param("id"))
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Header("Cache-Control", "public, max-age=604800")
	c.Header("Content-Security-Policy", "default-src 'none'")
	c.Data(http.StatusOK, mime, data)
}

func (h *Controller) DeleteRoomPhoto(c *gin.Context) {
	send(c, done, h.s.DeleteRoomPhoto(c, ActorOf(c), c.Param("id")))
}

func (h *Controller) RoomPhoto(public bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		data, mime, err := h.s.OpenRoomPhoto(c, c.Param("id"), public)
		if err != nil {
			response.Fail(c, err)
			return
		}
		// Mã ảnh không bao giờ trỏ sang ảnh khác. Ảnh công khai chỉ giữ 1 giờ để ẩn phòng là ảnh sớm hết hiện.
		cache := "public, max-age=3600"
		if !public {
			cache = "private, max-age=86400"
		}
		c.Header("Cache-Control", cache)
		c.Header("Content-Security-Policy", "default-src 'none'")
		c.Data(http.StatusOK, mime, data)
	}
}

func (h *Controller) PublicRooms(c *gin.Context) {
	v, err := h.s.PublicRooms(c)
	send(c, v, err)
}
