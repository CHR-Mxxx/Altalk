package server

import (
	"bytes"
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

const (
	// DefaultBaseURL is the upstream used when config.json has no baseUrl.
	DefaultBaseURL = "https://api.deepseek.com"
	// DefaultModel is the model used when config.json has no model.
	DefaultModel = "deepseek-chat"
	// DefaultPort is the local AI proxy port.
	DefaultPort = 5190

	// AgnesIntlBaseURL is the international Agnes endpoint.
	AgnesIntlBaseURL = "https://apihub.agnes-ai.com/v1"
	// AgnesCNBaseURL is the mainland-China Agnes endpoint.
	AgnesCNBaseURL = "https://api.agnes-ai.cn/v1"
)

// Config is the runtime configuration of the local AI proxy.
type Config struct {
	APIKey  string
	BaseURL string
	Model   string
	Port    int
	Keys    map[string]string
}

type fileConfig struct {
	APIKey  string            `json:"apiKey"`
	BaseURL string            `json:"baseUrl"`
	Model   string            `json:"model"`
	Port    any               `json:"port"`
	Keys    map[string]string `json:"keys"`
}

func trimBaseURL(s string) string {
	return strings.TrimRight(strings.TrimSpace(s), "/")
}

// ConfigPath returns the config.json path, honouring ALTALK_CONFIG_PATH.
func ConfigPath() string {
	if p := strings.TrimSpace(os.Getenv("ALTALK_CONFIG_PATH")); p != "" {
		return p
	}
	return filepath.Join("server", "config.json")
}

// RecordDir returns the directory where generated videos are saved.
func RecordDir() string {
	if v := strings.TrimSpace(os.Getenv("ALTALK_RECORD_DIR")); v != "" {
		return v
	}
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		home = "."
	}
	return filepath.Join(home, "Desktop", "Altalk 录制")
}

// ReadConfig loads config.json and applies the same environment overrides as
// the previous Node implementation.
func ReadConfig(configPath string) Config {
	if strings.TrimSpace(configPath) == "" {
		configPath = ConfigPath()
	}
	cfg := Config{
		BaseURL: DefaultBaseURL,
		Model:   DefaultModel,
		Port:    DefaultPort,
		Keys:    map[string]string{},
	}

	var fc fileConfig
	if data, err := os.ReadFile(configPath); err == nil {
		data = bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})
		if err := json.Unmarshal(data, &fc); err != nil {
			log.Printf("[altalk] config %s is not valid JSON: %v", configPath, err)
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		log.Printf("[altalk] cannot read config %s: %v", configPath, err)
	}

	baseURL := strings.TrimSpace(fc.BaseURL)
	if v := strings.TrimSpace(os.Getenv("DEEPSEEK_BASE_URL")); v != "" {
		baseURL = v
	}
	if b := trimBaseURL(baseURL); b != "" {
		cfg.BaseURL = b
	}

	for k, v := range fc.Keys {
		key := trimBaseURL(k)
		val := strings.TrimSpace(v)
		if key != "" && val != "" {
			cfg.Keys[key] = val
		}
	}
	if v := strings.TrimSpace(os.Getenv("AGNES_INTL_API_KEY")); v != "" {
		cfg.Keys[AgnesIntlBaseURL] = v
	}
	if v := strings.TrimSpace(os.Getenv("AGNES_CN_API_KEY")); v != "" {
		cfg.Keys[AgnesCNBaseURL] = v
	}

	apiKey := strings.TrimSpace(fc.APIKey)
	if v := os.Getenv("DEEPSEEK_API_KEY"); v != "" {
		apiKey = v
	}
	cfg.APIKey = strings.TrimSpace(apiKey)

	model := fc.Model
	if v := os.Getenv("DEEPSEEK_MODEL"); v != "" {
		model = v
	}
	model = strings.TrimSpace(model)
	if model == "" {
		model = DefaultModel
	}
	cfg.Model = model

	port := DefaultPort
	switch v := fc.Port.(type) {
	case float64:
		if v > 0 {
			port = int(v)
		}
	case string:
		if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n > 0 {
			port = n
		}
	}
	if env := strings.TrimSpace(os.Getenv("ALTALK_AI_PORT")); env != "" {
		if n, err := strconv.Atoi(env); err == nil && n > 0 {
			port = n
		}
	}
	cfg.Port = port
	return cfg
}
