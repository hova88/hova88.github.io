package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

func (s *session) input(at float64, quick bool) []string {
	args := []string{"-v", "error", "-protocol_whitelist", "http,tcp", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpegts,mpeg,flv"}
	if at >= 0 {
		args = append(args, "-ss", stamp(at))
	}
	if quick {
		args = append(args, "-noaccurate_seek")
	}
	return append(args, "-threads", "4", "-i", local+"/source/"+s.source)
}
func stamp(t float64) string { return strconv.FormatFloat(t, 'f', 6, 64) }
func valid(t float64) bool   { return t >= 0 && t < 604800 }
func mediaCommand(ctx context.Context, name string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, tool(name), args...)
	configure(cmd)
	for _, v := range os.Environ() {
		k := strings.ToLower(strings.SplitN(v, "=", 2)[0])
		if k != "http_proxy" && k != "https_proxy" && k != "all_proxy" && k != "ffreport" {
			cmd.Env = append(cmd.Env, v)
		}
	}
	return cmd
}
func rate(txt string) float64 {
	a, b, _ := strings.Cut(txt, "/")
	n, _ := strconv.ParseFloat(a, 64)
	d, _ := strconv.ParseFloat(b, 64)
	if d <= 0 {
		return 0
	}
	return n / d
}
func (s *session) probe(ctx context.Context, w http.ResponseWriter) error {
	ctx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	args := append(s.input(-1, false), "-show_entries", "stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,duration:stream_disposition=attached_pic:format=duration", "-of", "json")
	raw, e := mediaCommand(ctx, "ffprobe", args...).Output()
	if e != nil {
		return e
	}
	var meta struct {
		Streams []struct {
			Codec         string `json:"codec_name"`
			Kind          string `json:"codec_type"`
			Avg           string `json:"avg_frame_rate"`
			Rate          string `json:"r_frame_rate"`
			Duration      string
			Width, Height int
			Disposition   struct {
				Cover int `json:"attached_pic"`
			}
		}
		Format struct{ Duration string }
	}
	if e = json.Unmarshal(raw, &meta); e != nil {
		return e
	}
	audio := false
	for _, st := range meta.Streams {
		if st.Kind == "audio" {
			audio = true
		}
	}
	for _, v := range meta.Streams {
		if v.Kind != "video" || v.Disposition.Cover != 0 {
			continue
		}
		fps := rate(v.Avg)
		if fps == 0 {
			fps = rate(v.Rate)
		}
		duration, _ := strconv.ParseFloat(v.Duration, 64)
		if duration <= 0 {
			duration, _ = strconv.ParseFloat(meta.Format.Duration, 64)
		}
		if fps < 1 || fps > 240 || !valid(duration) || duration == 0 {
			break
		}
		return json.NewEncoder(w).Encode(map[string]any{"id": s.token, "seconds": duration, "audio": audio, "fps": fps, "codec": v.Codec, "width": v.Width, "height": v.Height})
	}
	return errors.New("no video")
}
func (s *session) export(ctx context.Context, w http.ResponseWriter, r *http.Request) error {
	var opt struct {
		Start, End float64
		Size       int
		Sound      bool
	}
	if r.Method != "POST" || json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&opt) != nil || !valid(opt.Start) || !valid(opt.End) || opt.End <= opt.Start || (opt.Size != 0 && opt.Size != 720 && opt.Size != 1080) {
		return errors.New("invalid export")
	}
	dir, e := os.MkdirTemp("", "clip-")
	if e != nil {
		return e
	}
	defer os.RemoveAll(dir)
	path := filepath.Join(dir, "cut.mp4")
	args := append(s.input(opt.Start, false), "-t", stamp(opt.End-opt.Start), "-map", "0:V:0")
	if opt.Sound {
		args = append(args, "-map", "0:a:0?", "-ac", "2", "-c:a", "aac", "-b:a", "192k")
	} else {
		args = append(args, "-an")
	}
	filter := "pad=ceil(iw/2)*2:ceil(ih/2)*2"
	if opt.Size > 0 {
		filter = fmt.Sprintf("scale=-2:min(ih\\,%d),", opt.Size) + filter
	}
	args = append(args, "-map_metadata", "-1", "-map_chapters", "-1", "-vf", filter, "-c:v", "libx264", "-threads", "6", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path)
	if e = mediaCommand(ctx, "ffmpeg", args...).Run(); e != nil {
		return e
	}
	w.Header().Set("Content-Type", "video/mp4")
	http.ServeFile(w, r, path)
	return nil
}
func (s *session) media(w http.ResponseWriter, r *http.Request, what string) error {
	// A canceled seek may still be unwinding when its replacement arrives.
	// Queue by operation and drop obsolete requests instead of returning 409.
	switch what {
	case "probe", "export", "wave", "play", "thumb", "still":
	default:
		return errors.New("invalid operation")
	}
	slot, _ := s.active.LoadOrStore(what, make(chan struct{}, 1))
	queue := slot.(chan struct{})
	select {
	case queue <- struct{}{}:
		defer func() { <-queue }()
	case <-r.Context().Done():
		return nil
	case <-s.ctx.Done():
		return nil
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	stop := context.AfterFunc(s.ctx, cancel)
	defer stop()
	if what == "probe" {
		return s.probe(ctx, w)
	}
	if what == "export" {
		return s.export(ctx, w, r)
	}
	at, e := strconv.ParseFloat(r.URL.Query().Get("time"), 64)
	if e != nil || !valid(at) {
		return errors.New("invalid time")
	}
	args := s.input(at, what == "thumb")
	if what == "play" && runtime.GOOS != "linux" && os.Getenv("CLIP_HW") != "off" {
		args = append([]string{"-hwaccel", "auto"}, args...)
	}
	switch what {
	case "wave":
		secs, e := strconv.ParseFloat(r.URL.Query().Get("seconds"), 64)
		if e != nil || !valid(secs) || secs > 90 {
			return errors.New("invalid range")
		}
		args = append(args, "-t", stamp(secs), "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "2000", "-f", "s16le", "pipe:1")
		w.Header().Set("Content-Type", "application/octet-stream")
	case "play", "still", "thumb":
		width := 1920
		if what == "thumb" {
			width = 384
		}
		if what == "play" {
			width = 1280
		}
		args = append(args, "-map", "0:V:0", "-vf", fmt.Sprintf("scale=min(iw\\,%d):-2:flags=fast_bilinear", width))
		if what == "play" {
			args = append(args, "-map", "0:a:0?", "-c:a", "aac", "-ac", "2", "-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-pix_fmt", "yuv420p", "-threads", "3", "-g", "12", "-movflags", "empty_moov+frag_keyframe+default_base_moof", "-f", "mp4", "pipe:1")
			w.Header().Set("Content-Type", "video/mp4")
		} else {
			args = append(args, "-an", "-frames:v", "1", "-c:v", "mjpeg", "-q:v", "4", "-f", "image2pipe", "pipe:1")
			w.Header().Set("Content-Type", "image/jpeg")
		}
	default:
		return errors.New("unknown")
	}
	cmd := mediaCommand(ctx, "ffmpeg", args...)
	cmd.Stdout = w
	return cmd.Run()
}
