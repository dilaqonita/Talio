package main

// stats.go — angka-angka untuk Beranda, Statistik, Kalender, dan Wrapped.
// Semuanya dihitung dari tabel books dan reading_sessions.

import (
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

// pagesPerDay: tanggal → jumlah halaman yang dibaca, untuk rentang [from, to].
func (a *App) pagesPerDay(uid int64, from, to string) map[string]int {
	out := map[string]int{}
	rows, err := a.db.Query(`SELECT date, SUM(MAX(end_page - start_page, 0)) FROM reading_sessions
		WHERE user_id = ? AND date BETWEEN ? AND ? GROUP BY date`, uid, from, to)
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var d string
		var p int
		if rows.Scan(&d, &p) == nil {
			out[d] = p
		}
	}
	return out
}

type streakInfo struct {
	Current   int    `json:"current"`
	Best      int    `json:"best"`
	BestStart string `json:"bestStart"`
	BestEnd   string `json:"bestEnd"`
	ReadToday bool   `json:"readToday"`
}

// streaks menghitung hari beruntun. Streak tetap hidup kalau hari ini belum membaca
// tapi kemarin membaca (masih ada waktu sampai tengah malam).
func (a *App) streaks(uid int64) (streakInfo, []string) {
	var s streakInfo
	rows, err := a.db.Query(`SELECT DISTINCT date FROM reading_sessions WHERE user_id = ? ORDER BY date`, uid)
	if err != nil {
		return s, nil
	}
	dates := []string{}
	for rows.Next() {
		var d string
		if rows.Scan(&d) == nil {
			dates = append(dates, d)
		}
	}
	rows.Close()
	run, runStart := 0, ""
	for i, d := range dates {
		if i > 0 && daysBetween(dates[i-1], d) == 1 {
			run++
		} else {
			run, runStart = 1, d
		}
		if run > s.Best {
			s.Best, s.BestStart, s.BestEnd = run, runStart, d
		}
	}
	if len(dates) > 0 {
		last := dates[len(dates)-1]
		gap := daysBetween(last, today())
		s.ReadToday = gap == 0
		if gap <= 1 {
			s.Current = run
		}
	}
	return s, dates
}

func yearParam(r *http.Request) int {
	if y, err := strconv.Atoi(r.URL.Query().Get("year")); err == nil && y > 1900 {
		return y
	}
	return time.Now().Year()
}

func firstCategory(c string) string {
	c = strings.TrimSpace(strings.Split(c, ",")[0])
	if c == "" {
		return "Lainnya"
	}
	return strings.ToUpper(c[:1]) + c[1:]
}

func (a *App) finishedIn(uid int64, year int) []Book {
	list, _ := a.queryBooks(`SELECT `+bookCols+` FROM books WHERE user_id = ? AND status = 'done'
		AND substr(finished_at, 1, 4) = ? ORDER BY finished_at`, uid, strconv.Itoa(year))
	return list
}

// GET /api/home
func (a *App) handleHome(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	now := time.Now()
	reading, _ := a.queryBooks(`SELECT `+bookCols+` FROM books WHERE user_id = ? AND status = 'reading' ORDER BY updated_at DESC`, uid)
	next, _ := a.queryBooks(`SELECT `+bookCols+` FROM books WHERE user_id = ? AND status = 'wishlist' ORDER BY updated_at DESC`, uid)
	var wishCount = len(next)
	if len(next) > 8 {
		next = next[:8]
	}

	// Minggu ini, Senin sampai Minggu. Hari yang belum lewat bernilai -1.
	offset := (int(now.Weekday()) + 6) % 7
	monday := now.AddDate(0, 0, -offset)
	per := a.pagesPerDay(uid, monday.Format(dateLayout), now.Format(dateLayout))
	week := make([]dayPages, 7)
	for i := range week {
		d := monday.AddDate(0, 0, i).Format(dateLayout)
		p := per[d]
		if i > offset {
			p = -1
		}
		week[i] = dayPages{Date: d, Pages: p}
	}

	year := now.Year()
	done := a.finishedIn(uid, year)
	genres := map[string]bool{}
	for _, b := range done {
		genres[firstCategory(b.Categories)] = true
	}
	streak, _ := a.streaks(uid)
	writeJSON(w, http.StatusOK, map[string]any{
		"reading":   reading,
		"next":      next,
		"wishCount": wishCount,
		"week":      week,
		"streak":    streak,
		"goal":      map[string]int{"year": year, "target": a.goalFor(uid, year), "done": len(done)},
		"genres":    map[string]int{"done": len(genres), "target": 7},
	})
}

