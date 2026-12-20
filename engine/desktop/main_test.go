package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestOrigin(t *testing.T) {
	api := routes(http.NotFoundHandler())
	tests := []struct {
		host, origin, path string
		want               int
	}{
		{addr, site, "/v2/ping", 200},
		{addr, "https://other.example", "/v2/ping", 403},
		{"elsewhere.example", site, "/v2/ping", 403},
		{addr, site, "/install", 403},
		{addr, site, "/status", 403},
		{addr, "", "/v2/open", 403},
	}
	for _, v := range tests {
		req := httptest.NewRequest("GET", "http://"+v.host+v.path, nil)
		req.Header.Set("Origin", v.origin)
		rec := httptest.NewRecorder()
		api.ServeHTTP(rec, req)
		if rec.Code != v.want {
			t.Errorf("%s received %d", v.path, rec.Code)
		}
	}
}
func TestAuthorizedRanges(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	s := &session{ctx: ctx, size: 80 << 30, requests: make(chan *chunk)}
	sources.Store("test", s)
	defer sources.Delete("test")
	go func() {
		select {
		case c := <-s.requests:
			if c.Offset != s.size-pageSize || c.End != s.size {
				t.Errorf("unexpected range: %d-%d", c.Offset, c.End)
			}
			data := make([]byte, pageSize)
			copy(data[pageSize-4:], "tail")
			c.result <- data
		case <-ctx.Done():
		}
	}()
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest("GET", local+"/source/test", nil).WithContext(ctx)
		req.Header.Set("Range", "bytes=85899345916-")
		rec := httptest.NewRecorder()
		serveSource(rec, req)
		if rec.Code != 206 || rec.Body.String() != "tail" {
			t.Fatalf("invalid range response")
		}
	}
}
func TestStartupOptIn(t *testing.T) {
	temp := t.TempDir()
	t.Setenv("HOME", temp)
	t.Setenv("APPDATA", temp)
	old := home
	home = filepath.Join(temp, "Hova Clip Studio")
	defer func() { home = old }()
	if err := shortcut(true); err != nil {
		t.Fatal(err)
	}
	if err := shortcut(false); err != nil {
		t.Fatal(err)
	}
	filepath.Walk(temp, func(path string, info os.FileInfo, e error) error {
		if e != nil {
			return e
		}
		if !info.IsDir() {
			t.Errorf("left shortcut: %s", path)
		}
		return nil
	})
}
