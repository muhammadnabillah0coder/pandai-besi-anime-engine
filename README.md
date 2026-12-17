# Pandai Besi Anime Engine (Hybrid 2.5D Cel-Satsuei)

Mesin animasi anime 2D/2.5D berbasis **Three.js** untuk *Pandai Besi Peringkat-F* yang dirancang **ringan di laptop** dan **dirakit serta dirender penuh di GitHub Actions** (`1080p 24fps` MP4).

## Lima Pilar Teknis
1. **Kamera Telefoto (`FOV 22°–28°`):** Menghilangkan distorsi cembung 3D (`src/core/camera-rig.js`).
2. **Detak FPS Terpisah (`Decoupled Quantization`):** Karakter di `8/12/24 fps` + *hitstop* & *smear*, sementara kamera dan partikel *Satsuei* mulus di `24 fps` (`src/core/timing.js`).
3. **Shader *Shiage* 2-Tone Geser-Hue:** Warna bayangan terpisah dari palet (bukan hitam transparan) + *rim light* tajam (`src/shaders/shiage-cel.js`).
4. **Garis Tepi Berwarna:** *Inverted hull* cokelat gelap `#2C201D` (kulit) & abu arang `#262936` (zirah/kostum), dilarang `#000000` (`src/shaders/outline.js`).
5. **Komposit *Satsuei* & Render Deterministik:** *Para-glow* bloom, *color matching*, *grain* terseed per `frameIndex`, dan render *headless* via GitHub Actions (`src/satsuei/composer.js`, `.github/workflows/render.yml`).

## Penggunaan Ringan di Laptop
```bash
npm install
npm run dev      # Preview interaktif di browser (~80 MB RAM)
npm test         # Unit test determinisme, FOV, dan QC
npm run qc       # Validasi shotlist & palet hex
```

## Render Otomatis di GitHub
Setiap `git push` ke `main` menjalankan:
- **CI (`ci.yml`):** `npm test`, `npm run qc`, dan `npm run build`.
- **Render (`render.yml`):** Render 144 frame `1080p 24fps` + cek determinisme SHA-256 + mux FFmpeg `-14 LUFS` → unduh artifact `pilot-mp4`.
- **Pages (`pages.yml`):** Deploy preview interaktif ke GitHub Pages.
