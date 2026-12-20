package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

func secret() string {
	var b [24]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}

// A browser File is a seekable HTTP source for just this tab's FFmpeg
// jobs. Only a single bounded range per reader is in flight at a time.
// The decoder URL is separate from the browser capability and never
// leaves the engine.
type chunk struct {
	ID          string
	Offset, End int64
	result      chan []byte
}
type session struct {
	ctx           context.Context
	cancel        context.CancelFunc
	token, source string
	size          int64
	requests      chan *chunk
	pending       sync.Map
	active        sync.Map
	cache         [24]struct {
		offset int64
		data   []byte
	}
	cursor    int
	connected bool
	mu        sync.Mutex
}

var sessions sync.Map
var sources sync.Map
var capacity = make(chan struct{}, 12)

func openFile(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" || !ready() {
		http.Error(w, "请先完成安装", 409)
		return
	}
	n, e := strconv.ParseInt(r.URL.Query().Get("size"), 10, 64)
	if e != nil || n <= 0 || n > 1<<46 {
		http.Error(w, "文件大小无效", 400)
		return
	}
	select {
	case capacity <- struct{}{}:
	default:
		http.Error(w, "请关闭多余的工作台", 429)
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	s := &session{ctx: ctx, cancel: cancel, token: secret(), source: secret(), size: n, requests: make(chan *chunk)}
	sessions.Store(s.token, s)
	sources.Store(s.source, s)
	go func() {
		defer func() { sessions.Delete(s.token); sources.Delete(s.source); <-capacity }()
		select {
		case <-ctx.Done():
			return
		case <-time.After(20 * time.Second):
			s.mu.Lock()
			ok := s.connected
			s.mu.Unlock()
			if !ok {
				cancel()
				return
			}
		}
		<-ctx.Done()
	}()
	json.NewEncoder(w).Encode(map[string]string{"id": s.token})
}
func (s *session) stream(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	if s.connected {
		s.mu.Unlock()
		http.Error(w, "already connected", 409)
		return
	}
	s.connected = true
	s.mu.Unlock()
	defer s.cancel()
	w.Header().Set("Content-Type", "application/x-ndjson")
	enc := json.NewEncoder(w)
	flush := w.(http.Flusher)
	flush.Flush()
	keep := time.NewTicker(12 * time.Second)
	defer keep.Stop()
	for {
		select {
		case <-s.ctx.Done():
			return
		case <-r.Context().Done():
			return
		case c := <-s.requests:
			if enc.Encode(c) != nil {
				return
			}
		case <-keep.C:
			if enc.Encode(nil) != nil {
				return
			}
		}
		flush.Flush()
	}
}
func (s *session) accept(w http.ResponseWriter, r *http.Request, id string) {
	v, ok := s.pending.LoadAndDelete(id)
	if !ok || r.Method != "POST" {
		w.WriteHeader(204)
		return
	}
	c := v.(*chunk)
	data := make([]byte, c.End-c.Offset)
	if _, e := io.ReadFull(r.Body, data); e != nil {
		data = nil
	}
	c.result <- data
	w.WriteHeader(204)
}
func (s *session) read(ctx context.Context, offset, end int64) []byte {
	c := &chunk{secret(), offset, end, make(chan []byte, 1)}
	s.pending.Store(c.ID, c)
	defer s.pending.Delete(c.ID)
	wait := time.NewTimer(40 * time.Second)
	defer wait.Stop()
	select {
	case s.requests <- c:
	case <-ctx.Done():
		return nil
	case <-s.ctx.Done():
		return nil
	case <-wait.C:
		return nil
	}
	select {
	case data := <-c.result:
		return data
	case <-ctx.Done():
		return nil
	case <-s.ctx.Done():
		return nil
	case <-wait.C:
		return nil
	}
}

// Cache aligned pages, bounding retained video bytes to 24 MiB per tab.
const pageSize int64 = 1 << 20

func (s *session) page(ctx context.Context, pos int64) []byte {
	s.mu.Lock()
	for _, b := range s.cache {
		if b.offset == pos && b.data != nil {
			s.mu.Unlock()
			return b.data
		}
	}
	s.mu.Unlock()
	data := s.read(ctx, pos, min(s.size, pos+pageSize))
	if data != nil {
		s.mu.Lock()
		p := &s.cache[s.cursor]
		p.offset = pos
		p.data = data
		s.cursor = (s.cursor + 1) % len(s.cache)
		s.mu.Unlock()
	}
	return data
}
func serveSource(w http.ResponseWriter, r *http.Request) {
	v, ok := sources.Load(strings.TrimPrefix(r.URL.Path, "/source/"))
	if !ok || r.Header.Get("Origin") != "" {
		http.NotFound(w, r)
		return
	}
	s := v.(*session)
	var start int64
	end := s.size
	code := 200
	if raw := r.Header.Get("Range"); raw != "" {
		a, b, _ := strings.Cut(strings.TrimPrefix(raw, "bytes="), "-")
		var e error
		start, e = strconv.ParseInt(a, 10, 64)
		if b != "" {
			if last, err := strconv.ParseInt(b, 10, 64); err == nil && last < s.size {
				end = last + 1
			}
		}
		if e != nil || start < 0 || start >= end {
			w.WriteHeader(416)
			return
		}
		code = 206
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end-1, s.size))
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Content-Length", strconv.FormatInt(end-start, 10))
	w.WriteHeader(code)
	if r.Method == "HEAD" {
		return
	}

	for start < end {
		base := start / pageSize * pageSize
		next := min(end, base+pageSize)
		data := s.page(r.Context(), base)
		if data == nil {
			return
		}
		if _, e := w.Write(data[start-base : next-base]); e != nil {
			return
		}
		start = next

	}
}
