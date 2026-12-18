package main

// reading.go — CRUD catatan bacaan (sesi) dan kutipan.

import (
	"net/http"
	"strings"
)

type sessionInput struct {
	Date      string `json:"date"`
	StartPage *int   `json:"startPage"`
	EndPage   int    `json:"endPage"`
	Minutes   int    `json:"minutes"`
}

// POST /api/books/{id}/sessions {"endPage": 232, "minutes": 30}
// Halaman awal otomatis = halaman terakhir yang tercatat.
func (a *App) handleAddSession(w http.ResponseWriter, r *http.Request) {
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
	var in sessionInput
	if !readJSON(w, r, &in) {
		return
	}
	if in.Date == "" {
		in.Date = today()
	}
	start := b.CurrentPage
	if in.StartPage != nil {
		start = *in.StartPage
	}
	if !validDate(in.Date) || in.EndPage <= start || in.Minutes < 0 {
		writeError(w, http.StatusBadRequest, "Halaman akhir harus lebih besar dari halaman terakhir.")
		return
	}
	if b.TotalPages > 0 && in.EndPage > b.TotalPages {
		in.EndPage = b.TotalPages
	}
	tx, err := a.db.Begin()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan.")
		return
	}
	defer tx.Rollback()
	_, err = tx.Exec(`INSERT INTO reading_sessions (user_id, book_id, date, start_page, end_page, minutes)
		VALUES (?,?,?,?,?,?)`, uid, id, in.Date, start, in.EndPage, in.Minutes)
	if err == nil {
		// Mencatat bacaan untuk buku wishlist otomatis memindahkannya ke "sedang dibaca".
		_, err = tx.Exec(`UPDATE books SET current_page = MAX(current_page, ?),
			status = CASE WHEN status = 'wishlist' THEN 'reading' ELSE status END,
			started_at = CASE WHEN started_at IS NULL OR started_at > ? THEN ? ELSE started_at END,
			updated_at = datetime('now')
			WHERE id = ? AND user_id = ?`, in.EndPage, in.Date, in.Date, id, uid)
	}
	if err != nil || tx.Commit() != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan.")
		return
	}
	streak, _ := a.streaks(uid)
	b, _ = a.getBook(uid, id)
	writeJSON(w, http.StatusCreated, map[string]any{"book": b, "pages": in.EndPage - start, "streak": streak})
}

// PATCH /api/sessions/{id}
func (a *App) handleUpdateSession(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	var cur Session
	err := a.db.QueryRow(`SELECT id, book_id, date, start_page, end_page, minutes FROM reading_sessions
		WHERE id = ? AND user_id = ?`, id, uid).Scan(&cur.ID, &cur.BookID, &cur.Date, &cur.StartPage, &cur.EndPage, &cur.Minutes)
	if err != nil {
		writeError(w, http.StatusNotFound, "Catatan tidak ditemukan.")
		return
	}
	var in sessionInput
	if !readJSON(w, r, &in) {
		return
	}
	if in.Date != "" {
		cur.Date = in.Date
	}
	if in.StartPage != nil {
		cur.StartPage = *in.StartPage
	}
	if in.EndPage > 0 {
		cur.EndPage = in.EndPage
	}
	cur.Minutes = max(in.Minutes, 0)
	if !validDate(cur.Date) || cur.EndPage <= cur.StartPage || cur.StartPage < 0 {
		writeError(w, http.StatusBadRequest, "Halaman akhir harus lebih besar dari halaman awal.")
		return
	}
	_, err = a.db.Exec(`UPDATE reading_sessions SET date=?, start_page=?, end_page=?, minutes=? WHERE id=? AND user_id=?`,
		cur.Date, cur.StartPage, cur.EndPage, cur.Minutes, id, uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan.")
		return
	}
	a.syncCurrentPage(uid, cur.BookID)
	writeJSON(w, http.StatusOK, cur)
}

