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

func TestOfflineRefreshRequiresLocalAction(t *testing.T) {
	old := home
	home = t.TempDir()
	defer func() { home = old }()
	write := func(path, data string) {
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(filepath.Join(home, "installed-v2"), "2")
	for _, toolName := range []string{"ffmpeg", "ffprobe", "ClipStudio"} {
		write(tool(toolName), "old")
	}
	api := routes(http.NotFoundHandler())
	for _, existing := range []string{version, "3.0.0", "unknown"} {
		write(filepath.Join(home, "installed-v2"), existing)
		if canRefresh() {
			t.Fatalf("unexpected offline upgrade eligibility for %s", existing)
		}
	}
	for _, existing := range []string{"2.1.0", "2.2.0", "2.2.1", "2.3.0", "2.3.1", "2.3.2", "2.3.3", "2.3.4", "2.4.0", "2.5.0", "2.6.0", "2.6.1", "2.6.2", "2.7.0", "2"} {
		write(filepath.Join(home, "installed-v2"), existing)
		if !canRefresh() {
			t.Fatalf("missing offline upgrade for %s", existing)
		}
	}
	for _, test := range []struct {
		origin, header string
		want           int
	}{
		{site, "1", 403}, {local, "", 403}, {local, "1", 200}, {local, "1", 409},
	} {
		req := httptest.NewRequest("POST", local+"/refresh", nil)
		req.Header.Set("Origin", test.origin)
		req.Header.Set("X-Clip-Setup", test.header)
		rec := httptest.NewRecorder()
		api.ServeHTTP(rec, req)
		if rec.Code != test.want {
			t.Fatalf("refresh received %d instead of %d: %s", rec.Code, test.want, rec.Body.String())
		}
	}
	if canRefresh() || !ready() {
		t.Fatal("post-upgrade state")
	}
	for _, toolName := range []string{"ffmpeg", "ffprobe"} {
		data, err := os.ReadFile(tool(toolName))
		if err != nil || string(data) != "old" {
			t.Fatal("replaced media tools")
		}
	}
}
