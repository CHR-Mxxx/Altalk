package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	maxChatBody     = 1 << 20
	maxRecordBody   = 250 * 1024 * 1024
	upstreamTimeout = 55 * time.Second
)

var (
	schemeRe        = regexp.MustCompile(`(?i)^https?://`)
	localUpstreamRe = regexp.MustCompile(`(?i)^https?://(127\.0\.0\.1|localhost)(:\d+)?(/|$)`)
	completionsRe   = regexp.MustCompile(`(?i)/chat/completions$`)
	invalidNameRe   = regexp.MustCompile(`[\\/:*?"<>|]`)
	whitespaceRe    = regexp.MustCompile(`\s+`)
	errBodyTooLarge = errors.New("body too large")
)

// Server is the local Altalk AI proxy and recording sink.
type Server struct {
	configPath string
	httpServer *http.Server
	ln         net.Listener
}

// New creates a Server bound to configPath (empty means ConfigPath()).
func New(configPath string) *Server {
	if strings.TrimSpace(configPath) == "" {
		configPath = ConfigPath()
	}
	return &Server{configPath: configPath}
}

// Port returns the port the server will listen on.
func (s *Server) Port() int {
	return ReadConfig(s.configPath).Port
}

// Addr returns the listening URL after Start, or "" before it.
func (s *Server) Addr() string {
	if s.ln == nil {
		return ""
	}
	return "http://" + s.ln.Addr().String()
}

// Start listens on 127.0.0.1:<port> and serves in the background.
func (s *Server) Start() error {
	cfg := ReadConfig(s.configPath)
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", cfg.Port))
	if err != nil {
		return err
	}
	s.ln = ln
	s.httpServer = &http.Server{
		Handler:           s.Handler(),
		ReadHeaderTimeout: 15 * time.Second,
	}
	go func() {
		if err := s.httpServer.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("[altalk] server error: %v", err)
		}
	}()
	keyState := "missing"
	if cfg.APIKey != "" {
		keyState = "configured"
	}
	log.Printf("[altalk] listening on http://127.0.0.1:%d", cfg.Port)
	log.Printf("[altalk] model=%s base=%s key=%s", cfg.Model, cfg.BaseURL, keyState)
	log.Printf("[altalk] recordings -> %s", RecordDir())
	return nil
}

// Close shuts the HTTP server down gracefully.
func (s *Server) Close() error {
	if s.httpServer == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	return s.httpServer.Shutdown(ctx)
}

// Handler returns the HTTP handler (useful for tests).
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", s.handleHealth)
	mux.HandleFunc("/api/chat", s.handleChat)
	mux.HandleFunc("/api/record", s.handleRecord)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Not found"})
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeCORS(w)
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func writeCORS(w http.ResponseWriter) {
	h := w.Header()
	h.Set("Access-Control-Allow-Origin", "*")
	h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
	h.Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
	h.Set("Access-Control-Max-Age", "86400")
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func readLimited(r io.Reader, limit int64) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errBodyTooLarge
	}
	return data, nil
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Not found"})
		return
	}
	cfg := ReadConfig(s.configPath)
	configured := cfg.APIKey != "" || len(cfg.Keys) > 0 || localUpstreamRe.MatchString(cfg.BaseURL)
	sources := make([]string, 0, len(cfg.Keys))
	for k := range cfg.Keys {
		sources = append(sources, k)
	}
	sort.Strings(sources)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":         true,
		"configured": configured,
		"model":      cfg.Model,
		"baseUrl":    cfg.BaseURL,
		"keySources": sources,
		"recordDir":  RecordDir(),
	})
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type upstreamRequest struct {
	Model       string        `json:"model"`
	Messages    []chatMessage `json:"messages"`
	Temperature float64       `json:"temperature"`
	MaxTokens   float64       `json:"max_tokens"`
	Stream      bool          `json:"stream"`
}

func truncateRunes(s string, n int) string {
	if n <= 0 {
		return ""
	}
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n])
}

// truthyString mirrors String(value || '') for JSON scalar values.
func truthyString(v any) string {
	switch t := v.(type) {
	case nil:
		return ""
	case string:
		return t
	case float64:
		if t == 0 {
			return ""
		}
		return strconv.FormatFloat(t, 'f', -1, 64)
	case bool:
		if !t {
			return ""
		}
		return "true"
	default:
		return ""
	}
}

