package main

import (
	"embed"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"time"
)

//go:embed web/*
var webFS embed.FS

var (
	lastPing    int64
	hasConnected atomic.Bool
)

func buildHandler(exeDir string) (http.Handler, error) {
	subFS, err := fs.Sub(webFS, "web")
	if err != nil {
		return nil, err
	}

	mux := http.NewServeMux()
	fileServer := http.FileServer(http.FS(subFS))

	mux.HandleFunc("/custom_skills.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")

		candidates := []string{
			filepath.Join(exeDir, "custom_skills.json"),
			"custom_skills.json",
		}
		for _, p := range candidates {
			if data, err := os.ReadFile(p); err == nil {
				_, _ = w.Write(data)
				return
			}
		}
		_, _ = w.Write([]byte("[]"))
	})

	mux.HandleFunc("/api/ping", func(w http.ResponseWriter, r *http.Request) {
		hasConnected.Store(true)
		atomic.StoreInt64(&lastPing, time.Now().Unix())
		w.WriteHeader(http.StatusNoContent)
	})

	mux.HandleFunc("/api/shutdown", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNoContent)
		go func() {
			time.Sleep(1500 * time.Millisecond)
			if time.Now().Unix()-atomic.LoadInt64(&lastPing) >= 1 {
				os.Exit(0)
			}
		}()
	})

	mux.Handle("/", fileServer)
	return mux, nil
}

func main() {
	exePath, _ := os.Executable()
	exeDir := filepath.Dir(exePath)

	handler, err := buildHandler(exeDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to load embedded assets: %v\n", err)
		os.Exit(1)
	}

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fmt.Fprintf(os.Stderr, "failed to bind local port: %v\n", err)
		os.Exit(1)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	url := fmt.Sprintf("http://127.0.0.1:%d", port)

	server := &http.Server{Handler: handler}

	// Watchdog: exit cleanly if the app window is closed for >12 seconds after connecting.
	if os.Getenv("MYOCT_NO_AUTO_EXIT") != "1" {
		go func() {
			for {
				time.Sleep(3 * time.Second)
				if hasConnected.Load() {
					last := atomic.LoadInt64(&lastPing)
					if time.Now().Unix()-last > 12 {
						os.Exit(0)
					}
				}
			}
		}()
	}

	if os.Getenv("MYOCT_NO_LAUNCH") != "1" {
		go func() {
			time.Sleep(250 * time.Millisecond)
			launchAppWindow(url)
		}()
	}

	fmt.Printf("Myoct! RPCG running at %s\n", url)
	if err := server.Serve(ln); err != nil && err != http.ErrServerClosed {
		fmt.Fprintf(os.Stderr, "server error: %v\n", err)
		os.Exit(1)
	}
}

func launchAppWindow(url string) {
	if runtime.GOOS != "windows" {
		return
	}

	// Try Microsoft Edge in standalone --app window mode first (preinstalled on Windows 10/11).
	edgePaths := []string{
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "Microsoft", "Edge", "Application", "msedge.exe"),
		filepath.Join(os.Getenv("LocalAppData"), "Microsoft", "Edge", "Application", "msedge.exe"),
	}
	for _, p := range edgePaths {
		if _, err := os.Stat(p); err == nil {
			cmd := exec.Command(p, "--app="+url, "--window-size=1320,860")
			if err := cmd.Start(); err == nil {
				return
			}
		}
	}

	// Try Google Chrome in --app mode.
	chromePaths := []string{
		filepath.Join(os.Getenv("ProgramFiles"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("ProgramFiles(x86)"), "Google", "Chrome", "Application", "chrome.exe"),
		filepath.Join(os.Getenv("LocalAppData"), "Google", "Chrome", "Application", "chrome.exe"),
	}
	for _, p := range chromePaths {
		if _, err := os.Stat(p); err == nil {
			cmd := exec.Command(p, "--app="+url, "--window-size=1320,860")
			if err := cmd.Start(); err == nil {
				return
			}
		}
	}

	// Fallback: default Windows browser.
	_ = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
}
