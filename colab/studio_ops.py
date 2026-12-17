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


def _normalize_trimesh(
    mesh,
    target_height: float = 3.85,
    max_faces: int = 20000,
    rotate_y_deg: float = 0.0,
):
    import trimesh

    if isinstance(mesh, trimesh.Scene):
        geoms = list(mesh.dump())
        mesh = trimesh.util.concatenate(geoms) if len(geoms) > 1 else geoms[0]

    if max_faces > 0 and hasattr(mesh, "faces") and len(mesh.faces) > max_faces:
        try:
            mesh = mesh.simplify_quadric_decimation(face_count=max_faces)
        except Exception as exc:
            print(f"[2D WARN] decimation skipped ({exc}), keeping {len(mesh.faces)} faces")

    if abs(rotate_y_deg) > 1e-3:
        rad = math.radians(rotate_y_deg)
        rot = trimesh.transformations.rotation_matrix(rad, [0.0, 1.0, 0.0])
        mesh.apply_transform(rot)

    bounds = mesh.bounds
    cx = (bounds[0, 0] + bounds[1, 0]) * 0.5
    cz = (bounds[0, 2] + bounds[1, 2]) * 0.5
    min_y = bounds[0, 1]
    mesh.apply_translation([-cx, -min_y, -cz])

    h = float(mesh.bounds[1, 1] - mesh.bounds[0, 1])
    if h > 1e-5 and target_height > 0:
        mesh.apply_scale(target_height / h)

    return mesh


def _ensure_hunyuan3d(model_id: str):
    import torch

    core_pkgs = [
        "huggingface_hub<1.0",
        "trimesh",
        "pymeshlab",
        "rembg",
        "onnxruntime",
        "diffusers==0.31.0",
        "transformers==4.46.3",
        "accelerate",
        "einops",
        "omegaconf",
        "scikit-image",
        "opencv-python-headless",
        "pyyaml",
        "pygltflib",
        "timm",
    ]
    pip_ensure(*core_pkgs)
    for mod_prefix in ("huggingface_hub", "diffusers", "transformers", "hy3dgen"):
        for k in list(sys.modules):
            if k == mod_prefix or k.startswith(mod_prefix + "."):
                del sys.modules[k]
    for opt in ("fast-simplification",):
        try:
            pip_ensure(opt)
        except Exception as exc:
            print(f"[2D INFO] optional package {opt} skipped: {exc}")

    if not os.path.exists("/content/Hunyuan3D-2"):
        subprocess.check_call(["git", "clone", "--depth", "1", "https://github.com/Tencent/Hunyuan3D-2.git", "/content/Hunyuan3D-2"])
    if "/content/Hunyuan3D-2" not in sys.path:
        sys.path.insert(0, "/content/Hunyuan3D-2")

    os.environ.setdefault("HF_HUB_ENABLE_HF_TRANSFER", "0")
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

    pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(model_id)
    if torch.cuda.is_available() and hasattr(pipe, "to"):
        moved = pipe.to("cuda")
        if moved is not None:
            pipe = moved
    return pipe


def run_image_to_3d(
    image_paths: list[str],
    out_dir: str,
    prop_name: str = "iron_golem_hd",
    active_profile: str = "T4_15GB",
    model_tier: str = "auto",
    auto_remove_bg: bool = True,
    target_height: float = 3.85,
    max_faces: int = 20000,
    rotate_y_deg: float = 0.0,
    output_names: list[str] | None = None,
    pipe=None,
) -> list[str]:
    use_mini = (model_tier == "hunyuan3d_2mini_t4") or (model_tier == "auto" and active_profile in ("T4_15GB", "CPU_ONLY"))
    model_id = "tencent/Hunyuan3D-2mini" if use_mini else "tencent/Hunyuan3D-2"

    if pipe is None:
        print(f"[2D] Loading {model_id} (profile={active_profile})...")
        pipe = _ensure_hunyuan3d(model_id)

    from PIL import Image
    from rembg import remove

    outputs: list[str] = []
    os.makedirs(os.path.join(out_dir, "props"), exist_ok=True)
    for idx, p in enumerate(image_paths):
        im = Image.open(p).convert("RGBA")
        if auto_remove_bg:
            im = remove(im)
        raw_mesh = pipe(image=im)[0]
        mesh = _normalize_trimesh(
            raw_mesh,
            target_height=target_height,
            max_faces=max_faces,
            rotate_y_deg=rotate_y_deg,
        )
        if output_names and idx < len(output_names):
            stem = output_names[idx]
        else:
            stem = prop_name if len(image_paths) == 1 else f"{prop_name}_{idx + 1:02d}"
        out_glb = os.path.join(out_dir, "props", f"{stem}.glb")
        mesh.export(out_glb)
        print(
            f"[2D OK] {out_glb} ({os.path.getsize(out_glb)} bytes, "
            f"verts={len(mesh.vertices)}, faces={len(mesh.faces)}, bounds={np.round(mesh.bounds, 3).tolist()})"
        )
        outputs.append(out_glb)
    return outputs