type nameCount struct {
	Name  string `json:"name"`
	Count int    `json:"count"`
}

func topCounts(m map[string]int, n int) []nameCount {
	out := []nameCount{}
	for k, v := range m {
		out = append(out, nameCount{k, v})
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Count != out[j].Count {
			return out[i].Count > out[j].Count
		}
		return out[i].Name < out[j].Name
	})
	if len(out) > n {
		out = out[:n]
	}
	return out
}

// GET /api/stats?year=2026
func (a *App) handleStats(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	year := yearParam(r)
	done := a.finishedIn(uid, year)

	type month struct {
		Count  int      `json:"count"`
		Covers []string `json:"covers"`
	}
	months := make([]month, 12)
	for i := range months {
		months[i].Covers = []string{}
	}
	hist := make([]int, 5)
	sum, rated := 0, 0
	genres := map[string]int{}
	for _, b := range done {
		if m, err := strconv.Atoi(b.FinishedAt[5:7]); err == nil {
			months[m-1].Count++
			months[m-1].Covers = append(months[m-1].Covers, b.CoverURL)
		}
		if b.Rating > 0 {
			hist[b.Rating-1]++
			sum += b.Rating
			rated++
		}
		genres[firstCategory(b.Categories)]++
	}
	avg := 0.0
	if rated > 0 {
		avg = float64(sum) / float64(rated)
	}

	// Heatmap 18 minggu terakhir, kolom per minggu mulai Senin.
	now := time.Now()
	end := now
	start := now.AddDate(0, 0, -(7*17 + (int(now.Weekday())+6)%7))
	per := a.pagesPerDay(uid, start.Format(dateLayout), end.Format(dateLayout))
	heat := []dayPages{}
	for d := start; !d.After(end); d = d.AddDate(0, 0, 1) {
		k := d.Format(dateLayout)
		heat = append(heat, dayPages{k, per[k]})
	}
	streak, _ := a.streaks(uid)
	writeJSON(w, http.StatusOK, map[string]any{
		"year":      year,
		"finished":  len(done),
		"goal":      a.goalFor(uid, year),
		"months":    months,
		"ratingAvg": avg,
		"ratings":   hist,
		"genres":    topCounts(genres, 4),
		"streak":    streak,
		"heat":      heat,
	})
}

type calEntry struct {
	BookID   int64  `json:"bookId"`
	Title    string `json:"title"`
	CoverURL string `json:"coverUrl"`
	Pages    int    `json:"pages"`
	Finished bool   `json:"finished"`
}

