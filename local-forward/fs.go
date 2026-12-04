package main

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

type DirEntry struct {
	Name     string `json:"name"`
	Path     string `json:"path"`
	Writable bool   `json:"writable"`
}

type BrowseResult struct {
	Path   string     `json:"path"`
	Parent string     `json:"parent,omitempty"`
	Roots  []string   `json:"roots"`
	Dirs   []DirEntry `json:"dirs"`
}

func windowsDrives() []string {
	out := []string{}
	for c := 'A'; c <= 'Z'; c++ {
		p := string(c) + ":\\"
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		out = append(out, "C:\\")
	}
	return out
}

func browseRoots() []string {
	if isAndroid() {
		uid := androidUID()
		return []string{
			filepath.Join("/storage/emulated", uid),
			"/storage/emulated/" + uid + "/Documents",
			"/sdcard",
		}
	}
	if runtime.GOOS == "windows" {
		return windowsDrives()
	}
	return []string{"/"}
}

func browse(path string) (BrowseResult, error) {
	res := BrowseResult{Roots: browseRoots()}
	if path == "" {
		path = defaultBrowseStart()
	}
	path = filepath.Clean(path)
	// a drive letter without a slash on Windows
	if runtime.GOOS == "windows" && strings.HasSuffix(path, ":") {
		path += "\\"
	}
	st, err := os.Stat(path)
	if err != nil || !st.IsDir() {
		return res, errors.New("directory does not exist")
	}
	res.Path = path
	parent := filepath.Dir(path)
	if parent != path {
		res.Parent = parent
	}
	entries, err := os.ReadDir(path)
	if err != nil {
		return res, err
	}
	dirs := make([]DirEntry, 0, len(entries))
	for _, e := range entries {
		name := e.Name()
		if strings.HasPrefix(name, ".") {
			continue
		}
		full := filepath.Join(path, name)
		st, err := os.Stat(full)
		if err != nil || !st.IsDir() {
			continue
		}
		dirs = append(dirs, DirEntry{Name: name, Path: full, Writable: isWritableDir(full)})
	}
	sort.Slice(dirs, func(i, j int) bool {
		return strings.ToLower(dirs[i].Name) < strings.ToLower(dirs[j].Name)
	})
	res.Dirs = dirs
	return res, nil
}

func checkPath(path string) map[string]any {
	path = filepath.Clean(path)
	st, err := os.Stat(path)
	exists := err == nil
	isDir := exists && st.IsDir()
	free := freeBytes(path)
	return map[string]any{
		"path":      path,
		"exists":    exists,
		"isDir":     isDir,
		"writable":  exists && isDir && isWritableDir(path),
		"freeBytes": free,
	}
}

func freeBytes(path string) int64 {
	// stdlib has no portable statfs; report -1 (unknown) and let the UI hide it
	return -1
}

func resolveInput(input string) (string, error) {
	input = strings.TrimSpace(input)
	if input == "" {
		return "", errors.New("empty path")
	}
	if strings.HasPrefix(input, "file://") {
		input = strings.TrimPrefix(input, "file://")
	}
	input = filepath.Clean(input)
	st, err := os.Stat(input)
	if err != nil {
		return "", err
	}
	if !st.IsDir() {
		return "", errors.New("not a directory")
	}
	return input, nil
}

func makeDir(parent, name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || strings.ContainsAny(name, `/\`) || name == "." || name == ".." {
		return "", errors.New("invalid folder name")
	}
	full := filepath.Join(parent, name)
	if err := os.MkdirAll(full, 0o755); err != nil {
		return "", err
	}
	return full, nil
}
