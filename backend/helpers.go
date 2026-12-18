package main

// helpers.go — fungsi kecil yang dipakai berulang di semua handler.

import (
	"database/sql"
	"encoding/json"
	"math"
	"net/http"
	"strconv"
	"time"
)

// writeJSON mengirim data apa pun sebagai JSON dengan kode status tertentu.
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// writeError mengirim pesan error dalam bentuk {"error": "..."}.
func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

// readJSON membaca body request (maks 1 MB) ke dalam struct v.
func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeError(w, http.StatusBadRequest, "Data yang dikirim tidak valid.")
		return false
	}
	return true
}

// pathID mengambil {id} dari URL, misalnya /api/books/12 → 12.
func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id, err == nil && id > 0
}

const dateLayout = "2006-01-02"

// today mengembalikan tanggal hari ini (waktu lokal) dalam format YYYY-MM-DD.
func today() string { return time.Now().Format(dateLayout) }

// validDate memastikan string berformat YYYY-MM-DD.
func validDate(s string) bool {
	_, err := time.Parse(dateLayout, s)
	return err == nil
}

// daysBetween menghitung selisih hari antara dua tanggal YYYY-MM-DD (b - a).
func daysBetween(a, b string) int {
	ta, err1 := time.Parse(dateLayout, a)
	tb, err2 := time.Parse(dateLayout, b)
	if err1 != nil || err2 != nil {
		return 0
	}
	return int(math.Round(tb.Sub(ta).Hours() / 24))
}

// affected bernilai true kalau query berhasil dan mengubah minimal satu baris.
func affected(res sql.Result, err error) bool {
	if err != nil {
		return false
	}
	n, _ := res.RowsAffected()
	return n > 0
}
