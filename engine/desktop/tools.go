package main

import (
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

// Upstream compressed assets are fetched directly from the publisher only
// during installation. Never execute one before checking its pinned digest.
const release = "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/"

var sums = map[string]string{
	"ffmpeg-linux-x64.gz":     "bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa",
	"ffmpeg-linux-arm64.gz":   "754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0",
	"ffmpeg-win32-x64.gz":     "8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77",
	"ffmpeg-darwin-arm64.gz":  "8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa",
	"ffmpeg-darwin-x64.gz":    "929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106",
	"ffprobe-linux-x64.gz":    "25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067",
	"ffprobe-linux-arm64.gz":  "2ab6aba60ee84412dff9188720703376cb4e7aaf7e0b5e43aa8249f2acae5bf8",
	"ffprobe-win32-x64.gz":    "f309e6223ad89d2fe54bccd420a7709b66fd27540674e92309578ed491a43c8d",
	"ffprobe-darwin-arm64.gz": "d986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be",
	"ffprobe-darwin-x64.gz":   "d4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186",
}

func exe(s string) string {
	if runtime.GOOS == "windows" {
		return s + ".exe"
	}
	return s
}
func tool(name string) string { return filepath.Join(home, exe(name)) }
func command(name string, args ...string) *exec.Cmd {
	cmd := exec.Command(tool(name), args...)
	configure(cmd)
	return cmd
}
func download(name string) error {
	platform := map[string]string{"windows": "win32", "darwin": "darwin", "linux": "linux"}[runtime.GOOS]
	arch := map[string]string{"amd64": "x64", "arm64": "arm64"}[runtime.GOARCH]
	asset := name + "-" + platform + "-" + arch + ".gz"
	if sums[asset] == "" {
		return errors.New("不支持此架构")
	}
	dst := tool(name)
	client := http.Client{Timeout: 15 * time.Minute}
	res, e := client.Get(release + asset)
	if e != nil {
		return fmt.Errorf("无法下载 %s，请检查 GitHub 连接", name)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 || res.Request.URL.Scheme != "https" {
		return fmt.Errorf("%s 下载失败 (%d)", name, res.StatusCode)
	}
	tmp, e := os.CreateTemp(home, "download-*")
	if e != nil {
		return e
	}
	defer os.Remove(tmp.Name())
	defer tmp.Close()
	h := sha256.New()
	if _, e = io.Copy(io.MultiWriter(h, tmp), io.LimitReader(res.Body, 100<<20)); e != nil {
		return e
	}
	if hex.EncodeToString(h.Sum(nil)) != sums[asset] {
		return errors.New(name + " 完整性检查失败")
	}
	if _, e = tmp.Seek(0, 0); e != nil {
		return e
	}
	gz, e := gzip.NewReader(tmp)
	if e != nil {
		return e
	}
	defer gz.Close()
	if e = writeFile(dst, gz, 0755); e != nil {
		return e
	}
	return command(name, "-version").Run()
}
func writeFile(path string, src io.Reader, mode os.FileMode) error {
	if e := os.MkdirAll(filepath.Dir(path), 0700); e != nil {
		return e
	}
	tmp, e := os.CreateTemp(filepath.Dir(path), ".clip-*")
	if e != nil {
		return e
	}
	defer os.Remove(tmp.Name())
	_, e = io.Copy(tmp, src)
	if err := tmp.Close(); e == nil {
		e = err
	}
	if e != nil {
		return e
	}
	if e = os.Chmod(tmp.Name(), mode); e != nil {
		return e
	}
	return os.Rename(tmp.Name(), path)
}
