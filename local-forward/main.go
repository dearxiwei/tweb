package main

import (
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed ui/*
var uiFS embed.FS

// set with: -ldflags "-X main.compileDefaultRoot=/some/parent"
var compileDefaultRoot string

type Server struct {
	cfgPath string
	token   string

	mu       sync.RWMutex
	settings Settings
	tasks    *TaskStore
}

func configDefault() string {
	if dir, err := os.UserConfigDir(); err == nil {
		return filepath.Join(dir, "tgwebk", "local-forward.json")
	}
	return "local-forward.json"
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8787", "listen address")
	cfg := flag.String("config", configDefault(), "settings json path")
	tokenFile := flag.String("token", "", "token file (default: next to the config)")
	dataRoot := flag.String("data-root", "", "parent directory for TgData (overrides defaults once)")
	flag.Parse()

	if *tokenFile == "" {
		*tokenFile = filepath.Join(filepath.Dir(*cfg), "token")
	}
	token, err := loadOrCreateToken(*tokenFile)
	if err != nil {
		log.Fatal(err)
	}

	s := &Server{cfgPath: *cfg, token: token}
	s.settings = loadSettings(*cfg)
	if *dataRoot != "" {
		s.settings.DataRoot = resolveDataRoot(*dataRoot)
	} else if compileDefaultRoot != "" && s.settings.DataRoot == defaultDataRoot() {
		s.settings.DataRoot = resolveDataRoot(compileDefaultRoot)
	}
	if err := ensureRoot(s.settings.DataRoot); err != nil {
		// * /opt needs root on Linux; the OS default may be unwritable there, so
		// * fall back to a per-user data dir before giving up
		fallbacks := []string{defaultDataRoot()}
		if isAndroid() == false {
			if home, homeErr := os.UserHomeDir(); homeErr == nil {
				fallbacks = append(fallbacks, filepath.Join(home, ".local", "share", "tgwebk", "TgData"))
			}
			fallbacks = append(fallbacks, filepath.Join(".", "TgData"))
		}
		fixed := false
		for _, fallback := range fallbacks {
			if fallback == s.settings.DataRoot {
				continue
			}
			if err2 := ensureRoot(fallback); err2 == nil {
				s.settings.DataRoot = fallback
				fixed = true
				break
			}
		}
		if !fixed {
			log.Fatalf("data root: %v", err)
		}
	}
	s.tasks = loadTaskStore(tasksState(s.settings.DataRoot))
	_ = saveSettings(*cfg, s.settings)

	go func() {
		t := time.NewTicker(15 * time.Second)
		for range t.C {
			s.tasks.sweep(45 * time.Second)
		}
	}()

	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", s.auth(s.handleHealth))
	mux.HandleFunc("/api/settings", s.auth(s.handleSettings))
	mux.HandleFunc("/api/fs/browse", s.auth(s.handleBrowse))
	mux.HandleFunc("/api/fs/check", s.auth(s.handleCheck))
	mux.HandleFunc("/api/fs/resolve", s.auth(s.handleResolve))
	mux.HandleFunc("/api/fs/mkdir", s.auth(s.handleMkdir))
	mux.HandleFunc("/api/cache", s.auth(s.handleCache))
	mux.HandleFunc("/api/cache/clear", s.auth(s.handleCacheClear))
	mux.HandleFunc("/api/cache/", s.auth(s.handleCacheItem))
	mux.HandleFunc("/api/tasks", s.auth(s.handleTasks))
	mux.HandleFunc("/api/tasks/claim", s.auth(s.handleClaim))
	mux.HandleFunc("/api/tasks/clear-finished", s.auth(s.handleClearFinished))
	mux.HandleFunc("/api/tasks/", s.auth(s.handleTaskItem))

	sub, _ := fs.Sub(uiFS, "ui")
	mux.Handle("/ui/", http.StripPrefix("/ui/", http.FileServer(http.FS(sub))))

	log.Printf("local-forward %s on %s, data=%s", runtime.GOOS, *addr, s.settings.DataRoot)
	log.Fatal(http.ListenAndServe(*addr, mux))
}

func loadOrCreateToken(path string) (string, error) {
	if b, err := os.ReadFile(path); err == nil && len(strings.TrimSpace(string(b))) >= 16 {
		return strings.TrimSpace(string(b)), nil
	}
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	token := hex.EncodeToString(buf)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return "", err
	}
	return token, os.WriteFile(path, []byte(token), 0o600)
}

func (s *Server) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		got := r.Header.Get("X-Local-Forward-Token")
		if subtle.ConstantTimeCompare([]byte(got), []byte(s.token)) != 1 {
			writeJSON(w, 403, map[string]any{"ok": false, "error": "forbidden"})
			return
		}
		next(w, r)
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func readJSON(r *http.Request, v any) error {
	defer r.Body.Close()
	return json.NewDecoder(io.LimitReader(r.Body, 4<<20)).Decode(v)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	root := s.settings.DataRoot
	s.mu.RUnlock()
	stats := s.tasks.stats()
	writeJSON(w, 200, map[string]any{
		"ok":          true,
		"version":     "1.0.0",
		"platform":    runtime.GOOS,
		"android":     isAndroid(),
		"dataRoot":    root,
		"cacheBytes":  s.cacheBytes(),
		"stats":       stats,
		"browseStart": defaultBrowseStart(),
	})
}

func (s *Server) handleSettings(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		s.mu.RLock()
		st := s.settings
		s.mu.RUnlock()
		writeJSON(w, 200, st)
	case http.MethodPut:
		var body struct {
			DataRootInput        string `json:"dataRootInput"`
			MaxCacheBytes        int64  `json:"maxCacheBytes"`
			DeleteCacheAfterSend *bool  `json:"deleteCacheAfterSend"`
			LastTargetPeerID     string `json:"lastTargetPeerId"`
		}
		if err := readJSON(r, &body); err != nil {
			writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
			return
		}
		s.mu.Lock()
		oldRoot := s.settings.DataRoot
		rootChanged := false
		if body.DataRootInput != "" {
			newRoot := resolveDataRoot(body.DataRootInput)
			if err := ensureRoot(newRoot); err != nil {
				s.mu.Unlock()
				writeJSON(w, 400, map[string]any{"ok": false, "error": "cannot create data root: " + err.Error()})
				return
			}
			if !isWritableDir(newRoot) {
				s.mu.Unlock()
				writeJSON(w, 400, map[string]any{"ok": false, "error": "data root is not writable"})
				return
			}
			rootChanged = newRoot != oldRoot
			s.settings.DataRoot = newRoot
		}
		if body.MaxCacheBytes > 0 {
			s.settings.MaxCacheBytes = body.MaxCacheBytes
		}
		if body.DeleteCacheAfterSend != nil {
			s.settings.DeleteCacheAfterSend = *body.DeleteCacheAfterSend
		}
		if body.LastTargetPeerID != "" {
			s.settings.LastTargetPeerID = body.LastTargetPeerID
		}
		st := s.settings
		s.mu.Unlock()
		if err := saveSettings(s.cfgPath, st); err != nil {
			writeJSON(w, 500, map[string]any{"ok": false, "error": err.Error()})
			return
		}
		if rootChanged {
			s.tasks = loadTaskStore(tasksState(st.DataRoot))
		}
		writeJSON(w, 200, map[string]any{"ok": true, "rootChanged": rootChanged, "settings": st})
	default:
		w.WriteHeader(405)
	}
}

func (s *Server) handleBrowse(w http.ResponseWriter, r *http.Request) {
	res, err := browse(r.URL.Query().Get("path"))
	if err != nil {
		writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	writeJSON(w, 200, res)
}

func (s *Server) handleCheck(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, checkPath(r.URL.Query().Get("path")))
}

func (s *Server) handleResolve(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Input string `json:"input"`
	}
	_ = readJSON(r, &body)
	p, err := resolveInput(body.Input)
	if err != nil {
		writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "path": p, "writable": isWritableDir(p)})
}

func (s *Server) handleMkdir(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(405)
		return
	}
	var body struct {
		Parent string `json:"parent"`
		Name   string `json:"name"`
	}
	if err := readJSON(r, &body); err != nil {
		writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	p, err := makeDir(body.Parent, body.Name)
	if err != nil {
		writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "path": p})
}

func (s *Server) handleCache(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, 200, map[string]any{"entries": s.listCache(), "bytes": s.cacheBytes()})
	case http.MethodPost:
		s.handleCacheUpload(w, r)
	default:
		w.WriteHeader(405)
	}
}

func (s *Server) handleCacheUpload(w http.ResponseWriter, r *http.Request) {
	s.mu.RLock()
	limit := s.settings.MaxCacheBytes
	s.mu.RUnlock()
	maxBody := int64(2 << 30)
	if limit > 0 && limit < maxBody {
		maxBody = limit
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBody+(8<<20))

	// * stream the parts: a large video must never land in a temp multipart file
	reader, err := r.MultipartReader()
	if err != nil {
		writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
		return
	}

	var meta CacheMeta
	var saved *CacheMeta
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
			return
		}
		switch part.FormName() {
		case "meta":
			raw, _ := io.ReadAll(io.LimitReader(part, 1<<20))
			_ = json.Unmarshal(raw, &meta)
		case "file":
			entry, err := s.writeCache(meta, part)
			if err != nil {
				_ = part.Close()
				writeJSON(w, 500, map[string]any{"ok": false, "error": err.Error()})
				return
			}
			saved = &entry
		}
		_ = part.Close()
	}

	if saved == nil {
		writeJSON(w, 400, map[string]any{"ok": false, "error": "file field missing"})
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "entry": saved})
}

func (s *Server) handleCacheItem(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/cache/")
	if id == "" || strings.ContainsAny(id, `/\`) {
		writeJSON(w, 400, map[string]any{"ok": false, "error": "bad id"})
		return
	}
	switch r.Method {
	case http.MethodGet, http.MethodHead:
		meta, err := s.readCacheMeta(id)
		if err != nil {
			writeJSON(w, 404, map[string]any{"ok": false, "error": "not found"})
			return
		}
		f, err := os.Open(s.cachePath(id))
		if err != nil {
			writeJSON(w, 404, map[string]any{"ok": false, "error": "not found"})
			return
		}
		defer f.Close()
		mime := meta.Mime
		if mime == "" {
			mime = "application/octet-stream"
		}
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Content-Length", strconv.FormatInt(meta.Size, 10))
		if r.Method == http.MethodHead {
			return
		}
		_, _ = io.Copy(w, f)
	case http.MethodDelete:
		if err := s.deleteCache(id); err != nil {
			writeJSON(w, 500, map[string]any{"ok": false, "error": err.Error()})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	default:
		w.WriteHeader(405)
	}
}

func (s *Server) handleCacheClear(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(405)
		return
	}
	_ = s.clearCache()
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (s *Server) handleTasks(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query()
		list := s.tasks.list(q.Get("status"), q.Get("kind"), q.Get("q"))
		// shallow copies so encoding never reads a task being updated
		out := make([]map[string]any, 0, len(list))
		for _, t := range list {
			out = append(out, taskSummary(t))
		}
		writeJSON(w, 200, map[string]any{"tasks": out, "stats": s.tasks.stats()})
	case http.MethodPost:
		var t Task
		if err := readJSON(r, &t); err != nil {
			writeJSON(w, 400, map[string]any{"ok": false, "error": err.Error()})
			return
		}
		if t.TargetPeerID == "" || (len(t.Items) == 0 && strings.TrimSpace(t.Text) == "") {
			writeJSON(w, 400, map[string]any{"ok": false, "error": "target and content are required"})
			return
		}
		for i := range t.Items {
			if t.Items[i].Mid == 0 && t.Items[i].Kind != "text" {
				writeJSON(w, 400, map[string]any{"ok": false, "error": "item mid missing"})
				return
			}
		}
		s.tasks.enqueue(&t)
		writeJSON(w, 200, map[string]any{"ok": true, "id": t.ID})
	default:
		w.WriteHeader(405)
	}
}

func taskSummary(t *Task) map[string]any {
	return map[string]any{
		"id":           t.ID,
		"status":       t.Status,
		"stage":        t.Stage,
		"progress":     t.Progress,
		"attempts":     t.Attempts,
		"error":        t.Error,
		"createdAt":    t.CreatedAt,
		"updatedAt":    t.UpdatedAt,
		"account":      t.Account,
		"sourcePeerId": t.SourcePeerID,
		"sourceTitle":  t.SourceTitle,
		"targetPeerId": t.TargetPeerID,
		"items":        t.Items,
		"text":         t.Text,
		"sentIds":      t.SentIDs,
		"options":      t.Options,
	}
}

func (s *Server) handleClaim(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(405)
		return
	}
	var body struct {
		Runner string `json:"runner"`
	}
	_ = readJSON(r, &body)
	t := s.tasks.claim(body.Runner)
	if t == nil {
		w.WriteHeader(204)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "task": t})
}

func (s *Server) handleClearFinished(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(405)
		return
	}
	s.tasks.clearFinished()
	writeJSON(w, 200, map[string]any{"ok": true})
}

func (s *Server) handleTaskItem(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/api/tasks/")
	parts := strings.Split(rest, "/")
	id := parts[0]
	if id == "" || strings.ContainsAny(id, `/\`) {
		writeJSON(w, 400, map[string]any{"ok": false, "error": "bad id"})
		return
	}
	action := ""
	if len(parts) > 1 {
		action = parts[1]
	}

	if action == "" {
		switch r.Method {
		case http.MethodGet:
			t := s.tasks.get(id)
			if t == nil {
				writeJSON(w, 404, map[string]any{"ok": false, "error": "not found"})
				return
			}
			summary := taskSummary(t)
			summary["logs"] = t.Logs
			writeJSON(w, 200, summary)
		case http.MethodDelete:
			s.tasks.deleteHistory(id)
			writeJSON(w, 200, map[string]any{"ok": true})
		default:
			w.WriteHeader(405)
		}
		return
	}

	var body map[string]any
	_ = readJSON(r, &body)
	switch action {
	case "pause":
		s.tasks.pause(id)
	case "resume":
		s.tasks.resume(id)
	case "cancel":
		s.tasks.cancel(id)
	case "retry":
		s.tasks.retry(id)
	case "move-top":
		s.tasks.moveTop(id)
	case "heartbeat":
		runner, _ := body["runner"].(string)
		s.tasks.heartbeat(id, runner)
	case "progress":
		stage, _ := body["stage"].(string)
		progress := 0
		if v, ok := body["progress"].(float64); ok {
			progress = int(v)
		}
		message, _ := body["message"].(string)
		s.tasks.progress(id, stage, progress, message)
	case "item":
		index := -1
		if v, ok := body["index"].(float64); ok {
			index = int(v)
		}
		cacheID, _ := body["cacheId"].(string)
		size := int64(0)
		if v, ok := body["size"].(float64); ok {
			size = int64(v)
		}
		s.tasks.setItemCache(id, index, cacheID, size)
	case "complete":
		sent := []int64{}
		if arr, ok := body["sentIds"].([]any); ok {
			for _, v := range arr {
				if f, ok := v.(float64); ok {
					sent = append(sent, int64(f))
				}
			}
		}
		s.tasks.complete(id, sent)
		if s.settings.DeleteCacheAfterSend {
			if t := s.tasks.get(id); t != nil {
				s.removeTaskCache(t)
			}
		}
	case "fail":
		msg, _ := body["error"].(string)
		s.tasks.fail(id, msg)
	default:
		writeJSON(w, 400, map[string]any{"ok": false, "error": "unknown action"})
		return
	}
	t := s.tasks.get(id)
	if t == nil {
		writeJSON(w, 200, map[string]any{"ok": true})
		return
	}
	if action == "pause" || action == "cancel" {
		writeJSON(w, 200, map[string]any{"ok": true, "status": t.Status})
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "status": t.Status})
}

