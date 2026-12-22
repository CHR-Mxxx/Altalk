package main

import (
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const (
	appOrigin  = "http://127.0.0.1:5180"
	staticPort = 5180
)

//go:embed index.html assets
var webFS embed.FS

var mimeTypes = map[string]string{
	".html":  "text/html; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".js":    "text/javascript; charset=utf-8",
	".json":  "application/json; charset=utf-8",
	".png":   "image/png",
	".jpg":   "image/jpeg",
	".jpeg":  "image/jpeg",
	".webp":  "image/webp",
	".gif":   "image/gif",
	".svg":   "image/svg+xml",
	".ico":   "image/x-icon",
	".woff2": "font/woff2",
	".woff":  "font/woff",
	".ttf":   "font/ttf",
	".mp4":   "video/mp4",
	".webm":  "video/webm",
}

type chrsConfig struct {
	ChrsFront string `json:"chrsFront"`
	ChrsAPI   string `json:"chrsApi"`
}

func readUserConfig(userData string) chrsConfig {
	var cfg chrsConfig
	data, err := os.ReadFile(filepath.Join(userData, "altalk.config.json"))
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			log.Printf("[altalk] altalk.config.json: %v", err)
		}
		return cfg
	}
	data = bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})
	if err := json.Unmarshal(data, &cfg); err != nil {
		log.Printf("[altalk] altalk.config.json: %v", err)
		return chrsConfig{}
	}
	return cfg
}

func resolveChrsConfig(cfg chrsConfig) (string, string) {
	front := cfg.ChrsFront
	if front == "" {
		front = os.Getenv("ALTALK_CHRS_FRONT")
	}
	api := cfg.ChrsAPI
	if api == "" {
		api = os.Getenv("ALTALK_CHRS_API")
	}
	return strings.TrimSpace(front), strings.TrimSpace(api)
}

func jsString(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

func injectConfig(html string, cfg chrsConfig) string {
	front, api := resolveChrsConfig(cfg)
	if front == "" && api == "" {
		return html
	}
	parts := make([]string, 0, 2)
	if front != "" {
		parts = append(parts, "window.ALTALK_CHRS_FRONT="+jsString(front)+";")
	}
	if api != "" {
		parts = append(parts, "window.ALTALK_CHRS_API="+jsString(api)+";")
	}
	return strings.Replace(html, "<head>", "<head>\n<script>"+strings.Join(parts, "")+"</script>", 1)
}

func writePlain(w http.ResponseWriter, status int, text string) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write([]byte(text))
}

func newStaticHandler(userData string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			writePlain(w, http.StatusMethodNotAllowed, "Method Not Allowed")
			return
		}
		rel := r.URL.Path
		if rel == "" || rel == "/" {
			rel = "/index.html"
		}
		if strings.Contains(rel, "..") || strings.Contains(rel, "\\") {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		rel = strings.TrimPrefix(path.Clean(rel), "/")
		if rel == "" || rel == "." {
			rel = "index.html"
		}
		if rel == "index.html" {
			html, err := webFS.ReadFile("index.html")
			if err != nil {
				writePlain(w, http.StatusInternalServerError, "index.html missing")
				return
			}
			body := injectConfig(string(html), readUserConfig(userData))
			w.Header().Set("Content-Type", mimeTypes[".html"])
			w.Header().Set("Content-Length", strconv.Itoa(len(body)))
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(http.StatusOK)
			if r.Method != http.MethodHead {
				_, _ = w.Write([]byte(body))
			}
			return
		}
		info, err := fs.Stat(webFS, rel)
		if err != nil || info.IsDir() {
			writePlain(w, http.StatusNotFound, "Not found")
			return
		}
		data, err := webFS.ReadFile(rel)
		if err != nil {
			writePlain(w, http.StatusNotFound, "Not found")
			return
		}
		ct := mimeTypes[strings.ToLower(filepath.Ext(rel))]
		if ct == "" {
			ct = "application/octet-stream"
		}
		w.Header().Set("Content-Type", ct)
		w.Header().Set("Content-Length", strconv.Itoa(len(data)))
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write(data)
		}
	})
}

func existingAltalkRunning() bool {
	client := &http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get(appOrigin + "/")
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	return strings.Contains(string(body), "Altalk")
}

// startStatic starts the embedded Altalk web server on 5180. It returns nil
// when a compatible Altalk server is already listening there.
func startStatic(userData string) (*http.Server, error) {
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", staticPort))
	if err != nil {
		if existingAltalkRunning() {
			log.Printf("[altalk] static server already running on %s; reusing it", appOrigin)
			return nil, nil
		}
		return nil, err
	}
	srv := &http.Server{
		Handler:           newStaticHandler(userData),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("[altalk] static server error: %v", err)
		}
	}()
	log.Printf("[altalk] static server on %s", appOrigin)
	return srv, nil
}
