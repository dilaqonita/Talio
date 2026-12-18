package main

// shelves.go — CRUD rak dan isi rak (buku & hiasan).
//
// Ada dua jenis rak:
//   - rak otomatis (sedang dibaca, wishlist, sudah dibaca): bukunya diambil dari status buku,
//     yang disimpan di shelf_items hanya hiasannya.
//   - rak buatan sendiri: buku dan hiasan sama-sama disimpan di shelf_items.

import (
	"net/http"
	"sort"
	"strings"
	"unicode/utf8"
)

type ShelfBook struct {
	ID         int64  `json:"id"`
	Title      string `json:"title"`
	Authors    string `json:"authors"`
	CoverURL   string `json:"coverUrl"`
	TotalPages int    `json:"totalPages"`
	Status     string `json:"status"`
}

type ShelfItem struct {
	ID   int64      `json:"id"`   // 0 = buku di rak otomatis (tidak punya baris shelf_items)
	Kind string     `json:"kind"` // book | mush | vase | candle
	Book *ShelfBook `json:"book,omitempty"`
	pos  int
}

type Shelf struct {
	ID    int64       `json:"id"`
	Name  string      `json:"name"`
	Kind  string      `json:"kind"`
	Items []ShelfItem `json:"items"`
	Books int         `json:"books"`
}

var decorKinds = map[string]bool{"mush": true, "vase": true, "candle": true}

var systemShelves = []struct{ kind, name string }{
	{"reading", "sedang dibaca"},
	{"wishlist", "wishlist"},
	{"done", "sudah dibaca"},
}

// ensureShelves membuat tiga rak otomatis untuk user baru.
func (a *App) ensureShelves(uid int64) {
	var n int
	_ = a.db.QueryRow(`SELECT COUNT(*) FROM shelves WHERE user_id = ?`, uid).Scan(&n)
	if n > 0 {
		return
	}
	for i, s := range systemShelves {
		_, _ = a.db.Exec(`INSERT INTO shelves (user_id, name, kind, position) VALUES (?,?,?,?)`, uid, s.name, s.kind, i)
	}
}

// loadShelf menyusun isi satu rak dalam urutan tampilnya.
func (a *App) loadShelf(uid int64, s Shelf) (Shelf, error) {
	items := []ShelfItem{}
	stored := []ShelfItem{}
	rows, err := a.db.Query(`SELECT si.id, si.kind, si.position, COALESCE(b.id,0), COALESCE(b.title,''),
		COALESCE(b.authors,''), COALESCE(b.cover_url,''), COALESCE(b.total_pages,0), COALESCE(b.status,'')
		FROM shelf_items si LEFT JOIN books b ON b.id = si.book_id
		WHERE si.shelf_id = ? ORDER BY si.position, si.id`, s.ID)
	if err != nil {
		return s, err
	}
	for rows.Next() {
		var it ShelfItem
		var b ShelfBook
		if rows.Scan(&it.ID, &it.Kind, &it.pos, &b.ID, &b.Title, &b.Authors, &b.CoverURL, &b.TotalPages, &b.Status) == nil {
			if it.Kind == "book" {
				it.Book = &b
			}
			stored = append(stored, it)
		}
	}
	rows.Close()

	if s.Kind == "custom" {
		items = stored
	} else {
		books, err := a.queryBooks(`SELECT `+bookCols+` FROM books WHERE user_id = ? AND status = ? ORDER BY updated_at DESC`, uid, s.Kind)
		if err != nil {
			return s, err
		}
		for _, b := range books {
			items = append(items, ShelfItem{Kind: "book", Book: &ShelfBook{b.ID, b.Title, b.Authors, b.CoverURL, b.TotalPages, b.Status}})
		}
		// Sisipkan hiasan di posisinya masing-masing.
		sort.SliceStable(stored, func(i, j int) bool { return stored[i].pos < stored[j].pos })
		for _, d := range stored {
			at := min(max(d.pos, 0), len(items))
			items = append(items[:at], append([]ShelfItem{d}, items[at:]...)...)
		}
	}
	s.Items = items
	for _, it := range items {
		if it.Kind == "book" {
			s.Books++
		}
	}
	return s, nil
}

