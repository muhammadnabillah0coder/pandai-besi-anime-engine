/**
 * Deterministic Cel-Satsuei Scene Director (Blueprint §5.2):
 * Evaluates an entire Three.js scene strictly as a pure function of (shot, frameIndex).
 * Zero clock.getDelta() drift — frame N always produces the exact same pixels.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  camTime,
  charTime,
  evalKeyframedPose,
  impactFlashStrength,
  isSmear,
  mulberry32,
  sampleBlinkState,
  sampleDiscreteViseme,
  seedFromCut,
} from './timing.js';
import { applyCameraToThree } from './camera-rig.js';
import { createBijutsuStage } from '../stage/multiplane.js';
import { createCutoutActor } from '../stage/cutout-actor.js';
import { createBvhRigActor } from '../stage/bvh-rig-actor.js';
import { createVrmActor } from '../stage/vrm-actor.js';
import { createShiageCelMaterial } from '../shaders/shiage-cel.js';
import { attachColoredOutlines } from '../shaders/outline.js';
import { createSatsueiComposer } from '../satsuei/composer.js';

function createDustParticles(count = 45, seed = 777) {
  const rng = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const baseData = [];
  for (let i = 0; i < count; i++) {
    const bx = (rng() - 0.5) * 9.0;
    const by = rng() * 4.5 + 0.2;
    const bz = (rng() - 0.5) * 3.5 + 0.6;
    const vx = (rng() - 0.3) * 0.45;
    const vy = (rng() - 0.4) * 0.18;
    positions[i * 3] = bx;
    positions[i * 3 + 1] = by;
    positions[i * 3 + 2] = bz;
    baseData.push({ bx, by, bz, vx, vy });
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: new THREE.Color('#FFE8B8'),
    size: 0.055,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    toneMapped: false,
  });
  const points = new THREE.Points(geom, mat);
  points.name = 'Satsuei_Dust';
  points.renderOrder = 30;
  return {
    points,
    seek(tCam) {
      const attr = geom.attributes.position;
      for (let i = 0; i < count; i++) {
        const d = baseData[i];
        attr.setXYZ(i, d.bx + d.vx * tCam, d.by + d.vy * tCam, d.bz);
      }
      attr.needsUpdate = true;
    },
  };
}

function createShockwaveRing() {
  const group = new THREE.Group();
  const ringGeom = new THREE.RingGeometry(0.45, 0.56, 48);
  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFC64D'),
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ring = new THREE.Mesh(ringGeom, ringMat);
  ring.renderOrder = 25;
  group.add(ring);

  // Subtle radial golden anime impact lines
  const linesMat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#FFF2C2'),
    transparent: true,
    opacity: 0.0,
    toneMapped: false,
  });
  const linePos = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const r0 = 0.25 + (i % 3) * 0.12;
    const r1 = 2.6 + (i % 2) * 0.8;
    linePos.push(Math.cos(a) * r0, Math.sin(a) * r0, 0.01);
    linePos.push(Math.cos(a) * r1, Math.sin(a) * r1, 0.01);
  }
  const lineGeom = new THREE.BufferGeometry();
  lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  const lines = new THREE.LineSegments(lineGeom, linesMat);
  lines.renderOrder = 26;
  group.add(lines);

  return {
    group,
    seek(frameIndex, impactSpec) {
      if (!impactSpec || frameIndex < impactSpec.startFrame) {
        group.visible = false;
        return;
      }
      const dt = frameIndex - impactSpec.startFrame;
      if (dt > 18) {
        group.visible = false;
        return;
      }
      group.visible = true;
      const loc = impactSpec.location || [1.1, 2.35, 0.2];
      group.position.set(loc[0], loc[1], loc[2]);
      const p = dt / 18;
      const scl = 0.4 + Math.pow(p, 0.55) * 3.4;
      ring.scale.setScalar(scl);
      ringMat.opacity = Math.max(0, 1.0 - p * 1.1);
      lines.scale.setScalar(0.6 + p * 1.4);
      linesMat.opacity = dt <= 5 ? Math.max(0, 0.95 - dt * 0.18) : 0;
    },
  };
}

export async function createAnimeEngine({
  canvas,
  width = 1920,
  height = 1080,
  shotlist,
  palette,
  colorScript,
  assetBase = './',
}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#23202A');

  const camera = new THREE.PerspectiveCamera(24, width / height, 0.1, 80);

  // 1. Multi-plane Bijutsu Stages (Plaza default + Guild Hall / Smithy / Street)
  const plazaStage = await createBijutsuStage([
    { name: 'sky', url: `${assetBase}bijutsu/plaza/sky.webp`, x: 0, y: 2.8, z: -7.5, width: 14.5, height: 8.2, renderOrder: 0 },
    { name: 'mid', url: `${assetBase}bijutsu/plaza/mid.webp`, x: 0, y: 2.0, z: -2.2, width: 10.5, height: 4.9, renderOrder: 1 },
    { name: 'fg', url: `${assetBase}bijutsu/plaza/fg.png`, x: 0, y: 1.8, z: 2.0, width: 5.4, height: 3.1, transparent: true, opacity: 0.72, renderOrder: 28 },
  ]);
  scene.add(plazaStage);

  const stageGroups = new Map([['plaza', plazaStage]]);
  const EXTRA_STAGE_SPECS = {
    guild_hall: `${assetBase}bijutsu/guild_hall/mid.webp`,
    smithy: `${assetBase}bijutsu/smithy/mid.webp`,
    street: `${assetBase}bijutsu/street/mid.webp`,
  };
  async function ensureStage(stageId) {
    if (!stageId || stageGroups.has(stageId)) return;
    const url = EXTRA_STAGE_SPECS[stageId];
    if (!url) return;
    const st = await createBijutsuStage([
      { name: `${stageId}_bg`, url, x: 0, y: 1.9, z: -2.6, width: 11.8, height: 6.64, renderOrder: 0 },
    ]);
    st.visible = false;
    scene.add(st);
    stageGroups.set(stageId, st);
  }

  // 2. 3D Cel-Shaded Iron Golem Prop + Colored Outline (#262936, NOT #000000)
  const gltfLoader = new GLTFLoader();
  const golemGltf = await gltfLoader.loadAsync(`${assetBase}props/iron_golem.glb`);
  const golemGroup = new THREE.Group();
  golemGroup.name = 'IronGolem_3D';
  const golemScene = golemGltf.scene;
  const golemPal = palette.characters.iron_golem;
  const celMats = [];
  golemScene.traverse((child) => {
    if (!child.isMesh) return;
    if (!child.geometry.attributes.normal) {
      child.geometry.computeVertexNormals();
    }
    const celMat = createShiageCelMaterial({
      baseColor: golemPal.armorBase,
      shadowColor: golemPal.armorShadow,
      rimColor: golemPal.rimHex,
      threshold: 0.44,
    });
    child.material = celMat;
    celMats.push(celMat);
  });
  attachColoredOutlines(golemScene, { lineColor: golemPal.lineArmor, thickness: 0.022 });
  golemGroup.add(golemScene);

  // Glowing Amber Chest Core inside Golem
  const coreMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 20, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(golemPal.coreGlow), toneMapped: false })
  );
  coreMesh.position.set(0, 2.52, 0.44);
  golemGroup.add(coreMesh);
  scene.add(golemGroup);

  // 3. Layered 2D Cutout Actors (Kaelen Dialogue Portrait + Kaelen Sakuga Action)
  const kaelenDialogue = await createCutoutActor({
    name: 'Kaelen_Dialogue',
    baseUrl: `${assetBase}settei/kaelen/portrait_base.png`,
    width: 2.4,
    height: 2.4,
    mouthUrls: [
      `${assetBase}settei/kaelen/mouth_0.png`,
      `${assetBase}settei/kaelen/mouth_1.png`,
      `${assetBase}settei/kaelen/mouth_2.png`,
    ],
    eyeUrls: [
      `${assetBase}settei/kaelen/eye_0.png`,
      `${assetBase}settei/kaelen/eye_1.png`,
      `${assetBase}settei/kaelen/eye_2.png`,
    ],
  });
  scene.add(kaelenDialogue.root);

  const kaelenAction = await createCutoutActor({
    name: 'Kaelen_Action',
    baseUrl: `${assetBase}settei/kaelen/action_body.png`,
    width: 2.05,
    height: 2.05,
    smearUrl: `${assetBase}settei/kaelen/smear_arc.png`,
  });
  scene.add(kaelenAction.root);

  // 3B. Articulated 3D Cel-Shaded BVH Skeleton Actor (from Colab Opsi 3)
  let bvhRigActor = null;
  try {
    bvhRigActor = await createBvhRigActor({
      bvhUrl: `${assetBase}motions/kaelen_strike.bvh`,
      palette,
      assetBase,
    });
    bvhRigActor.root.visible = false;
    scene.add(bvhRigActor.root);
  } catch (err) {
    console.error('Failed to load BVH rig actor:', err);
    bvhRigActor = null;
  }

  // 3C. Secondary 2D Character Cast Cutouts & Stage 3D Prop Library (lazy-cached by shotlist)
  const CAST_URLS = {
    elara_front: `${assetBase}settei/elara/front_cutout.png`,
    elara_34: `${assetBase}settei/elara/three_quarter_cutout.png`,
    elara_back: `${assetBase}settei/elara/back_cutout.png`,
    vargas_front: `${assetBase}settei/vargas/front_cutout.png`,
    vargas_34: `${assetBase}settei/vargas/three_quarter_cutout.png`,
    vargas_bust: `${assetBase}settei/vargas/bust_cutout.png`,
    kaelen_front: `${assetBase}settei/kaelen/front_cutout.png`,
    kaelen_34: `${assetBase}settei/kaelen/three_quarter_cutout.png`,
    kaelen_bust: `${assetBase}settei/kaelen/bust_cutout.png`,
    kaelen_action_pose: `${assetBase}settei/kaelen/action_pose_cutout.png`,
  };
  const castSprites = new Map();
  const texLoader = new THREE.TextureLoader();

  async function ensureCast(id) {
    if (!id || castSprites.has(id) || !CAST_URLS[id]) return;
    const tex = await texLoader.loadAsync(CAST_URLS[id]);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.3),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, depthWrite: true, side: THREE.DoubleSide })
    );
    mesh.name = `Cast_${id}`;
    mesh.renderOrder = 14;
    mesh.visible = false;
    scene.add(mesh);
    castSprites.set(id, mesh);
  }

  const PROP_PALETTES = {
    guild_shield: { base: '#7B5434', shadow: '#4B3222', rim: '#FFE0A3', line: '#2C201D' },
    smithy_anvil: { base: '#5E6673', shadow: '#2E3440', rim: '#FFD28E', line: '#262936' },
    father_sword: { base: '#C8D2DE', shadow: '#6E7A8E', rim: '#FFE7A8', line: '#262936' },
    rusty_sword: { base: '#7A5442', shadow: '#462D24', rim: '#E8A878', line: '#2C201D' },
    broken_vargas_sword: { base: '#BCC7D6', shadow: '#606B7E', rim: '#FFE7A8', line: '#262936' },
    coin_pouch: { base: '#8B5A38', shadow: '#4F3120', rim: '#FFD28E', line: '#2C201D' },
    iron_golem_action: { base: golemPal.armorBase, shadow: golemPal.armorShadow, rim: golemPal.rimHex, line: golemPal.lineArmor },
    kaelen_3d: { base: palette.characters.kaelen.apronBase, shadow: palette.characters.kaelen.apronShadow, rim: palette.characters.kaelen.rimHex, line: palette.characters.kaelen.lineCostume },
    vargas_3d: { base: '#C6CED8', shadow: '#6E788A', rim: '#FFE0A3', line: '#262936' },
    elara_3d: { base: '#4D7354', shadow: '#2E4735', rim: '#FFE0A3', line: '#2C201D' },
  };
  const propLibrary = new Map();

  async function ensureProp(id) {
    if (!id || propLibrary.has(id) || !PROP_PALETTES[id]) return;
    const gltf = await gltfLoader.loadAsync(`${assetBase}props/${id}.glb`);
    const root = new THREE.Group();
    root.name = `Prop3D_${id}`;
    const pal = PROP_PALETTES[id];
    const mat = createShiageCelMaterial({
      baseColor: pal.base,
      shadowColor: pal.shadow,
      rimColor: pal.rim,
      threshold: 0.45,
    });
    celMats.push(mat);
    gltf.scene.traverse((child) => {
      if (!child.isMesh) return;
      if (!child.geometry.attributes.normal) child.geometry.computeVertexNormals();
      child.material = mat;
    });
    attachColoredOutlines(gltf.scene, { lineColor: pal.line, thickness: 0.015 });
    root.add(gltf.scene);
    root.visible = false;
    scene.add(root);
    propLibrary.set(id, root);
  }

  async function preloadForShotlist(sl) {
    const tasks = [];
    for (const s of sl?.shots || []) {
      if (s.stage) tasks.push(ensureStage(s.stage));
      if (s.bvhUrl && bvhRigActor) tasks.push(bvhRigActor.preloadMotion(`${assetBase}${s.bvhUrl}`));
      for (const c of s.cast || []) tasks.push(ensureCast(c.id));
      for (const pr of s.props || []) tasks.push(ensureProp(pr.id));
    }
    await Promise.all(tasks);
  }

  await preloadForShotlist(shotlist);

  // 4. Optional VRM 3D Cel-Rig Actor (Opsi 3 — loaded dynamically via UI drop or shotlist.vrmUrl)
  let vrmActor = null;
  async function setVrmActor(vrmUrl, bvhUrl = null) {
    if (vrmActor) scene.remove(vrmActor.root);
    vrmActor = await createVrmActor({
      vrmUrl,
      bvhUrl,
      outlineColor: palette.characters.kaelen.lineCostume,
    });
    vrmActor.root.visible = false;
    scene.add(vrmActor.root);
    return vrmActor;
  }

  async function setVrmMotion(bvhUrl) {
    if (!vrmActor) throw new Error('Load a .vrm character first before loading a .bvh motion clip.');
    return vrmActor.loadBvhMotion(bvhUrl);
  }

  // 5. Satsuei Dust & Sakuga Shockwave
  const dust = createDustParticles(45, 777);
  scene.add(dust.points);
  const shockwave = createShockwaveRing();
  scene.add(shockwave.group);

  // 6. EffectComposer (Para-Glow + Color Match + Grain + Impact Flash)
  const satsuei = createSatsueiComposer(renderer, scene, camera, width, height);

  let activeShotlist = shotlist;
  let shotsByCut = new Map(shotlist.shots.map((s) => [s.cut, s]));

  function renderFrame(cutId, frameIndex) {
    const shot = shotsByCut.get(String(cutId));
    if (!shot) throw new Error(`Unknown cutId: ${cutId}`);

    const activeStageId = shot.stage || 'plaza';
    for (const [sid, group] of stageGroups.entries()) {
      group.visible = sid === activeStageId;
    }

    const preset = colorScript.presets[shot.colorPreset] || colorScript.presets.morning_plaza_tension;
    satsuei.applyColorPreset(preset);
    if (preset.sunDir) {
      for (const m of celMats) m.uniforms.uLightDir.value.set(...preset.sunDir).normalize();
      if (bvhRigActor) bvhRigActor.setLightDir(preset.sunDir);
    }

    const masterFps = activeShotlist.masterFps || 24;

    // 1. Camera & Satsuei particles strictly smooth at masterFps (24 or 60 fps)
    const tCam = camTime(frameIndex, masterFps);
    applyCameraToThree(camera, shot, frameIndex, masterFps);
    dust.seek(tCam);

    // 2. Character time quantized to charFps + hitstop
    const tChar = charTime(frameIndex, shot, masterFps);
    const viseme = sampleDiscreteViseme(shot.lipTrack, frameIndex);
    const blink = sampleBlinkState(frameIndex, seedFromCut(shot.cut), masterFps);

    // Toggle active Kaelen actor: VRM 3D rig OR BVH 3D Cel-Rig (Colab Opsi 3) OR 2D cutout
    const mode = shot.kaelenMode || 'dialogue';
    const useVrm = Boolean(vrmActor && (shot.actorType === 'vrm_3d' || vrmActor.forceActive));
    const useBvhRig = Boolean(!useVrm && bvhRigActor && mode === 'bvh_rig');
    kaelenDialogue.root.visible = !useVrm && !useBvhRig && mode === 'dialogue';
    kaelenAction.root.visible = !useVrm && !useBvhRig && mode === 'action';

    if (bvhRigActor) {
      bvhRigActor.root.visible = useBvhRig;
      if (useBvhRig) {
        if (shot.bvhUrl) {
          bvhRigActor.setMotionSync(`${assetBase}${shot.bvhUrl}`);
        }
        bvhRigActor.setShieldVisible(Boolean(shot.kShield));
        if (shot.kaelenKeys) {
          const kp = evalKeyframedPose(shot.kaelenKeys, tChar);
          bvhRigActor.root.position.set(kp.x, kp.y, kp.z);
          bvhRigActor.root.rotation.y = kp.rotY ?? 0.55;
        }
        bvhRigActor.seek(tChar);
      }
    }

    // Position secondary 2D character cast cutouts for this cut
    for (const sp of castSprites.values()) sp.visible = false;
    for (const c of shot.cast || []) {
      const sp = castSprites.get(c.id);
      if (!sp) continue;
      sp.visible = true;
      sp.position.set(c.x ?? 0, c.y ?? 1.15, c.z ?? 0);
      sp.rotation.y = c.rotY ?? 0;
      sp.scale.setScalar(c.scale ?? 1);
    }

    // Position 3D Cel-Shaded Episode 1 Props for this cut
    for (const pr of propLibrary.values()) pr.visible = false;
    for (const pSpec of shot.props || []) {
      const pr = propLibrary.get(pSpec.id);
      if (!pr) continue;
      pr.visible = true;
      pr.position.set(pSpec.x ?? 0, pSpec.y ?? 0, pSpec.z ?? 0);
      pr.rotation.set(pSpec.rotX ?? 0, pSpec.rotY ?? 0, pSpec.rotZ ?? 0);
      pr.scale.setScalar(pSpec.scale ?? 1);
    }

    if (vrmActor) {
      vrmActor.root.visible = useVrm;
      if (useVrm) {
        if (shot.kaelenKeys) {
          const kp = evalKeyframedPose(shot.kaelenKeys, tChar);
          vrmActor.root.position.set(kp.x, kp.y, kp.z);
          vrmActor.root.rotation.y = kp.rotY ?? 0.65;
        }
        vrmActor.seek(tChar, mode === 'dialogue' ? viseme : 0, blink);
      }
    }

    if (!useVrm && !useBvhRig) {
      const activeKaelen = mode === 'dialogue' ? kaelenDialogue : kaelenAction;
      if (shot.kaelenKeys) {
        const kp = evalKeyframedPose(shot.kaelenKeys, tChar);
        activeKaelen.root.position.set(kp.x, kp.y, kp.z);
        activeKaelen.root.rotation.z = kp.rotZ || 0;
        activeKaelen.root.scale.set(kp.scaleX ?? 1, kp.scaleY ?? 1, 1);
      }

      if (mode === 'dialogue') {
        activeKaelen.setMouth(viseme);
        activeKaelen.setEye(blink);
      } else {
        activeKaelen.setSmearVisible(isSmear(frameIndex, shot));
      }
    }

    if (shot.golemKeys) {
      const gp = evalKeyframedPose(shot.golemKeys, tChar);
      golemGroup.visible = true;
      golemGroup.position.set(gp.x, gp.y, gp.z);
      golemGroup.rotation.y = gp.rotY ?? -0.28;
      golemGroup.rotation.z = gp.rotZ ?? 0;
      golemGroup.scale.setScalar(gp.scaleX ?? 1);
    } else {
      golemGroup.visible = false;
    }

    shockwave.seek(frameIndex, shot.impactFlash);
    satsuei.setFrameEffects(frameIndex, impactFlashStrength(frameIndex, shot));
    satsuei.composer.render();

    return {
      cut: shot.cut,
      frameIndex,
      tCam,
      tChar,
      flash: impactFlashStrength(frameIndex, shot),
    };
  }

  return {
    renderer,
    scene,
    camera,
    get shotlist() {
      return activeShotlist;
    },
    async setShotlist(nextShotlist) {
      activeShotlist = nextShotlist;
      shotsByCut = new Map(nextShotlist.shots.map((s) => [s.cut, s]));
      await preloadForShotlist(nextShotlist);
    },
    setVrmActor,
    setVrmMotion,
    renderFrame,
    resize(w, h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      satsuei.resize(w, h);
    },
  };
}
