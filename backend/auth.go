package main

// auth.go — mengenali pemilik rak tanpa akun.
//
// Cara kerjanya:
//  1. Saat tombol "Mulai" ditekan, server membuat rak baru dan token acak di cookie "sesi".
//  2. Di database hanya disimpan hash SHA-256 dari token itu, jadi kalau database
//     bocor pun token aslinya tetap aman.
//  3. Setiap aplikasi dibuka, masa berlaku cookie diperpanjang.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"time"
)

const (
	cookieName = "sesi"
	sessionTTL = 400 * 24 * time.Hour // batas maksimal cookie di Chrome
)

type ctxKey struct{}

// userID mengambil id user yang sudah dipasang oleh middleware requireAuth.
func userID(r *http.Request) int64 {
	id, _ := r.Context().Value(ctxKey{}).(int64)
	return id
}

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func (a *App) startSession(w http.ResponseWriter, uid int64) error {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return err
	}
	token := hex.EncodeToString(buf)
	expires := time.Now().Add(sessionTTL)
	_, err := a.db.Exec(
		`INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)`,
		hashToken(token), uid, expires.UTC().Format("2006-01-02 15:04:05"),
	)
	if err != nil {
		return err
	}
	a.setCookie(w, token, expires)
	return nil
}

func (a *App) setCookie(w http.ResponseWriter, token string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    token,
		Path:     "/",
		Expires:  expires,
		HttpOnly: true, // JavaScript tidak bisa membaca cookie ini
		SameSite: http.SameSiteLaxMode,
		Secure:   a.secureCookie,
	})
}

// requireAuth membungkus handler: kalau belum login → 401.
func (a *App) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		c, err := r.Cookie(cookieName)
		if err != nil || c.Value == "" {
			writeError(w, http.StatusUnauthorized, "Silakan masuk dulu.")
			return
		}
		var uid int64
		err = a.db.QueryRow(
			`SELECT user_id FROM auth_sessions WHERE token_hash = ? AND expires_at > datetime('now')`,
			hashToken(c.Value),
		).Scan(&uid)
		if err != nil {
			writeError(w, http.StatusUnauthorized, "Sesi berakhir, silakan masuk lagi.")
			return
		}
		ctx := context.WithValue(r.Context(), ctxKey{}, uid)
		next(w, r.WithContext(ctx))
	}
}

// POST /api/auth/start — tombol "Mulai". Tidak ada email atau password: server membuat
// rak baru dan menandai browser ini lewat cookie. Selama cookie-nya ada, raknya tetap sama.
func (a *App) handleStart(w http.ResponseWriter, r *http.Request) {
	// Browser yang sudah punya rak tidak dibuatkan rak baru.
	if c, err := r.Cookie(cookieName); err == nil && c.Value != "" {
		var uid int64
		if a.db.QueryRow(`SELECT user_id FROM auth_sessions WHERE token_hash = ? AND expires_at > datetime('now')`,
			hashToken(c.Value)).Scan(&uid) == nil {
			a.writeMe(w, uid)
			return
		}
	}
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal membuat rak.")
		return
	}
	// Kolom email & password peninggalan versi berakun; diisi penanda acak supaya tetap unik.
	res, err := a.db.Exec(`INSERT INTO users (name, email, password_hash) VALUES ('', ?, '')`, "tamu:"+hex.EncodeToString(buf))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal membuat rak.")
		return
	}
	uid, _ := res.LastInsertId()
	a.ensureShelves(uid)
	if err := a.startSession(w, uid); err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal membuat sesi.")
		return
	}
	a.writeMe(w, uid)
}

// GET /api/me — sekaligus memperpanjang cookie, jadi rak tidak "hilang" selama aplikasinya dipakai.
func (a *App) handleMe(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		expires := time.Now().Add(sessionTTL)
		_, _ = a.db.Exec(`UPDATE auth_sessions SET expires_at = ? WHERE token_hash = ?`,
			expires.UTC().Format("2006-01-02 15:04:05"), hashToken(c.Value))
		a.setCookie(w, c.Value, expires)
	}
	a.writeMe(w, userID(r))
}

// writeMe mengirim data user + apakah dia perlu mengisi target tahun ini.
func (a *App) writeMe(w http.ResponseWriter, uid int64) {
	var name, email string
	if err := a.db.QueryRow(`SELECT name, email FROM users WHERE id = ?`, uid).Scan(&name, &email); err != nil {
		writeError(w, http.StatusUnauthorized, "Akun tidak ditemukan.")
		return
	}
	year := goalYear()
	var target int
	err := a.db.QueryRow(`SELECT target FROM goals WHERE user_id = ? AND year = ?`, uid, year).Scan(&target)
	writeJSON(w, http.StatusOK, map[string]any{
		"id":        uid,
		"name":      name,
		"email":     email,
		"year":      year,
		"goal":      target,
		"needsGoal": errors.Is(err, sql.ErrNoRows),
		"aiEnabled": a.ai != nil,
	})
}
