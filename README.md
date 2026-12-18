# Talio

**Home for every story.** Rak buku pribadi untuk melacak bacaan: wishlist, sedang dibaca, dan selesai, lengkap dengan catatan halaman, streak, kutipan, dan rangkuman tahunan.

Talio = *Tale* (cerita) + *Folio* (lembaran halaman).

## Fitur

- Alur buku: wishlist, sedang dibaca, selesai (dengan rating dan ulasan singkat)
- Target baca tahunan, streak, heatmap, kalender baca bulanan, dan prediksi tanggal tamat
- Cari buku lewat Open Library, lengkap dengan sampul asli
- Baca langsung di aplikasi: buku domain publik (Project Gutenberg) serta EPUB/PDF milikmu sendiri
- Unggah EPUB/PDF, data buku terisi otomatis (metadata file, ISBN, Open Library, lalu AI bila diaktifkan)
- Rak kayu dengan hiasan, mode fokus dengan suara suasana, kartu kutipan 9:16, dan Wrapped tahunan

## Teknologi

- **Backend:** Go (`net/http` standar), SQLite (`modernc.org/sqlite`, tanpa CGO), tanpa akun (rak dikenali lewat cookie)
- **Frontend:** React + TypeScript + Vite, CSS sendiri, epub.js, pdf.js

## Menjalankan di lokal

Butuh Go 1.22+ dan Node.js 20+.

```bash
# 1. Build frontend
cd frontend
npm install
npm run build

# 2. Jalankan server (sekaligus menyajikan frontend)
cd ../backend
go run .
```

Buka http://localhost:8080.

Untuk mengembangkan frontend dengan hot reload, biarkan backend berjalan lalu di terminal lain jalankan `npm run dev` di folder `frontend` (permintaan `/api` diteruskan ke port 8080).

### Pengaturan (environment variable)

| Nama | Bawaan | Fungsi |
|---|---|---|
| `PORT` | `8080` | Port server |
| `DATA_DIR` | `data` | Folder database, file unggahan, dan cache |
| `STATIC_DIR` | `../frontend/dist` | Folder hasil build frontend |
| `SECURE_COOKIE` | kosong | Isi `1` kalau berjalan di HTTPS |
| `ANTHROPIC_API_KEY` | kosong | Mengaktifkan AI untuk melengkapi data buku unggahan |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Model yang dipakai untuk AI |

## Catatan hak cipta

Buku yang bisa dibaca penuh tanpa unggah hanya buku domain publik dari Project Gutenberg. File yang kamu unggah disimpan privat dan hanya bisa dibuka dari browser yang mengunggahnya. Buku berhak cipta yang ada di rak bisa dibaca dengan melampirkan file EPUB/PDF milikmu di halaman bukunya.
