// Altalk desktop shell, built with the MyGo framework.
//
// Starts two local services before opening the window:
//  1. http://127.0.0.1:5180 - static server for the Altalk page (the CHRS OAuth redirect URI).
//  2. http://127.0.0.1:5190 - the Go AI proxy / recording sink (see package server).
package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"time"

	"github.com/CHR-Mxxx/Altalk/server"
	"github.com/egoist/mygo"
)

const appVersion = "0.7.0"

//go:embed server/config.example.json
var exampleProxyConfig []byte

func main() {
	mygo.App.SetName("Altalk")
	mygo.App.SetVersion(appVersion)

	userData, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		log.Fatalf("[altalk] cannot resolve user data directory: %v", err)
	}
	if err := os.MkdirAll(userData, 0o755); err != nil {
		log.Fatalf("[altalk] cannot create user data directory: %v", err)
	}

	proxyConfigPath := filepath.Join(userData, "config.json")
	if _, err := os.Stat(proxyConfigPath); errors.Is(err, os.ErrNotExist) {
		if werr := os.WriteFile(proxyConfigPath, exampleProxyConfig, 0o600); werr != nil {
			log.Printf("[altalk] cannot write default config: %v", werr)
		} else {
			log.Printf("[altalk] wrote default AI config to %s", proxyConfigPath)
		}
	}

	staticSrv, err := startStatic(userData)
	if err != nil {
		log.Fatalf("[altalk] failed to start static server: %v", err)
	}

	var proxy *server.Server
	proxy = server.New(proxyConfigPath)
	if err := proxy.Start(); err != nil {
		healthURL := fmt.Sprintf("http://127.0.0.1:%d/api/health", proxy.Port())
		if checkHealth(healthURL) {
			log.Printf("[altalk] AI proxy already running on %s; reusing it", healthURL)
		} else {
			log.Printf("[altalk] AI proxy failed to start: %v", err)
		}
		proxy = nil
	}

	defer func() {
		if proxy != nil {
			_ = proxy.Close()
		}
		if staticSrv != nil {
			ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
			defer cancel()
			_ = staticSrv.Shutdown(ctx)
		}
	}()

	mygo.App.WhenReady(func() {
		win := mygo.NewWindow(mygo.WindowOptions{
			Title:           "Altalk",
			URL:             appOrigin + "/",
			Width:           1440,
			Height:          950,
			MinWidth:        1000,
			MinHeight:       680,
			BackgroundColor: "#f5f8fb",
			StateKey:        "main",
			Page: mygo.PageOptions{
				TrustedOrigins: []string{
					appOrigin,
					"http://localhost:5180",
					"http://127.0.0.1:5173",
					"http://localhost:5173",
				},
				DevTools: mygo.DevToolsAuto,
			},
		})
		win.Page().OnWillNavigate(func(e *mygo.NavigateEvent) {
			if isAllowedNavigation(e.URL, userData) {
				return
			}
			e.PreventDefault()
			if u, err := url.Parse(e.URL); err == nil && (u.Scheme == "http" || u.Scheme == "https") {
				_ = mygo.Shell.OpenExternal(e.URL)
			}
		})
	})

	if err := mygo.App.Run(); err != nil {
		log.Fatalf("[altalk] %v", err)
	}
}

func checkHealth(healthURL string) bool {
	client := &http.Client{Timeout: 2 * time.Second}
	resp, err := client.Get(healthURL)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 64*1024))
	var data map[string]any
	return json.Unmarshal(body, &data) == nil && data["ok"] == true
}

// isAllowedNavigation keeps Altalk and CHRS pages in the app window and sends
// every other web link to the system browser.
func isAllowedNavigation(rawURL, userData string) bool {
	u, err := url.Parse(rawURL)
	if err != nil {
		return false
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return true
	}
	origin := u.Scheme + "://" + u.Host
	allowed := map[string]bool{
		"http://127.0.0.1:5180": true,
		"http://localhost:5180": true,
		"http://127.0.0.1:5173": true,
		"http://localhost:5173": true,
	}
	if front, _ := resolveChrsConfig(readUserConfig(userData)); front != "" {
		if fu, err := url.Parse(front); err == nil && fu.Scheme != "" && fu.Host != "" {
			allowed[fu.Scheme+"://"+fu.Host] = true
		}
	}
	return allowed[origin]
}