// GET /api/calendar?month=2026-12
func (a *App) handleCalendar(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	m, err := time.Parse("2006-01", r.URL.Query().Get("month"))
	if err != nil {
		m = time.Date(time.Now().Year(), time.Now().Month(), 1, 0, 0, 0, 0, time.Local)
	}
	prefix := m.Format("2006-01")
	days := map[string][]calEntry{}
	rows, err := a.db.Query(`SELECT s.date, b.id, b.title, b.cover_url, SUM(MAX(s.end_page - s.start_page, 0))
		FROM reading_sessions s JOIN books b ON b.id = s.book_id
		WHERE s.user_id = ? AND substr(s.date, 1, 7) = ? GROUP BY s.date, b.id ORDER BY s.date, MIN(s.id)`, uid, prefix)
	if err == nil {
		for rows.Next() {
			var d string
			var e calEntry
			if rows.Scan(&d, &e.BookID, &e.Title, &e.CoverURL, &e.Pages) == nil {
				days[d] = append(days[d], e)
			}
		}
		rows.Close()
	}
	// Tandai hari menamatkan buku.
	rows, err = a.db.Query(`SELECT finished_at, id, title, cover_url FROM books
		WHERE user_id = ? AND status = 'done' AND substr(finished_at, 1, 7) = ?`, uid, prefix)
	if err == nil {
		for rows.Next() {
			var d string
			var e calEntry
			if rows.Scan(&d, &e.BookID, &e.Title, &e.CoverURL) != nil {
				continue
			}
			found := false
			for i := range days[d] {
				if days[d][i].BookID == e.BookID {
					days[d][i].Finished, found = true, true
				}
			}
			if !found {
				e.Finished = true
				days[d] = append(days[d], e)
			}
		}
		rows.Close()
	}
	writeJSON(w, http.StatusOK, map[string]any{"month": prefix, "today": today(), "days": days})
}

// GET /api/wrapped?year=2026
func (a *App) handleWrapped(w http.ResponseWriter, r *http.Request) {
	uid := userID(r)
	year := yearParam(r)
	y := strconv.Itoa(year)
	done := a.finishedIn(uid, year)

	monthPages := make([]int, 12)
	total := 0
	rows, err := a.db.Query(`SELECT CAST(substr(date, 6, 2) AS INTEGER), SUM(MAX(end_page - start_page, 0))
		FROM reading_sessions WHERE user_id = ? AND substr(date, 1, 4) = ? GROUP BY 1`, uid, y)
	if err == nil {
		for rows.Next() {
			var m, p int
			if rows.Scan(&m, &p) == nil && m >= 1 && m <= 12 {
				monthPages[m-1] = p
				total += p
			}
		}
		rows.Close()
	}
	bestMonth := 0
	for i, p := range monthPages {
		if p > monthPages[bestMonth] {
			bestMonth = i
		}
	}

	var fav *Book
	authors := map[string]int{}
	genres := map[string]int{}
	var fastest *Book
	fastestDays := 0
	for i := range done {
		b := &done[i]
		if fav == nil || b.Rating > fav.Rating || (b.Rating == fav.Rating && b.FinishedAt > fav.FinishedAt) {
			fav = b
		}
		if au := strings.TrimSpace(strings.Split(b.Authors, ",")[0]); au != "" {
			authors[au]++
		}
		genres[firstCategory(b.Categories)]++
		if b.StartedAt != "" {
			d := daysBetween(b.StartedAt, b.FinishedAt) + 1
			if fastest == nil || d < fastestDays {
				fastest, fastestDays = b, d
			}
		}
	}

	// Streak terpanjang yang terjadi di tahun ini.
	_, dates := a.streaks(uid)
	best, bestStart, bestEnd, run, runStart := 0, "", "", 0, ""
	prev := ""
	for _, d := range dates {
		if !strings.HasPrefix(d, y) {
			continue
		}
		if prev != "" && daysBetween(prev, d) == 1 {
			run++
		} else {
			run, runStart = 1, d
		}
		if run > best {
			best, bestStart, bestEnd = run, runStart, d
		}
		prev = d
	}

	resp := map[string]any{
		"year":       year,
		"finished":   len(done),
		"goal":       a.goalFor(uid, year),
		"pages":      total,
		"monthPages": monthPages,
		"bestMonth":  bestMonth,
		"favorite":   fav,
		"topAuthors": topCounts(authors, 1),
		"topGenres":  topCounts(genres, 1),
		"bestStreak": map[string]any{"days": best, "start": bestStart, "end": bestEnd},
		"fastest":    nil,
	}
	if fastest != nil {
		resp["fastest"] = map[string]any{"title": fastest.Title, "days": fastestDays}
	}
	writeJSON(w, http.StatusOK, resp)
}
