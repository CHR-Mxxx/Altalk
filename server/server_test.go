package server

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeConfig(t *testing.T, body string) string {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "config.json")
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestReadConfigDefaultsAndOverrides(t *testing.T) {
	path := writeConfig(t, `{
		"apiKey": " file-key ",
		"baseUrl": "https://example.com/v1/",
		"model": "file-model",
		"port": 5200,
		"keys": {
			"https://a.example/v1/": " key-a ",
			"https://empty.example/v1": "  "
		}
	}`)

	cfg := ReadConfig(path)
	if cfg.APIKey != "file-key" || cfg.BaseURL != "https://example.com/v1" || cfg.Model != "file-model" || cfg.Port != 5200 {
		t.Fatalf("unexpected file config: %+v", cfg)
	}
	if cfg.Keys["https://a.example/v1"] != "key-a" || len(cfg.Keys) != 1 {
		t.Fatalf("unexpected keys: %+v", cfg.Keys)
	}

	t.Setenv("DEEPSEEK_BASE_URL", "https://env.example/v1/")
	t.Setenv("DEEPSEEK_API_KEY", "env-key")
	t.Setenv("DEEPSEEK_MODEL", "env-model")
	t.Setenv("ALTALK_AI_PORT", "5300")
	t.Setenv("AGNES_INTL_API_KEY", "intl")
	t.Setenv("AGNES_CN_API_KEY", "cn")
	cfg = ReadConfig(path)
	if cfg.APIKey != "env-key" || cfg.BaseURL != "https://env.example/v1" || cfg.Model != "env-model" || cfg.Port != 5300 {
		t.Fatalf("unexpected env config: %+v", cfg)
	}
	if cfg.Keys[AgnesIntlBaseURL] != "intl" || cfg.Keys[AgnesCNBaseURL] != "cn" {
		t.Fatalf("unexpected agnes keys: %+v", cfg.Keys)
	}
}

func TestHealthAndCORS(t *testing.T) {
	path := writeConfig(t, `{"apiKey":"","baseUrl":"https://api.deepseek.com","model":"m","port":5190}`)
	srv := New(path)
	h := srv.Handler()

	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("health status = %d", rec.Code)
	}
	if rec.Header().Get("Access-Control-Allow-Origin") != "*" || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("missing headers: %v", rec.Header())
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["ok"] != true || body["configured"] != false || body["model"] != "m" {
		t.Fatalf("unexpected health body: %+v", body)
	}

	req = httptest.NewRequest(http.MethodOptions, "/api/chat", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 204 || rec.Header().Get("Access-Control-Allow-Methods") == "" {
		t.Fatalf("unexpected preflight: %d %v", rec.Code, rec.Header())
	}

	req = httptest.NewRequest(http.MethodGet, "/api/chat", nil)
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 404 {
		t.Fatalf("GET /api/chat status = %d", rec.Code)
	}
}

func TestChatValidation(t *testing.T) {
	path := writeConfig(t, `{"apiKey":"","baseUrl":"https://api.deepseek.com","model":"m","port":5190}`)
	h := New(path).Handler()

	cases := []struct {
		name   string
		body   string
		auth   string
		status int
		code   string
	}{
		{"invalid json", "{", "", 400, ""},
		{"bad scheme", `{"baseUrl":"ftp://x","messages":[{"role":"user","content":"hi"}]}`, "", 400, ""},
		{"missing key", `{"messages":[{"role":"user","content":"hi"}]}`, "", 503, "missing_api_key"},
		{"empty messages", `{"baseUrl":"http://127.0.0.1:1/v1","messages":[]}`, "", 400, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/chat", strings.NewReader(tc.body))
			if tc.auth != "" {
				req.Header.Set("Authorization", tc.auth)
			}
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.status {
				t.Fatalf("status = %d, want %d, body=%s", rec.Code, tc.status, rec.Body.String())
			}
			if tc.code != "" {
				var data map[string]any
				_ = json.Unmarshal(rec.Body.Bytes(), &data)
				if data["code"] != tc.code {
					t.Fatalf("code = %v, want %s", data["code"], tc.code)
				}
			}
		})
	}
}

type capturedUpstream struct {
	auth string
	body map[string]any
}

