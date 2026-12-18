package main

// books.go — CRUD buku + target tahunan.

import (
	"database/sql"
	"errors"
	"math"
	"net/http"
	"strings"
	"time"
)

type Book struct {
	ID            int64  `json:"id"`
	Title         string `json:"title"`
	Authors       string `json:"authors"`
	CoverURL      string `json:"coverUrl"`
	TotalPages    int    `json:"totalPages"`
	ISBN          string `json:"isbn"`
	Description   string `json:"description"`
	Publisher     string `json:"publisher"`
	Categories    string `json:"categories"`
	Language      string `json:"language"`
	PublishedYear int    `json:"publishedYear"`
	Source        string `json:"source"`   // openlibrary | gutenberg | upload | manual
	SourceID      string `json:"sourceId"` // id di sumbernya
	ReadLink      string `json:"readLink"`
	FreeToRead    bool   `json:"freeToRead"`
	Status        string `json:"status"` // wishlist | reading | done | dnf
	CurrentPage   int    `json:"currentPage"`
	StartedAt     string `json:"startedAt"`
	FinishedAt    string `json:"finishedAt"`
	Rating        int    `json:"rating"`
	Review        string `json:"review"`
	WishNote      string `json:"wishNote"`
	ReadPos       string `json:"readPos"`
	UpdatedAt     string `json:"updatedAt"`
}

// Kolom yang selalu dibaca bersamaan, supaya scanBook cukup ditulis sekali.
const bookCols = `id, title, authors, cover_url, total_pages, isbn, description, publisher,
	categories, language, published_year, source, source_id, read_link, free_to_read,
	status, current_page, COALESCE(started_at,''), COALESCE(finished_at,''), rating, review,
	wish_note, read_pos, updated_at`

type scanner interface{ Scan(dest ...any) error }

func scanBook(s scanner) (Book, error) {
	var b Book
	err := s.Scan(&b.ID, &b.Title, &b.Authors, &b.CoverURL, &b.TotalPages, &b.ISBN, &b.Description,
		&b.Publisher, &b.Categories, &b.Language, &b.PublishedYear, &b.Source, &b.SourceID,
		&b.ReadLink, &b.FreeToRead, &b.Status, &b.CurrentPage, &b.StartedAt, &b.FinishedAt,
		&b.Rating, &b.Review, &b.WishNote, &b.ReadPos, &b.UpdatedAt)
	return b, err
}

func (a *App) getBook(uid, id int64) (Book, error) {
	return scanBook(a.db.QueryRow(`SELECT `+bookCols+` FROM books WHERE id = ? AND user_id = ?`, id, uid))
}

func (a *App) queryBooks(query string, args ...any) ([]Book, error) {
	rows, err := a.db.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	list := []Book{}
	for rows.Next() {
		b, err := scanBook(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, b)
	}
	return list, rows.Err()
}

var validStatus = map[string]bool{"wishlist": true, "reading": true, "done": true, "dnf": true}

