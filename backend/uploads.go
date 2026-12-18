package main

// uploads.go — unggah EPUB/PDF milik sendiri, lalu isi data bukunya otomatis.
//
// Urutan pengisian otomatis:
//   1. Baca metadata di dalam file (EPUB: content.opf, PDF: Info dictionary).
//   2. Cari nomor ISBN di halaman-halaman awal.
//   3. Ambil data lengkap & sampul dari Open Library (pakai ISBN, atau judul).
//   4. Kalau masih ada yang kosong, Claude membaca halaman awal dan melengkapinya.

import (
	"archive/zip"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/xml"
	"fmt"
	"html"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/ledongthuc/pdf"
)

const maxUpload = 100 << 20 // 100 MB

type Upload struct {
	ID        int64  `json:"id"`
	BookID    int64  `json:"bookId"`
	Filename  string `json:"filename"`
	Format    string `json:"format"`
	Size      int64  `json:"size"`
	CreatedAt string `json:"createdAt"`
	Title     string `json:"title"`
	Authors   string `json:"authors"`
	CoverURL  string `json:"coverUrl"`
	Pages     int    `json:"pages"`
	Current   int    `json:"current"`
	ReadPos   string `json:"readPos"`
}

// extracted = hasil membaca isi file.
type extracted struct {
	meta     Book
	text     string // teks halaman-halaman awal
	pages    int
	cover    []byte // sampul dari dalam EPUB
	coverExt string
}

// POST /api/uploads (multipart, field "file")
// receiveFile menyimpan file EPUB/PDF dari form ke disk dan memastikan isinya benar.
// Kalau gagal, pesan error sudah dikirim dan ok = false.
func (a *App) receiveFile(w http.ResponseWriter, r *http.Request, uid int64) (diskPath, format, filename string, size int64, ok bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxUpload+1<<20)
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "File tidak terbaca, atau lebih dari 100 MB.")
		return
	}
	defer file.Close()
	filename = header.Filename

	ext := strings.ToLower(filepath.Ext(filename))
	format = strings.TrimPrefix(ext, ".")
	if format != "pdf" && format != "epub" {
		writeError(w, http.StatusBadRequest, "Hanya file EPUB atau PDF.")
		return
	}
	dir := filepath.Join(a.dataDir, "uploads", strconv.FormatInt(uid, 10))
	_ = os.MkdirAll(dir, 0o755)
	buf := make([]byte, 12)
	_, _ = rand.Read(buf)
	diskPath = filepath.Join(dir, hex.EncodeToString(buf)+ext)
	out, err := os.Create(diskPath)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan file.")
		return
	}
	size, err = io.Copy(out, file)
	out.Close()
	if err != nil {
		os.Remove(diskPath)
		writeError(w, http.StatusBadRequest, "File terlalu besar atau rusak.")
		return
	}

	// Cek isi file benar-benar PDF/EPUB, bukan cuma namanya.
	head := make([]byte, 5)
	if f, err := os.Open(diskPath); err == nil {
		_, _ = io.ReadFull(f, head)
		f.Close()
	}
	if (format == "pdf" && string(head[:4]) != "%PDF") || (format == "epub" && string(head[:2]) != "PK") {
		os.Remove(diskPath)
		writeError(w, http.StatusBadRequest, "Isi file bukan "+strings.ToUpper(format)+" yang valid.")
		return
	}
	return diskPath, format, filename, size, true
}