func (a *App) getShelf(uid, id int64) (Shelf, error) {
	var s Shelf
	err := a.db.QueryRow(`SELECT id, name, kind FROM shelves WHERE id = ? AND user_id = ?`, id, uid).Scan(&s.ID, &s.Name, &s.Kind)
	if err != nil {
		return s, err
	}
	return a.loadShelf(uid, s)
}

// GET /api/shelves
func (a *App) handleListShelves(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	a.ensureShelves(uid)
	rows, err := a.db.Query(`SELECT id, name, kind FROM shelves WHERE user_id = ? ORDER BY position, id`, uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal memuat rak.")
		return
	}
	list := []Shelf{}
	for rows.Next() {
		var s Shelf
		if rows.Scan(&s.ID, &s.Name, &s.Kind) == nil {
			list = append(list, s)
		}
	}
	rows.Close()
	var total int
	_ = a.db.QueryRow(`SELECT COUNT(*) FROM books WHERE user_id = ?`, uid).Scan(&total)
	for i := range list {
		list[i], _ = a.loadShelf(uid, list[i])
	}
	writeJSON(w, http.StatusOK, map[string]any{"shelves": list, "totalBooks": total})
}

func cleanShelfName(s string) (string, bool) {
	s = strings.ToLower(strings.TrimSpace(s))
	return s, s != "" && utf8.RuneCountInString(s) <= 30
}

// POST /api/shelves {"name":"buku kuliah"}
func (a *App) handleCreateShelf(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	var in struct{ Name string }
	if !readJSON(w, r, &in) {
		return
	}
	name, ok := cleanShelfName(in.Name)
	if !ok {
		writeError(w, http.StatusBadRequest, "Nama rak 1 sampai 30 huruf.")
		return
	}
	res, err := a.db.Exec(`INSERT INTO shelves (user_id, name, kind, position)
		VALUES (?, ?, 'custom', (SELECT COALESCE(MAX(position),0)+1 FROM shelves WHERE user_id = ?))`, uid, name, uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal membuat rak.")
		return
	}
	id, _ := res.LastInsertId()
	s, _ := a.getShelf(uid, id)
	writeJSON(w, http.StatusCreated, s)
}

