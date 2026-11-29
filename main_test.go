package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestEmbeddedAssetsServed(t *testing.T) {
	h, err := buildHandler(t.TempDir())
	if err != nil {
		t.Fatalf("buildHandler failed: %v", err)
	}

	paths := []string{
		"/",
		"/style.css",
		"/data.js",
		"/engine.js",
		"/net.js",
		"/app.js",
		"/custom_skills.json",
	}

	for _, p := range paths {
		req := httptest.NewRequest(http.MethodGet, p, nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Errorf("GET %s returned %d, want 200", p, rec.Code)
		}
		if rec.Body.Len() == 0 {
			t.Errorf("GET %s returned empty body", p)
		}
	}
}
