package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

//go:embed setup.html
var setupHTML []byte

//go:embed studio.zip
var bundle []byte

const version = "2.0.0"
const addr = "127.0.0.1:39761"
const local = "http://" + addr
const site = "https://hova88.github.io"

var home string
var exit = make(chan bool, 1)

func routes(files http.Handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Frame-Options", "DENY")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		origin := r.Header.Get("Origin")
		if r.Host != addr || (origin != "" && origin != site && origin != local) {
			http.Error(w, "forbidden", 403)
			return
		}
		path := r.URL.Path
		switch {
		case strings.HasPrefix(path, "/source/"):
			serveSource(w, r)
		case strings.HasPrefix(path, "/v2/"):
			if origin == site {
				h.Set("Access-Control-Allow-Origin", site)
				h.Set("Access-Control-Allow-Private-Network", "true")
				h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
				h.Set("Access-Control-Allow-Headers", "Content-Type, Range")
				h.Set("Vary", "Origin")
			} else if origin != local && r.Header.Get("Sec-Fetch-Site") != "same-origin" {
				http.Error(w, "origin required", 403)
				return
			}
			if r.Method == "OPTIONS" {
				w.WriteHeader(204)
				return
			}
			if path == "/v2/ping" {
				h.Set("Content-Type", "application/json")
				fmt.Fprintf(w, `{"engine":"hova-clip","version":"%s","ready":%t}`, version, ready())
				return
			}
			if path == "/v2/open" {
				openFile(w, r)
				return
			}
			parts := strings.Split(strings.TrimPrefix(path, "/v2/"), "/")
			if len(parts) < 2 {
				http.NotFound(w, r)
				return
			}
			v, ok := sessions.Load(parts[0])
			if !ok {
				http.NotFound(w, r)
				return
			}
			s := v.(*session)
			switch parts[1] {
			case "requests":
				s.stream(w, r)
			case "data":
				if len(parts) == 3 {
					s.accept(w, r, parts[2])
				}
			case "close":
				s.cancel()
			default:
				if e := s.media(w, r, parts[1]); e != nil && r.Context().Err() == nil {
					http.Error(w, "当前文件无法解码或已关闭", 422)
				}
			}
		case strings.HasPrefix(path, "/clip/") || strings.HasPrefix(path, "/assets/"):
			files.ServeHTTP(w, r)
		default:
			management(w, r)
		}
	}
}
func main() {
	cfg, e := os.UserConfigDir()
	if e != nil {
		panic(e)
	}
	home = filepath.Join(cfg, "Hova Clip Studio")
	archive, e := zip.NewReader(bytes.NewReader(bundle), int64(len(bundle)))
	if e != nil {
		panic(e)
	}
	bg := len(os.Args) > 1 && os.Args[1] == "--background"
	listener, e := net.Listen("tcp4", addr)
	if e != nil {
		if !bg {
			launch()
		}
		return
	}
	server := http.Server{Handler: routes(http.FileServer(http.FS(archive))), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}
	go func() {
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			exit <- true
		}
	}()
	fmt.Println("Clip Studio", local)
	if !bg && os.Getenv("CLIP_HEADLESS") != "1" {
		launch()
	}
	<-exit
	sessions.Range(func(_, v any) bool { v.(*session).cancel(); return true })
	time.Sleep(180 * time.Millisecond)
	server.Close()
}