func (a *App) handleUpload(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	diskPath, format, filename, size, ok := a.receiveFile(w, r, uid)
	if !ok {
		return
	}
	ext := "." + format
	var err error

	// 1. Metadata & teks awal dari file
	var ex extracted
	if format == "epub" {
		ex, err = readEPUB(diskPath)
	} else {
		ex, err = readPDF(diskPath)
	}
	steps := map[string]any{"file": err == nil}
	if err != nil {
		log.Println("gagal membaca isi file:", err)
	}
	meta := ex.meta
	meta.TotalPages = ex.pages

	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()

	// 2 & 3. ISBN → Open Library
	isbn := meta.ISBN
	if isbn == "" {
		isbn = findISBN(ex.text)
	}
	steps["isbn"] = isbn
	var ol *SearchResult
	if isbn != "" {
		ol = a.openLibraryOne(ctx, "isbn="+isbn)
	}
	if ol == nil && meta.Title != "" {
		q := "title=" + url.QueryEscape(meta.Title)
		if meta.Authors != "" {
			q += "&author=" + url.QueryEscape(strings.Split(meta.Authors, ",")[0])
		}
		if m := a.openLibraryOne(ctx, q); m != nil && sameTitle(m.Title, meta.Title) {
			ol = m
		}
	}
	// Penerbit & sampul yang tepat ada di data edisi (per ISBN), bukan di data karya.
	if isbn != "" {
		var ed struct {
			Publishers []string `json:"publishers"`
			Covers     []int    `json:"covers"`
		}
		if a.getJSON(ctx, "https://openlibrary.org/isbn/"+isbn+".json", &ed) == nil && ol != nil {
			if len(ed.Publishers) > 0 {
				ol.Publisher = ed.Publishers[0]
			}
			if len(ed.Covers) > 0 && ed.Covers[0] > 0 {
				ol.CoverURL = olCover(ed.Covers[0], "L")
			}
		}
	}
	steps["openLibrary"] = ol != nil
	if ol != nil {
		meta.ISBN = firstNonEmpty(isbn, ol.ISBN)
		meta.Title = firstNonEmpty(meta.Title, ol.Title)
		meta.Authors = firstNonEmpty(meta.Authors, ol.Authors)
		meta.Publisher = firstNonEmpty(meta.Publisher, ol.Publisher)
		if meta.PublishedYear == 0 {
			meta.PublishedYear = ol.PublishedYear
		}
		meta.Language = firstNonEmpty(meta.Language, ol.Language)
		meta.Categories = firstNonEmpty(meta.Categories, strings.Split(ol.Categories, ", ")[0])
		if meta.CoverURL == "" && len(ex.cover) == 0 {
			meta.CoverURL = ol.CoverURL
		}
	}

	// 4. AI untuk yang masih kosong
	steps["ai"] = false
	missing := meta.Title == "" || meta.Authors == "" || meta.Publisher == "" || meta.PublishedYear == 0 ||
		meta.Language == "" || meta.Categories == ""
	if a.ai != nil && missing && strings.TrimSpace(ex.text) != "" {
		if ai, err := a.ai.extract(ctx, filename, ex.text, meta); err != nil {
			log.Println("AI gagal melengkapi data:", err)
		} else {
			steps["ai"] = true
			meta.Title = firstNonEmpty(meta.Title, ai.Title)
			meta.Authors = firstNonEmpty(meta.Authors, ai.Authors)
			meta.Publisher = firstNonEmpty(meta.Publisher, ai.Publisher)
			if meta.PublishedYear == 0 {
				meta.PublishedYear = ai.Year
			}
			meta.Language = firstNonEmpty(ai.Language, meta.Language)
			// Subjek dari Open Library biasanya panjang dan berbahasa Inggris; genre dari AI lebih rapi.
			meta.Categories = firstNonEmpty(ai.Genre, meta.Categories)
			meta.Description = firstNonEmpty(meta.Description, ai.Description)
		}
	}
	meta.Language = languageName(meta.Language)
	if meta.Title == "" {
		meta.Title = strings.TrimSuffix(filename, ext)
	}

	meta.Source = "upload"
	meta.Status = "wishlist"
	bookID, err := a.insertBook(uid, meta)
	if err != nil {
		os.Remove(diskPath)
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan buku.")
		return
	}
	res, err := a.db.Exec(`INSERT INTO uploads (user_id, book_id, filename, format, size, path) VALUES (?,?,?,?,?,?)`,
		uid, bookID, filename, format, size, diskPath)
	if err != nil {
		_, _ = a.db.Exec(`DELETE FROM books WHERE id = ?`, bookID)
		os.Remove(diskPath)
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan file.")
		return
	}
	upID, _ := res.LastInsertId()
	_, _ = a.db.Exec(`UPDATE books SET source_id = ? WHERE id = ?`, strconv.FormatInt(upID, 10), bookID)
	if len(ex.cover) > 0 {
		a.saveCover(uid, upID, bookID, ex.cover)
	}

	b, _ := a.getBook(uid, bookID)
	writeJSON(w, http.StatusCreated, map[string]any{
		"uploadId":   upID,
		"format":     format,
		"book":       b,
		"steps":      steps,
		"needsCover": b.CoverURL == "", // frontend akan menggambar halaman 1 PDF sebagai sampul
	})
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if strings.TrimSpace(v) != "" {
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func languageName(code string) string {
	switch strings.ToLower(strings.TrimSpace(code)) {
	case "id", "ind", "in", "indonesian", "bahasa indonesia", "indonesia":
		return "Indonesia"
	case "en", "eng", "english", "inggris", "bahasa inggris":
		return "Inggris"
	}
	return strings.TrimSpace(code)
}

func normTitle(s string) string {
	s = strings.ToLower(s)
	return regexp.MustCompile(`[^a-z0-9]+`).ReplaceAllString(s, "")
}

func sameTitle(a, b string) bool {
	x, y := normTitle(a), normTitle(b)
	return x != "" && y != "" && (strings.Contains(x, y) || strings.Contains(y, x))
}

func (a *App) openLibraryOne(ctx context.Context, query string) *SearchResult {
	var body struct {
		Docs []olDoc `json:"docs"`
	}
	if err := a.getJSON(ctx, "https://openlibrary.org/search.json?limit=1&fields="+olFields+"&"+query, &body); err != nil || len(body.Docs) == 0 {
		return nil
	}
	r := body.Docs[0].result()
	return &r
}

// ---------- ISBN ----------

var isbnRe = regexp.MustCompile(`(?i)(?:ISBN(?:-1[03])?[:\s]*)?(97[89][\d\-\s]{10,17}\d|\b\d[\d\-\s]{8,11}[\dX]\b)`)

// findISBN mencari ISBN-13 (atau ISBN-10) yang checksum-nya valid.
func findISBN(text string) string {
	for _, m := range isbnRe.FindAllStringSubmatch(text, 50) {
		d := strings.NewReplacer("-", "", " ", "", "\n", "", "\t", "").Replace(strings.ToUpper(m[1]))
		if len(d) == 13 && validISBN13(d) {
			return d
		}
		if len(d) == 10 && strings.Contains(strings.ToUpper(m[0]), "ISBN") && validISBN10(d) {
			return d
		}
	}
	return ""
}

func validISBN13(d string) bool {
	sum := 0
	for i, c := range d {
		if c < '0' || c > '9' {
			return false
		}
		n := int(c - '0')
		if i%2 == 1 {
			n *= 3
		}
		sum += n
	}
	return sum%10 == 0
}

func validISBN10(d string) bool {
	sum := 0
	for i, c := range d {
		n := int(c - '0')
		if c == 'X' && i == 9 {
			n = 10
		} else if c < '0' || c > '9' {
			return false
		}
		sum += n * (10 - i)
	}
	return sum%11 == 0
}

// ---------- PDF ----------

func readPDF(p string) (ex extracted, err error) {
	// Library PDF bisa panik pada file yang aneh; jangan sampai server ikut mati.
	defer func() {
		if rec := recover(); rec != nil {
			err = fmt.Errorf("pdf tidak terbaca: %v", rec)
		}
	}()
	f, r, err := pdf.Open(p)
	if err != nil {
		return ex, err
	}
	defer f.Close()
	ex.pages = r.NumPage()
	info := r.Trailer().Key("Info")
	ex.meta.Title = cleanMeta(info.Key("Title").Text())
	ex.meta.Authors = cleanMeta(info.Key("Author").Text())

	var sb strings.Builder
	for i := 1; i <= min(ex.pages, 12) && sb.Len() < 14000; i++ {
		page := r.Page(i)
		if page.V.IsNull() {
			continue
		}
		t, err := page.GetPlainText(nil)
		if err == nil {
			sb.WriteString(t)
			sb.WriteString("\n")
		}
	}
	ex.text = limitText(sb.String(), 14000)
	return ex, nil
}

// cleanMeta membuang judul bawaan software seperti "Microsoft Word - draft.docx".
func cleanMeta(s string) string {
	s = strings.TrimSpace(s)
	l := strings.ToLower(s)
	if strings.Contains(l, "microsoft word") || strings.HasSuffix(l, ".doc") || strings.HasSuffix(l, ".docx") ||
		strings.HasSuffix(l, ".pdf") || l == "untitled" || l == "unknown" {
		return ""
	}
	return s
}

func limitText(s string, n int) string {
	s = strings.Join(strings.Fields(s), " ")
	if len(s) > n {
		s = s[:n]
	}
	return strings.ToValidUTF8(s, "")
}

// ---------- EPUB ----------

type opfPackage struct {
	Metadata struct {
		Title       []string `xml:"title"`
		Creator     []string `xml:"creator"`
		Publisher   []string `xml:"publisher"`
		Date        []string `xml:"date"`
		Language    []string `xml:"language"`
		Subject     []string `xml:"subject"`
		Description []string `xml:"description"`
		Identifier  []string `xml:"identifier"`
		Meta        []struct {
			Name    string `xml:"name,attr"`
			Content string `xml:"content,attr"`
		} `xml:"meta"`
	} `xml:"metadata"`
	Manifest []struct {
		ID         string `xml:"id,attr"`
		Href       string `xml:"href,attr"`
		MediaType  string `xml:"media-type,attr"`
		Properties string `xml:"properties,attr"`
	} `xml:"manifest>item"`
	Spine []struct {
		IDRef string `xml:"idref,attr"`
	} `xml:"spine>itemref"`
}

var tagRe = regexp.MustCompile(`(?s)<[^>]*>`)
var yearRe = regexp.MustCompile(`\b(1[5-9]\d\d|20\d\d)\b`)

func readEPUB(p string) (ex extracted, err error) {
	zr, err := zip.OpenReader(p)
	if err != nil {
		return ex, err
	}
	defer zr.Close()
	files := map[string]*zip.File{}
	for _, f := range zr.File {
		files[f.Name] = f
	}
	readFile := func(name string, limit int64) []byte {
		f, ok := files[name]
		if !ok {
			return nil
		}
		rc, err := f.Open()
		if err != nil {
			return nil
		}
		defer rc.Close()
		b, _ := io.ReadAll(io.LimitReader(rc, limit))
		return b
	}

	var container struct {
		Rootfiles []struct {
			Path string `xml:"full-path,attr"`
		} `xml:"rootfiles>rootfile"`
	}
	if err := xml.Unmarshal(readFile("META-INF/container.xml", 1<<20), &container); err != nil || len(container.Rootfiles) == 0 {
		return ex, fmt.Errorf("container.xml tidak ditemukan")
	}
	opfPath := container.Rootfiles[0].Path
	var opf opfPackage
	if err := xml.Unmarshal(readFile(opfPath, 4<<20), &opf); err != nil {
		return ex, err
	}
	base := path.Dir(opfPath)
	join := func(href string) string {
		h, _ := url.PathUnescape(href)
		if base == "." {
			return h
		}
		return path.Join(base, h)
	}

	m := opf.Metadata
	pick := func(l []string) string {
		if len(l) > 0 {
			return strings.TrimSpace(l[0])
		}
		return ""
	}
	ex.meta.Title = pick(m.Title)
	ex.meta.Authors = strings.Join(m.Creator, ", ")
	ex.meta.Publisher = pick(m.Publisher)
	ex.meta.Language = pick(m.Language)
	if len(m.Subject) > 0 {
		ex.meta.Categories = first(m.Subject, 2)
	}
	ex.meta.Description = limitText(html.UnescapeString(tagRe.ReplaceAllString(pick(m.Description), " ")), 600)
	if y := yearRe.FindString(pick(m.Date)); y != "" {
		ex.meta.PublishedYear, _ = strconv.Atoi(y)
	}
	for _, id := range m.Identifier {
		if isbn := findISBN("ISBN " + id); isbn != "" {
			ex.meta.ISBN = isbn
			break
		}
	}

	// Sampul: item ber-properties="cover-image", atau <meta name="cover" content="id">.
	coverID := ""
	for _, mt := range m.Meta {
		if mt.Name == "cover" {
			coverID = mt.Content
		}
	}
	byID := map[string]string{}
	for _, it := range opf.Manifest {
		byID[it.ID] = it.Href
		if strings.Contains(it.Properties, "cover-image") || (it.ID == coverID && strings.HasPrefix(it.MediaType, "image/")) {
			ex.cover = readFile(join(it.Href), 10<<20)
		}
	}

	// Teks: halaman-halaman awal untuk AI, seluruh isi untuk memperkirakan jumlah halaman.
	var sb strings.Builder
	totalChars := 0
	for _, s := range opf.Spine {
		href, ok := byID[s.IDRef]
		if !ok {
			continue
		}
		raw := readFile(join(href), 4<<20)
		t := strings.Join(strings.Fields(html.UnescapeString(tagRe.ReplaceAllString(string(raw), " "))), " ")
		totalChars += len([]rune(t))
		if sb.Len() < 14000 {
			sb.WriteString(t)
			sb.WriteString("\n")
		}
	}
	ex.text = limitText(sb.String(), 14000)
	ex.pages = int(math.Ceil(float64(totalChars) / 1800)) // ±1800 huruf per halaman buku cetak
	return ex, nil
}

// ---------- Sampul, daftar, file, hapus ----------

func (a *App) coverPath(uid, uploadID int64) string {
	return filepath.Join(a.dataDir, "covers", fmt.Sprintf("u%d-%d.img", uid, uploadID))
}

func (a *App) saveCover(uid, uploadID, bookID int64, img []byte) {
	if err := os.WriteFile(a.coverPath(uid, uploadID), img, 0o644); err != nil {
		return
	}
	_, _ = a.db.Exec(`UPDATE uploads SET has_cover = 1 WHERE id = ?`, uploadID)
	_, _ = a.db.Exec(`UPDATE books SET cover_url = ? WHERE id = ? AND user_id = ?`,
		fmt.Sprintf("/api/uploads/%d/cover?v=%d", uploadID, time.Now().Unix()), bookID, uid)
}

// GET /api/uploads
func (a *App) handleListUploads(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	rows, err := a.db.Query(`SELECT u.id, u.book_id, u.filename, u.format, u.size, u.created_at,
		b.title, b.authors, b.cover_url, b.total_pages, b.current_page, b.read_pos
		FROM uploads u JOIN books b ON b.id = u.book_id WHERE u.user_id = ? ORDER BY u.id DESC`, uid)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal memuat file.")
		return
	}
	defer rows.Close()
	list := []Upload{}
	for rows.Next() {
		var u Upload
		if rows.Scan(&u.ID, &u.BookID, &u.Filename, &u.Format, &u.Size, &u.CreatedAt, &u.Title,
			&u.Authors, &u.CoverURL, &u.Pages, &u.Current, &u.ReadPos) == nil {
			list = append(list, u)
		}
	}
	writeJSON(w, http.StatusOK, list)
}

func (a *App) uploadRow(uid, id int64) (diskPath, format string, bookID int64, err error) {
	err = a.db.QueryRow(`SELECT path, format, book_id FROM uploads WHERE id = ? AND user_id = ?`, id, uid).Scan(&diskPath, &format, &bookID)
	return
}

// GET /api/uploads/{id}/file — hanya pemiliknya yang bisa membuka.
func (a *App) handleUploadFile(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, _ := pathID(r)
	p, format, _, err := a.uploadRow(uid, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "File tidak ditemukan.")
		return
	}
	if format == "pdf" {
		w.Header().Set("Content-Type", "application/pdf")
	} else {
		w.Header().Set("Content-Type", "application/epub+zip")
	}
	w.Header().Set("Cache-Control", "private, max-age=3600")
	http.ServeFile(w, r, p)
}

