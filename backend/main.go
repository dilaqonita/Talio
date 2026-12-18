package main

// main.go — titik masuk server. Di sini semua rute API didaftarkan.
//
// Jalankan:  go run .
// Lalu buka: http://localhost:8080
//
// Pengaturan lewat environment variable (semuanya opsional):
//   PORT                  port server (default 8080)
//   DATA_DIR              folder database & file unggahan (default ./data)
//   ANTHROPIC_API_KEY     kunci Claude untuk melengkapi data buku hasil unggahan
//   CLAUDE_MODEL          model Claude (default claude-opus-5-5)
//   SECURE_COOKIE=1       nyalakan kalau server sudah pakai HTTPS

import (
	"database/sql"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// App menyimpan semua "alat" yang dipakai handler: database, http client, dll.
type App struct {
	db           *sql.DB
	dataDir      string
	secureCookie bool
	http         *http.Client
	ai           *aiClient // nil kalau ANTHROPIC_API_KEY tidak diisi
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	// Windows kadang mengira .mjs itu teks biasa; browser menolak modul JS dengan tipe itu.
	for ext, typ := range map[string]string{".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"} {
		_ = mime.AddExtensionType(ext, typ)
	}
	dataDir := env("DATA_DIR", "data")
	for _, d := range []string{"uploads", "covers", "gutenberg"} {
		if err := os.MkdirAll(filepath.Join(dataDir, d), 0o755); err != nil {
			log.Fatal(err)
		}
	}
	db, err := openDB(filepath.Join(dataDir, "perpustakaanku.db"))
	if err != nil {
		log.Fatal("gagal membuka database: ", err)
	}
	defer db.Close()

	app := &App{
		db:           db,
		dataDir:      dataDir,
		secureCookie: os.Getenv("SECURE_COOKIE") == "1",
		http:         &http.Client{Timeout: 20 * time.Second},
		ai:           newAIClient(),
	}
	if app.ai == nil {
		log.Println("ANTHROPIC_API_KEY kosong: unggahan tetap terisi dari file & Open Library, tanpa AI.")
	}

	mux := http.NewServeMux()
	auth := app.requireAuth

	// Rak tanpa akun (cookie)
	mux.HandleFunc("POST /api/auth/start", app.handleStart)
	mux.HandleFunc("GET /api/me", auth(app.handleMe))
	mux.HandleFunc("PUT /api/goals", auth(app.handleSetGoal))

	// Buku (CRUD)
	mux.HandleFunc("GET /api/books", auth(app.handleListBooks))
	mux.HandleFunc("POST /api/books", auth(app.handleCreateBook))
	mux.HandleFunc("GET /api/books/{id}", auth(app.handleGetBook))
	mux.HandleFunc("PATCH /api/books/{id}", auth(app.handleUpdateBook))
	mux.HandleFunc("DELETE /api/books/{id}", auth(app.handleDeleteBook))
	mux.HandleFunc("POST /api/books/{id}/file", auth(app.handleAttachFile))

	// Catatan bacaan (CRUD)
	mux.HandleFunc("POST /api/books/{id}/sessions", auth(app.handleAddSession))
	mux.HandleFunc("POST /api/books/{id}/progress", auth(app.handleProgress))
	mux.HandleFunc("POST /api/books/{id}/pos", auth(app.handleSavePos))
	mux.HandleFunc("PATCH /api/sessions/{id}", auth(app.handleUpdateSession))
	mux.HandleFunc("DELETE /api/sessions/{id}", auth(app.handleDeleteSession))

	// Kutipan (CRUD)
	mux.HandleFunc("GET /api/quotes", auth(app.handleListQuotes))
	mux.HandleFunc("POST /api/books/{id}/quotes", auth(app.handleAddQuote))
	mux.HandleFunc("PATCH /api/quotes/{id}", auth(app.handleUpdateQuote))
	mux.HandleFunc("DELETE /api/quotes/{id}", auth(app.handleDeleteQuote))

	// Rak & hiasan (CRUD)
	mux.HandleFunc("GET /api/shelves", auth(app.handleListShelves))
	mux.HandleFunc("POST /api/shelves", auth(app.handleCreateShelf))
	mux.HandleFunc("PATCH /api/shelves/{id}", auth(app.handleRenameShelf))
	mux.HandleFunc("DELETE /api/shelves/{id}", auth(app.handleDeleteShelf))
	mux.HandleFunc("POST /api/shelves/{id}/items", auth(app.handleAddShelfItem))
	mux.HandleFunc("PATCH /api/shelf-items/{id}", auth(app.handleUpdateShelfItem))
	mux.HandleFunc("DELETE /api/shelf-items/{id}", auth(app.handleDeleteShelfItem))

	// Cari buku & baca buku domain publik
	mux.HandleFunc("GET /api/search", auth(app.handleSearch))
	mux.HandleFunc("GET /api/trending", auth(app.handleTrending))
	mux.HandleFunc("GET /api/free", auth(app.handleFree))
	mux.HandleFunc("GET /api/gutenberg/{id}", auth(app.handleGutenbergText))

	// Unggah EPUB/PDF milik sendiri
	mux.HandleFunc("GET /api/uploads", auth(app.handleListUploads))
	mux.HandleFunc("POST /api/uploads", auth(app.handleUpload))
	mux.HandleFunc("GET /api/uploads/{id}/file", auth(app.handleUploadFile))
	mux.HandleFunc("GET /api/uploads/{id}/cover", auth(app.handleUploadCover))
	mux.HandleFunc("POST /api/uploads/{id}/cover", auth(app.handleSetUploadCover))
	mux.HandleFunc("DELETE /api/uploads/{id}", auth(app.handleDeleteUpload))

	// Statistik
	mux.HandleFunc("GET /api/home", auth(app.handleHome))
	mux.HandleFunc("GET /api/stats", auth(app.handleStats))
	mux.HandleFunc("GET /api/calendar", auth(app.handleCalendar))
	mux.HandleFunc("GET /api/wrapped", auth(app.handleWrapped))

	// Frontend hasil `npm run build` disajikan dari ../frontend/dist
	mux.Handle("/", spaHandler(env("STATIC_DIR", filepath.Join("..", "frontend", "dist"))))

	addr := ":" + env("PORT", "8080")
	log.Println("Talio berjalan di http://localhost" + addr)
	log.Fatal(http.ListenAndServe(addr, logRequests(mux)))
}

// spaHandler menyajikan file statis; rute lain (misal /rak) dikembalikan ke index.html
// supaya React Router yang menangani.
func spaHandler(dir string) http.Handler {
	fs := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			writeError(w, http.StatusNotFound, "Rute tidak ditemukan.")
			return
		}
		p := filepath.Join(dir, filepath.Clean("/"+r.URL.Path))
		if st, err := os.Stat(p); err != nil || st.IsDir() {
			http.ServeFile(w, r, filepath.Join(dir, "index.html"))
			return
		}
		fs.ServeHTTP(w, r)
	})
}

func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		if strings.HasPrefix(r.URL.Path, "/api/") {
			log.Printf("%s %s (%s)", r.Method, r.URL.Path, time.Since(start).Round(time.Millisecond))
		}
	})
}
