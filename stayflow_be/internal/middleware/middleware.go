package middleware

import (
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/controller"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/response"
)

// CSRFHeader: trang web khác không gửi được header riêng này nếu server không cho phép qua CORS.
const CSRFHeader = "X-StayFlow"

// AnyUser: chỉ cần đăng nhập. Phải ghi rõ, để không quên khai báo quyền.
const AnyUser = "*"

func Log(c *gin.Context) {
	start := time.Now()
	c.Next()
	// Không ghi query: ô tìm kiếm có thể chứa số giấy tờ hoặc số điện thoại.
	zap.L().Info("http", zap.String("method", c.Request.Method), zap.String("path", c.Request.URL.Path), zap.Int("status", c.Writer.Status()),
		zap.Duration("took", time.Since(start)), zap.String("ip", c.ClientIP()))
}

func Recover(c *gin.Context) {
	defer func() {
		if r := recover(); r != nil {
			zap.L().Error("panic", zap.Any("reason", r), zap.Stack("stack"))
			response.Fail(c, http.ErrAbortHandler)
		}
	}()
	c.Next()
}

func Secure(cfg *config.Config) gin.HandlerFunc {
	return func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Cache-Control", "no-store")
		if cfg.Security.CookieSecure {
			h.Set("Strict-Transport-Security", "max-age=31536000")
		}
		if origin := c.GetHeader("Origin"); origin != "" && slices.Contains(cfg.Server.CORSOrigins, origin) {
			h.Set("Access-Control-Allow-Origin", origin)
			h.Set("Access-Control-Allow-Credentials", "true")
			h.Set("Access-Control-Allow-Headers", "Content-Type, "+CSRFHeader)
			h.Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE")
			h.Add("Vary", "Origin")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead && c.GetHeader(CSRFHeader) == "" {
			response.Fail(c, apperr.Forbidden)
			return
		}
		limit := int64(1 << 20)
		if c.ContentType() == "multipart/form-data" {
			limit = (cfg.Storage.MaxUploadMB + 1) << 20
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, limit)
		c.Next()
	}
}

// Limit giới hạn số lần một địa chỉ gọi các API không cần đăng nhập.
func Limit(s *service.Service, group string, perMinute int) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !s.Cache.Allow(c, group+":"+c.ClientIP(), perMinute) {
			c.Header("Retry-After", "60")
			response.Fail(c, apperr.TooFast)
		}
	}
}

// LimitUser giới hạn số lần một tài khoản gọi API. Đếm theo tài khoản, không theo địa chỉ: cả nhà thường chung một mạng. Đặt sau Auth.
func LimitUser(s *service.Service, perMinute int) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !s.Cache.Allow(c, "user:"+strconv.FormatInt(controller.ActorOf(c).ID, 10), perMinute) {
			c.Header("Retry-After", "60")
			response.Fail(c, apperr.TooFast)
		}
	}
}

func Auth(s *service.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		token, err := c.Cookie(controller.CookieName)
		if err != nil {
			response.Fail(c, apperr.Unauthorized)
			return
		}
		actor, err := s.ActorFromToken(c, token)
		if err != nil {
			response.Fail(c, err)
			return
		}
		controller.SetActor(c, actor)
	}
}

func Permission(code string) gin.HandlerFunc {
	return func(c *gin.Context) {
		actor := controller.ActorOf(c)
		switch {
		case actor.MustChangePassword && code != AnyUser:
			response.Fail(c, apperr.MustChange)
		case code != AnyUser && !actor.Can(code):
			response.Fail(c, apperr.Forbidden)
		}
	}
}