func (a *App) handleUploadCover(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, _ := pathID(r)
	if _, _, _, err := a.uploadRow(uid, id); err != nil {
		http.NotFound(w, r)
		return
	}
	b, err := os.ReadFile(a.coverPath(uid, id))
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", http.DetectContentType(b))
	w.Header().Set("Cache-Control", "private, max-age=604800")
	_, _ = w.Write(b)
}

// POST /api/uploads/{id}/cover — body berupa gambar JPEG/PNG (dibuat browser dari halaman 1 PDF).
func (a *App) handleSetUploadCover(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, _ := pathID(r)
	_, _, bookID, err := a.uploadRow(uid, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "File tidak ditemukan.")
		return
	}
	img, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 5<<20))
	ct := http.DetectContentType(img)
	if err != nil || (ct != "image/jpeg" && ct != "image/png" && ct != "image/webp") {
		writeError(w, http.StatusBadRequest, "Sampul harus gambar JPEG atau PNG, maks 5 MB.")
		return
	}
	a.saveCover(uid, id, bookID, img)
	b, _ := a.getBook(uid, bookID)
	writeJSON(w, http.StatusOK, b)
}

// removeUploadFiles menghapus file fisik milik sebuah buku (dipanggil sebelum buku dihapus).
func (a *App) removeUploadFiles(uid, bookID int64) {
	rows, err := a.db.Query(`SELECT id, path FROM uploads WHERE book_id = ? AND user_id = ?`, bookID, uid)
	if err != nil {
		return
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var p string
		if rows.Scan(&id, &p) == nil {
			os.Remove(p)
			os.Remove(a.coverPath(uid, id))
		}
	}
}