def _render_props_preview(glb_paths: list[str], out_png: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    import trimesh

    n = len(glb_paths)
    fig = plt.figure(figsize=(12, 6 * max(1, (n + 1) // 2)), facecolor="#1E2028")
    for idx, gp in enumerate(glb_paths):
        mesh = trimesh.load(gp, force="mesh")
        if len(mesh.faces) > 3500:
            try:
                mesh = mesh.simplify_quadric_decimation(face_count=3500)
            except Exception:
                pass
        verts = mesh.vertices
        faces = mesh.faces[:3500]
        ax = fig.add_subplot((n + 1) // 2, 2, idx + 1, projection="3d", facecolor="#252834")
        poly = Poly3DCollection(verts[faces], alpha=0.92, facecolor="#5C6B7E", edgecolor="#262936", linewidths=0.15)
        ax.add_collection3d(poly)
        b = mesh.bounds
        span = max(0.2, float(np.max(b[1] - b[0])) * 0.6)
        c = (b[0] + b[1]) * 0.5
        ax.set_xlim(c[0] - span, c[0] + span)
        ax.set_ylim(c[2] - span, c[2] + span)
        ax.set_zlim(c[1] - span, c[1] + span)
        ax.view_init(elev=12, azim=-70)
        ax.set_title(f"{os.path.basename(gp)} ({len(mesh.faces)}f)", color="#EAECEF", fontsize=11)
        ax.set_xlabel("X", color="#9CA3AF")
        ax.set_ylabel("Z", color="#9CA3AF")
        ax.set_zlabel("Y", color="#9CA3AF")
    plt.tight_layout()
    plt.savefig(out_png, dpi=130)
    plt.close(fig)
    print(f"[PREVIEW OK] {out_png} ({os.path.getsize(out_png)} bytes)")


def run_episode1_a100_pack(repo_dir: str, out_dir: str, active_profile: str = "A100_40GB") -> dict:
    """Batch-generate Episode 1 2D cutouts + Hunyuan3D-2 Full 3D props on active A100."""
    inp = os.path.join(repo_dir, "assets", "samples", "colab_inputs")
    cutouts = []
    cutouts.extend(run_cutout_cleaner([os.path.join(inp, "elara_front.jpg")], out_dir, char_name="elara_cutout", method="rembg_auto", output_size=1024))
    cutouts.extend(run_cutout_cleaner([os.path.join(inp, "vargas_front.jpg")], out_dir, char_name="vargas_cutout", method="rembg_auto", output_size=1024))

    model_id = "tencent/Hunyuan3D-2mini" if active_profile in ("T4_15GB", "CPU_ONLY") else "tencent/Hunyuan3D-2"
    print(f"[PACK] Loading {model_id} once for 4 props...")
    pipe = _ensure_hunyuan3d(model_id)

    specs = [
        ("iron_golem_front.jpg", "iron_golem", 3.85, 22000),
        ("kaelen_hammer_front.jpg", "kaelen_hammer", 0.65, 8000),
        ("father_sword_front.jpg", "father_sword", 1.10, 8000),
        ("rusty_sword_front.jpg", "rusty_sword", 1.00, 8000),
    ]
    glbs = []
    for fname, pname, h, mf in specs:
        res = run_image_to_3d(
            [os.path.join(inp, fname)],
            out_dir,
            prop_name=pname,
            active_profile=active_profile,
            target_height=h,
            max_faces=mf,
            pipe=pipe,
        )
        glbs.extend(res)

    preview_png = os.path.join(out_dir, "props", "props_preview.png")
    try:
        _render_props_preview(glbs, preview_png)
    except Exception as exc:
        print(f"[PREVIEW WARN] {exc}")

    print("PACK_DONE:", {"cutouts": cutouts, "glbs": glbs, "preview": preview_png})
    return {"cutouts": cutouts, "glbs": glbs, "preview": preview_png}


def run_episode1_mega_pack(repo_dir: str, out_dir: str, active_profile: str = "A100_40GB") -> dict:
    """Batch 2 on A100: 3 new Hunyuan3D-2 props + 5 multi-angle cutouts + 3 BVH motion clips."""
    inp = os.path.join(repo_dir, "assets", "samples", "colab_inputs")
    samples = os.path.join(repo_dir, "assets", "samples")

    # 1. Multi-angle 2D RGBA cutouts via Rembg
    cutout_specs = [
        ("kaelen_front.jpg", "kaelen_front"),
        ("kaelen_three_quarter.jpg", "kaelen_three_quarter"),
        ("kaelen_bust.jpg", "kaelen_bust"),
        ("elara_three_quarter.jpg", "elara_three_quarter"),
        ("vargas_three_quarter.jpg", "vargas_three_quarter"),
    ]
    cutouts = []
    for fn, cname in cutout_specs:
        src_p = os.path.join(inp, fn)
        if os.path.exists(src_p):
            cutouts.extend(run_cutout_cleaner([src_p], out_dir, char_name=cname, method="rembg_auto", output_size=1024))

    # 2. Additional BVH motion library via YOLO11-Pose
    motion_specs = [
        ("mocap_walk_4s.mp4", "kaelen_walk"),
        ("mocap_stance_4s.mp4", "vargas_stance"),
        ("mocap_dodge_4s.mp4", "kaelen_dodge"),
    ]
    motions = []
    for fn, mname in motion_specs:
        src_v = os.path.join(samples, fn)
        if os.path.exists(src_v):
            motions.extend(run_video_to_bvh([src_v], out_dir, motion_name=mname, target_fps=24))

    # 3. 3 new Hunyuan3D-2 Full 3D props
    model_id = "tencent/Hunyuan3D-2mini" if active_profile in ("T4_15GB", "CPU_ONLY") else "tencent/Hunyuan3D-2"
    print(f"[MEGA PACK] Loading {model_id} for 3 props...")
    pipe = _ensure_hunyuan3d(model_id)

    prop_specs = [
        ("guild_shield_front.jpg", "guild_shield", 0.85, 8000),
        ("smithy_anvil_front.jpg", "smithy_anvil", 0.95, 10000),
        ("coin_pouch_front.jpg", "coin_pouch", 0.35, 5000),
    ]
    glbs = []
    for fn, pname, h, mf in prop_specs:
        src_p = os.path.join(inp, fn)
        if os.path.exists(src_p):
            glbs.extend(
                run_image_to_3d(
                    [src_p],
                    out_dir,
                    prop_name=pname,
                    active_profile=active_profile,
                    target_height=h,
                    max_faces=mf,
                    pipe=pipe,
                )
            )

    preview_png = os.path.join(out_dir, "props", "props_mega_preview.png")
    try:
        _render_props_preview(glbs, preview_png)
    except Exception as exc:
        print(f"[PREVIEW WARN] {exc}")

    res = {"cutouts": cutouts, "motions": motions, "glbs": glbs, "preview": preview_png}
    print("MEGA_PACK_DONE:", res)
    return res


def run_episode1_final_a100_pack(repo_dir: str, out_dir: str, active_profile: str = "A100_40GB") -> dict:
    """Batch 3 on A100: 3 remaining cutouts + 4 true 60fps BVH clips + 5 Hunyuan3D-2 GLBs (3D cast + broken sword + action golem)."""
    inp = os.path.join(repo_dir, "assets", "samples", "colab_inputs")
    samples = os.path.join(repo_dir, "assets", "samples")

    cutouts = []
    for fn, cname in [
        ("elara_back.jpg", "elara_back"),
        ("vargas_bust.jpg", "vargas_bust"),
        ("kaelen_action_pose.jpg", "kaelen_action_pose"),
    ]:
        src_p = os.path.join(inp, fn)
        if os.path.exists(src_p):
            cutouts.extend(run_cutout_cleaner([src_p], out_dir, char_name=cname, method="rembg_auto", output_size=1024))

    motions60 = []
    for fn, mname in [
        ("mocap_forge_60fps.mp4", "kaelen_forge_60fps"),
        ("mocap_run_60fps.mp4", "kaelen_run_60fps"),
        ("mocap_slash_60fps.mp4", "vargas_slash_60fps"),
        ("mocap_slam_60fps.mp4", "golem_slam_60fps"),
    ]:
        src_v = os.path.join(samples, fn)
        if os.path.exists(src_v):
            motions60.extend(run_video_to_bvh([src_v], out_dir, motion_name=mname, target_fps=60))

    model_id = "tencent/Hunyuan3D-2mini" if active_profile in ("T4_15GB", "CPU_ONLY") else "tencent/Hunyuan3D-2"
    print(f"[FINAL A100 PACK] Loading {model_id} for 5 GLBs...")
    pipe = _ensure_hunyuan3d(model_id)

    prop_specs = [
        ("iron_golem_action_front.jpg", "iron_golem_action", 3.85, 22000),
        ("broken_vargas_sword_front.jpg", "broken_vargas_sword", 0.65, 6000),
        ("kaelen_front.jpg", "kaelen_3d", 1.75, 14000),
        ("vargas_front.jpg", "vargas_3d", 1.85, 14000),
        ("elara_front.jpg", "elara_3d", 1.68, 14000),
    ]
    glbs = []
    for fn, pname, h, mf in prop_specs:
        src_p = os.path.join(inp, fn)
        if os.path.exists(src_p):
            glbs.extend(
                run_image_to_3d(
                    [src_p],
                    out_dir,
                    prop_name=pname,
                    active_profile=active_profile,
                    target_height=h,
                    max_faces=mf,
                    pipe=pipe,
                )
            )

    preview_png = os.path.join(out_dir, "props", "props_final_preview.png")
    try:
        _render_props_preview(glbs, preview_png)
    except Exception as exc:
        print(f"[PREVIEW WARN] {exc}")

    res = {"cutouts": cutouts, "motions60": motions60, "glbs": glbs, "preview": preview_png}
    print("FINAL_A100_PACK_DONE:", res)
    return res
