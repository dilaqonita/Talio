package main

// free.go — daftar buku domain publik pilihan yang bisa langsung dibaca penuh di Talio.
// Teksnya diambil dari Project Gutenberg saat dibuka (lihat handleGutenbergText);
// sampul & data dari Open Library. Nomor Gutenberg & sampul sudah dicek satu per satu.

import (
	"net/http"
	"strconv"
)

type freeBook struct {
	gutenberg int
	work      string // id karya di Open Library
	title     string
	authors   string
	cover     int
	pages     int
	year      int
	genre     string
}

var freeBooks = []freeBook{
	{34647, "OL8757857W", "Letters of a Javanese Princess", "Raden Adjeng Kartini", 1858347, 258, 1911, "Sejarah"},
	{70128, "OL38786499W", "Max Havelaar", "Multatuli", 4270871, 358, 1860, "Sejarah"},
	{1342, "OL66554W", "Pride and Prejudice", "Jane Austen", 14348537, 351, 1813, "Romansa"},
	{64317, "OL468431W", "The Great Gatsby", "F. Scott Fitzgerald", 10590366, 187, 1925, "Klasik"},
	{1661, "OL262421W", "The Adventures of Sherlock Holmes", "Arthur Conan Doyle", 6717853, 308, 1892, "Misteri"},
	{11, "OL138052W", "Alice's Adventures in Wonderland", "Lewis Carroll", 10527843, 134, 1865, "Fantasi"},
	{84, "OL45991980W", "Frankenstein", "Mary Shelley", 15288902, 306, 1818, "Horor"},
	{345, "OL85892W", "Dracula", "Bram Stoker", 12216503, 384, 1897, "Horor"},
	{514, "OL45153060W", "Little Women", "Louisa May Alcott", 15326225, 286, 1868, "Klasik"},
	{5200, "OL498556W", "Metamorphosis", "Franz Kafka", 12820198, 91, 1915, "Klasik"},
	{1260, "OL45620117W", "Jane Eyre", "Charlotte Brontë", 8235363, 641, 1847, "Romansa"},
	{45, "OL77746W", "Anne of Green Gables", "L. M. Montgomery", 14641084, 309, 1908, "Klasik"},
	{113, "OL69612W", "The Secret Garden", "Frances Hodgson Burnett", 12622062, 256, 1911, "Klasik"},
	{16, "OL47066753W", "Peter Pan", "J. M. Barrie", 15711974, 200, 1911, "Fantasi"},
	{174, "OL8193416W", "The Picture of Dorian Gray", "Oscar Wilde", 14314858, 246, 1890, "Klasik"},
	{244, "OL262496W", "A Study in Scarlet", "Arthur Conan Doyle", 13405534, 162, 1887, "Misteri"},
	{43, "OL46001787W", "Strange Case of Dr. Jekyll and Mr. Hyde", "Robert Louis Stevenson", 295773, 92, 1886, "Horor"},
	{55, "OL47066738W", "The Wonderful Wizard of Oz", "L. Frank Baum", 15711948, 160, 1900, "Fantasi"},
	{35, "OL47066739W", "The Time Machine", "H. G. Wells", 15711951, 118, 1895, "Fantasi"},
	{1184, "OL46164007W", "The Count of Monte Cristo", "Alexandre Dumas", 15289010, 1276, 1844, "Klasik"},
	{2680, "OL46684844W", "Meditations", "Marcus Aurelius", 15289002, 254, 0, "Filsafat"},
	{132, "OL47066751W", "The Art of War", "Sun Tzu", 15711968, 100, 0, "Filsafat"},
}

// GET /api/free — semua buku di daftar, ditandai kalau sudah ada di rak.
func (a *App) handleFree(w http.ResponseWriter, r *http.Request) {
	out := make([]SearchResult, 0, len(freeBooks))
	for _, b := range freeBooks {
		out = append(out, SearchResult{
			Source: "openlibrary", SourceID: b.work, Title: b.title, Authors: b.authors,
			CoverURL: olCover(b.cover, "L"), TotalPages: b.pages, PublishedYear: b.year,
			Language: "eng", Categories: b.genre, FreeToRead: true,
			ReadLink: "gutenberg:" + strconv.Itoa(b.gutenberg),
		})
	}
	a.markInLibrary(userID(r), out)
	writeJSON(w, http.StatusOK, out)
}