// DELETE /api/uploads/{id} — buku yang dibuat dari unggahan ikut terhapus. Kalau filenya
// dilampirkan ke buku dari Cari, yang dilepas hanya filenya; catatan bacanya tetap.
func (a *App) handleDeleteUpload(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	id, _ := pathID(r)
	_, _, bookID, err := a.uploadRow(uid, id)
	if err != nil {
		writeError(w, http.StatusNotFound, "File tidak ditemukan.")
		return
	}
	var source, cover string
	_ = a.db.QueryRow(`SELECT source, cover_url FROM books WHERE id = ? AND user_id = ?`, bookID, uid).Scan(&source, &cover)
	a.removeUploadFiles(uid, bookID)
	if source == "upload" {
		_, _ = a.db.Exec(`DELETE FROM books WHERE id = ? AND user_id = ?`, bookID, uid)
	} else {
		_, _ = a.db.Exec(`DELETE FROM uploads WHERE book_id = ? AND user_id = ?`, bookID, uid)
		_, _ = a.db.Exec(`UPDATE books SET read_pos = '' WHERE id = ? AND user_id = ?`, bookID, uid)
		if strings.HasPrefix(cover, "/api/uploads/") {
			_, _ = a.db.Exec(`UPDATE books SET cover_url = '' WHERE id = ? AND user_id = ?`, bookID, uid)
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// POST /api/books/{id}/file — lampirkan EPUB/PDF milik sendiri ke buku yang sudah ada di rak
// (misalnya buku dari Cari yang berhak cipta), supaya bisa dibaca di Talio.
// Data bukunya tidak diubah, kecuali jumlah halaman & sampul yang masih kosong.
func (a *App) handleAttachFile(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	bookID, ok := pathID(r)
	if !ok {
		writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
		return
	}
	b, err := a.getBook(uid, bookID)
	if err != nil {
		writeError(w, http.StatusNotFound, "Buku tidak ditemukan.")
		return
	}
	diskPath, format, filename, size, ok := a.receiveFile(w, r, uid)
	if !ok {
		return
	}
	// Satu buku satu file: file lama diganti.
	a.removeUploadFiles(uid, bookID)
	_, _ = a.db.Exec(`DELETE FROM uploads WHERE book_id = ? AND user_id = ?`, bookID, uid)

	res, err := a.db.Exec(`INSERT INTO uploads (user_id, book_id, filename, format, size, path) VALUES (?,?,?,?,?,?)`,
		uid, bookID, filename, format, size, diskPath)
	if err != nil {
		os.Remove(diskPath)
		writeError(w, http.StatusInternalServerError, "Gagal menyimpan file.")
		return
	}
	upID, _ := res.LastInsertId()
	// Posisi baca lama (misalnya dari teks Gutenberg) tidak cocok dengan file baru.
	_, _ = a.db.Exec(`UPDATE books SET read_pos = '' WHERE id = ? AND user_id = ?`, bookID, uid)

	var ex extracted
	if format == "epub" {
		ex, err = readEPUB(diskPath)
	} else {
		ex, err = readPDF(diskPath)
	}
	if err == nil {
		if b.TotalPages == 0 && ex.pages > 0 {
			_, _ = a.db.Exec(`UPDATE books SET total_pages = ? WHERE id = ? AND user_id = ?`, ex.pages, bookID, uid)
		}
		if b.CoverURL == "" && len(ex.cover) > 0 {
			a.saveCover(uid, upID, bookID, ex.cover)
		}
	}
	writeJSON(w, http.StatusCreated, map[string]any{"uploadId": upID, "format": format})
}