// PATCH /api/shelves/{id} {"name":"..."} — hanya rak buatan sendiri.
func (a *App) handleRenameShelf(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	var in struct{ Name string }
	if !readJSON(w, r, &in) {
		return
	}
	name, ok := cleanShelfName(in.Name)
	if !ok {
		writeError(w, http.StatusBadRequest, "Nama rak 1 sampai 30 huruf.")
		return
	}
	if !affected(a.db.Exec(`UPDATE shelves SET name = ? WHERE id = ? AND user_id = ? AND kind = 'custom'`, name, id, uid)) {
		writeError(w, http.StatusNotFound, "Rak ini tidak bisa diubah.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// DELETE /api/shelves/{id} — bukunya tetap ada, hanya raknya yang hilang.
func (a *App) handleDeleteShelf(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	if !affected(a.db.Exec(`DELETE FROM shelves WHERE id = ? AND user_id = ? AND kind = 'custom'`, id, uid)) {
		writeError(w, http.StatusNotFound, "Rak ini tidak bisa dihapus.")
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// POST /api/shelves/{id}/items {"kind":"vase"} atau {"kind":"book","bookId":3}
func (a *App) handleAddShelfItem(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	s, err := a.getShelf(uid, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "Rak tidak ditemukan.")
		return
	}
	var in struct {
		Kind   string `json:"kind"`
		BookID int64  `json:"bookId"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	switch {
	case decorKinds[in.Kind]:
		if len(s.Items)-s.Books >= 3 {
			writeError(w, http.StatusBadRequest, "Maksimal 3 hiasan per rak.")
			return
		}
		res, err := a.db.Exec(`INSERT INTO shelf_items (shelf_id, kind, position) VALUES (?, ?, -1)`, id, in.Kind)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Gagal menambah hiasan.")
			return
		}
		newID, _ := res.LastInsertId()
		// Hiasan baru ditaruh paling depan.
		s.Items = append([]ShelfItem{{ID: newID, Kind: in.Kind}}, s.Items...)
		a.savePositions(s.Items)
	case in.Kind == "book" && s.Kind == "custom":
		if _, err := a.getBook(uid, in.BookID); err != nil {
			writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
			return
		}
		for _, it := range s.Items {
			if it.Book != nil && it.Book.ID == in.BookID {
				writeError(w, http.StatusConflict, "Buku ini sudah ada di rak itu.")
				return
			}
		}
		_, err := a.db.Exec(`INSERT INTO shelf_items (shelf_id, kind, book_id, position) VALUES (?, 'book', ?, ?)`, id, in.BookID, len(s.Items))
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Gagal menambah buku.")
			return
		}
	default:
		writeError(w, http.StatusBadRequest, "Isi rak tidak dikenal.")
		return
	}
	s, _ = a.getShelf(uid, id)
	writeJSON(w, http.StatusCreated, s)
}

// savePositions menyimpan urutan tampil sebagai kolom position.
func (a *App) savePositions(items []ShelfItem) {
	for i, it := range items {
		if it.ID > 0 {
			_, _ = a.db.Exec(`UPDATE shelf_items SET position = ? WHERE id = ?`, i, it.ID)
		}
	}
}

func (a *App) itemShelf(uid, itemID int64) (Shelf, ShelfItem, int, bool) {
	var shelfID int64
	err := a.db.QueryRow(`SELECT si.shelf_id FROM shelf_items si JOIN shelves s ON s.id = si.shelf_id
		WHERE si.id = ? AND s.user_id = ?`, itemID, uid).Scan(&shelfID)
	if err != nil {
		return Shelf{}, ShelfItem{}, -1, false
	}
	s, err := a.getShelf(uid, shelfID)
	if err != nil {
		return Shelf{}, ShelfItem{}, -1, false
	}
	for i, it := range s.Items {
		if it.ID == itemID {
			return s, it, i, true
		}
	}
	return s, ShelfItem{}, -1, false
}

// PATCH /api/shelf-items/{id} {"kind":"candle"} untuk ganti hiasan, {"index":2} untuk menggeser.
func (a *App) handleUpdateShelfItem(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	s, it, idx, found := a.itemShelf(uid, id)
	if !found {
		writeError(w, http.StatusNotFound, "Isi rak tidak ditemukan.")
		return
	}
	var in struct {
		Kind  string `json:"kind"`
		Index *int   `json:"index"`
	}
	if !readJSON(w, r, &in) {
		return
	}
	if in.Kind != "" {
		if !decorKinds[in.Kind] || !decorKinds[it.Kind] {
			writeError(w, http.StatusBadRequest, "Hanya hiasan yang bisa diganti jenisnya.")
			return
		}
		_, _ = a.db.Exec(`UPDATE shelf_items SET kind = ? WHERE id = ?`, in.Kind, id)
	}
	if in.Index != nil {
		to := min(max(*in.Index, 0), len(s.Items)-1)
		items := append([]ShelfItem{}, s.Items[:idx]...)
		items = append(items, s.Items[idx+1:]...)
		items = append(items[:to], append([]ShelfItem{it}, items[to:]...)...)
		a.savePositions(items)
	}
	s, _ = a.getShelf(uid, s.ID)
	writeJSON(w, http.StatusOK, s)
}

// DELETE /api/shelf-items/{id} — hapus hiasan, atau keluarkan buku dari rak buatan sendiri.
func (a *App) handleDeleteShelfItem(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "ID tidak valid.")
		return
	}
	s, _, _, found := a.itemShelf(uid, id)
	if !found {
		writeError(w, http.StatusNotFound, "Isi rak tidak ditemukan.")
		return
	}
	_, _ = a.db.Exec(`DELETE FROM shelf_items WHERE id = ?`, id)
	s, _ = a.getShelf(uid, s.ID)
	a.savePositions(s.Items)
	writeJSON(w, http.StatusOK, s)
}
