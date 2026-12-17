import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createStudioKit, detectSoftwareGl } from './engine';
import { type HeadConfig, createHeadGeometry, getHeadMetrics, sanitizeHeadConfig } from './headEngine';
import {
  type AccessoryConfig,
  EMPTY_ACCESSORY_CONFIG,
  buildHeadAccessories,
} from './accessoriesEngine';
import {
  type EyeCustomConfig,
  type FaceStyleId,
  DEFAULT_EYE_CUSTOM_CONFIG,
  drawLumiFace,
} from './faceEngine';
import {
  type ExternalHairConfig,
  type LoadedExternalHairAsset,
  applyExternalHairTransform,
} from './gltfHairLoader';
import {
  type ExternalAccessoryConfig,
  type LoadedExternalAccessoryAsset,
  applyExternalAccessoryTransform,
} from './gltfAccessoryLoader';
import {
  type ClothingTextureSet,
  type OutfitFittingConfig,
  type OutfitId,
  type ProceduralOutfitId,
  type ProceduralOutfitTextureSet,
  DEFAULT_OUTFIT_FITTING,
  createClothingMannequinForThumbnail,
  createProceduralOutfitTextureSet,
  createVintagePlaidTextureSet,
  isProceduralOutfitId,
  sanitizeOutfitFitting,
} from './clothingEngine';
import {
  type CustomClothingFitConfig,
  type LoadedExternalClothingAsset,
  DEFAULT_CUSTOM_CLOTHING_FIT,
  mountAutoFittedClothingOnRig,
} from './gltfClothingLoader';
import {
  type BodyProfileId,
  BODY_PROFILE_SPECS,
  DEFAULT_BODY_PROFILE,
  sanitizeBodyProfile,
} from './bodyProfile';
import {
  createR15SkeletonRig,
  createSeamlessArmGeometry,
  createSeamlessDefaultLegGeometry,
  createSeamlessTorsoGeometry,
} from './seamlessR15Body';

const THUMB_SIZE = 152;
const cache = new Map<string, string>();

let sharedCtx: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  kit: ReturnType<typeof createStudioKit>;
  fabricBump: THREE.Texture;
  clothingTex: ClothingTextureSet;
  clothingTexMap: Map<ProceduralOutfitId, ProceduralOutfitTextureSet>;
  faceTex: THREE.CanvasTexture;
  skinMat: THREE.Material;
  faceMat: THREE.Material;
  envTex: THREE.Texture;
} | null = null;

function ensureRenderer() {
  if (sharedCtx) return sharedCtx;

  const isSw = detectSoftwareGl();
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSw,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.98;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1f3f8);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.30;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xffffff, 0xcac6d4, 0.78);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff7ee, 1.15);
  key.position.set(2.4, 3.6, 3.8);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xeef3ff, 0.48);
  fill.position.set(-2.6, 1.8, 2.4);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xfff0f6, 0.44);
  rim.position.set(-1.0, 2.5, -3.2);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
  const kit = createStudioKit(renderer);

  const fabricBump = kit.canvasTex(
    64,
    64,
    (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#909090';
      for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
    },
    true
  );

  // Neutral Lumi face texture with solid skin base for authentic head/hair framing in thumbnails
  const faceTex = kit.canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ecc0a3';
    g.fillRect(0, 0, w, h);

    for (const s of [-1, 1]) {
      const cx = 128 + s * 52;
      g.fillStyle = 'rgba(238, 118, 128, 0.34)';
      g.beginPath();
      g.ellipse(cx, 176, 30, 18, 0, 0, Math.PI * 2);
      g.fill();

      // Cute eyes
      g.fillStyle = '#251a1e';
      g.beginPath();
      g.ellipse(cx, 146, 22, 24, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(cx - 7, 138, 6, 0, Math.PI * 2);
      g.fill();
    }
    // Smile
    g.strokeStyle = '#3d2320';
    g.lineWidth = 3.5;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(128, 188, 9, Math.PI * 0.2, Math.PI * 0.8);
    g.stroke();
  });

  const skinMat = kit.softStandard(0xecc0a3, 0.72, 0.02);
  const faceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.02,
    map: faceTex,
  });
  const clothingTex = createVintagePlaidTextureSet(kit);
  const clothingTexMap = new Map<ProceduralOutfitId, ProceduralOutfitTextureSet>([
    ['vintage_plaid_streetwear', clothingTex],
  ]);

  const created = {
    renderer,
    scene,
    camera,
    kit,
    fabricBump,
    clothingTex,
    clothingTexMap,
    faceTex,
    skinMat,
    faceMat,
    envTex,
  };
  sharedCtx = created;
  return created;
}

