/**
 * Generates colab/Colab_PandaiBesi_Studio.ipynb — Modular, Flexible All-in-One Colab Notebook.
 *
 * Design:
 * - Cell 1: Universal setup, GPU auto-profile (AUTO / T4 / L4 / A100 / CPU), flexible input source
 *           (Upload / Google Drive / GitHub repo clone).
 * - Cell 2A..2D: Fully independent modular cells (run any combination, in any order, batch-capable):
 *     - 2A: Video -> Humanoid BVH Motion (Opsi 3, VRM/Three.js ready)
 *     - 2B: 2D Character Cutout & Chroma/Rembg Cleaner (Opsi 1)
 *     - 2C: Sakuga Start->End Inbetweening (Opsi 2)
 *     - 2D: Image -> 3D Prop .glb via Hunyuan3D-2 (Opsi 4, auto T4/L4)
 * - Cell 3: Flexible Export (Download ZIP / Save to Google Drive / Push to GitHub Actions via Colab Secret).
 */

import fs from 'node:fs';
import path from 'node:path';

function md(text) {
  return {
    cell_type: 'markdown',
    metadata: {},
    source: text.split('\n').map((l, i, a) => (i < a.length - 1 ? l + '\n' : l)),
  };
}

function code(text) {
  return {
    cell_type: 'code',
    execution_count: null,
    metadata: {},
    outputs: [],
    source: text.split('\n').map((l, i, a) => (i < a.length - 1 ? l + '\n' : l)),
  };
}

