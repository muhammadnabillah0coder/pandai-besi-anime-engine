"""
Modular Colab Studio Operations (Python 3.10–3.13+ compatible, T4 / L4 / A100 / CPU).
Called directly from Colab_PandaiBesi_Studio.ipynb so updates arrive automatically via `git pull`.
"""
from __future__ import annotations

import math
import os
import subprocess
import sys

import numpy as np


def pip_ensure(*pkgs: str) -> None:
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *pkgs])


def _vec_euler_zxy(v_from, v_to, boost: float = 1.0) -> tuple[float, float, float]:
    from scipy.spatial.transform import Rotation as R

    a = np.asarray(v_from, dtype=float)
    b = np.asarray(v_to, dtype=float)
    na, nb = float(np.linalg.norm(a)), float(np.linalg.norm(b))
    if na < 1e-6 or nb < 1e-6:
        return (0.0, 0.0, 0.0)
    a /= na
    b /= nb
    dot = float(np.clip(np.dot(a, b), -1.0, 1.0))
    if dot > 0.9999:
        return (0.0, 0.0, 0.0)
    if dot < -0.9999:
        return (0.0, 180.0, 0.0)
    axis = np.cross(a, b)
    axis /= np.linalg.norm(axis)
    angle = min(math.pi * 0.96, math.acos(dot) * boost)
    z, x, y = R.from_rotvec(axis * angle).as_euler("ZXY", degrees=True)
    return (float(z), float(x), float(y))


def _write_humanoid_bvh(frames_rot, hips_pos, out_path: str, fps: int = 24) -> None:
    header = """HIERARCHY
ROOT Hips
{
  OFFSET 0.00 0.00 0.00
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
        End Site
        {
          OFFSET 0.00 0.18 0.00
        }
      }
      JOINT LeftArm
      {
        OFFSET 0.18 0.14 0.00
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT LeftForeArm
        {
          OFFSET 0.26 0.00 0.00
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET 0.24 0.00 0.00
          }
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
          End Site
          {
            OFFSET -0.24 0.00 0.00
          }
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
      End Site
      {
        OFFSET 0.00 -0.42 0.00
      }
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
      End Site
      {
        OFFSET 0.00 -0.42 0.00
      }
    }
  }
}"""
    order = [
        "Hips", "Spine", "Chest", "Head",
        "LeftArm", "LeftForeArm", "RightArm", "RightForeArm",
        "LeftUpLeg", "LeftLeg", "RightUpLeg", "RightLeg",
    ]
    lines = [header, "MOTION", f"Frames: {len(frames_rot)}", f"Frame Time: {1.0 / fps:.6f}"]
    for i, rmap in enumerate(frames_rot):
        hx, hy, hz = hips_pos[i]
        vals = [f"{hx:.4f}", f"{hy:.4f}", f"{hz:.4f}"]
        for b in order:
            rz, rx, ry = rmap.get(b, (0.0, 0.0, 0.0))
            vals.extend([f"{rz:.3f}", f"{rx:.3f}", f"{ry:.3f}"])
        lines.append(" ".join(vals))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def run_video_to_bvh(
    video_paths: list[str],
    out_dir: str,
    motion_name: str = "kaelen_strike",
    target_fps: int = 24,
    smooth_window: int = 3,
    snappy_boost: float = 1.15,
) -> list[str]:
    """Extract Humanoid BVH from video(s) using pure-PyTorch YOLO11-Pose (Python 3.13 safe!)."""
    pip_ensure("ultralytics", "opencv-python-headless", "scipy")
    import cv2
    from scipy.ndimage import uniform_filter1d
    from ultralytics import YOLO

    model = YOLO("yolo11n-pose.pt")
    outputs: list[str] = []

    # COCO-17 indices:
    # 0=nose, 5=LSh, 6=RSh, 7=LElbow, 8=RElbow, 9=LWrist, 10=RWrist, 11=LHip, 12=RHip, 13=LKnee, 14=RKnee, 15=LAnkle, 16=RAnkle
    for vi, vid_path in enumerate(video_paths):
        cap = cv2.VideoCapture(vid_path)
        src_fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
        step = max(1, int(round(src_fps / target_fps)))
        raw_pts = []
        fi = 0
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if fi % step == 0:
                h, w = frame.shape[:2]
                res = model.predict(frame, verbose=False, conf=0.25)[0]
                if res.keypoints is not None and len(res.keypoints.xy) > 0:
                    # Pick largest person bounding box
                    xy = res.keypoints.xy[0].cpu().numpy()
                    if xy.shape[0] >= 17:
                        # Convert image pixel coords -> normalized 3D camera-facing space (x right, y up, z depth heuristic)
                        norm = np.zeros((17, 3), dtype=float)
                        norm[:, 0] = (xy[:, 0] / max(1, w) - 0.5) * 2.0
                        norm[:, 1] = -(xy[:, 1] / max(1, h) - 0.5) * 2.0 * (h / max(1, w))
                        # Subtle depth cue for arms/legs to avoid gimbal singularity
                        norm[:, 2] = 0.05
                        raw_pts.append(norm)
            fi += 1
        cap.release()

        if len(raw_pts) < 2:
            print(f"[2A SKIP] Pose tidak terdeteksi di {vid_path}")
            continue

        arr = np.stack(raw_pts, axis=0)
        if smooth_window > 1 and len(arr) >= smooth_window:
            arr = uniform_filter1d(arr, size=int(smooth_window), axis=0)

        # Normalize hip origin to frame 0 so character stays grounded at stage origin
        hip0 = (arr[0, 11] + arr[0, 12]) * 0.5
        frames_rot, hips_pos = [], []
        for pts in arr:
            hip_c = (pts[11] + pts[12]) * 0.5
            sh_c = (pts[5] + pts[6]) * 0.5
            rel_h = hip_c - hip0
            hips_pos.append((float(rel_h[0]), float(rel_h[1] + 0.95), float(rel_h[2])))
            frames_rot.append({
                "Hips": (0.0, 0.0, 0.0),
                "Spine": _vec_euler_zxy([0, 1, 0], sh_c - hip_c, snappy_boost),
                "Chest": _vec_euler_zxy([0, 1, 0], sh_c - hip_c, 1.0),
                "Head": _vec_euler_zxy([0, 1, 0], pts[0] - sh_c, 1.0),
                "LeftArm": _vec_euler_zxy([1, 0, 0], pts[7] - pts[5], snappy_boost),
                "LeftForeArm": _vec_euler_zxy([1, 0, 0], pts[9] - pts[7], snappy_boost),
                "RightArm": _vec_euler_zxy([-1, 0, 0], pts[8] - pts[6], snappy_boost),
                "RightForeArm": _vec_euler_zxy([-1, 0, 0], pts[10] - pts[8], snappy_boost),
                "LeftUpLeg": _vec_euler_zxy([0, -1, 0], pts[13] - pts[11], 1.0),
                "LeftLeg": _vec_euler_zxy([0, -1, 0], pts[15] - pts[13], 1.0),
                "RightUpLeg": _vec_euler_zxy([0, -1, 0], pts[14] - pts[12], 1.0),
                "RightLeg": _vec_euler_zxy([0, -1, 0], pts[16] - pts[14], 1.0),
            })

        stem = motion_name if len(video_paths) == 1 else f"{motion_name}_{vi + 1:02d}"
        out_bvh = os.path.join(out_dir, "motions", f"{stem}.bvh")
        _write_humanoid_bvh(frames_rot, hips_pos, out_bvh, fps=target_fps)
        print(f"[2A OK] {out_bvh} ({os.path.getsize(out_bvh)} bytes, {len(frames_rot)} frames @ {target_fps}fps)")
        outputs.append(out_bvh)
    return outputs


