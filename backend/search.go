package main

// search.go — cari buku di Open Library (data & sampul) dan Gutendex (buku domain publik
// yang bisa dibaca penuh), plus mengambil teks lengkap buku Gutenberg.

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type SearchResult struct {
	Source        string `json:"source"`
	SourceID      string `json:"sourceId"`
	Title         string `json:"title"`
	Authors       string `json:"authors"`
	CoverURL      string `json:"coverUrl"`
	TotalPages    int    `json:"totalPages"`
	PublishedYear int    `json:"publishedYear"`
	ISBN          string `json:"isbn"`
	Language      string `json:"language"`
	Categories    string `json:"categories"`
	Publisher     string `json:"publisher"`
	FreeToRead    bool   `json:"freeToRead"`
	ReadLink      string `json:"readLink"`  // "gutenberg:11" kalau bisa dibaca penuh di aplikasi
	InLibrary     int64  `json:"inLibrary"` // id buku kalau sudah ada di rak, 0 kalau belum
}

// getJSON mengambil URL dan mengisi v dari JSON-nya.
func (a *App) getJSON(ctx context.Context, rawURL string, v any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "Talio/1.0 (aplikasi baca pribadi)")
	res, err := a.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("status %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 8<<20)).Decode(v)
}

type olDoc struct {
	Key          string   `json:"key"`
	Title        string   `json:"title"`
	AuthorName   []string `json:"author_name"`
	CoverI       int      `json:"cover_i"`
	Pages        int      `json:"number_of_pages_median"`
	FirstPublish int      `json:"first_publish_year"`
	ISBN         []string `json:"isbn"`
	Language     []string `json:"language"`
	Subject      []string `json:"subject"`
	Publisher    []string `json:"publisher"`
	Gutenberg    []string `json:"id_project_gutenberg"`
}

func olCover(id int, size string) string {
	if id == 0 {
		return ""
	}
	return fmt.Sprintf("https://covers.openlibrary.org/b/id/%d-%s.jpg", id, size)
}

func first(list []string, n int) string {
	if len(list) > n {
		list = list[:n]
	}
	return strings.Join(list, ", ")
}

func (d olDoc) result() SearchResult {
	lang := ""
	if len(d.Language) > 0 {
		lang = d.Language[0]
	}
	isbn := ""
	for _, i := range d.ISBN {
		if len(i) == 13 {
			isbn = i
			break
		}
	}
	res := SearchResult{
		Source: "openlibrary", SourceID: strings.TrimPrefix(d.Key, "/works/"), Title: d.Title,
		Authors: first(d.AuthorName, 2), CoverURL: olCover(d.CoverI, "L"), TotalPages: d.Pages,
		PublishedYear: d.FirstPublish, ISBN: isbn, Language: lang, Categories: first(d.Subject, 3),
		Publisher: first(d.Publisher, 1),
	}
	// Open Library mencatat nomor Project Gutenberg kalau bukunya domain publik.
	// Nomor terkecil biasanya edisi aslinya (Alice = 11).
	best := 0
	for _, g := range d.Gutenberg {
		if n, err := strconv.Atoi(g); err == nil && (best == 0 || n < best) {
			best = n
		}
	}
	if best > 0 {
		res.FreeToRead = true
		res.ReadLink = "gutenberg:" + strconv.Itoa(best)
	}
	return res
}

const olFields = "key,title,author_name,cover_i,number_of_pages_median,first_publish_year,isbn,language,subject,publisher,id_project_gutenberg"

func (a *App) searchOpenLibrary(ctx context.Context, q, lang, subject string) ([]SearchResult, error) {
	u := "https://openlibrary.org/search.json?limit=20&fields=" + olFields + "&q=" + url.QueryEscape(q)
	if lang != "" {
		u += "&language=" + url.QueryEscape(lang)
	}
	if subject != "" {
		u += "&subject=" + url.QueryEscape(subject)
	}
	var body struct {
		Docs []olDoc `json:"docs"`
	}
	if err := a.getJSON(ctx, u, &body); err != nil {
		return nil, err
	}
	out := []SearchResult{}
	for _, d := range body.Docs {
		if d.Title != "" {
			out = append(out, d.result())
		}
	}
	return out, nil
}

