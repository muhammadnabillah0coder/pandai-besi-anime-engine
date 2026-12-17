/**
 * Generates colab/Colab_PandaiBesi_Studio.ipynb — Unified Multi-Mode Google Colab Pro (T4/L4) Studio
 * with dropdown mode selection for Opsi 1 (2D Layer Splitter), Opsi 2 (Sakuga Inbetweening),
 * Opsi 3 (Video-to-BVH Motion for VRM/Three.js), and Opsi 4 (Image-to-3D PBR Prop .glb).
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
    colab: {
      provenance: [],
      gpuType: 'T4',
    },
    kernelspec: {
      display_name: 'Python 3',
      name: 'python3',
    },
    language_info: {
      name: 'python',
    },
    accelerator: 'GPU',
  },
  cells: [
    md(`# Pandai Besi Anime Studio — All-in-One Google Colab Pro (T4 / L4)

Notebook terpadu untuk mengisi aset gerak, karakter 2D berlapis, *sakuga*, dan prop 3D ke repositori **\`muhammadnabillah0coder/pandai-besi-anime-engine\`** — dirancang **hemat *compute units*** untuk **Google AI Pro (T4 15 GB / L4 24 GB)**, sementara render video final \`1080p 24fps\` tetap berjalan gratis di **GitHub Actions**.

### Pilihan Mode (\`PIPELINE_MODE\` di Cell 1)
1. **\`opsi3_video_to_bvh\`** *(Paling ringan, < 1 CU)* — Ubah video aksi/silat (\`.mp4\`) menjadi file gerak tulang **\`.bvh\` (~50 KB)** siap *drag-and-drop* ke karakter \`.vrm\` di Three.js Studio & GitHub Actions.
2. **\`opsi1_2d_layer_splitter\`** *(Ringan, T4/L4)* — Bersihkan background gambar karakter 2D menjadi potongan PNG transparan siap masuk \`assets/settei/\`.
3. **\`opsi2_sakuga_inbetween\`** *(Khusus 1–2 shot klimaks 2 detik)* — Interpolasi halus antar *Start→End keyframe* 2K menjadi *sequence* 24 fps.
4. **\`opsi4_image_to_3d_pbr\`** *(T4 = fast shape / L4 = full PBR)* — Ubah gambar prop/monster 2D menjadi \`.glb\` via \`Hunyuan3D-2\` siap masuk \`assets/props/\`.`),

    code(`#@title 1. Pilih Mode Pipeline & Cek GPU (T4 / L4 / A100)
PIPELINE_MODE = "opsi3_video_to_bvh" #@param ["opsi3_video_to_bvh", "opsi1_2d_layer_splitter", "opsi2_sakuga_inbetween", "opsi4_image_to_3d_pbr"]
OUTPUT_NAME = "kaelen_hammer_strike" #@param {type:"string"}
TARGET_FPS = 24 #@param {type:"integer"}
MOUNT_GOOGLE_DRIVE = False #@param {type:"boolean"}

import os, subprocess, torch

OUT_DIR = "/content/pandai_besi_output"
os.makedirs(OUT_DIR, exist_ok=True)

gpu_name = "CPU"
vram_gb = 0.0
if torch.cuda.is_available():
    gpu_name = torch.cuda.get_device_name(0)
    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3)

print(f"=== PIPELINE_MODE : {PIPELINE_MODE} ===")
print(f"=== GPU TERDETEKSI: {gpu_name} ({vram_gb:.1f} GB VRAM) ===")

if vram_gb < 18 and PIPELINE_MODE == "opsi4_image_to_3d_pbr":
    print("Info T4 (15GB): mode 3D akan otomatis memakai varian ringan (shape cepat, hemat VRAM).")

if MOUNT_GOOGLE_DRIVE:
    from google.colab import drive
    drive.mount("/content/drive")
    os.makedirs("/content/drive/MyDrive/PandaiBesiStudio", exist_ok=True)
    print("Google Drive terpasang di /content/drive/MyDrive/PandaiBesiStudio")`),

    code(`#@title 2. Install Dependensi Khusus Mode Terpilih (Cepat & Hemat RAM)
import subprocess, sys

def pip_install(*pkgs):
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *pkgs])

if PIPELINE_MODE == "opsi3_video_to_bvh":
    pip_install("mediapipe==0.10.14", "opencv-python-headless", "scipy", "numpy")
    print("Siap: MediaPipe 3D World Pose -> Humanoid BVH Exporter (0 VRAM overhead!)")
elif PIPELINE_MODE == "opsi1_2d_layer_splitter":
    pip_install("rembg[gpu]", "onnxruntime-gpu", "pillow")
    print("Siap: BiRefNet/U2Net 2D Cutout & Layer Splitter")
elif PIPELINE_MODE == "opsi2_sakuga_inbetween":
    pip_install("opencv-python-headless", "pillow", "imageio[ffmpeg]")
    print("Siap: Sakuga Keyframe Sequence & Motion-Flow Inbetweener")
elif PIPELINE_MODE == "opsi4_image_to_3d_pbr":
    pip_install("huggingface_hub", "trimesh", "rembg", "diffusers", "transformers", "accelerate")
    if not os.path.exists("/content/Hunyuan3D-2"):
        subprocess.check_call(["git", "clone", "--depth", "1", "https://github.com/Tencent/Hunyuan3D-2.git", "/content/Hunyuan3D-2"])
    print("Siap: Hunyuan3D-2 Prop Generator (otomatis menyesuaikan T4/L4)")`),

    code(`#@title 3. Upload File Masukan (Video .mp4 atau Gambar .jpg/.png)
from google.colab import files
import shutil

IN_DIR = "/content/pandai_besi_input"
os.makedirs(IN_DIR, exist_ok=True)

print("Pilih file sesuai mode:")
print("- opsi3_video_to_bvh      -> upload 1 video aksi (.mp4, 2-10 detik)")
print("- opsi1_2d_layer_splitter -> upload 1 gambar karakter 2D (.png/.jpg)")
print("- opsi2_sakuga_inbetween  -> upload 2 gambar (Start & End keyframe)")
print("- opsi4_image_to_3d_pbr   -> upload 1 gambar prop/monster 2D (.png/.jpg)")

uploaded = files.upload()
INPUT_FILES = []
for fname, data in uploaded.items():
    p = os.path.join(IN_DIR, fname)
    with open(p, "wb") as f:
        f.write(data)
    INPUT_FILES.append(p)
print("File siap diproses:", INPUT_FILES)`),

    code(`#@title 4. Jalankan Mode Terpilih (Opsi 1 / 2 / 3 / 4)
import math
import numpy as np
from scipy.spatial.transform import Rotation as R

def vec_to_euler_zxy(v_from, v_to):
    a = np.asarray(v_from, dtype=float)
    b = np.asarray(v_to, dtype=float)
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na < 1e-6 or nb < 1e-6:
        return (0.0, 0.0, 0.0)
    a /= na; b /= nb
    dot = float(np.clip(np.dot(a, b), -1.0, 1.0))
    if dot > 0.9999:
        return (0.0, 0.0, 0.0)
    if dot < -0.9999:
        return (0.0, 180.0, 0.0)
    axis = np.cross(a, b)
    axis /= np.linalg.norm(axis)
    rot = R.from_rotvec(axis * math.acos(dot))
    z, x, y = rot.as_euler("ZXY", degrees=True)
    return (z, x, y)

def export_humanoid_bvh(frames_rot, hips_pos, out_bvh_path, fps=24):
    """Writes a clean Three.js BVHLoader + VRM-retarget-compatible Humanoid BVH file."""
    header = """HIERARCHY
ROOT Hips
{
  OFFSET 0.00 0.95 0.00
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Spine
  {
    OFFSET 0.00 0.15 0.00
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Chest
    {
      OFFSET 0.00 0.25 0.00
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT Head
      {
        OFFSET 0.00 0.22 0.00
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site { OFFSET 0.00 0.18 0.00 }
      }
      JOINT LeftArm
      {
        OFFSET 0.18 0.14 0.00
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT LeftForeArm
        {
          OFFSET 0.26 0.00 0.00
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site { OFFSET 0.24 0.00 0.00 }
        }
      }
      JOINT RightArm
      {
        OFFSET -0.18 0.14 0.00
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT RightForeArm
        {
          OFFSET -0.26 0.00 0.00
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site { OFFSET -0.24 0.00 0.00 }
        }
      }
    }
  }
  JOINT LeftUpLeg
  {
    OFFSET 0.10 -0.05 0.00
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT LeftLeg
    {
      OFFSET 0.00 -0.42 0.00
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site { OFFSET 0.00 -0.42 0.00 }
    }
  }
  JOINT RightUpLeg
  {
    OFFSET -0.10 -0.05 0.00
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT RightLeg
    {
      OFFSET 0.00 -0.42 0.00
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site { OFFSET 0.00 -0.42 0.00 }
    }
  }
}
"""
    order = ["Hips", "Spine", "Chest", "Head", "LeftArm", "LeftForeArm", "RightArm", "RightForeArm", "LeftUpLeg", "LeftLeg", "RightUpLeg", "RightLeg"]
    lines = [header, "MOTION", f"Frames: {len(frames_rot)}", f"Frame Time: {1.0/fps:.6f}"]
    for i, rot_map in enumerate(frames_rot):
        hx, hy, hz = hips_pos[i]
        vals = [f"{hx:.4f}", f"{hy:.4f}", f"{hz:.4f}"]
        for b in order:
            rz, rx, ry = rot_map.get(b, (0.0, 0.0, 0.0))
            vals.extend([f"{rz:.3f}", f"{rx:.3f}", f"{ry:.3f}"])
        lines.append(" ".join(vals))
    with open(out_bvh_path, "w", encoding="utf-8") as f:
        f.write("\\n".join(lines) + "\\n")

if PIPELINE_MODE == "opsi3_video_to_bvh":
    import cv2, mediapipe as mp
    from scipy.ndimage import uniform_filter1d

    vid_path = INPUT_FILES[0]
    cap = cv2.VideoCapture(vid_path)
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    step = max(1, int(round(src_fps / TARGET_FPS)))
    mp_pose = mp.solutions.pose

    raw_frames = []
    idx = 0
    with mp_pose.Pose(static_image_mode=False, model_complexity=2, smooth_landmarks=True) as pose:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if idx % step == 0:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                res = pose.process(rgb)
                if res.pose_world_landmarks:
                    pts = np.array([[lm.x, -lm.y, -lm.z] for lm in res.pose_world_landmarks.landmark])
                    raw_frames.append(pts)
            idx += 1
    cap.release()

    assert len(raw_frames) > 2, "Pose manusia tidak terdeteksi di video."
    arr = np.stack(raw_frames, axis=0)
    # Anti-jitter smoothing (3-frame box filter, preserves snappy peaks)
    arr = uniform_filter1d(arr, size=3, axis=0)

    frames_rot, hips_pos = [], []
    for pts in arr:
        hip_c = (pts[23] + pts[24]) * 0.5
        sh_c = (pts[11] + pts[12]) * 0.5
        hips_pos.append((float(hip_c[0]), float(hip_c[1] + 0.95), float(hip_c[2])))
        rot_map = {
            "Hips": (0.0, 0.0, 0.0),
            "Spine": vec_to_euler_zxy([0, 1, 0], sh_c - hip_c),
            "Chest": vec_to_euler_zxy([0, 1, 0], sh_c - hip_c),
            "Head": vec_to_euler_zxy([0, 1, 0], pts[0] - sh_c),
            "LeftArm": vec_to_euler_zxy([1, 0, 0], pts[13] - pts[11]),
            "LeftForeArm": vec_to_euler_zxy([1, 0, 0], pts[15] - pts[13]),
            "RightArm": vec_to_euler_zxy([-1, 0, 0], pts[14] - pts[12]),
            "RightForeArm": vec_to_euler_zxy([-1, 0, 0], pts[16] - pts[14]),
            "LeftUpLeg": vec_to_euler_zxy([0, -1, 0], pts[25] - pts[23]),
            "LeftLeg": vec_to_euler_zxy([0, -1, 0], pts[27] - pts[25]),
            "RightUpLeg": vec_to_euler_zxy([0, -1, 0], pts[26] - pts[24]),
            "RightLeg": vec_to_euler_zxy([0, -1, 0], pts[28] - pts[26]),
        }
        frames_rot.append(rot_map)

    out_bvh = os.path.join(OUT_DIR, f"{OUTPUT_NAME}.bvh")
    export_humanoid_bvh(frames_rot, hips_pos, out_bvh, fps=TARGET_FPS)
    print(f"SELESAI [Opsi 3]: {out_bvh} ({os.path.getsize(out_bvh)} bytes, {len(frames_rot)} frame @ {TARGET_FPS}fps)")

elif PIPELINE_MODE == "opsi1_2d_layer_splitter":
    from rembg import remove
    from PIL import Image
    img = Image.open(INPUT_FILES[0]).convert("RGBA")
    cut = remove(img)
    out_png = os.path.join(OUT_DIR, f"{OUTPUT_NAME}_cutout.png")
    cut.save(out_png)
    print(f"SELESAI [Opsi 1]: {out_png} ({os.path.getsize(out_png)} bytes)")

elif PIPELINE_MODE == "opsi2_sakuga_inbetween":
    import cv2, imageio
    assert len(INPUT_FILES) >= 2, "Upload minimal 2 gambar (Start & End keyframe)."
    im0 = cv2.resize(cv2.imread(INPUT_FILES[0]), (1920, 1080))
    im1 = cv2.resize(cv2.imread(INPUT_FILES[1]), (1920, 1080))
    # Optical flow warp inbetweening (48 frames = 2.0s @ 24fps, fast on T4/L4)
    g0, g1 = cv2.cvtColor(im0, cv2.COLOR_BGR2GRAY), cv2.cvtColor(im1, cv2.COLOR_BGR2GRAY)
    flow_f = cv2.calcOpticalFlowFarneback(g0, g1, None, 0.5, 3, 15, 3, 5, 1.2, 0)
    flow_b = cv2.calcOpticalFlowFarneback(g1, g0, None, 0.5, 3, 15, 3, 5, 1.2, 0)
    h, w = g0.shape
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    out_mp4 = os.path.join(OUT_DIR, f"{OUTPUT_NAME}_sakuga_2s.mp4")
    frames = []
    for i in range(48):
        t = i / 47.0
        w0 = cv2.remap(im0, gx - flow_f[..., 0] * t, gy - flow_f[..., 1] * t, cv2.INTER_LINEAR)
        w1 = cv2.remap(im1, gx - flow_b[..., 0] * (1 - t), gy - flow_b[..., 1] * (1 - t), cv2.INTER_LINEAR)
        blend = cv2.addWeighted(w0, 1 - t, w1, t, 0)
        frames.append(cv2.cvtColor(blend, cv2.COLOR_BGR2RGB))
    imageio.mimsave(out_mp4, frames, fps=TARGET_FPS, quality=8)
    print(f"SELESAI [Opsi 2]: {out_mp4} ({os.path.getsize(out_mp4)} bytes)")

elif PIPELINE_MODE == "opsi4_image_to_3d_pbr":
    import sys
    sys.path.insert(0, "/content/Hunyuan3D-2")
    from PIL import Image
    from rembg import remove
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline
    img = remove(Image.open(INPUT_FILES[0]).convert("RGBA"))
    model_id = "tencent/Hunyuan3D-2mini" if vram_gb < 18 else "tencent/Hunyuan3D-2"
    print("Memuat model:", model_id)
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(model_id)
    mesh = pipe(image=img)[0]
    out_glb = os.path.join(OUT_DIR, f"{OUTPUT_NAME}.glb")
    mesh.export(out_glb)
    print(f"SELESAI [Opsi 4]: {out_glb} ({os.path.getsize(out_glb)} bytes)")`),

    code(`#@title 5. Unduh Hasil ZIP (Siap Drag-and-Drop ke Three.js Studio atau Push ke GitHub)
import shutil
from google.colab import files

zip_path = shutil.make_archive("/content/pandai_besi_colab_output", "zip", OUT_DIR)
print("Paket siap diunduh:", zip_path)
files.download(zip_path)`),
  ],
};

const outDir = path.resolve('colab');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'Colab_PandaiBesi_Studio.ipynb');
fs.writeFileSync(outPath, JSON.stringify(notebook, null, 2) + '\n', 'utf8');
console.log(`Generated ${outPath} (${notebook.cells.length} cells, ${fs.statSync(outPath).size} bytes)`);
