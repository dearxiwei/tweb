package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	statusQueued      = "queued"
	statusRunning     = "running"
	statusPaused      = "paused"
	statusInterrupted = "interrupted"
	statusDone        = "done"
	statusFailed      = "failed"
	statusCanceled    = "canceled"
)

type Settings struct {
	DataRoot             string `json:"dataRoot"`
	MaxCacheBytes        int64  `json:"maxCacheBytes"`
	DeleteCacheAfterSend bool   `json:"deleteCacheAfterSend"`
	LastTargetPeerID     string `json:"lastTargetPeerId"`
}

func isAndroid() bool {
	if _, err := os.Stat("/system/build.prop"); err == nil {
		return true
	}
	if st, err := os.Stat("/storage/emulated"); err == nil && st.IsDir() {
		return true
	}
	return false
}

func androidUID() string {
	entries, err := os.ReadDir("/storage/emulated")
	if err != nil {
		return "0"
	}
	candidates := []string{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		name := e.Name()
		numeric := name != "" && strings.Trim(name, "0123456789") == ""
		if !numeric {
			continue
		}
		if st, err := os.Stat(filepath.Join("/storage/emulated", name)); err == nil && st.IsDir() {
			candidates = append(candidates, name)
		}
	}
	if len(candidates) == 0 {
		return "0"
	}
	sort.Strings(candidates)
	for _, c := range candidates {
		if c == "0" {
			return "0"
		}
	}
	return candidates[0]
}

func defaultDataRoot() string {
	if isAndroid() {
		return filepath.Join("/storage/emulated", androidUID(), "Documents", "AppData", "TgData")
	}
	if runtime.GOOS == "windows" {
		base := os.Getenv("APPDATA")
		if base == "" {
			base = filepath.Join(os.Getenv("USERPROFILE"), "AppData", "Roaming")
		}
		return filepath.Join(base, "TgWebK", "TgData")
	}
	return "/opt/tgwebk/TgData"
}

func defaultBrowseStart() string {
	if isAndroid() {
		return filepath.Join("/storage/emulated", androidUID())
	}
	if runtime.GOOS == "windows" {
		return "C:\\"
	}
	return "/"
}

func defaultSettings() Settings {
	return Settings{
		DataRoot:             defaultDataRoot(),
		MaxCacheBytes:        2 << 30,
		DeleteCacheAfterSend: false,
	}
}

func loadSettings(path string) Settings {
	s := defaultSettings()
	b, err := os.ReadFile(path)
	if err == nil {
		_ = json.Unmarshal(b, &s)
	}
	if s.DataRoot == "" {
		s.DataRoot = defaultDataRoot()
	}
	if s.MaxCacheBytes <= 0 {
		s.MaxCacheBytes = 2 << 30
	}
	return s
}

func saveSettings(path string, s Settings) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(s, "", "  ")
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// resolveDataRoot turns a picked parent into the TgData root: picking a folder named
// TgData uses it as is, anything else gets a TgData child.
func resolveDataRoot(parent string) string {
	parent = filepath.Clean(parent)
	if strings.EqualFold(filepath.Base(parent), "TgData") {
		return parent
	}
	return filepath.Join(parent, "TgData")
}

func ensureRoot(root string) error {
	dirs := []string{
		root,
		filepath.Join(root, "local-forward", "cache"),
		filepath.Join(root, "tasks", "logs"),
		filepath.Join(root, "exports"),
	}
	for _, d := range dirs {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return err
		}
	}
	return nil
}

func cacheDir(root string) string  { return filepath.Join(root, "local-forward", "cache") }
func tasksDir(root string) string  { return filepath.Join(root, "tasks") }
func tasksState(root string) string { return filepath.Join(tasksDir(root), "state.json") }

func randomID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func isWritableDir(path string) bool {
	st, err := os.Stat(path)
	if err != nil || !st.IsDir() {
		return false
	}
	f, err := os.CreateTemp(path, ".lf-write-test-*")
	if err != nil {
		return false
	}
	name := f.Name()
	_ = f.Close()
	_ = os.Remove(name)
	return true
}

// ---- cache ----

type CacheMeta struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Mime      string  `json:"mime"`
	Kind      string  `json:"kind"`
	Size      int64   `json:"size"`
	TaskID    string  `json:"taskId"`
	CreatedAt int64   `json:"createdAt"`
	Width     int     `json:"width"`
	Height    int     `json:"height"`
	Duration  float64 `json:"duration"`
}

func (s *Server) cachePath(id string) string {
	return filepath.Join(cacheDir(s.settings.DataRoot), id+".bin")
}

func (s *Server) metaPath(id string) string {
	return filepath.Join(cacheDir(s.settings.DataRoot), id+".json")
}