function renderStage(
  headCfg: HeadConfig,
  accCfg: AccessoryConfig | null,
  camOpts: { azDeg: number; elDeg: number; dist: number; targetY: number }
): string {
  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.faceMat,
    ctx.skinMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);

  let builtAcc: ReturnType<typeof buildHeadAccessories> | null = null;
  if (accCfg) {
    builtAcc = buildHeadAccessories(ctx.kit, ctx.fabricBump, safeHead, accCfg);
    stage.add(builtAcc.accessoryGroup);
  }

  ctx.scene.add(stage);

  const az = THREE.MathUtils.degToRad(camOpts.azDeg);
  const el = THREE.MathUtils.degToRad(camOpts.elDeg);
  const r = camOpts.dist;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * r,
    camOpts.targetY + Math.sin(el) * r,
    Math.cos(az) * Math.cos(el) * r
  );
  ctx.camera.lookAt(0, camOpts.targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(stage);
  builtAcc?.dispose();
  headGeo.dispose();

  return url;
}

export function getHeadThumbnail(headCfg: HeadConfig): string {
  const key = `head:${headCfg.shape}:${headCfg.width.toFixed(2)}:${headCfg.height.toFixed(2)}:${headCfg.depth.toFixed(2)}:${headCfg.topCurve.toFixed(2)}:${headCfg.cornerRadius.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const metrics = getHeadMetrics(headCfg);
  const url = renderStage(headCfg, null, {
    azDeg: 24,
    elDeg: 14,
    dist: 1.95,
    targetY: metrics.centerY + 0.02,
  });
  cache.set(key, url);
  return url;
}

export function getAccessoryThumbnail(
  headCfg: HeadConfig,
  accKey: keyof AccessoryConfig | 'none'
): string {
  const key = `acc:${headCfg.shape}:${accKey}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const metrics = getHeadMetrics(headCfg);
  const acc: AccessoryConfig = { ...EMPTY_ACCESSORY_CONFIG };
  if (accKey !== 'none') acc[accKey] = true;

  const url = renderStage(headCfg, acc, {
    azDeg: 22,
    elDeg: 18,
    dist: 2.25,
    targetY: metrics.centerY + 0.08,
  });
  cache.set(key, url);
  return url;
}