def run_cutout_cleaner(
    image_paths: list[str],
    out_dir: str,
    char_name: str = "elara_cutout",
    method: str = "rembg_auto",
    output_size: int = 1024,
) -> list[str]:
    from PIL import Image

    if method == "rembg_auto":
        pip_ensure("rembg", "onnxruntime", "pillow")
        from rembg import remove

    outputs: list[str] = []
    os.makedirs(os.path.join(out_dir, "settei"), exist_ok=True)
    for idx, p in enumerate(image_paths):
        stem = char_name if len(image_paths) == 1 else f"{char_name}_{idx + 1:02d}"
        out_png = os.path.join(out_dir, "settei", f"{stem}.png")
        if method == "rembg_auto":
            im = Image.open(p).convert("RGBA")
            im.thumbnail((output_size, output_size), Image.Resampling.LANCZOS)
            canvas = Image.new("RGBA", (output_size, output_size), (0, 0, 0, 0))
            cut = remove(im)
            canvas.paste(cut, ((output_size - cut.width) // 2, (output_size - cut.height) // 2), cut)
            canvas.save(out_png)
        else:
            vf = (
                f"scale={output_size}:{output_size}:force_original_aspect_ratio=decrease,"
                f"pad={output_size}:{output_size}:(ow-iw)/2:(oh-ih)/2:color=#00FF00,"
                f"format=rgba,colorkey=0x00FF00:0.28:0.06,despill=green"
            )
            subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", p, "-vf", vf, "-frames:v", "1", out_png])
        print(f"[2B OK] {out_png} ({os.path.getsize(out_png)} bytes)")
        outputs.append(out_png)
    return outputs


def run_image_to_3d(
    image_paths: list[str],
    out_dir: str,
    prop_name: str = "iron_golem_hd",
    active_profile: str = "T4_15GB",
    model_tier: str = "auto",
    auto_remove_bg: bool = True,
) -> list[str]:
    pip_ensure("huggingface_hub", "trimesh", "rembg", "onnxruntime", "diffusers", "transformers", "accelerate", "einops", "omegaconf")
    if not os.path.exists("/content/Hunyuan3D-2"):
        subprocess.check_call(["git", "clone", "--depth", "1", "https://github.com/Tencent/Hunyuan3D-2.git", "/content/Hunyuan3D-2"])
    if "/content/Hunyuan3D-2" not in sys.path:
        sys.path.insert(0, "/content/Hunyuan3D-2")

    from PIL import Image
    from rembg import remove
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

    use_mini = (model_tier == "hunyuan3d_2mini_t4") or (model_tier == "auto" and active_profile in ("T4_15GB", "CPU_ONLY"))
    model_id = "tencent/Hunyuan3D-2mini" if use_mini else "tencent/Hunyuan3D-2"
    print(f"[2D] Loading {model_id} (profile={active_profile})...")
    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(model_id)

    outputs: list[str] = []
    os.makedirs(os.path.join(out_dir, "props"), exist_ok=True)
    for idx, p in enumerate(image_paths):
        im = Image.open(p).convert("RGBA")
        if auto_remove_bg:
            im = remove(im)
        mesh = pipe(image=im)[0]
        stem = prop_name if len(image_paths) == 1 else f"{prop_name}_{idx + 1:02d}"
        out_glb = os.path.join(out_dir, "props", f"{stem}.glb")
        mesh.export(out_glb)
        print(f"[2D OK] {out_glb} ({os.path.getsize(out_glb)} bytes)")
        outputs.append(out_glb)
    return outputs