func (s *Server) writeCache(meta CacheMeta, r io.Reader) (CacheMeta, error) {
	dir := cacheDir(s.settings.DataRoot)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return meta, err
	}
	tmp, err := os.CreateTemp(dir, ".lf-upload-*")
	if err != nil {
		return meta, err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)

	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(tmp, h), r)
	closeErr := tmp.Close()
	if err != nil {
		return meta, err
	}
	if closeErr != nil {
		return meta, closeErr
	}
	if n == 0 {
		return meta, errors.New("empty file")
	}
	id := hex.EncodeToString(h.Sum(nil))
	meta.ID = id
	meta.Size = n

	binPath := filepath.Join(dir, id+".bin")
	if _, err := os.Stat(binPath); err == nil {
		_ = os.Remove(tmpName)
	} else if err := os.Rename(tmpName, binPath); err != nil {
		return meta, err
	}

	if meta.CreatedAt == 0 {
		meta.CreatedAt = time.Now().Unix()
	}
	mb, _ := json.Marshal(meta)
	_ = os.WriteFile(filepath.Join(dir, id+".json"), mb, 0o644)
	s.enforceCacheLimit()
	return meta, nil
}

func (s *Server) readCacheMeta(id string) (CacheMeta, error) {
	var meta CacheMeta
	b, err := os.ReadFile(s.metaPath(id))
	if err != nil {
		return meta, err
	}
	err = json.Unmarshal(b, &meta)
	return meta, err
}

func (s *Server) listCache() []CacheMeta {
	dir := cacheDir(s.settings.DataRoot)
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	out := make([]CacheMeta, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
			continue
		}
		id := strings.TrimSuffix(e.Name(), ".json")
		if meta, err := s.readCacheMeta(id); err == nil {
			out = append(out, meta)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

func (s *Server) cacheBytes() int64 {
	var total int64
	for _, m := range s.listCache() {
		total += m.Size
	}
	return total
}

func (s *Server) deleteCache(id string) error {
	_ = os.Remove(s.metaPath(id))
	err := os.Remove(s.cachePath(id))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}

func (s *Server) clearCache() error {
	for _, m := range s.listCache() {
		_ = s.deleteCache(m.ID)
	}
	return nil
}

func (s *Server) enforceCacheLimit() {
	limit := s.settings.MaxCacheBytes
	if limit <= 0 {
		return
	}
	list := s.listCache()
	var total int64
	for _, m := range list {
		total += m.Size
	}
	// oldest last
	for i := len(list) - 1; total > limit && i >= 0; i-- {
		_ = s.deleteCache(list[i].ID)
		total -= list[i].Size
	}
}

// ---- tasks ----

type LogEntry struct {
	Time    int64  `json:"time"`
	Stage   string `json:"stage"`
	Message string `json:"message"`
}

type TaskItem struct {
	Mid          int64           `json:"mid"`
	Kind         string          `json:"kind"` // photo | video | document | text
	Caption      string          `json:"caption,omitempty"`
	Entities     json.RawMessage `json:"entities,omitempty"`
	FileName     string          `json:"fileName,omitempty"`
	Mime         string          `json:"mime,omitempty"`
	Size         int64           `json:"size,omitempty"`
	Width        int             `json:"width,omitempty"`
	Height       int             `json:"height,omitempty"`
	Duration     float64         `json:"duration,omitempty"`
	IsAnimated   bool            `json:"isAnimated,omitempty"`
	CacheID      string          `json:"cacheId,omitempty"`
	VideoQuality string          `json:"videoQuality,omitempty"`
}

type Task struct {
	ID           string          `json:"id"`
	Status       string          `json:"status"`
	Stage        string          `json:"stage"`
	Progress     int             `json:"progress"`
	Attempts     int             `json:"attempts"`
	Error        string          `json:"error,omitempty"`
	CreatedAt    int64           `json:"createdAt"`
	UpdatedAt    int64           `json:"updatedAt"`
	Account      int             `json:"account"`
	SourcePeerID string          `json:"sourcePeerId"`
	SourceTitle  string          `json:"sourceTitle,omitempty"`
	GroupedID    string          `json:"groupedId,omitempty"`
	TargetPeerID string          `json:"targetPeerId"`
	Options      map[string]any  `json:"options,omitempty"`
	Items        []TaskItem      `json:"items"`
	Text         string          `json:"text,omitempty"`
	Entities     json.RawMessage `json:"entities,omitempty"`
	SentIDs      []int64         `json:"sentIds,omitempty"`
	Logs         []LogEntry      `json:"logs,omitempty"`
	Runner       string          `json:"runner,omitempty"`
}

func (t *Task) log(stage, message string) {
	t.Logs = append(t.Logs, LogEntry{Time: time.Now().Unix(), Stage: stage, Message: message})
	if len(t.Logs) > 500 {
		t.Logs = t.Logs[len(t.Logs)-500:]
	}
	t.UpdatedAt = time.Now().Unix()
}

type TaskStore struct {
	mu      sync.Mutex
	path    string
	Queue   []*Task `json:"queue"`
	History []*Task `json:"history"`
}

func loadTaskStore(path string) *TaskStore {
	st := &TaskStore{path: path}
	b, err := os.ReadFile(path)
	if err == nil {
		_ = json.Unmarshal(b, st)
	}
	if st.Queue == nil {
		st.Queue = []*Task{}
	}
	if st.History == nil {
		st.History = []*Task{}
	}
	return st
}

func (s *TaskStore) saveLocked() {
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return
	}
	b, _ := json.MarshalIndent(s, "", "  ")
	tmp := s.path + ".tmp"
	if os.WriteFile(tmp, b, 0o644) == nil {
		_ = os.Rename(tmp, s.path)
	}
}

func (s *TaskStore) findLocked(id string) (*Task, bool) {
	for _, t := range s.Queue {
		if t.ID == id {
			return t, true
		}
	}
	for _, t := range s.History {
		if t.ID == id {
			return t, false
		}
	}
	return nil, false
}

func (s *TaskStore) enqueue(t *Task) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if t.ID == "" {
		t.ID = randomID()
	}
	if t.Status == "" {
		t.Status = statusQueued
	}
	if t.CreatedAt == 0 {
		t.CreatedAt = time.Now().Unix()
	}
	t.UpdatedAt = t.CreatedAt
	t.log("queue", "task queued")
	s.Queue = append(s.Queue, t)
	s.saveLocked()
}

