package main

// auth.go — daftar, masuk, keluar, dan "siapa yang sedang login".
//
// Cara kerjanya:
//  1. Password disimpan sebagai hash bcrypt (tidak bisa dibalik ke password asli).
//  2. Setelah login, server membuat token acak dan menaruhnya di cookie "sesi".
//  3. Di database hanya disimpan hash SHA-256 dari token itu, jadi kalau database
//     bocor pun token aslinya tetap aman.

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

const (
	cookieName = "sesi"
	sessionTTL = 30 * 24 * time.Hour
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
	http.SetCookie(w, &http.Cookie{
		Name:     cookieName,
		Value:    token,
		Path:     "/",
		Expires:  expires,
		HttpOnly: true, // JavaScript tidak bisa membaca cookie ini
		SameSite: http.SameSiteLaxMode,
		Secure:   a.secureCookie,
	})
	return nil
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

type authInput struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (a *App) handleRegister(w http.ResponseWriter, r *http.Request) {
	var in authInput
	if !readJSON(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	if in.Name == "" {
		writeError(w, http.StatusBadRequest, "Nama wajib diisi.")
		return
	}
	if _, err := mail.ParseAddress(in.Email); err != nil {
		writeError(w, http.StatusBadRequest, "Format email tidak valid.")
		return
	}
	if len(in.Password) < 6 {
		writeError(w, http.StatusBadRequest, "Password minimal 6 karakter.")
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal memproses password.")
		return
	}
	res, err := a.db.Exec(
		`INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)`,
		in.Name, in.Email, string(hash),
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			writeError(w, http.StatusConflict, "Email ini sudah terdaftar. Coba masuk.")
			return
		}
		writeError(w, http.StatusInternalServerError, "Gagal membuat akun.")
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

func (a *App) handleLogin(w http.ResponseWriter, r *http.Request) {
	var in authInput
	if !readJSON(w, r, &in) {
		return
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	var uid int64
	var hash string
	err := a.db.QueryRow(`SELECT id, password_hash FROM users WHERE email = ?`, email).Scan(&uid, &hash)
	// Pesan sengaja dibuat sama untuk "email tidak ada" dan "password salah"
	// supaya orang lain tidak bisa menebak email mana yang terdaftar.
	if err != nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) != nil {
		writeError(w, http.StatusUnauthorized, "Email atau password salah.")
		return
	}
	if err := a.startSession(w, uid); err != nil {
		writeError(w, http.StatusInternalServerError, "Gagal membuat sesi.")
		return
	}
	a.writeMe(w, uid)
}

func (a *App) handleLogout(w http.ResponseWriter, r *http.Request) {
	if c, err := r.Cookie(cookieName); err == nil {
		_, _ = a.db.Exec(`DELETE FROM auth_sessions WHERE token_hash = ?`, hashToken(c.Value))
	}
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: "", Path: "/", MaxAge: -1, HttpOnly: true})
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *App) handleMe(w http.ResponseWriter, r *http.Request) {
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
