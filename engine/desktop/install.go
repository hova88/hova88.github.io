package main

import (
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

var installMu sync.Mutex
var installing bool
var state string

func progress(status string) { installMu.Lock(); state = status; installMu.Unlock() }
func ready() bool {
	_, e := os.Stat(filepath.Join(home, "installed-v2"))
	if e != nil {
		return false
	}
	for _, name := range []string{"ffmpeg", "ffprobe"} {
		if _, err := os.Stat(tool(name)); err != nil {
			return false
		}
	}
	return true
}
func shortcut(enable bool) error {
	var path, content string
	bin := tool("ClipStudio")
	user, _ := os.UserHomeDir()
	switch runtime.GOOS {
	case "windows":
		path = filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "Hova Clip Studio.cmd")
		content = "@echo off\r\nstart \"\" \"%APPDATA%\\Hova Clip Studio\\ClipStudio.exe\" --background\r\n"
	case "darwin":
		path = filepath.Join(user, "Library", "LaunchAgents", "io.github.hova88.clip.plist")
		var esc strings.Builder
		xml.EscapeText(&esc, []byte(bin))
		content = fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>Label</key><string>io.github.hova88.clip</string>
<key>ProgramArguments</key><array><string>%s</string><string>--background</string></array>
<key>RunAtLoad</key><true/></dict></plist>`, esc.String())
	case "linux":
		path = filepath.Join(filepath.Dir(home), "autostart", "hova-clip.desktop")
		esc := strings.NewReplacer("\\", "\\\\", "\"", "\\\"", "%", "%%", "$", "\\$", "`", "\\`").Replace(bin)
		content = "[Desktop Entry]\nType=Application\nName=Clip Studio\nExec=\"" + esc + "\" --background\nTerminal=false\n"
	}
	if enable {
		return writeFile(path, strings.NewReader(content), 0644)
	}
	e := os.Remove(path)
	if errors.Is(e, os.ErrNotExist) {
		return nil
	}
	return e
}
func install(auto bool) error {
	if e := os.MkdirAll(home, 0700); e != nil {
		return e
	}
	for i, name := range []string{"ffmpeg", "ffprobe"} {
		progress(fmt.Sprintf("正在准备 %s（%d / 2）", name, i+1))
		if e := download(name); e != nil {
			return e
		}
	}
	if err := copyEngine(); err != nil {
		return err
	}
	if e := shortcut(auto); e != nil {
		return fmt.Errorf("登录启动设置失败，请取消勾选重试：%v", e)
	}
	return markInstalled()
}

// Only allow upgrades from known previous installations. Preserve verified
// media tools and startup preference, and never downgrade a newer version.
func canRefresh() bool {
	data, err := os.ReadFile(filepath.Join(home, "installed-v2"))
	if err != nil {
		return false
	}
	switch strings.TrimSpace(string(data)) {
	case "2", "2.1.0", "2.2.0", "2.2.1", "2.3.0", "2.3.1", "2.3.2", "2.3.3", "2.3.4", "2.4.0", "2.5.0", "2.6.0", "2.6.1", "2.6.2", "2.7.0":
		return ready()
	default:
		return false
	}
}
func markInstalled() error {
	return writeFile(filepath.Join(home, "installed-v2"), strings.NewReader(version), 0600)
}
func copyEngine() error {
	src, e := os.Executable()
	if e != nil {
		return e
	}
	if src != tool("ClipStudio") {
		f, e := os.Open(src)
		if e != nil {
			return e
		}
		defer f.Close()
		if e = writeFile(tool("ClipStudio"), f, 0755); e != nil {
			return e
		}
	}
	return nil
}
func management(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Origin") != "" && r.Header.Get("Origin") != local {
		http.Error(w, "forbidden", 403)
		return
	}
	if r.URL.Path == "/" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		w.Write(setupHTML)
		return
	}
	if r.URL.Path == "/status" {
		installMu.Lock()
		defer installMu.Unlock()
		json.NewEncoder(w).Encode(map[string]any{"ready": ready(), "refresh": canRefresh(), "busy": installing, "message": state, "version": version, "path": home})
		return
	}
	if r.Method != "POST" || r.Header.Get("Origin") != local || r.Header.Get("X-Clip-Setup") != "1" {
		http.Error(w, "forbidden", 403)
		return
	}
	switch r.URL.Path {
	case "/install":
		installMu.Lock()
		defer installMu.Unlock()
		if installing || ready() {
			w.WriteHeader(409)
			return
		}
		installing = true
		auto := r.URL.Query().Get("auto") == "1"
		go func() {
			err := install(auto)
			installMu.Lock()
			defer installMu.Unlock()
			installing = false
			state = ""
			if err != nil {
				state = err.Error()
			}
		}()
	case "/refresh":
		installMu.Lock()
		defer installMu.Unlock()
		if installing || !canRefresh() {
			w.WriteHeader(http.StatusConflict)
			return
		}
		if err := copyEngine(); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		if err := markInstalled(); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
		}
	case "/startup":
		if e := shortcut(r.URL.Query().Get("auto") == "1"); e != nil {
			http.Error(w, e.Error(), 500)
			return
		}
	case "/quit":
		go func() { exit <- true }()
	default:
		http.NotFound(w, r)
	}
}
func launch() {
	var c *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		c = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", local+"/")
	case "darwin":
		c = exec.Command("open", local+"/")
	default:
		c = exec.Command("xdg-open", local+"/")
	}
	if err := c.Start(); err == nil {
		go c.Wait()
	}
}
