package logger

import (
	"os"

	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
	"gopkg.in/natefinch/lumberjack.v2"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
)

func Init(c config.Logger) {
	level, err := zapcore.ParseLevel(c.Level)
	if err != nil {
		level = zap.InfoLevel
	}
	cfg := zap.NewProductionEncoderConfig()
	cfg.EncodeTime = zapcore.ISO8601TimeEncoder
	var sink zapcore.WriteSyncer = zapcore.AddSync(os.Stdout)
	if c.Filename != "" {
		sink = zapcore.AddSync(&lumberjack.Logger{Filename: c.Filename, MaxSize: 20, MaxBackups: 5, MaxAge: 30, Compress: true})
	}
	zap.ReplaceGlobals(zap.New(zapcore.NewCore(zapcore.NewJSONEncoder(cfg), sink, level)))
}
