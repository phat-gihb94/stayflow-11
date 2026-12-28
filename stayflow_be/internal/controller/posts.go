package controller

import (
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/response"
)

func (h *Controller) PublicPosts(c *gin.Context) {
	var q service.Query
	if err := c.ShouldBindQuery(&q); err != nil {
		response.Fail(c, bindError(err))
		return
	}
	v, err := h.s.PublicPosts(c, q)
	send(c, v, err)
}

func (h *Controller) PublicPost(c *gin.Context) {
	v, err := h.s.PublicPost(c, c.Param("slug"))
	send(c, v, err)
}

func (h *Controller) UploadPostPhoto(c *gin.Context) {
	postID, ok := paramID(c)
	if !ok {
		return
	}
	f, _, err := c.Request.FormFile("file")
	if err != nil {
		response.Fail(c, apperr.Bad(fmt.Sprintf("Hãy chọn ảnh, tối đa %d MB.", h.cfg.Storage.MaxUploadMB)))
		return
	}
	defer f.Close()
	id, err := h.s.AddPostPhoto(c, ActorOf(c), postID, f)
	send(c, gin.H{"id": id}, err)
}

func (h *Controller) DeletePostPhoto(c *gin.Context) {
	send(c, done, h.s.DeletePostPhoto(c, ActorOf(c), c.Param("id")))
}

func (h *Controller) PostPhoto(public bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		data, mime, err := h.s.OpenPostPhoto(c, c.Param("id"), public)
		if err != nil {
			response.Fail(c, err)
			return
		}
		// Ảnh công khai chỉ giữ 1 giờ để gỡ bài là ảnh sớm hết hiện.
		cache := "public, max-age=3600"
		if !public {
			cache = "private, max-age=86400"
		}
		c.Header("Cache-Control", cache)
		c.Header("Content-Security-Policy", "default-src 'none'")
		c.Data(http.StatusOK, mime, data)
	}
}
