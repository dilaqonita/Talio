package main

// db.go — membuka database SQLite dan membuat tabel kalau belum ada.
// Driver "modernc.org/sqlite" ditulis murni dengan Go, jadi tidak butuh gcc.

import (
	"database/sql"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	name          TEXT NOT NULL,
	email         TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sesi login: yang disimpan hanya hash dari token, bukan token aslinya.
CREATE TABLE IF NOT EXISTS auth_sessions (
	token_hash TEXT PRIMARY KEY,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at TEXT NOT NULL
);

-- Target baca per tahun, misalnya 2027 → 24 buku.
CREATE TABLE IF NOT EXISTS goals (
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	year    INTEGER NOT NULL,
	target  INTEGER NOT NULL,
	PRIMARY KEY (user_id, year)
);

CREATE TABLE IF NOT EXISTS books (
	id             INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	title          TEXT NOT NULL,
	authors        TEXT NOT NULL DEFAULT '',
	cover_url      TEXT NOT NULL DEFAULT '',
	total_pages    INTEGER NOT NULL DEFAULT 0,
	isbn           TEXT NOT NULL DEFAULT '',
	description    TEXT NOT NULL DEFAULT '',
	publisher      TEXT NOT NULL DEFAULT '',
	categories     TEXT NOT NULL DEFAULT '',
	language       TEXT NOT NULL DEFAULT '',
	published_year INTEGER NOT NULL DEFAULT 0,
	source         TEXT NOT NULL DEFAULT 'manual',
	source_id      TEXT NOT NULL DEFAULT '',
	read_link      TEXT NOT NULL DEFAULT '',
	free_to_read   INTEGER NOT NULL DEFAULT 0,
	status         TEXT NOT NULL DEFAULT 'wishlist'
	               CHECK (status IN ('wishlist','reading','done','dnf')),
	current_page   INTEGER NOT NULL DEFAULT 0,
	started_at     TEXT,
	finished_at    TEXT,
	rating         INTEGER NOT NULL DEFAULT 0,
	review         TEXT NOT NULL DEFAULT '',
	wish_note      TEXT NOT NULL DEFAULT '',
	read_pos       TEXT NOT NULL DEFAULT '', -- posisi terakhir di pembaca (persen atau nomor halaman)
	created_at     TEXT NOT NULL DEFAULT (datetime('now')),
	updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_books_user_status ON books(user_id, status);

-- Satu baris = satu kali duduk membaca. Sumber data heatmap, streak, dan prediksi.
CREATE TABLE IF NOT EXISTS reading_sessions (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	book_id    INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
	date       TEXT NOT NULL,
	start_page INTEGER NOT NULL,
	end_page   INTEGER NOT NULL,
	minutes    INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_date ON reading_sessions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_sessions_book ON reading_sessions(book_id);

CREATE TABLE IF NOT EXISTS quotes (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	book_id    INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
	page       INTEGER NOT NULL DEFAULT 0,
	text       TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_quotes_book ON quotes(book_id);

-- Rak. kind 'reading' / 'wishlist' / 'done' adalah rak otomatis (isinya mengikuti
-- status buku), 'custom' adalah rak buatan user sendiri.
CREATE TABLE IF NOT EXISTS shelves (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name       TEXT NOT NULL,
	kind       TEXT NOT NULL DEFAULT 'custom' CHECK (kind IN ('reading','wishlist','done','custom')),
	position   INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Isi rak: buku atau hiasan. Di rak otomatis hanya hiasan yang disimpan di sini.
CREATE TABLE IF NOT EXISTS shelf_items (
	id       INTEGER PRIMARY KEY AUTOINCREMENT,
	shelf_id INTEGER NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
	kind     TEXT NOT NULL CHECK (kind IN ('book','mush','vase','candle')),
	book_id  INTEGER REFERENCES books(id) ON DELETE CASCADE,
	position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_items_shelf ON shelf_items(shelf_id);

-- File EPUB/PDF milik user. Satu file = satu buku di tabel books.
CREATE TABLE IF NOT EXISTS uploads (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	book_id    INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
	filename   TEXT NOT NULL,
	format     TEXT NOT NULL CHECK (format IN ('pdf','epub')),
	size       INTEGER NOT NULL,
	path       TEXT NOT NULL,
	has_cover  INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`

func openDB(path string) (*sql.DB, error) {
	dsn := "file:" + path +
		"?_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	// SQLite paling aman dengan satu koneksi tulis sekaligus.
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(schema); err != nil {
		return nil, err
	}
	// Bersihkan sesi login yang sudah kedaluwarsa setiap kali server menyala.
	_, _ = db.Exec(`DELETE FROM auth_sessions WHERE expires_at < datetime('now')`)
	return db, nil
}
