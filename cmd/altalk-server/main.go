// Command altalk-server runs the Altalk AI proxy and recording sink without
// the desktop window.
package main

import (
	"flag"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/CHR-Mxxx/Altalk/server"
)

func main() {
	configPath := flag.String("config", "", "path to config.json (default: ALTALK_CONFIG_PATH or server/config.json)")
	flag.Parse()

	srv := server.New(*configPath)
	if err := srv.Start(); err != nil {
		log.Fatalf("[altalk] failed to start: %v", err)
	}

	ch := make(chan os.Signal, 1)
	signal.Notify(ch, os.Interrupt, syscall.SIGTERM)
	<-ch
	_ = srv.Close()
}