const notebook = {
  nbformat: 4,
  nbformat_minor: 5,
  metadata: {
    colab: { provenance: [], gpuType: 'T4' },
    kernelspec: { display_name: 'Python 3', name: 'python3' },
    language_info: { name: 'python' },
    accelerator: 'GPU',
  },
  cells: [
    md(`# Pandai Besi Anime Studio — Modular Google Colab Notebook (Fleksibel T4 / L4 / A100)

Setiap fitur di notebook ini **terpisah dalam sel independen**. Anda cukup menjalankan **Cell 1 (Setup)** sekali, lalu bebas memilih & menjalankan modul mana saja (bisa satu saja, bisa semua dalam 1 sesi, dan bisa diulang berkali-kali):

| Sel | Modul | Beban GPU | Output ke Repo Three.js |
| :--- | :--- | :--- | :--- |
| **Cell 1** | Setup, Auto-Profil GPU & Sumber File (Upload / Drive / GitHub) | Ringan | Siapkan workspace \`/content/studio\` |
| **Cell 2A** | **Opsi 3 — Video → Gerak Tulang \`.bvh\`** (VRM/Three.js) | Sangat ringan (T4/CPU) | \`assets/motions/*.bvh\` (~50 KB) |
| **Cell 2B** | **Opsi 1 — 2D Cutout Cleaner** (*Rembg* / *Chroma Green*) | Ringan (T4) | \`assets/settei/*.png\` |
| **Cell 2C** | **Opsi 2 — Sakuga Inbetweening** (*Start→End* 2 detik) | Ringan–Sedang (T4/L4) | \`assets/sakuga/*.mp4\` atau PNG |
| **Cell 2D** | **Opsi 4 — Image → 3D Prop \`.glb\`** (*Hunyuan3D-2*) | Sedang (T4 *mini* / L4 *full*) | \`assets/props/*.glb\` |
| **Cell 3** | **Ekspor Fleksibel:** Download ZIP / Google Drive / Push ke GitHub | Ringan | Otomatis picu render 1080p di GitHub Actions |`),

    code(`#@title Cell 1 — Setup Workspace, Profil GPU & Sumber Input (Jalankan 1x di Awal)
GPU_PROFILE = "AUTO" #@param ["AUTO", "T4_15GB", "L4_24GB", "A100_40GB", "CPU_ONLY"]
MOUNT_GOOGLE_DRIVE = False #@param {type:"boolean"}
DRIVE_WORK_DIR = "/content/drive/MyDrive/PandaiBesiStudio" #@param {type:"string"}
SYNC_GITHUB_REPO = True #@param {type:"boolean"}
GITHUB_REPO_URL = "https://github.com/muhammadnabillah0coder/pandai-besi-anime-engine.git" #@param {type:"string"}

import os, subprocess, sys, torch

STUDIO_ROOT = "/content/pandai_besi_studio"
IN_DIR = os.path.join(STUDIO_ROOT, "input")
OUT_DIR = os.path.join(STUDIO_ROOT, "output")
REPO_DIR = os.path.join(STUDIO_ROOT, "repo")

for sub in ["motions", "settei", "sakuga", "props"]:
    os.makedirs(os.path.join(OUT_DIR, sub), exist_ok=True)
os.makedirs(IN_DIR, exist_ok=True)

# Auto-detect GPU profile
raw_gpu = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
vram_gb = (torch.cuda.get_device_properties(0).total_memory / (1024**3)) if torch.cuda.is_available() else 0.0

if GPU_PROFILE == "AUTO":
    if vram_gb >= 35:
        ACTIVE_PROFILE = "A100_40GB"
    elif vram_gb >= 20:
        ACTIVE_PROFILE = "L4_24GB"
    elif vram_gb >= 10:
        ACTIVE_PROFILE = "T4_15GB"
    else:
        ACTIVE_PROFILE = "CPU_ONLY"
else:
    ACTIVE_PROFILE = GPU_PROFILE

print(f"GPU Terdeteksi : {raw_gpu} ({vram_gb:.1f} GB VRAM)")
print(f"Profil Aktif   : {ACTIVE_PROFILE}")

if MOUNT_GOOGLE_DRIVE:
    from google.colab import drive
    drive.mount("/content/drive")
    os.makedirs(DRIVE_WORK_DIR, exist_ok=True)
    print(f"Google Drive   : {DRIVE_WORK_DIR}")

if SYNC_GITHUB_REPO:
    if not os.path.exists(REPO_DIR):
        subprocess.check_call(["git", "clone", "--depth", "1", GITHUB_REPO_URL, REPO_DIR])
    else:
        subprocess.check_call(["git", "-C", REPO_DIR, "pull", "--ff-only"])
    print(f"Repo Tersinkron: {REPO_DIR}")

def pip_ensure(*pkgs):
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *pkgs])

def resolve_input_files(path_hint="", prompt_label="Upload file input"):
    """Fleksibel: terima path file/folder (Drive/repo), atau buka dialog upload jika kosong."""
    path_hint = (path_hint or "").strip()
    if path_hint and os.path.isfile(path_hint):
        return [path_hint]
    if path_hint and os.path.isdir(path_hint):
        return sorted(
            os.path.join(path_hint, f)
            for f in os.listdir(path_hint)
            if not f.startswith(".") and os.path.isfile(os.path.join(path_hint, f))
        )
    from google.colab import files
    print(prompt_label)
    uploaded = files.upload()
    saved = []
    for fname, data in uploaded.items():
        dst = os.path.join(IN_DIR, fname)
        with open(dst, "wb") as f:
            f.write(data)
        saved.append(dst)
    return saved

print("Cell 1 siap! Sekarang jalankan Cell 2A, 2B, 2C, atau 2D mana saja sesuai kebutuhan.")`),

    md(`---
## Modul Independen (Pilih & Jalankan Sesuai Kebutuhan)
Anda **tidak perlu** menjalankan semua sel di bawah ini—cukup jalankan modul yang sedang dibutuhkan.`),

    code(`#@title Cell 2A — [Opsi 3] Video Aksi (.mp4) -> Gerak Tulang .bvh (VRM / Three.js, Python 3.13+ YOLO11-Pose)
INPUT_VIDEO_PATH = "" #@param {type:"string"}
MOTION_NAME = "kaelen_strike" #@param {type:"string"}
TARGET_FPS = 24 #@param [8, 12, 24] {type:"raw"}
SMOOTH_WINDOW = 3 #@param {type:"slider", min:1, max:7, step:2}
SNAPPY_PEAK_BOOST = 1.15 #@param {type:"slider", min:1.0, max:1.4, step:0.05}

if os.path.exists(REPO_DIR) and os.path.join(REPO_DIR, "colab") not in sys.path:
    sys.path.insert(0, os.path.join(REPO_DIR, "colab"))
import importlib, studio_ops
importlib.reload(studio_ops)

videos = resolve_input_files(INPUT_VIDEO_PATH, "Upload 1 atau lebih video aksi (.mp4):")
studio_ops.run_video_to_bvh(
    videos,
    out_dir=OUT_DIR,
    motion_name=MOTION_NAME,
    target_fps=int(TARGET_FPS),
    smooth_window=int(SMOOTH_WINDOW),
    snappy_boost=float(SNAPPY_PEAK_BOOST),
)`),

    code(`#@title Cell 2B — [Opsi 1] 2D Character Cutout Cleaner (Rembg / Chroma Green -> PNG RGBA)
INPUT_IMAGE_PATH = "" #@param {type:"string"}
CHAR_NAME = "elara_cutout" #@param {type:"string"}
CUTOUT_METHOD = "rembg_auto" #@param ["rembg_auto", "chroma_green"]
OUTPUT_SIZE = 1024 #@param [512, 1024, 1536] {type:"raw"}

import subprocess
from PIL import Image

imgs = resolve_input_files(INPUT_IMAGE_PATH, "Upload 1 atau lebih gambar karakter 2D (.png/.jpg):")
if CUTOUT_METHOD == "rembg_auto":
    pip_ensure("rembg[gpu]" if vram_gb > 0 else "rembg", "pillow")
    from rembg import remove

for idx, p in enumerate(imgs):
    stem = CHAR_NAME if len(imgs) == 1 else f"{CHAR_NAME}_{idx+1:02d}"
    out_png = os.path.join(OUT_DIR, "settei", f"{stem}.png")
    if CUTOUT_METHOD == "rembg_auto":
        im = Image.open(p).convert("RGBA")
        im.thumbnail((OUTPUT_SIZE, OUTPUT_SIZE), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (OUTPUT_SIZE, OUTPUT_SIZE), (0, 0, 0, 0))
        cut = remove(im)
        canvas.paste(cut, ((OUTPUT_SIZE - cut.width) // 2, (OUTPUT_SIZE - cut.height) // 2), cut)
        canvas.save(out_png)
    else:
        vf = f"scale={OUTPUT_SIZE}:{OUTPUT_SIZE}:force_original_aspect_ratio=decrease,pad={OUTPUT_SIZE}:{OUTPUT_SIZE}:(ow-iw)/2:(oh-ih)/2:color=#00FF00,format=rgba,colorkey=0x00FF00:0.28:0.06,despill=green"
        subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", p, "-vf", vf, "-frames:v", "1", out_png])
    print(f"[2B OK] {out_png} ({os.path.getsize(out_png)} bytes)")`),

    code(`#@title Cell 2C — [Opsi 2] Sakuga Keyframe Inbetweening (Start -> End 2 Detik)
START_IMAGE_PATH = "" #@param {type:"string"}
END_IMAGE_PATH = "" #@param {type:"string"}
SAKUGA_NAME = "a5_s09_sakuga" #@param {type:"string"}
DURATION_SEC = 2.0 #@param {type:"number"}
SAKUGA_FPS = 24 #@param [12, 24] {type:"raw"}
OUTPUT_FORMAT = "mp4" #@param ["mp4", "png_sequence"]

pip_ensure("opencv-python-headless", "imageio[ffmpeg]", "numpy")
import cv2, imageio, numpy as np

if START_IMAGE_PATH and END_IMAGE_PATH:
    pair = [START_IMAGE_PATH, END_IMAGE_PATH]
else:
    pair = resolve_input_files("", "Upload tepat 2 gambar (Start keyframe lalu End keyframe):")
assert len(pair) >= 2, "Butuh 2 gambar (Start & End)."

im0 = cv2.resize(cv2.imread(pair[0]), (1920, 1080))
im1 = cv2.resize(cv2.imread(pair[1]), (1920, 1080))
g0, g1 = cv2.cvtColor(im0, cv2.COLOR_BGR2GRAY), cv2.cvtColor(im1, cv2.COLOR_BGR2GRAY)
flow_f = cv2.calcOpticalFlowFarneback(g0, g1, None, 0.5, 3, 15, 3, 5, 1.2, 0)
flow_b = cv2.calcOpticalFlowFarneback(g1, g0, None, 0.5, 3, 15, 3, 5, 1.2, 0)
h, w = g0.shape
gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))

n_frames = max(2, int(round(DURATION_SEC * SAKUGA_FPS)))
seq_dir = os.path.join(OUT_DIR, "sakuga", SAKUGA_NAME)
if OUTPUT_FORMAT == "png_sequence":
    os.makedirs(seq_dir, exist_ok=True)

frames_rgb = []
for i in range(n_frames):
    u = i / (n_frames - 1)
    # Snappy anime ease-in-out curve
    t = u * u * (3 - 2 * u)
    w0 = cv2.remap(im0, gx - flow_f[..., 0] * t, gy - flow_f[..., 1] * t, cv2.INTER_LINEAR)
    w1 = cv2.remap(im1, gx - flow_b[..., 0] * (1 - t), gy - flow_b[..., 1] * (1 - t), cv2.INTER_LINEAR)
    bgr = cv2.addWeighted(w0, 1 - t, w1, t, 0)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    if OUTPUT_FORMAT == "png_sequence":
        cv2.imwrite(os.path.join(seq_dir, f"frame_{i+1:04d}.png"), bgr)
    else:
        frames_rgb.append(rgb)

if OUTPUT_FORMAT == "mp4":
    out_mp4 = os.path.join(OUT_DIR, "sakuga", f"{SAKUGA_NAME}.mp4")
    imageio.mimsave(out_mp4, frames_rgb, fps=SAKUGA_FPS, quality=8)
    print(f"[2C OK] {out_mp4} ({os.path.getsize(out_mp4)} bytes, {n_frames} frame)")
else:
    print(f"[2C OK] {seq_dir} ({n_frames} PNG frames)")`),

    code(`#@title Cell 2D — [Opsi 4] Image -> 3D Prop .glb (Hunyuan3D-2 Auto T4/L4/A100)
INPUT_PROP_PATH = "" #@param {type:"string"}
PROP_NAME = "kaelen_hammer" #@param {type:"string"}
MODEL_TIER = "auto" #@param ["auto", "hunyuan3d_2mini_t4", "hunyuan3d_2_full_l4"]
AUTO_REMOVE_BG = True #@param {type:"boolean"}

pip_ensure("huggingface_hub", "trimesh", "rembg", "diffusers", "transformers", "accelerate")
if not os.path.exists("/content/Hunyuan3D-2"):
    subprocess.check_call(["git", "clone", "--depth", "1", "https://github.com/Tencent/Hunyuan3D-2.git", "/content/Hunyuan3D-2"])
if "/content/Hunyuan3D-2" not in sys.path:
    sys.path.insert(0, "/content/Hunyuan3D-2")

from PIL import Image
from rembg import remove
from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

prop_files = resolve_input_files(INPUT_PROP_PATH, "Upload gambar prop/monster 2D (.png/.jpg):")
use_mini = (MODEL_TIER == "hunyuan3d_2mini_t4") or (MODEL_TIER == "auto" and ACTIVE_PROFILE in ("T4_15GB", "CPU_ONLY"))
model_id = "tencent/Hunyuan3D-2mini" if use_mini else "tencent/Hunyuan3D-2"
print(f"Memuat {model_id} (profil {ACTIVE_PROFILE})...")
pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(model_id)

for idx, p in enumerate(prop_files):
    im = Image.open(p).convert("RGBA")
    if AUTO_REMOVE_BG:
        im = remove(im)
    mesh = pipe(image=im)[0]
    stem = PROP_NAME if len(prop_files) == 1 else f"{PROP_NAME}_{idx+1:02d}"
    out_glb = os.path.join(OUT_DIR, "props", f"{stem}.glb")
    mesh.export(out_glb)
    print(f"[2D OK] {out_glb} ({os.path.getsize(out_glb)} bytes)")`),

    code(`#@title Cell 3 — Ekspor Fleksibel (Download ZIP / Google Drive / Push ke GitHub Actions)
EXPORT_TARGET = "download_zip" #@param ["download_zip", "save_to_drive", "push_to_github", "all"]
COMMIT_MESSAGE = "assets: add Colab-generated motion/cutout/prop assets" #@param {type:"string"}

import shutil, subprocess

# Daftar semua file hasil yang sudah terbuat di OUT_DIR
produced = []
for root_d, _, fnames in os.walk(OUT_DIR):
    for fn in fnames:
        produced.append(os.path.join(root_d, fn))
print(f"Total file hasil di sesi ini: {len(produced)}")
for p in produced:
    print("  -", os.path.relpath(p, OUT_DIR), f"({os.path.getsize(p)} bytes)")

if EXPORT_TARGET in ("download_zip", "all"):
    from google.colab import files
    zip_path = shutil.make_archive("/content/pandai_besi_colab_output", "zip", OUT_DIR)
    print("Mengunduh ZIP:", zip_path)
    files.download(zip_path)

if EXPORT_TARGET in ("save_to_drive", "all"):
    assert os.path.exists("/content/drive"), "Aktifkan MOUNT_GOOGLE_DRIVE=True di Cell 1 terlebih dulu."
    dst_drive = os.path.join(DRIVE_WORK_DIR, "latest_output")
    shutil.copytree(OUT_DIR, dst_drive, dirs_exist_ok=True)
    print("Tersimpan di Google Drive:", dst_drive)

if EXPORT_TARGET in ("push_to_github", "all"):
    from google.colab import userdata
    token = userdata.get("GITHUB_TOKEN")
    assert token, "Simpan GITHUB_TOKEN di Colab Secrets (ikon kunci di sidebar kiri) untuk push aman."
    assert os.path.exists(REPO_DIR), "Aktifkan SYNC_GITHUB_REPO=True di Cell 1 terlebih dulu."

    for sub in ["motions", "settei", "sakuga", "props"]:
        src_sub = os.path.join(OUT_DIR, sub)
        dst_sub = os.path.join(REPO_DIR, "assets", sub)
        if any(os.scandir(src_sub)):
            shutil.copytree(src_sub, dst_sub, dirs_exist_ok=True)

    auth_url = GITHUB_REPO_URL.replace("https://", f"https://x-access-token:{token}@")
    subprocess.check_call(["git", "-C", REPO_DIR, "config", "user.name", "colab-studio-bot"])
    subprocess.check_call(["git", "-C", REPO_DIR, "config", "user.email", "colab-bot@users.noreply.github.com"])
    subprocess.check_call(["git", "-C", REPO_DIR, "add", "assets/"])
    st = subprocess.check_output(["git", "-C", REPO_DIR, "status", "--porcelain"]).decode().strip()
    if st:
        subprocess.check_call(["git", "-C", REPO_DIR, "commit", "-m", COMMIT_MESSAGE])
        subprocess.check_call(["git", "-C", REPO_DIR, "push", auth_url, "HEAD:main"])
        print("PUSH BERHASIL! GitHub Actions akan otomatis menjalankan render 1080p.")
    else:
        print("Tidak ada perubahan aset baru untuk di-push.")`),
  ],
};

const outDir = path.resolve('colab');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'Colab_PandaiBesi_Studio.ipynb');
fs.writeFileSync(outPath, JSON.stringify(notebook, null, 2) + '\n', 'utf8');
console.log(`Generated modular flexible ${outPath} (${notebook.cells.length} cells, ${fs.statSync(outPath).size} bytes)`);