// GET /api/search?q=bumi+manusia&lang=ind&subject=fiction&free=1
func (a *App) handleSearch(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if len([]rune(q)) < 2 {
		writeJSON(w, http.StatusOK, []SearchResult{})
		return
	}
	lang := r.URL.Query().Get("lang")
	freeOnly := r.URL.Query().Get("free") == "1"
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()

	results, err := a.searchOpenLibrary(ctx, q, lang, r.URL.Query().Get("subject"))
	if err != nil {
		writeError(w, http.StatusBadGateway, "Pencarian sedang lambat. Coba lagi sebentar.")
		return
	}
	if freeOnly {
		free := []SearchResult{}
		for _, x := range results {
			if x.FreeToRead {
				free = append(free, x)
			}
		}
		results = free
	}

	a.markInLibrary(uid, results)
	writeJSON(w, http.StatusOK, results)
}

// markInLibrary mengisi InLibrary dengan id buku kalau sudah ada di rak user.
func (a *App) markInLibrary(uid int64, results []SearchResult) {
	rows, err := a.db.Query(`SELECT id, source, source_id FROM books WHERE user_id = ?`, uid)
	if err != nil {
		return
	}
	defer rows.Close()
	have := map[string]int64{}
	for rows.Next() {
		var id int64
		var src, sid string
		if rows.Scan(&id, &src, &sid) == nil {
			have[src+":"+sid] = id
		}
	}
	for i := range results {
		results[i].InLibrary = have[results[i].Source+":"+results[i].SourceID]
	}
}

// Trending disimpan di memori 1 jam supaya tidak membebani Open Library.
var trendingCache struct {
	sync.Mutex
	at   time.Time
	data []SearchResult
}

// GET /api/trending
func (a *App) handleTrending(w http.ResponseWriter, r *http.Request) {
	trendingCache.Lock()
	defer trendingCache.Unlock()
	if time.Since(trendingCache.at) < time.Hour && len(trendingCache.data) > 0 {
		writeJSON(w, http.StatusOK, trendingCache.data)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	var body struct {
		Works []olDoc `json:"works"`
	}
	if err := a.getJSON(ctx, "https://openlibrary.org/trending/weekly.json?limit=20", &body); err != nil {
		writeJSON(w, http.StatusOK, []SearchResult{})
		return
	}
	out := []SearchResult{}
	for _, d := range body.Works {
		if d.CoverI != 0 {
			out = append(out, d.result())
		}
	}
	trendingCache.at, trendingCache.data = time.Now(), out
	writeJSON(w, http.StatusOK, out)
}

var digits = regexp.MustCompile(`^\d{1,7}$`)

// GET /api/gutenberg/{id} — teks lengkap buku domain publik (disimpan di disk setelah diunduh).
func (a *App) handleGutenbergText(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !digits.MatchString(id) {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	cache := filepath.Join(a.dataDir, "gutenberg", id+".txt")
	text, err := os.ReadFile(cache)
	if err != nil {
		ctx, cancel := context.WithTimeout(r.Context(), 40*time.Second)
		defer cancel()
		req, _ := http.NewRequestWithContext(ctx, http.MethodGet,
			fmt.Sprintf("https://www.gutenberg.org/cache/epub/%s/pg%s.txt", id, id), nil)
		req.Header.Set("User-Agent", "Talio/1.0 (aplikasi baca pribadi)")
		res, err := (&http.Client{Timeout: 45 * time.Second}).Do(req)
		if err != nil {
			writeError(w, http.StatusBadGateway, "Gagal mengambil buku dari Project Gutenberg.")
			return
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			writeError(w, http.StatusNotFound, "Teks buku ini tidak tersedia.")
			return
		}
		raw, err := io.ReadAll(io.LimitReader(res.Body, 15<<20))
		if err != nil {
			writeError(w, http.StatusBadGateway, "Gagal mengambil buku dari Project Gutenberg.")
			return
		}
		text = []byte(stripGutenberg(string(raw)))
		_ = os.WriteFile(cache, text, 0o644)
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "private, max-age=86400")
	_, _ = w.Write(text)
}

// stripGutenberg membuang kata pengantar & lisensi Project Gutenberg di awal dan akhir teks.
func stripGutenberg(s string) string {
	s = strings.ReplaceAll(s, "\r\n", "\n")
	if i := strings.Index(s, "*** START OF"); i >= 0 {
		if j := strings.Index(s[i:], "\n"); j >= 0 {
			s = s[i+j+1:]
		}
	}
	if i := strings.Index(s, "*** END OF"); i >= 0 {
		s = s[:i]
	}
	return strings.TrimSpace(s)
}