func numberValue(v any) float64 {
	switch t := v.(type) {
	case float64:
		return t
	case string:
		if f, err := strconv.ParseFloat(strings.TrimSpace(t), 64); err == nil {
			return f
		}
	case bool:
		if t {
			return 1
		}
		return 0
	}
	return math.NaN()
}

func truthyAny(v any) bool {
	switch t := v.(type) {
	case nil:
		return false
	case string:
		return t != ""
	case bool:
		return t
	case float64:
		return t != 0
	default:
		return true
	}
}

func cleanMessages(value any) []chatMessage {
	arr, ok := value.([]any)
	if !ok {
		return nil
	}
	filtered := make([]chatMessage, 0, len(arr))
	for _, item := range arr {
		m, ok := item.(map[string]any)
		if !ok {
			continue
		}
		role, _ := m["role"].(string)
		if role != "system" && role != "user" && role != "assistant" {
			continue
		}
		content, ok := m["content"].(string)
		if !ok {
			continue
		}
		filtered = append(filtered, chatMessage{Role: role, Content: content})
	}
	if len(filtered) > 24 {
		filtered = filtered[len(filtered)-24:]
	}
	for i := range filtered {
		filtered[i].Content = truncateRunes(filtered[i].Content, 12000)
	}
	return filtered
}

func upstreamURL(baseURL string) string {
	if completionsRe.MatchString(baseURL) {
		return baseURL
	}
	return baseURL + "/chat/completions"
}

func (s *Server) handleChat(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Not found"})
		return
	}
	cfg := ReadConfig(s.configPath)
	authHeader := r.Header.Get("Authorization")
	clientKey := ""
	if strings.HasPrefix(authHeader, "Bearer ") {
		clientKey = strings.TrimSpace(authHeader[len("Bearer "):])
	}

	body, err := readLimited(r.Body, maxChatBody)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "请求不是合法的 JSON"})
		return
	}
	var payload map[string]any
	if err := json.Unmarshal(body, &payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "请求不是合法的 JSON"})
		return
	}
	if payload == nil {
		payload = map[string]any{}
	}

	requestedBase := strings.TrimSpace(truthyString(payload["baseUrl"]))
	baseURL := trimBaseURL(cfg.BaseURL)
	if requestedBase != "" {
		baseURL = trimBaseURL(requestedBase)
	}
	if !schemeRe.MatchString(baseURL) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "上游地址需要以 http:// 或 https:// 开头"})
		return
	}
	sameUpstream := requestedBase == "" || trimBaseURL(requestedBase) == trimBaseURL(cfg.BaseURL)
	apiKey := clientKey
	if apiKey == "" {
		apiKey = cfg.Keys[baseURL]
	}
	if apiKey == "" && sameUpstream {
		apiKey = cfg.APIKey
	}
	isLocalUpstream := localUpstreamRe.MatchString(baseURL)
	if apiKey == "" && !isLocalUpstream {
		writeJSON(w, http.StatusServiceUnavailable, map[string]any{
			"error": "还没有配置 API Key。请把 key 填进 server/config.json 的 apiKey，或在「AI 接口」里填写 Key，然后重试。",
			"code":  "missing_api_key",
		})
		return
	}

	messages := cleanMessages(payload["messages"])
	if len(messages) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "messages 不能为空"})
		return
	}

	model := truthyString(payload["model"])
	if model == "" {
		model = cfg.Model
	}
	if model == "" {
		model = DefaultModel
	}
	model = truncateRunes(model, 80)

	temperature := numberValue(payload["temperature"])
	if temperature == 0 || math.IsNaN(temperature) {
		temperature = 0.9
	}
	temperature = math.Min(1.4, math.Max(0, temperature))

	maxTokens := numberValue(payload["max_tokens"])
	if maxTokens == 0 || math.IsNaN(maxTokens) {
		maxTokens = 420
	}
	maxTokens = math.Min(1200, math.Max(64, maxTokens))

	reqBody, err := json.Marshal(upstreamRequest{
		Model:       model,
		Messages:    messages,
		Temperature: temperature,
		MaxTokens:   maxTokens,
		Stream:      false,
	})
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "无法连接 AI 服务：" + err.Error()})
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), upstreamTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, upstreamURL(baseURL), bytes.NewReader(reqBody))
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "无法连接 AI 服务：" + err.Error()})
		return
	}
	req.Header.Set("Content-Type", "application/json")
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		writeChatTransportError(w, ctx, err)
		return
	}
	defer resp.Body.Close()
	text, err := io.ReadAll(resp.Body)
	if err != nil {
		writeChatTransportError(w, ctx, err)
		return
	}

	var raw any
	if err := json.Unmarshal(text, &raw); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error":  "AI 服务返回了非 JSON 响应",
			"detail": truncateRunes(string(text), 240),
		})
		return
	}
	data, _ := raw.(map[string]any)

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		detail := ""
		if data != nil {
			if e, ok := data["error"]; ok && truthyAny(e) {
				if m, ok := e.(map[string]any); ok {
					if msg, ok := m["message"]; ok && truthyAny(msg) {
						detail = fmt.Sprint(msg)
					} else {
						detail = "[object Object]"
					}
				} else {
					detail = fmt.Sprint(e)
				}
			}
		}
		if detail == "" {
			detail = strconv.Itoa(resp.StatusCode)
		}
		writeJSON(w, http.StatusBadGateway, map[string]any{
			"error":  "AI 服务返回错误：" + detail,
			"status": resp.StatusCode,
		})
		return
	}

	reply := ""
	if data != nil {
		if choices, ok := data["choices"].([]any); ok && len(choices) > 0 {
			if c0, ok := choices[0].(map[string]any); ok {
				if msg, ok := c0["message"].(map[string]any); ok {
					if s, ok := msg["content"].(string); ok {
						reply = s
					}
				}
			}
		}
		if reply == "" {
			reply = truthyString(data["reply"])
		}
		if reply == "" {
			reply = truthyString(data["content"])
		}
	}
	reply = strings.TrimSpace(reply)
	if reply == "" {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": "AI 返回了空内容"})
		return
	}

	respModel := model
	var usage any
	if data != nil {
		if m := truthyString(data["model"]); m != "" {
			respModel = m
		}
		if u, ok := data["usage"]; ok && truthyAny(u) {
			usage = u
		}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"reply": reply,
		"model": respModel,
		"usage": usage,
	})
}