// GET /api/books?status=reading
func (a *App) handleListBooks(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	status := r.URL.Query().Get("status")
	q := `SELECT ` + bookCols + ` FROM books WHERE user_id = ?`
	args := []any{uid}
	if status != "" {
		q += ` AND status = ?`
		args = append(args, status)
	}
	q += ` ORDER BY updated_at DESC`
	list, err := a.queryBooks(q, args...)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal memuat buku.")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

// POST /api/books — dipakai dari layar Cari (data sudah terisi dari Open Library/Gutenberg).
func (a *App) handleCreateBook(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	var in Book
	if !readJSON(w, r, &in) {
		return
	}
	id, err := a.insertBook(uid, in)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	b, _ := a.getBook(uid, id)
	writeJSON(w, http.StatusCreated, b)
}

func (a *App) insertBook(uid int64, in Book) (int64, error) {
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" {
		return 0, errors.New("Judul wajib diisi.")
	}
	if in.Status == "" {
		in.Status = "wishlist"
	}
	if !validStatus[in.Status] {
		return 0, errors.New("Status tidak dikenal.")
	}
	// Buku yang sama (sumber + id) jangan sampai masuk dua kali.
	if in.SourceID != "" {
		var existing int64
		err := a.db.QueryRow(`SELECT id FROM books WHERE user_id = ? AND source = ? AND source_id = ?`,
			uid, in.Source, in.SourceID).Scan(&existing)
		if err == nil {
			return 0, errors.New("Buku ini sudah ada di rakmu.")
		}
	}
	if in.Source == "" {
		in.Source = "manual"
	}
	var started, finished any
	if in.Status == "reading" || in.Status == "done" {
		started = today()
	}
	if in.Status == "done" {
		finished = today()
		in.CurrentPage = in.TotalPages
	}
	res, err := a.db.Exec(`INSERT INTO books (user_id, title, authors, cover_url, total_pages, isbn,
		description, publisher, categories, language, published_year, source, source_id, read_link,
		free_to_read, status, current_page, started_at, finished_at, wish_note)
		VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		uid, in.Title, in.Authors, in.CoverURL, max(in.TotalPages, 0), in.ISBN, in.Description,
		in.Publisher, in.Categories, in.Language, in.PublishedYear, in.Source, in.SourceID,
		in.ReadLink, in.FreeToRead, in.Status, in.CurrentPage, started, finished, in.WishNote)
	if err != nil {
		return 0, errors.New("Gagal menyimpan buku.")
	}
	return res.LastInsertId()
}

// Session = satu catatan bacaan.
type Session struct {
	ID        int64  `json:"id"`
	BookID    int64  `json:"bookId"`
	Date      string `json:"date"`
	StartPage int    `json:"startPage"`
	EndPage   int    `json:"endPage"`
	Minutes   int    `json:"minutes"`
}

type Quote struct {
	ID        int64  `json:"id"`
	BookID    int64  `json:"bookId"`
	Page      int    `json:"page"`
	Text      string `json:"text"`
	CreatedAt string `json:"createdAt"`
	BookTitle string `json:"bookTitle,omitempty"`
	Authors   string `json:"authors,omitempty"`
	CoverURL  string `json:"coverUrl,omitempty"`
}

type dayPages struct {
	Date  string `json:"date"`
	Pages int    `json:"pages"`
}

// GET /api/books/{id} — detail + catatan bacaan + kutipan + prediksi tamat.
func (a *App) handleGetBook(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	b, err := a.getBook(uid, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
		return
	}

	sessions := []Session{}
	rows, err := a.db.Query(`SELECT id, book_id, date, start_page, end_page, minutes FROM reading_sessions
		WHERE book_id = ? AND user_id = ? ORDER BY date DESC, id DESC`, id, uid)
	if err == nil {
		for rows.Next() {
			var s Session
			if rows.Scan(&s.ID, &s.BookID, &s.Date, &s.StartPage, &s.EndPage, &s.Minutes) == nil {
				sessions = append(sessions, s)
			}
		}
		rows.Close()
	}
	quotes := []Quote{}
	rows, err = a.db.Query(`SELECT id, book_id, page, text, created_at FROM quotes
		WHERE book_id = ? AND user_id = ? ORDER BY id DESC`, id, uid)
	if err == nil {
		for rows.Next() {
			var q Quote
			if rows.Scan(&q.ID, &q.BookID, &q.Page, &q.Text, &q.CreatedAt) == nil {
				quotes = append(quotes, q)
			}
		}
		rows.Close()
	}

	// Halaman per hari untuk 7 hari terakhir (grafik "Minggu ini").
	perDay := map[string]int{}
	for _, s := range sessions {
		perDay[s.Date] += max(s.EndPage-s.StartPage, 0)
	}
	week := make([]dayPages, 7)
	now := time.Now()
	for i := 0; i < 7; i++ {
		d := now.AddDate(0, 0, i-6).Format(dateLayout)
		week[i] = dayPages{Date: d, Pages: perDay[d]}
	}

	// Kecepatan = total halaman yang dicatat / jumlah hari sejak mulai.
	pace := 0.0
	dayNo := 0
	if b.StartedAt != "" {
		dayNo = daysBetween(b.StartedAt, today()) + 1
		total := 0
		for _, s := range sessions {
			total += max(s.EndPage-s.StartPage, 0)
		}
		if total == 0 {
			total = b.CurrentPage
		}
		pace = float64(total) / float64(max(dayNo, 1))
	}
	eta := ""
	rest := max(b.TotalPages-b.CurrentPage, 0)
	if b.Status == "reading" && pace > 0 && b.TotalPages > 0 {
		eta = now.AddDate(0, 0, int(math.Ceil(float64(rest)/pace))).Format(dateLayout)
	}

	// Rak buatan sendiri yang berisi buku ini.
	shelfIDs := []int64{}
	rows, err = a.db.Query(`SELECT si.shelf_id FROM shelf_items si JOIN shelves s ON s.id = si.shelf_id
		WHERE si.book_id = ? AND s.user_id = ?`, id, uid)
	if err == nil {
		for rows.Next() {
			var sid int64
			if rows.Scan(&sid) == nil {
				shelfIDs = append(shelfIDs, sid)
			}
		}
		rows.Close()
	}
	var uploadID int64
	var uploadFormat string
	_ = a.db.QueryRow(`SELECT id, format FROM uploads WHERE book_id = ? AND user_id = ?`, id, uid).Scan(&uploadID, &uploadFormat)

	writeJSON(w, http.StatusOK, map[string]any{
		"book":         b,
		"sessions":     sessions,
		"quotes":       quotes,
		"week":         week,
		"pace":         math.Round(pace),
		"dayNumber":    dayNo,
		"eta":          eta,
		"rest":         rest,
		"shelfIds":     shelfIDs,
		"uploadId":     uploadID,
		"uploadFormat": uploadFormat,
	})
}

// PATCH /api/books/{id} — hanya field yang dikirim yang diubah (pakai pointer).
type bookPatch struct {
	Title         *string `json:"title"`
	Authors       *string `json:"authors"`
	CoverURL      *string `json:"coverUrl"`
	TotalPages    *int    `json:"totalPages"`
	Publisher     *string `json:"publisher"`
	Categories    *string `json:"categories"`
	Language      *string `json:"language"`
	PublishedYear *int    `json:"publishedYear"`
	Description   *string `json:"description"`
	Status        *string `json:"status"`
	CurrentPage   *int    `json:"currentPage"`
	StartedAt     *string `json:"startedAt"`
	FinishedAt    *string `json:"finishedAt"`
	Rating        *int    `json:"rating"`
	Review        *string `json:"review"`
	WishNote      *string `json:"wishNote"`
	ReadPos       *string `json:"readPos"`
}

func (a *App) handleUpdateBook(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	b, err := a.getBook(uid, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
		return
	}
	var p bookPatch
	if !readJSON(w, r, &p) {
		return
	}
	set := func(dst *string, src *string) {
		if src != nil {
			*dst = strings.TrimSpace(*src)
		}
	}
	set(&b.Title, p.Title)
	set(&b.Authors, p.Authors)
	set(&b.CoverURL, p.CoverURL)
	set(&b.Publisher, p.Publisher)
	set(&b.Categories, p.Categories)
	set(&b.Language, p.Language)
	set(&b.Description, p.Description)
	set(&b.Review, p.Review)
	set(&b.WishNote, p.WishNote)
	if p.ReadPos != nil {
		b.ReadPos = *p.ReadPos
	}
	if p.TotalPages != nil && *p.TotalPages >= 0 {
		b.TotalPages = *p.TotalPages
	}
	if p.PublishedYear != nil {
		b.PublishedYear = *p.PublishedYear
	}
	if p.CurrentPage != nil {
		b.CurrentPage = max(*p.CurrentPage, 0)
	}
	if p.Rating != nil {
		b.Rating = min(max(*p.Rating, 0), 5)
	}
	if p.StartedAt != nil && (*p.StartedAt == "" || validDate(*p.StartedAt)) {
		b.StartedAt = *p.StartedAt
	}
	if p.FinishedAt != nil && (*p.FinishedAt == "" || validDate(*p.FinishedAt)) {
		b.FinishedAt = *p.FinishedAt
	}
	if p.Status != nil && *p.Status != b.Status {
		if !validStatus[*p.Status] {
			writeError(w, http.StatusBadRequest, "Status tidak dikenal.")
			return
		}
		b.Status = *p.Status
		switch b.Status {
		case "reading":
			if b.StartedAt == "" {
				b.StartedAt = today()
			}
			b.FinishedAt = ""
		case "done":
			if b.StartedAt == "" {
				b.StartedAt = today()
			}
			if p.FinishedAt == nil {
				b.FinishedAt = today()
			}
			if b.TotalPages > 0 {
				b.CurrentPage = b.TotalPages
			}
		case "wishlist":
			b.StartedAt, b.FinishedAt, b.CurrentPage = "", "", 0
		}
	}
	if b.Title == "" {
		writeError(w, http.StatusBadRequest, "Judul tidak boleh kosong.")
		return
	}
	_, err = a.db.Exec(`UPDATE books SET title=?, authors=?, cover_url=?, total_pages=?, publisher=?,
		categories=?, language=?, published_year=?, description=?, status=?, current_page=?,
		started_at=NULLIF(?,''), finished_at=NULLIF(?,''), rating=?, review=?, wish_note=?, read_pos=?,
		updated_at=datetime('now') WHERE id=? AND user_id=?`,
		b.Title, b.Authors, b.CoverURL, b.TotalPages, b.Publisher, b.Categories, b.Language,
		b.PublishedYear, b.Description, b.Status, b.CurrentPage, b.StartedAt, b.FinishedAt,
		b.Rating, b.Review, b.WishNote, b.ReadPos, id, uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan perubahan.")
		return
	}
	b, _ = a.getBook(uid, id)
	writeJSON(w, http.StatusOK, b)
}

// DELETE /api/books/{id} — catatan bacaan, kutipan, dan file unggahannya ikut terhapus.
func (a *App) handleDeleteBook(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	a.removeUploadFiles(uid, id)
	if !affected(a.db.Exec(`DELETE FROM books WHERE id = ? AND user_id = ?`, id, uid)) {
		writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// goalYear: di bulan Desember, target yang ditanyakan adalah target tahun depan.
func goalYear() int {
	now := time.Now()
	if now.Month() == time.December {
		return now.Year() + 1
	}
	return now.Year()
}

// PUT /api/goals {"year":2027,"target":24}
func (a *App) handleSetGoal(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	var in struct {
		Year   int `json:"year"`
		Target int `json:"target"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if in.Year == 0 {
		in.Year = goalYear()
	}
	if in.Target < 1 || in.Target > 365 {
		writeError(w, http.StatusBadRequest, "Target antara 1 sampai 365 buku.")
		return
	}
	_, err := a.db.Exec(`INSERT INTO goals (user_id, year, target) VALUES (?, ?, ?)
		ON CONFLICT(user_id, year) DO UPDATE SET target = excluded.target`, uid, in.Year, in.Target)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan target.")
		return
	}
	a.writeMe(w, uid)
}

func (a *App) goalFor(uid int64, year int) int {
	var t int
	if err := a.db.QueryRow(`SELECT target FROM goals WHERE user_id = ? AND year = ?`, uid, year).Scan(&t); errors.Is(err, sql.ErrNoRows) {
		return 0
	}
	return t
}

// POST /api/books/{id}/pos {"readPos": "t:0.01234"} — posisi baca terakhir. Dipakai layar baca
// lewat navigator.sendBeacon saat tab ditutup (sendBeacon hanya bisa POST).
func (a *App) handleSavePos(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	var in struct {
		ReadPos string `json:"readPos"`
	}
	if !readJSON(w, r, &in) || len(in.ReadPos) > 500 {
		return
	}
	_, _ = a.db.Exec(`UPDATE books SET read_pos = ? WHERE id = ? AND user_id = ?`, in.ReadPos, id, uid)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}