func (s *TaskStore) claim(runner string) *Task {
	s.mu.Lock()
	defer s.mu.Unlock()
	// * one message at a time across every page/tab: nothing is claimed while a
	// * task is still running
	for _, t := range s.Queue {
		if t.Status == statusRunning {
			return nil
		}
	}
	for _, t := range s.Queue {
		if t.Status == statusQueued {
			t.Status = statusRunning
			t.Stage = "prepare"
			t.Progress = 0
			t.Error = ""
			t.Runner = runner
			t.log("prepare", "claimed by runner")
			s.saveLocked()
			cp := *t
			return &cp
		}
	}
	return nil
}

func (s *TaskStore) get(id string) *Task {
	s.mu.Lock()
	defer s.mu.Unlock()
	if t, _ := s.findLocked(id); t != nil {
		cp := *t
		return &cp
	}
	return nil
}

func (s *TaskStore) update(id string, fn func(t *Task) bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	t, inQueue := s.findLocked(id)
	if t == nil {
		return
	}
	if !fn(t) {
		return
	}
	t.UpdatedAt = time.Now().Unix()
	if inQueue && (t.Status == statusDone || t.Status == statusFailed || t.Status == statusCanceled) {
		for i, q := range s.Queue {
			if q.ID == id {
				s.Queue = append(s.Queue[:i], s.Queue[i+1:]...)
				break
			}
		}
		s.History = append([]*Task{t}, s.History...)
	}
	s.saveLocked()
}

func (s *TaskStore) pause(id string) {
	s.update(id, func(t *Task) bool {
		if t.Status == statusRunning || t.Status == statusQueued {
			t.Status = statusPaused
			t.log("pause", "paused by user")
			return true
		}
		return false
	})
}

func (s *TaskStore) resume(id string) {
	s.update(id, func(t *Task) bool {
		if t.Status == statusPaused || t.Status == statusInterrupted {
			t.Status = statusQueued
			t.Stage = "prepare"
			t.log("queue", "resumed")
			return true
		}
		return false
	})
}

func (s *TaskStore) cancel(id string) {
	s.update(id, func(t *Task) bool {
		if t.Status == statusRunning || t.Status == statusQueued || t.Status == statusPaused || t.Status == statusInterrupted {
			t.Status = statusCanceled
			t.log("cancel", "canceled by user")
			return true
		}
		return false
	})
}

func (s *TaskStore) retry(id string) {
	s.mu.Lock()
	t, inQueue := s.findLocked(id)
	if t == nil {
		s.mu.Unlock()
		return
	}
	if !inQueue && (t.Status == statusFailed || t.Status == statusCanceled) {
		for i, h := range s.History {
			if h.ID == id {
				s.History = append(s.History[:i], s.History[i+1:]...)
				break
			}
		}
		s.Queue = append(s.Queue, t)
	}
	t.Status = statusQueued
	t.Stage = "prepare"
	t.Progress = 0
	t.Error = ""
	t.Attempts++
	t.SentIDs = nil
	t.log("queue", "retry requested")
	s.saveLocked()
	s.mu.Unlock()
}

