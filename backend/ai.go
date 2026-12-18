package main

// ai.go — memakai Claude untuk melengkapi data buku hasil unggahan.
//
// AI hanya dipanggil kalau masih ada yang kosong setelah membaca metadata file
// dan mencocokkan ISBN ke Open Library. Yang dikirim hanya teks halaman-halaman awal
// (sampul, halaman judul, halaman hak cipta), bukan seluruh buku.

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"

	"github.com/anthropics/anthropic-sdk-go/v2"
)

type aiClient struct {
	client anthropic.Client
	model  string
}

func newAIClient() *aiClient {
	if os.Getenv("ANTHROPIC_API_KEY") == "" {
		return nil
	}
	return &aiClient{
		client: anthropic.NewClient(), // membaca ANTHROPIC_API_KEY dari environment
		model:  env("CLAUDE_MODEL", "claude-opus-5-5"),
	}
}

type aiMeta struct {
	Title       string `json:"title"`
	Authors     string `json:"authors"`
	Publisher   string `json:"publisher"`
	Year        int    `json:"year"`
	Language    string `json:"language"`
	Genre       string `json:"genre"`
	Description string `json:"description"`
}

var aiSchema = map[string]any{
	"type": "object",
	"properties": map[string]any{
		"title":       map[string]any{"type": "string", "description": "Judul buku tanpa subjudul pemasaran"},
		"authors":     map[string]any{"type": "string", "description": "Nama penulis, dipisah koma"},
		"publisher":   map[string]any{"type": "string", "description": "Nama penerbit, kosong kalau tidak ada"},
		"year":        map[string]any{"type": "integer", "description": "Tahun terbit, 0 kalau tidak diketahui"},
		"language":    map[string]any{"type": "string", "description": "Bahasa isi buku dalam bahasa Indonesia, misal Indonesia atau Inggris"},
		"genre":       map[string]any{"type": "string", "description": "Satu genre singkat dalam bahasa Indonesia, misal Fiksi, Pengembangan diri, Sejarah, Pemrograman"},
		"description": map[string]any{"type": "string", "description": "Sinopsis 1-2 kalimat dalam bahasa Indonesia"},
	},
	"required":             []string{"title", "authors", "publisher", "year", "language", "genre", "description"},
	"additionalProperties": false,
}

const aiSystem = `Kamu membantu aplikasi perpustakaan pribadi mengisi data buku dari halaman-halaman awal sebuah file EPUB/PDF.
Ambil judul, penulis, penerbit, dan tahun dari halaman judul atau halaman hak cipta.
Jangan menebak: kalau sebuah data tidak tertulis di teks, isi string kosong (atau 0 untuk tahun).
Bahasa, genre, dan sinopsis boleh kamu simpulkan dari isi teks.`

// extract meminta Claude membaca teks awal buku dan mengembalikan data terstruktur.
func (c *aiClient) extract(ctx context.Context, filename, text string, known Book) (aiMeta, error) {
	var out aiMeta
	hints, _ := json.Marshal(map[string]any{
		"nama_file": filename, "judul": known.Title, "penulis": known.Authors,
		"penerbit": known.Publisher, "tahun": known.PublishedYear,
	})
	prompt := "Data yang sudah diketahui (boleh kosong):\n" + string(hints) +
		"\n\nTeks halaman-halaman awal:\n<teks>\n" + text + "\n</teks>"

	resp, err := c.client.Messages.New(ctx, anthropic.MessageNewParams{
		Model:     c.model,
		MaxTokens: 8000,
		System:    []anthropic.TextBlockParam{{Text: aiSystem}},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock(prompt)),
		},
		OutputConfig: anthropic.OutputConfigParam{
			Effort: anthropic.OutputConfigEffortLow, // tugas sederhana, tidak perlu berpikir panjang
			Format: anthropic.JSONOutputFormatParam{Schema: aiSchema},
		},
	})
	if err != nil {
		return out, err
	}
	if resp.StopReason == anthropic.StopReasonRefusal {
		return out, errors.New("AI menolak permintaan ini")
	}
	for _, block := range resp.Content {
		if t, ok := block.AsAny().(anthropic.TextBlock); ok {
			if err := json.Unmarshal([]byte(t.Text), &out); err != nil {
				return out, err
			}
			out.Title = strings.TrimSpace(out.Title)
			return out, nil
		}
	}
	return out, errors.New("jawaban AI kosong")
}