func TestChatProxySuccess(t *testing.T) {
	captured := &capturedUpstream{}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" {
			t.Errorf("upstream path = %s", r.URL.Path)
		}
		captured.auth = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&captured.body)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"model":"mock-model","choices":[{"message":{"content":"  你好  "}}],"usage":{"total_tokens":7}}`))
	}))
	defer upstream.Close()

	path := writeConfig(t, `{"apiKey":"cfg-key","baseUrl":"`+upstream.URL+`/v1/","model":"cfg-model","port":5190}`)
	h := New(path).Handler()

	msgs := make([]map[string]any, 0, 26)
	for i := 0; i < 26; i++ {
		msgs = append(msgs, map[string]any{"role": "user", "content": "hi"})
	}
	msgs = append(msgs, map[string]any{"role": "tool", "content": "ignored"}, map[string]any{"role": "user", "content": 123})
	payload := map[string]any{"messages": msgs, "temperature": 0, "max_tokens": 0}
	raw, _ := json.Marshal(payload)
	req := httptest.NewRequest(http.MethodPost, "/api/chat", bytes.NewReader(raw))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("status = %d, body=%s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	if out["reply"] != "你好" || out["model"] != "mock-model" {
		t.Fatalf("unexpected response: %+v", out)
	}
	usage, ok := out["usage"].(map[string]any)
	if !ok || usage["total_tokens"] != float64(7) {
		t.Fatalf("unexpected usage: %+v", out["usage"])
	}
	if captured.auth != "Bearer cfg-key" {
		t.Fatalf("upstream auth = %q", captured.auth)
	}
	gotMsgs, _ := captured.body["messages"].([]any)
	if len(gotMsgs) != 24 {
		t.Fatalf("messages sent = %d, want 24", len(gotMsgs))
	}
	if captured.body["model"] != "cfg-model" {
		t.Fatalf("model = %v", captured.body["model"])
	}
	if captured.body["temperature"] != 0.9 {
		t.Fatalf("temperature = %v", captured.body["temperature"])
	}
	if captured.body["max_tokens"] != float64(420) {
		t.Fatalf("max_tokens = %v", captured.body["max_tokens"])
	}
	if captured.body["stream"] != false {
		t.Fatalf("stream = %v", captured.body["stream"])
	}
}

func TestChatClientKeyAndMappedKey(t *testing.T) {
	captured := &capturedUpstream{}
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		captured.auth = r.Header.Get("Authorization")
		_, _ = w.Write([]byte(`{"reply":"ok"}`))
	}))
	defer upstream.Close()

	// Client Authorization wins over configured key.
	path := writeConfig(t, `{"apiKey":"cfg-key","baseUrl":"https://api.deepseek.com","model":"m","port":5190}`)
	h := New(path).Handler()
	body := `{"baseUrl":"` + upstream.URL + `/v1","messages":[{"role":"user","content":"hi"}]}`
	req := httptest.NewRequest(http.MethodPost, "/api/chat", strings.NewReader(body))
	req.Header.Set("Authorization", "Bearer client-key")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || captured.auth != "Bearer client-key" {
		t.Fatalf("status=%d auth=%q body=%s", rec.Code, captured.auth, rec.Body.String())
	}

	// A key configured for that baseUrl is used when the client sends none.
	path = writeConfig(t, `{"apiKey":"cfg-key","baseUrl":"https://api.deepseek.com","model":"m","port":5190,"keys":{"`+upstream.URL+`/v1":"mapped-key"}}`)
	h = New(path).Handler()
	req = httptest.NewRequest(http.MethodPost, "/api/chat", strings.NewReader(body))
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || captured.auth != "Bearer mapped-key" {
		t.Fatalf("status=%d auth=%q body=%s", rec.Code, captured.auth, rec.Body.String())
	}
}

func TestChatUpstreamErrors(t *testing.T) {
	cases := []struct {
		name     string
		status   int
		body     string
		wantCode int
		wantSub  string
	}{
		{"non json", 200, "not json", 502, "AI 服务返回了非 JSON 响应"},
		{"upstream error", 400, `{"error":{"message":"bad key"}}`, 502, "AI 服务返回错误：bad key"},
		{"empty content", 200, `{"choices":[{"message":{"content":""}}]}`, 502, "AI 返回了空内容"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = io.WriteString(w, tc.body)
			}))
			defer upstream.Close()
			path := writeConfig(t, `{"apiKey":"k","baseUrl":"`+upstream.URL+`/v1","model":"m","port":5190}`)
			h := New(path).Handler()
			req := httptest.NewRequest(http.MethodPost, "/api/chat", strings.NewReader(`{"messages":[{"role":"user","content":"hi"}]}`))
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != tc.wantCode || !strings.Contains(rec.Body.String(), tc.wantSub) {
				t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
			}
		})
	}
}

func TestRecord(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("ALTALK_RECORD_DIR", dir)
	h := New(writeConfig(t, `{}`)).Handler()

	req := httptest.NewRequest(http.MethodPost, "/api/record?name="+`a/b:c%20d`, strings.NewReader("abc"))
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatal(err)
	}
	name, _ := out["name"].(string)
	if !strings.HasPrefix(name, "a-b-c d-") || !strings.HasSuffix(name, ".webm") {
		t.Fatalf("unexpected name: %q", name)
	}
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil || string(data) != "abc" {
		t.Fatalf("saved file: %q err=%v", data, err)
	}
	if out["size"] != float64(3) || out["dir"] != dir {
		t.Fatalf("unexpected response: %+v", out)
	}

	req = httptest.NewRequest(http.MethodPost, "/api/record?name=x", strings.NewReader(""))
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 400 {
		t.Fatalf("empty upload status = %d", rec.Code)
	}
}

func TestSafeName(t *testing.T) {
	if got := safeName("  a/b:c*?  "); got != "a-b-c--" {
		t.Fatalf("safeName = %q", got)
	}
	if got := safeName(""); got != "Altalk" {
		t.Fatalf("empty safeName = %q", got)
	}
	if got := safeName(".."); got != ".." {
		t.Fatalf("dot safeName = %q", got)
	}
}