func (s *TaskStore) moveTop(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i, t := range s.Queue {
		if t.ID == id {
			s.Queue = append([]*Task{t}, append(s.Queue[:i], s.Queue[i+1:]...)...)
			s.saveLocked()
			return
		}
	}
}

func (s *TaskStore) heartbeat(id, runner string) {
	s.update(id, func(t *Task) bool {
		if t.Status == statusRunning && (runner == "" || t.Runner == runner) {
			t.UpdatedAt = time.Now().Unix()
			return false // updated time is saved below by saveLocked? update only saves on true
		}
		return false
	})
	s.mu.Lock()
	if t, _ := s.findLocked(id); t != nil {
		if t.Status == statusRunning {
			t.UpdatedAt = time.Now().Unix()
		}
		s.saveLocked()
	}
	s.mu.Unlock()
}

func (s *TaskStore) progress(id string, stage string, progress int, message string) {
	s.update(id, func(t *Task) bool {
		if t.Status != statusRunning {
			return false
		}
		t.Stage = stage
		t.Progress = progress
		if message != "" {
			t.log(stage, message)
		}
		return true
	})
}

func (s *TaskStore) complete(id string, sent []int64) {
	s.update(id, func(t *Task) bool {
		if t.Status != statusRunning {
			return false
		}
		t.Status = statusDone
		t.Progress = 100
		t.Stage = "done"
		t.SentIDs = sent
		t.log("done", "sent successfully")
		return true
	})
}

func (s *TaskStore) fail(id string, errText string) {
	s.update(id, func(t *Task) bool {
		if t.Status != statusRunning {
			return false
		}
		t.Status = statusFailed
		t.Error = errText
		t.Stage = "failed"
		t.log("failed", errText)
		return true
	})
}

func (s *TaskStore) sweep(runnerTimeout time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	changed := false
	for _, t := range s.Queue {
		if t.Status != statusRunning {
			continue
		}
		last := time.Unix(t.UpdatedAt, 0)
		if now.Sub(last) > runnerTimeout {
			t.Status = statusInterrupted
			t.Stage = "interrupted"
			t.log("interrupted", "runner heartbeat timed out")
			changed = true
		}
	}
	if changed {
		s.saveLocked()
	}
}

func (s *TaskStore) list(status, kind, q string) []*Task {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]*Task, 0, len(s.Queue)+len(s.History))
	appendIf := func(t *Task) {
		if status != "" && t.Status != status {
			return
		}
		if kind != "" {
			found := false
			for _, it := range t.Items {
				if it.Kind == kind {
					found = true
					break
				}
			}
			if !found {
				return
			}
		}
		if q != "" {
			needle := strings.ToLower(q)
			if !strings.Contains(strings.ToLower(t.SourceTitle), needle) &&
				!strings.Contains(strings.ToLower(t.ID), needle) &&
				!strings.Contains(strings.ToLower(t.SourcePeerID), needle) {
				return
			}
		}
		out = append(out, t)
	}
	for _, t := range s.Queue {
		appendIf(t)
	}
	for _, t := range s.History {
		appendIf(t)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

func (s *TaskStore) stats() map[string]int {
	s.mu.Lock()
	defer s.mu.Unlock()
	m := map[string]int{}
	for _, t := range s.Queue {
		m[t.Status]++
	}
	for _, t := range s.History {
		m[t.Status]++
	}
	m["queueLength"] = len(s.Queue)
	m["historyLength"] = len(s.History)
	return m
}

func (s *TaskStore) clearFinished() {
	s.mu.Lock()
	defer s.mu.Unlock()
	kept := s.History[:0]
	for _, t := range s.History {
		if t.Status == statusRunning || t.Status == statusQueued || t.Status == statusPaused || t.Status == statusInterrupted {
			kept = append(kept, t)
		}
	}
	s.History = kept
	s.saveLocked()
}

func (s *TaskStore) deleteHistory(id string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i, t := range s.History {
		if t.ID == id {
			s.History = append(s.History[:i], s.History[i+1:]...)
			s.saveLocked()
			return
		}
	}
}

func (s *Server) removeTaskCache(t *Task) {
	for _, it := range t.Items {
		if it.CacheID != "" {
			_ = s.deleteCache(it.CacheID)
		}
	}
}

var errNotFound = fmt.Errorf("not found")

func (s *TaskStore) setItemCache(id string, index int, cacheID string, size int64) {
	s.update(id, func(t *Task) bool {
		if t.Status != statusRunning || index < 0 || index >= len(t.Items) {
			return false
		}
		t.Items[index].CacheID = cacheID
		if size > 0 {
			t.Items[index].Size = size
		}
		t.log("cache", fmt.Sprintf("item %d cached as %s", index, cacheID))
		return true
	})
}
