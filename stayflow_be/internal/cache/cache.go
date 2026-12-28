// Package cache giữ tạm kết quả tính sẵn trong Redis và đếm số lần gọi API.
// Redis CHỈ là bản nháp: tắt Redis thì app vẫn chạy đúng, chỉ chậm hơn. Không để dữ liệu riêng của khách ở đây.
package cache

import (
	"context"
	"encoding/json"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/redis/go-redis/v9"
	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
)

const (
	pause   = 5 * time.Second // Redis lỗi thì nghỉ chừng này rồi mới thử lại, để không request nào phải chờ
	maxKeys = 20_000          // số địa chỉ tối đa bộ đếm trong máy nhớ cùng lúc
)

type Cache struct {
	rdb    *redis.Client // nil khi không dùng Redis
	prefix string
	ttl    time.Duration

	retryAt atomic.Int64
	// stale: có dữ liệu đã đổi mà chưa báo được cho Redis. Còn cờ này thì không đọc bản nháp cũ.
	stale atomic.Bool

	mu     sync.Mutex
	counts map[string]int
	window int64
}

// New không bao giờ báo lỗi: Redis chưa chạy thì app vẫn phải mở được.
func New(c config.Redis, scope string) *Cache {
	k := &Cache{prefix: "stayflow:" + scope + ":", ttl: time.Duration(c.TTLSeconds) * time.Second, counts: map[string]int{}}
	if c.Addr != "" {
		k.rdb = redis.NewClient(&redis.Options{Addr: c.Addr, Password: c.Password, DB: c.DB, DialTimeout: 300 * time.Millisecond,
			ReadTimeout: 300 * time.Millisecond, WriteTimeout: 300 * time.Millisecond, MaxRetries: -1, DialerRetries: 1, DisableIdentity: true})
		k.stale.Store(true) // dữ liệu có thể đã đổi lúc app tắt
	}
	return k
}

func (k *Cache) Close() error {
	if k.rdb == nil {
		return nil
	}
	return k.rdb.Close()
}

func (k *Cache) ready() bool { return k.rdb != nil && time.Now().UnixNano() >= k.retryAt.Load() }

// failed ghi lỗi một lần rồi tạm nghỉ. Trả true nếu err là lỗi thật.
func (k *Cache) failed(ctx context.Context, err error) bool {
	if err == nil || err == redis.Nil {
		return false
	}
	if ctx.Err() == nil { // người dùng đóng trang giữa chừng không phải lỗi của Redis
		k.retryAt.Store(time.Now().Add(pause).UnixNano())
		zap.L().Warn("Redis không trả lời, app chạy không có bộ nhớ tạm", zap.Error(err))
	}
	return true
}

// Clear bỏ mọi kết quả cũ bằng cách tăng số phiên bản. Gọi sau MỖI lần ghi dữ liệu xong.
func (k *Cache) Clear() {
	if k.rdb == nil {
		return
	}
	k.stale.Store(true)
	k.refresh()
}

// refresh báo cho Redis là dữ liệu đã đổi. Chưa báo được thì cờ stale còn nguyên.
func (k *Cache) refresh() bool {
	if !k.stale.Load() {
		return true
	}
	if !k.ready() {
		return false
	}
	// Không dùng context của request: người dùng đóng trang thì vẫn phải báo cho xong.
	ctx, cancel := context.WithTimeout(context.Background(), 600*time.Millisecond)
	defer cancel()
	k.stale.Store(false) // hạ cờ TRƯỚC: ai ghi thêm trong lúc này sẽ tự dựng lại
	if k.failed(ctx, k.rdb.Incr(ctx, k.prefix+"version").Err()) {
		k.stale.Store(true)
		return false
	}
	return true
}

// Get trả kết quả đã có, hoặc gọi load rồi cất lại. name không được chứa dữ liệu riêng của khách.
func Get[T any](ctx context.Context, k *Cache, name string, load func() (T, error)) (T, error) {
	if k == nil || k.ttl <= 0 || !k.ready() || !k.refresh() {
		return load()
	}
	// Đọc phiên bản TRƯỚC khi tính: nếu dữ liệu đổi trong lúc tính, kết quả cũ nằm ở phiên bản cũ và không ai đọc nữa.
	version, err := k.rdb.Get(ctx, k.prefix+"version").Int64()
	if k.failed(ctx, err) {
		return load()
	}
	key := k.prefix + strconv.FormatInt(version, 10) + ":" + name
	raw, err := k.rdb.Get(ctx, key).Bytes()
	if k.failed(ctx, err) {
		return load()
	}
	if err == nil {
		var v T
		if json.Unmarshal(raw, &v) == nil {
			return v, nil
		}
	}
	v, err := load()
	if err != nil {
		return v, err
	}
	if raw, e := json.Marshal(v); e == nil {
		k.failed(ctx, k.rdb.Set(ctx, key, raw, k.ttl).Err())
	}
	return v, nil
}

// Allow đếm số lần gọi của key trong phút này, trả false khi quá limit. limit bằng 0 là không giới hạn.
// Redis lỗi thì đếm trong máy, giới hạn không bao giờ bị bỏ qua.
func (k *Cache) Allow(ctx context.Context, key string, limit int) bool {
	if limit <= 0 {
		return true
	}
	minute := time.Now().Unix() / 60
	if k.ready() {
		name := k.prefix + "calls:" + strconv.FormatInt(minute, 10) + ":" + key
		pipe := k.rdb.Pipeline()
		n := pipe.Incr(ctx, name)
		pipe.Expire(ctx, name, 2*time.Minute)
		_, err := pipe.Exec(ctx)
		if !k.failed(ctx, err) {
			return n.Val() <= int64(limit)
		}
	}
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.window != minute || len(k.counts) > maxKeys {
		k.window, k.counts = minute, map[string]int{}
	}
	k.counts[key]++
	return k.counts[key] <= limit
}