export function getFaceThumbnail(
  headCfg: HeadConfig,
  faceStyle: FaceStyleId,
  eyeCustom: EyeCustomConfig = DEFAULT_EYE_CUSTOM_CONFIG,
  skinColor = '#ecc0a3'
): string {
  const safeSkin =
    typeof skinColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(skinColor.trim())
      ? skinColor.trim().toLowerCase()
      : '#ecc0a3';
  const key = `face:${headCfg.shape}:${faceStyle}:${eyeCustom.irisColor}:${safeSkin}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d');
  if (g) {
    drawLumiFace(
      g,
      {
        eyes: 'normal',
        mouth: faceStyle === 'intimidating_face' ? 'frown' : 'pout',
        brow: 'neutral',
        blush: 0.44,
      },
      faceStyle,
      {
        ...DEFAULT_EYE_CUSTOM_CONFIG,
        irisColor: eyeCustom.irisColor,
      },
      safeSkin
    );
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex,
    roughness: 0.72,
    metalness: 0.02,
  });
  const customSideMat =
    safeSkin === '#ecc0a3'
      ? null
      : new THREE.MeshStandardMaterial({
          color: safeSkin,
          roughness: 0.72,
          metalness: 0.02,
        });
  const sideMat = customSideMat ?? ctx.skinMat;

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    sideMat,
    sideMat,
    sideMat,
    sideMat,
    mat,
    sideMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);
  ctx.scene.add(stage);

  const dist = 1.52;
  ctx.camera.position.set(0.10, metrics.centerY + 0.02, dist);
  ctx.camera.lookAt(0, metrics.centerY - 0.02, 0);
  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(stage);
  headGeo.dispose();
  mat.dispose();
  customSideMat?.dispose();
  tex.dispose();

  cache.set(key, url);
  return url;
}

/**
 * Renders a real 3D preview thumbnail of an imported GLB/GLTF hair model mounted on the head,
 * restoring the asset's live parent and transform state synchronously afterward.
 */
export function getExternalHairThumbnail(
  headCfg: HeadConfig,
  asset: LoadedExternalHairAsset,
  extCfg: ExternalHairConfig
): string {
  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  // Snapshot live scene parenting & transform so active viewport hair is undisturbed
  const prevParent = asset.rootGroup.parent;
  const prevRootPos = asset.rootGroup.position.clone();
  const prevRootRot = asset.rootGroup.rotation.clone();
  const prevModelPos = asset.modelNode.position.clone();
  const prevModelScale = asset.modelNode.scale.clone();

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.faceMat,
    ctx.skinMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);

  applyExternalHairTransform(asset, extCfg, safeHead);
  stage.add(asset.rootGroup);
  ctx.scene.add(stage);
  stage.updateMatrixWorld(true);

  // Frame both head & hair comfortably in the thumbnail
  const box = new THREE.Box3().setFromObject(stage);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxSpan = Math.max(size.x, size.y, size.z, 0.9);
  const dist = Math.max(1.95, Math.min(4.8, maxSpan * 1.95));
  const targetY = THREE.MathUtils.clamp(center.y, metrics.centerY - 0.35, metrics.centerY + 0.14);

  const az = THREE.MathUtils.degToRad(22);
  const el = THREE.MathUtils.degToRad(14);
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  // Restore live state & dispose temporary head mesh
  stage.remove(asset.rootGroup);
  ctx.scene.remove(stage);
  headGeo.dispose();

  asset.modelNode.position.copy(prevModelPos);
  asset.modelNode.scale.copy(prevModelScale);
  asset.rootGroup.position.copy(prevRootPos);
  asset.rootGroup.rotation.copy(prevRootRot);
  if (prevParent) {
    prevParent.add(asset.rootGroup);
  }

  return url;
}

export function getExternalAccessoryThumbnail(
  headCfg: HeadConfig,
  asset: LoadedExternalAccessoryAsset,
  accCfg: ExternalAccessoryConfig
): string {
  const ctx = ensureRenderer();
  const safeHead = sanitizeHeadConfig(headCfg);
  const metrics = getHeadMetrics(safeHead);

  const prevParent = asset.rootGroup.parent;
  const prevRootPos = asset.rootGroup.position.clone();
  const prevRootRot = asset.rootGroup.rotation.clone();
  const prevModelPos = asset.modelNode.position.clone();
  const prevModelScale = asset.modelNode.scale.clone();

  const stage = new THREE.Group();
  const headGeo = createHeadGeometry(safeHead, 14);
  const headMesh = new THREE.Mesh(headGeo, [
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.skinMat,
    ctx.faceMat,
    ctx.skinMat,
  ]);
  headMesh.position.y = metrics.centerY;
  stage.add(headMesh);

  applyExternalAccessoryTransform(asset, accCfg, safeHead);
  stage.add(asset.rootGroup);
  ctx.scene.add(stage);
  stage.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(stage);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxSpan = Math.max(size.x, size.y, size.z, 0.9);
  const dist = Math.max(1.85, Math.min(4.6, maxSpan * 1.95));
  const targetY = THREE.MathUtils.clamp(center.y, 0.4, metrics.centerY + 0.25);

  const az = THREE.MathUtils.degToRad(22);
  const el = THREE.MathUtils.degToRad(14);
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  stage.remove(asset.rootGroup);
  ctx.scene.remove(stage);
  headGeo.dispose();

  asset.modelNode.position.copy(prevModelPos);
  asset.modelNode.scale.copy(prevModelScale);
  asset.rootGroup.position.copy(prevRootPos);
  asset.rootGroup.rotation.copy(prevRootRot);
  if (prevParent) {
    prevParent.add(asset.rootGroup);
  }

  return url;
}

export function getOutfitThumbnail(
  outfitId: OutfitId,
  fitting: OutfitFittingConfig = DEFAULT_OUTFIT_FITTING,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE
): string {
  const safeFit = sanitizeOutfitFitting(fitting);
  const safeBody = sanitizeBodyProfile(bodyProfile);
  const key = `outfit:${outfitId}:${safeBody}:${safeFit.shirtOversize.toFixed(2)}:${safeFit.shirtLength.toFixed(2)}:${safeFit.sleeveSpread.toFixed(2)}:${safeFit.jeansBaggy.toFixed(2)}:${safeFit.hemStack.toFixed(3)}:${safeFit.shoeScale.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = ensureRenderer();
  let tex: ProceduralOutfitTextureSet = ctx.clothingTex;
  if (isProceduralOutfitId(outfitId)) {
    const cached = ctx.clothingTexMap.get(outfitId);
    if (cached) {
      tex = cached;
    } else {
      tex = createProceduralOutfitTextureSet(ctx.kit, outfitId);
      ctx.clothingTexMap.set(outfitId, tex);
    }
  }
  const mannequin = createClothingMannequinForThumbnail(
    ctx.kit,
    tex,
    outfitId,
    safeFit,
    safeBody
  );

  ctx.scene.add(mannequin.root);

  const az = THREE.MathUtils.degToRad(16);
  const el = THREE.MathUtils.degToRad(10);
  const dist = 4.25;
  const targetY = 1.12;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(mannequin.root);
  mannequin.dispose();

  cache.set(key, url);
  return url;
}

export function getExternalClothingThumbnail(
  asset: LoadedExternalClothingAsset,
  bodyProfile: BodyProfileId = DEFAULT_BODY_PROFILE,
  fit: Partial<CustomClothingFitConfig> = DEFAULT_CUSTOM_CLOTHING_FIT
): string {
  const safeBody = sanitizeBodyProfile(bodyProfile);
  const spec = BODY_PROFILE_SPECS[safeBody];
  const ctx = ensureRenderer();

  const root = new THREE.Group();
  const skel = createR15SkeletonRig(root, spec);
  const hips = new THREE.Group();
  hips.position.y = spec.hipsY;
  root.add(hips);
  const torso = new THREE.Group();
  hips.add(torso);

  const arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const elbows: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const hands: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const legs: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const knees: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];
  const feet: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()];

  for (const idx of [0, 1] as const) {
    const s = idx === 0 ? 1 : -1;
    arms[idx].position.set(spec.armPivotX * s, 1.03, 0);
    arms[idx].rotation.z = spec.restArmZ * s;
    torso.add(arms[idx]);
    elbows[idx].position.set(0, -0.51, 0);
    arms[idx].add(elbows[idx]);
    hands[idx].position.set(0, -0.435, 0);
    elbows[idx].add(hands[idx]);

    legs[idx].position.set(spec.legPivotX * s, 0, 0);
    hips.add(legs[idx]);
    knees[idx].position.set(0, -0.57, 0);
    legs[idx].add(knees[idx]);
    feet[idx].position.set(0, -0.43, 0);
    knees[idx].add(feet[idx]);
  }

  const geos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const syncGroups = { hips, torso, arms, elbows, hands, legs, knees, feet };
  skel.syncFromGroups(syncGroups);

  const skinTorso = new THREE.SkinnedMesh(
    trackGeo(createSeamlessTorsoGeometry(spec, skel)),
    ctx.skinMat
  );
  skinTorso.frustumCulled = false;
  skinTorso.bind(skel.skeleton, new THREE.Matrix4());
  root.add(skinTorso);

  for (const idx of [0, 1] as const) {
    const armM = new THREE.SkinnedMesh(
      trackGeo(createSeamlessArmGeometry(spec, idx, skel)),
      ctx.skinMat
    );
    armM.frustumCulled = false;
    armM.bind(skel.skeleton, new THREE.Matrix4());
    root.add(armM);

    const legM = new THREE.SkinnedMesh(
      trackGeo(createSeamlessDefaultLegGeometry(spec, idx, skel)),
      ctx.skinMat
    );
    legM.frustumCulled = false;
    legM.bind(skel.skeleton, new THREE.Matrix4());
    root.add(legM);
  }

  const mounted = mountAutoFittedClothingOnRig(
    asset,
    fit,
    safeBody,
    skel,
    root,
    syncGroups,
    false
  );

  ctx.scene.add(root);
  root.updateMatrixWorld(true);
  skel.syncFromGroups(syncGroups);

  const az = THREE.MathUtils.degToRad(16);
  const el = THREE.MathUtils.degToRad(10);
  const dist = 4.25;
  const targetY = 1.12;
  ctx.camera.position.set(
    Math.sin(az) * Math.cos(el) * dist,
    targetY + Math.sin(el) * dist,
    Math.cos(az) * Math.cos(el) * dist
  );
  ctx.camera.lookAt(0, targetY, 0);

  ctx.renderer.render(ctx.scene, ctx.camera);
  const url = ctx.renderer.domElement.toDataURL('image/png');

  ctx.scene.remove(root);
  mounted.dispose();
  geos.forEach((g) => g.dispose());

  return url;
}