// DELETE /api/sessions/{id}
func (a *App) handleDeleteSession(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	var bookID int64
	if err := a.db.QueryRow(`SELECT book_id FROM reading_sessions WHERE id = ? AND user_id = ?`, id, uid).Scan(&bookID); err != nil {
		writeError(w, http.StatusNotFound, "Catatan tidak ditemukan.")
		return
	}
	_, _ = a.db.Exec(`DELETE FROM reading_sessions WHERE id = ? AND user_id = ?`, id, uid)
	a.syncCurrentPage(uid, bookID)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// syncCurrentPage: setelah catatan diubah/dihapus, halaman sekarang = halaman tertinggi yang tercatat.
func (a *App) syncCurrentPage(uid, bookID int64) {
	_, _ = a.db.Exec(`UPDATE books SET current_page = COALESCE((SELECT MAX(end_page) FROM reading_sessions
		WHERE book_id = books.id), 0), updated_at = datetime('now')
		WHERE id = ? AND user_id = ? AND status = 'reading'`, bookID, uid)
}

// ---------- Kutipan ----------

type quoteInput struct {
	Page int    `json:"page"`
	Text string `json:"text"`
}

// GET /api/quotes — semua kutipan (untuk layar kartu kutipan).
func (a *App) handleListQuotes(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	rows, err := a.db.Query(`SELECT q.id, q.book_id, q.page, q.text, q.created_at, b.title, b.authors, b.cover_url
		FROM quotes q JOIN books b ON b.id = q.book_id WHERE q.user_id = ? ORDER BY q.id DESC`, uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal memuat kutipan.")
		return
	}
	defer rows.Close()
	list := []Quote{}
	for rows.Next() {
		var q Quote
		if rows.Scan(&q.ID, &q.BookID, &q.Page, &q.Text, &q.CreatedAt, &q.BookTitle, &q.Authors, &q.CoverURL) == nil {
			list = append(list, q)
		}
	}
	writeJSON(w, http.StatusOK, list)
}

func (a *App) handleAddQuote(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	if _, err := a.getBook(uid, id); err != nil {
		writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
		return
	}
	var in quoteInput
	if !readJSON(w, r, &in) {
		return
	}
	in.Text = strings.TrimSpace(in.Text)
	if in.Text == "" {
		writeError(w, http.StatusBadRequest, "Kutipan tidak boleh kosong.")
		return
	}
	res, err := a.db.Exec(`INSERT INTO quotes (user_id, book_id, page, text) VALUES (?,?,?,?)`, uid, id, max(in.Page, 0), in.Text)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan kutipan.")
		return
	}
	qid, _ := res.LastInsertId()
	writeJSON(w, http.StatusCreated, Quote{ID: qid, BookID: id, Page: max(in.Page, 0), Text: in.Text})
}

func (a *App) handleUpdateQuote(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	var in quoteInput
	if !readJSON(w, r, &in) {
		return
	}
	in.Text = strings.TrimSpace(in.Text)
	if in.Text == "" {
		writeError(w, http.StatusBadRequest, "Kutipan tidak boleh kosong.")
		return
	}
	if !affected(a.db.Exec(`UPDATE quotes SET text = ?, page = ? WHERE id = ? AND user_id = ?`, in.Text, max(in.Page, 0), id, uid)) {
		writeError(w, http.StatusNotFound, "Kutipan tidak ditemukan.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *App) handleDeleteQuote(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	if !affected(a.db.Exec(`DELETE FROM quotes WHERE id = ? AND user_id = ?`, id, uid)) {
		writeError(w, http.StatusNotFound, "Kutipan tidak ditemukan.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// POST /api/books/{id}/progress {"page": 4, "minutes": 2}
// Dipanggil otomatis oleh layar baca Talio, jadi tidak perlu "catat bacaan" manual.
// Semua bacaan satu buku di hari yang sama digabung ke satu catatan; kalau kurang tepat,
// catatannya bisa diubah atau dihapus seperti catatan biasa.
func (a *App) handleProgress(w http.ResponseWriter, r *http.Request) {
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
	var in struct {
		Page    int `json:"page"`
		Minutes int `json:"minutes"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	in.Minutes = min(max(in.Minutes, 0), 600)
	if b.TotalPages > 0 && in.Page > b.TotalPages {
		in.Page = b.TotalPages
	}
	// Buku yang sudah selesai tidak diubah (misalnya sedang membaca ulang bagian favorit).
	if b.Status == "done" {
		writeJSON(w, http.StatusOK, map[string]any{"book": b, "logged": false})
		return
	}

	date := today()
	var sid int64
	err = a.db.QueryRow(`SELECT id FROM reading_sessions WHERE book_id = ? AND user_id = ? AND date = ?
		ORDER BY id DESC LIMIT 1`, id, uid, date).Scan(&sid)
	hasToday := err == nil
	moved := in.Page > b.CurrentPage

	switch {
	case hasToday && moved:
		_, err = a.db.Exec(`UPDATE reading_sessions SET end_page = ?, minutes = minutes + ? WHERE id = ?`, in.Page, in.Minutes, sid)
	case hasToday:
		_, err = a.db.Exec(`UPDATE reading_sessions SET minutes = minutes + ? WHERE id = ?`, in.Minutes, sid)
	case moved:
		_, err = a.db.Exec(`INSERT INTO reading_sessions (user_id, book_id, date, start_page, end_page, minutes)
			VALUES (?,?,?,?,?,?)`, uid, id, date, b.CurrentPage, in.Page, in.Minutes)
	default:
		// Belum maju satu halaman pun dan belum ada catatan hari ini: tidak ada yang dicatat.
		writeJSON(w, http.StatusOK, map[string]any{"book": b, "logged": false})
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan.")
		return
	}
	if moved {
		_, _ = a.db.Exec(`UPDATE books SET current_page = ?,
			status = CASE WHEN status = 'wishlist' THEN 'reading' ELSE status END,
			started_at = CASE WHEN started_at IS NULL OR started_at > ? THEN ? ELSE started_at END,
			updated_at = datetime('now')
			WHERE id = ? AND user_id = ?`, in.Page, date, date, id, uid)
	}
	b, _ = a.getBook(uid, id)
	writeJSON(w, http.StatusOK, map[string]any{"book": b, "logged": true})
}
