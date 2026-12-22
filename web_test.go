package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestInjectConfig(t *testing.T) {
	html := "<html><head><title>x</title></head><body></body></html>"
	if got := injectConfig(html, chrsConfig{}); got != html {
		t.Fatalf("empty config changed html: %q", got)
	}
	got := injectConfig(html, chrsConfig{ChrsFront: "http://127.0.0.1:5173", ChrsAPI: "http://127.0.0.1:5050/api"})
	if !strings.Contains(got, `<script>window.ALTALK_CHRS_FRONT="http://127.0.0.1:5173";window.ALTALK_CHRS_API="http://127.0.0.1:5050/api";</script>`) {
		t.Fatalf("script not injected: %q", got)
	}
	if !strings.Contains(got, "<head>\n<script>") {
		t.Fatalf("script not placed after head: %q", got)
	}
}

func TestResolveChrsConfigPrecedence(t *testing.T) {
	t.Setenv("ALTALK_CHRS_FRONT", "http://env-front")
	t.Setenv("ALTALK_CHRS_API", "http://env-api")
	front, api := resolveChrsConfig(chrsConfig{ChrsFront: "http://file-front", ChrsAPI: ""})
	if front != "http://file-front" || api != "http://env-api" {
		t.Fatalf("got %q %q", front, api)
	}
}

func TestStaticHandler(t *testing.T) {
	userData := t.TempDir()
	cfg := `{"chrsFront":"http://127.0.0.1:5173","chrsApi":"http://127.0.0.1:5050/api"}`
	if err := os.WriteFile(filepath.Join(userData, "altalk.config.json"), []byte(cfg), 0o600); err != nil {
		t.Fatal(err)
	}
	h := newStaticHandler(userData)

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != 200 {
		t.Fatalf("index status = %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, "Altalk") || !strings.Contains(body, "window.ALTALK_CHRS_FRONT=") {
		t.Fatalf("index body missing expected content")
	}
	if ct := rec.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
		t.Fatalf("index content-type = %q", ct)
	}
	if cc := rec.Header().Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("index cache-control = %q", cc)
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/assets/js/app.js", nil))
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "text/javascript; charset=utf-8" || rec.Body.Len() == 0 {
		t.Fatalf("asset response: %d %q len=%d", rec.Code, rec.Header().Get("Content-Type"), rec.Body.Len())
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodHead, "/", nil))
	if rec.Code != 200 || rec.Body.Len() != 0 || rec.Header().Get("Content-Length") == "" {
		t.Fatalf("HEAD response: %d len=%d headers=%v", rec.Code, rec.Body.Len(), rec.Header())
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/", nil))
	if rec.Code != 405 {
		t.Fatalf("POST status = %d", rec.Code)
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/no-such-file.png", nil))
	if rec.Code != 404 {
		t.Fatalf("missing file status = %d", rec.Code)
	}

	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/../server/config.json", nil))
	if rec.Code != 403 {
		t.Fatalf("traversal status = %d", rec.Code)
	}
}

func TestIsAllowedNavigation(t *testing.T) {
	userData := t.TempDir()
	if !isAllowedNavigation("http://127.0.0.1:5180/?code=1", userData) {
		t.Fatal("app origin should be allowed")
	}
	if !isAllowedNavigation("http://127.0.0.1:5173/login", userData) {
		t.Fatal("default CHRS front should be allowed")
	}
	if isAllowedNavigation("https://example.com/", userData) {
		t.Fatal("external origin should be blocked")
	}
	if err := os.WriteFile(filepath.Join(userData, "altalk.config.json"), []byte(`{"chrsFront":"https://chrs.example.com"}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if !isAllowedNavigation("https://chrs.example.com/login", userData) {
		t.Fatal("configured CHRS front should be allowed")
	}
}