func writeChatTransportError(w http.ResponseWriter, ctx context.Context, err error) {
	if ctx.Err() == context.DeadlineExceeded || errors.Is(err, context.DeadlineExceeded) {
		writeJSON(w, http.StatusGatewayTimeout, map[string]string{"error": "AI 请求超时，请稍后重试"})
		return
	}
	writeJSON(w, http.StatusBadGateway, map[string]string{"error": "无法连接 AI 服务：" + err.Error()})
}

func safeName(value string) string {
	base := value
	if base == "" {
		base = "Altalk"
	}
	base = invalidNameRe.ReplaceAllString(base, "-")
	base = whitespaceRe.ReplaceAllString(base, " ")
	base = strings.TrimSpace(base)
	base = truncateRunes(base, 80)
	if base == "" {
		base = "Altalk"
	}
	return base
}

func (s *Server) handleRecord(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Not found"})
		return
	}
	recordDir := RecordDir()
	if err := os.MkdirAll(recordDir, 0o755); err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "保存录像失败：" + err.Error()})
		return
	}
	tmp, err := os.CreateTemp(recordDir, ".altalk-*.part")
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "保存录像失败：" + err.Error()})
		return
	}
	tmpPath := tmp.Name()
	cleanup := func() {
		_ = tmp.Close()
		_ = os.Remove(tmpPath)
	}

	size, copyErr := io.Copy(tmp, io.LimitReader(r.Body, maxRecordBody+1))
	if copyErr != nil || size > maxRecordBody {
		cleanup()
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "录像文件过大，或上传中断。"})
		return
	}
	if size == 0 {
		cleanup()
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "收到空的录像文件。"})
		return
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpPath)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "保存录像失败：" + err.Error()})
		return
	}

	stamp := strings.NewReplacer(":", "-", ".", "-").Replace(time.Now().UTC().Format("2006-01-02T15:04:05.000Z"))
	requested := safeName(r.URL.Query().Get("name"))
	name := fmt.Sprintf("%s-%s.webm", requested, stamp)
	full := filepath.Join(recordDir, name)
	if err := os.Rename(tmpPath, full); err != nil {
		// Windows cannot rename over an existing file; match Node's overwrite.
		if removeErr := os.Remove(full); removeErr == nil {
			err = os.Rename(tmpPath, full)
		}
		if err != nil {
			_ = os.Remove(tmpPath)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "保存录像失败：" + err.Error()})
			return
		}
	}
	log.Printf("[altalk] recording saved: %s (%d bytes)", full, size)
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"path": full,
		"name": name,
		"size": size,
		"dir":  recordDir,
	})
}
