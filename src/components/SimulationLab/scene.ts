import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {ArenaSpec} from '@site/simulation/runtime/arenas.mjs';
import {
  BACKDROP_THEMES,
  createFloorTexture,
  createProceduralSkyTexture,
  createRadialAlphaTexture,
  type BackdropId,
} from './backdrops';

export type CameraMode = 'chase' | 'orbit';

export type Geometry = {id: number; type: number; size?: Float64Array; mesh?: number; vertices?: Float32Array; faces?: Int32Array; color: Float32Array};
export type Snapshot = {
  time: number;
  paused: boolean;
  mode: 'manual' | 'showcase';
  position: Float64Array;
  positions: Float64Array;
  rotations: Float64Array;
  heading?: number;
  speed: number;
  upright: number;
  skill?: string | null;
  gyroEnabled?: boolean;
  recoveryStatus?: string;
  residualAvailable?: boolean;
  residualEnabled?: boolean;
  residualActive?: boolean;
  activeCombo?: string | null;
  comboStep?: number;
  comboTotal?: number;
  jointTargets?: number[];
  supported?: boolean;
};

type TargetVisual = {
  id: string;
  kind: 'gate' | 'finish' | 'crystal';
  pos: THREE.Vector3;
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  beamMat?: THREE.MeshBasicMaterial;
};

type BurstEffect = {
  mesh: THREE.InstancedMesh;
  mat: THREE.MeshBasicMaterial;
  vels: THREE.Vector3[];
  origin: THREE.Vector3;
  age: number;
  duration: number;
};

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export function createScene(
  host: HTMLElement,
  distance: number,
  label: string,
  onLost: () => void,
  backdropBaseUrl = '',
  initialHeading = 0,
) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', label);
  host.appendChild(renderer.domElement);
  const lost = (event: Event) => { event.preventDefault(); onLost(); };
  renderer.domElement.addEventListener('webglcontextlost', lost);

  const scene = new THREE.Scene();
  // Wider 46-deg FOV places the horizon in the upper third so scenic backdrops shine
  const camera = new THREE.PerspectiveCamera(46, 1, .001, Math.max(500, distance * 90));
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reducedMotion;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = distance * .42;
  controls.maxDistance = distance * 4.5;
  controls.maxPolarAngle = Math.PI / 2 - .015;

  let userDragging = false;
  let lastDragEnd = -10;
  controls.addEventListener('start', () => { userDragging = true; });
  controls.addEventListener('end', () => { userDragging = false; lastDragEnd = performance.now() / 1000; });

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const textureLoader = new THREE.TextureLoader();

  const ambient = new THREE.HemisphereLight(0xffffff, 0x7b8ea3, 1.5);
  ambient.up.set(0, 0, 1);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff7ea, 2.35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -distance * 3, right: distance * 3,
    top: distance * 3, bottom: -distance * 3,
    near: .001, far: distance * 16,
  });
  sun.shadow.bias = -.0001;
  sun.shadow.normalBias = distance * .002;
  scene.add(sun, sun.target);
  const sunDirVec = new THREE.Vector3(1.1, -0.9, 2.6);

  // 360-degree panoramic sky dome aligned to Z-up (+Z zenith, horizon cleanly at z = 0)
  const skyRadius = Math.max(60, distance * 36);
  const skyGeo = new THREE.SphereGeometry(skyRadius, 64, 32);
  const skyMat = new THREE.MeshBasicMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.rotation.x = Math.PI / 2;
  skyDome.renderOrder = -2;
  scene.add(skyDome);

  // Textured circular ground plane with smooth radial horizon fade into the panoramic backdrop
  const floorRadius = Math.max(4.5, distance * 12);
  const tileWorldSize = distance <= 0.8 ? distance * 0.55 : distance * 1.1;
  const floorRepeats = (floorRadius * 2) / tileWorldSize;
  const radialAlpha = createRadialAlphaTexture();
  const floorMat = new THREE.MeshStandardMaterial({
    roughness: 0.72,
    metalness: 0.06,
    alphaMap: radialAlpha,
    transparent: true,
    depthWrite: true,
  });
  const floorGeo = new THREE.CircleGeometry(floorRadius, 72);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.z = -.0002;
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  scene.add(floor);

  // Decorative Launch Pad & Perimeter Landmarks for Open Playground (purely visual, zero MuJoCo collision)
  const playgroundGroup = new THREE.Group();
  const pgGeos: THREE.BufferGeometry[] = [];
  const pgMats: THREE.Material[] = [];
  const accentMaterials: THREE.MeshBasicMaterial[] = [];

  const padRadius = Math.max(0.14, distance * 0.42);
  const padOuterGeo = new THREE.RingGeometry(padRadius * 0.88, padRadius, 48);
  const padOuterMat = new THREE.MeshBasicMaterial({color: '#2563eb', transparent: true, opacity: 0.46, side: THREE.DoubleSide, depthWrite: false});
  const padOuter = new THREE.Mesh(padOuterGeo, padOuterMat);
  padOuter.position.z = 0.0014;
  padOuter.renderOrder = 1;
  playgroundGroup.add(padOuter);
  pgGeos.push(padOuterGeo); pgMats.push(padOuterMat); accentMaterials.push(padOuterMat);

  const padInnerGeo = new THREE.RingGeometry(padRadius * 0.52, padRadius * 0.56, 36);
  const padInnerMat = new THREE.MeshBasicMaterial({color: '#2563eb', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false});
  const padInner = new THREE.Mesh(padInnerGeo, padInnerMat);
  padInner.position.z = 0.0012;
  padInner.renderOrder = 1;
  playgroundGroup.add(padInner);
  pgGeos.push(padInnerGeo); pgMats.push(padInnerMat); accentMaterials.push(padInnerMat);

  // Forward runway chevrons showing the robot's launch heading
  const chevShape = new THREE.Shape();
  const cs = Math.max(0.03, distance * 0.11);
  chevShape.moveTo(cs * 0.6, 0);
  chevShape.lineTo(-cs * 0.4, cs * 0.72);
  chevShape.lineTo(-cs * 0.65, cs * 0.48);
  chevShape.lineTo(cs * 0.08, 0);
  chevShape.lineTo(-cs * 0.65, -cs * 0.48);
  chevShape.lineTo(-cs * 0.4, -cs * 0.72);
  chevShape.closePath();
  const chevGeo = new THREE.ShapeGeometry(chevShape);
  pgGeos.push(chevGeo);
  const chevMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const chevMat = new THREE.MeshBasicMaterial({color: '#2563eb', transparent: true, opacity: 0.42 - i * 0.09, side: THREE.DoubleSide, depthWrite: false});
    const chev = new THREE.Mesh(chevGeo, chevMat);
    const dist = padRadius + distance * (0.28 + i * 0.34);
    chev.position.set(Math.cos(initialHeading) * dist, Math.sin(initialHeading) * dist, 0.0015);
    chev.rotation.z = initialHeading;
    chev.renderOrder = 1;
    playgroundGroup.add(chev);
    pgMats.push(chevMat);
    accentMaterials.push(chevMat);
    chevMeshes.push(chev);
  }

  // Subtle perimeter distance ring + sleek beacon posts for speed parallax & scale
  const arenaRingR = Math.max(1.2, distance * 3.1);
  const arenaRingGeo = new THREE.RingGeometry(arenaRingR - Math.max(0.008, distance * 0.018), arenaRingR, 72);
  const arenaRingMat = new THREE.MeshBasicMaterial({color: '#2563eb', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false});
  const arenaRing = new THREE.Mesh(arenaRingGeo, arenaRingMat);
  arenaRing.position.z = 0.001;
  arenaRing.renderOrder = 1;
  playgroundGroup.add(arenaRing);
  pgGeos.push(arenaRingGeo); pgMats.push(arenaRingMat); accentMaterials.push(arenaRingMat);

  const beaconH = Math.max(0.06, distance * 0.24);
  const beaconR = Math.max(0.008, distance * 0.022);
  const beaconGeo = new THREE.CylinderGeometry(beaconR * 0.75, beaconR, beaconH, 12);
  beaconGeo.rotateX(Math.PI / 2);
  const beaconMat = new THREE.MeshStandardMaterial({color: '#64748b', roughness: 0.4, metalness: 0.45});
  const beaconTipGeo = new THREE.SphereGeometry(beaconR * 1.15, 12, 8);
  const beaconTipMat = new THREE.MeshBasicMaterial({color: '#2563eb'});
  pgGeos.push(beaconGeo, beaconTipGeo);
  pgMats.push(beaconMat, beaconTipMat);
  accentMaterials.push(beaconTipMat);
  for (let i = 0; i < 8; i++) {
    const a = initialHeading + (i * Math.PI) / 4;
    const bx = Math.cos(a) * arenaRingR;
    const by = Math.sin(a) * arenaRingR;
    const post = new THREE.Mesh(beaconGeo, beaconMat);
    post.position.set(bx, by, beaconH / 2);
    post.castShadow = true;
    const tip = new THREE.Mesh(beaconTipGeo, beaconTipMat);
    tip.position.set(bx, by, beaconH + beaconR * 0.6);
    playgroundGroup.add(post, tip);
  }
  scene.add(playgroundGroup);

  // Backdrop asset caches (instant switching after first load)
  const floorTexCache = new Map<BackdropId, THREE.CanvasTexture>();
  const fallbackSkyCache = new Map<BackdropId, THREE.CanvasTexture>();
  const loadedSkyCache = new Map<BackdropId, {tex: THREE.Texture; envRT: THREE.WebGLRenderTarget}>();
  const pendingLoads = new Set<BackdropId>();
  let currentBackdrop: BackdropId = 'alpine-park';
  let activeFloorTex: THREE.CanvasTexture | null = null;
  let disposed = false;

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const getFloorTex = (id: BackdropId) => {
    let tex = floorTexCache.get(id);
    if (!tex) {
      tex = createFloorTexture(BACKDROP_THEMES[id], maxAniso);
      tex.repeat.set(floorRepeats, floorRepeats);
      floorTexCache.set(id, tex);
    }
    return tex;
  };
  const getFallbackSky = (id: BackdropId) => {
    let tex = fallbackSkyCache.get(id);
    if (!tex) {
      tex = createProceduralSkyTexture(BACKDROP_THEMES[id]);
      fallbackSkyCache.set(id, tex);
    }
    return tex;
  };

  function applyEnvironment(tex: THREE.Texture, envRT: THREE.WebGLRenderTarget | null, id: BackdropId) {
    if (disposed || currentBackdrop !== id) return;
    const theme = BACKDROP_THEMES[id];
    skyMat.map = tex;
    skyMat.needsUpdate = true;
    if (envRT) {
      scene.environment = envRT.texture;
      scene.environmentRotation.set(Math.PI / 2, 0, 0);
      scene.environmentIntensity = theme.envIntensity;
    }
  }

  function setBackdrop(id: BackdropId) {
    currentBackdrop = id;
    const theme = BACKDROP_THEMES[id];
    renderer.setClearColor(theme.skyHorizon);
    renderer.toneMappingExposure = theme.exposure;

    ambient.color.setHex(theme.hemiSky);
    ambient.groundColor.setHex(theme.hemiGround);
    ambient.intensity = theme.hemiIntensity;
    sun.color.setHex(theme.sunColor);
    sun.intensity = theme.sunIntensity;
    sunDirVec.set(theme.sunDir[0], theme.sunDir[1], theme.sunDir[2]);

    for (const mat of accentMaterials) mat.color.set(theme.gridAccent);

    const fTex = getFloorTex(id);
    activeFloorTex = fTex;
    fTex.offset.set(body.x / tileWorldSize, body.y / tileWorldSize);
    floorMat.map = fTex;
    floorMat.roughness = theme.roughness;
    floorMat.metalness = theme.metalness;
    floorMat.needsUpdate = true;

    const cached = loadedSkyCache.get(id);
    if (cached) {
      applyEnvironment(cached.tex, cached.envRT, id);
      return;
    }

    // Immediate procedural sky so there is zero gray flash while WebP streams in
    applyEnvironment(getFallbackSky(id), null, id);

    if (!backdropBaseUrl || pendingLoads.has(id)) return;
    pendingLoads.add(id);
    textureLoader.load(
      `${backdropBaseUrl}${theme.file}`,
      tex => {
        pendingLoads.delete(id);
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.wrapS = THREE.RepeatWrapping;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        const envRT = pmrem.fromEquirectangular(tex);
        loadedSkyCache.set(id, {tex, envRT});
        applyEnvironment(tex, envRT, id);
      },
      undefined,
      () => { pendingLoads.delete(id); },
    );
  }

  // Gamified arena visual props (glowing gates, rotating crystals, directional guide chevron)
  const arenaGroup = new THREE.Group();
  scene.add(arenaGroup);
  let targetVisuals: TargetVisual[] = [];
  const arenaGeos: THREE.BufferGeometry[] = [];
  const arenaMats: THREE.Material[] = [];
  let completedSet = new Set<string>();
  let activeId: string | null = null;
  let activeTargetPos: THREE.Vector3 | null = null;

  // Lightweight particle burst system for checkpoint / crystal captures
  const burstGeo = new THREE.OctahedronGeometry(Math.max(0.008, distance * 0.028), 0);
  const bursts: BurstEffect[] = [];
  const dummy = new THREE.Object3D();
  function spawnBurst(origin: THREE.Vector3, hex = '#10b981') {
    if (reducedMotion) return;
    const count = 16;
    const mat = new THREE.MeshBasicMaterial({color: hex, transparent: true, opacity: 0.95});
    const mesh = new THREE.InstancedMesh(burstGeo, mat, count);
    const vels: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const spd = distance * (0.45 + Math.random() * 0.75);
      vels.push(new THREE.Vector3(Math.cos(a) * spd, Math.sin(a) * spd, distance * (0.4 + Math.random() * 0.65)));
    }
    scene.add(mesh);
    bursts.push({mesh, mat, vels, origin: origin.clone(), age: 0, duration: 0.7});
  }

  const arrowLen = Math.max(0.035, distance * 0.14);
  const guideGeo = new THREE.ConeGeometry(arrowLen * 0.48, arrowLen, 3);
  guideGeo.rotateZ(-Math.PI / 2); // point along +X by default
  const guideMat = new THREE.MeshStandardMaterial({color: '#0a84ff', emissive: '#0066cc', emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.15});
  const guideArrow = new THREE.Mesh(guideGeo, guideMat);
  guideArrow.visible = false;
  scene.add(guideArrow);

  function clearArena() {
    while (arenaGroup.children.length) arenaGroup.remove(arenaGroup.children[0]);
    for (const g of arenaGeos) g.dispose();
    for (const m of arenaMats) m.dispose();
    arenaGeos.length = 0;
    arenaMats.length = 0;
    targetVisuals = [];
    activeTargetPos = null;
    guideArrow.visible = false;
  }

  function applyTargetStates(prevCompleted?: Set<string>) {
    activeTargetPos = null;
    let nearestDist = Infinity;
    for (const tv of targetVisuals) {
      const done = completedSet.has(tv.id);
      if (done && prevCompleted && !prevCompleted.has(tv.id)) {
        spawnBurst(
          new THREE.Vector3(tv.pos.x, tv.pos.y, tv.pos.z + distance * 0.14),
          tv.kind === 'finish' || tv.kind === 'crystal' ? '#f59e0b' : '#10b981',
        );
      }
      const isActive = !done && (activeId === tv.id || activeId === null);
      if (tv.kind === 'crystal') {
        tv.group.visible = !done;
        if (!done) {
          tv.coreMat.color.set('#f59e0b');
          tv.coreMat.emissive.set('#d97706');
          tv.coreMat.emissiveIntensity = 0.55;
          tv.ringMat.color.set('#f59e0b');
          tv.ringMat.opacity = 0.55;
          const d = body.distanceTo(tv.pos);
          if (d < nearestDist) { nearestDist = d; activeTargetPos = tv.pos; }
        }
      } else {
        const isFinish = tv.kind === 'finish';
        if (done) {
          tv.ringMat.color.set('#10b981');
          tv.ringMat.opacity = 0.28;
          tv.coreMat.color.set('#10b981');
          tv.coreMat.emissive.set('#059669');
          tv.coreMat.emissiveIntensity = 0.25;
          tv.coreMat.opacity = 0.32;
          if (tv.beamMat) tv.beamMat.opacity = 0.0;
        } else if (isActive) {
          const hex = isFinish ? '#f59e0b' : '#0a84ff';
          tv.ringMat.color.set(hex);
          tv.ringMat.opacity = 0.72;
          tv.coreMat.color.set(hex);
          tv.coreMat.emissive.set(hex);
          tv.coreMat.emissiveIntensity = 0.65;
          tv.coreMat.opacity = 0.92;
          if (tv.beamMat) { tv.beamMat.color.set(hex); tv.beamMat.opacity = 0.14; }
          activeTargetPos = tv.pos;
        } else {
          tv.ringMat.color.set('#64748b');
          tv.ringMat.opacity = 0.28;
          tv.coreMat.color.set('#94a3b8');
          tv.coreMat.emissive.set('#475569');
          tv.coreMat.emissiveIntensity = 0.15;
          tv.coreMat.opacity = 0.38;
          if (tv.beamMat) tv.beamMat.opacity = 0.04;
        }
      }
    }
    guideArrow.visible = activeTargetPos !== null;
    if (activeTargetPos) {
      const targetVis = targetVisuals.find(t => t.pos === activeTargetPos);
      const isGold = targetVis?.kind === 'finish' || targetVis?.kind === 'crystal';
      guideMat.color.set(isGold ? '#f59e0b' : '#0a84ff');
      guideMat.emissive.set(isGold ? '#b45309' : '#005bb8');
    }
  }

  function setArena(spec: ArenaSpec | null, completedIds: string[] = [], nextActiveId: string | null = null) {
    clearArena();
    completedSet = new Set(completedIds);
    activeId = nextActiveId;
    playgroundGroup.visible = !spec || !spec.targets.length;
    if (!spec || !spec.targets.length) return;
    for (const target of spec.targets) {
      const group = new THREE.Group();
      group.position.set(target.pos[0], target.pos[1], target.pos[2]);

      const ringGeo = new THREE.RingGeometry(target.radius * 0.78, target.radius, 36);
      const ringMat = new THREE.MeshBasicMaterial({color: '#0a84ff', side: THREE.DoubleSide, transparent: true, opacity: 0.65});
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.z = 0.002;
      ring.renderOrder = 1;
      group.add(ring);
      arenaGeos.push(ringGeo);
      arenaMats.push(ringMat);

      if (target.kind === 'crystal') {
        const size = Math.max(0.022, target.radius * 0.34);
        const coreGeo = new THREE.OctahedronGeometry(size, 0);
        const coreMat = new THREE.MeshStandardMaterial({color: '#f59e0b', emissive: '#d97706', emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.45});
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        coreMesh.position.z = size * 1.9;
        group.add(coreMesh);
        arenaGeos.push(coreGeo);
        arenaMats.push(coreMat);
        targetVisuals.push({id: target.id, kind: target.kind, pos: new THREE.Vector3(...target.pos), group, ringMat, coreMesh, coreMat});
      } else {
        const archR = target.radius * 0.85;
        const tube = Math.max(0.007, target.radius * 0.08);
        const coreGeo = new THREE.TorusGeometry(archR, tube, 12, 32, Math.PI);
        const coreMat = new THREE.MeshStandardMaterial({color: '#0a84ff', emissive: '#0a84ff', emissiveIntensity: 0.5, roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0.9});
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        coreMesh.rotation.x = Math.PI / 2;
        if (spec.modelId !== 'quaddle') coreMesh.rotation.y = Math.PI / 2;
        group.add(coreMesh);

        const beamH = archR * 1.25;
        const beamGeo = new THREE.CylinderGeometry(archR * 0.82, archR * 0.82, beamH, 24, 1, true);
        beamGeo.rotateX(Math.PI / 2);
        const beamMat = new THREE.MeshBasicMaterial({color: '#0a84ff', transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false});
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.z = beamH / 2;
        beam.renderOrder = 2;
        group.add(beam);

        arenaGeos.push(coreGeo, beamGeo);
        arenaMats.push(coreMat, beamMat);
        targetVisuals.push({id: target.id, kind: target.kind, pos: new THREE.Vector3(...target.pos), group, ringMat, coreMesh, coreMat, beamMat});
      }
      arenaGroup.add(group);
    }
    applyTargetStates();
  }

  function updateArenaProgress(completedIds: string[], nextActiveId: string | null) {
    const prev = completedSet;
    completedSet = new Set(completedIds);
    activeId = nextActiveId;
    applyTargetStates(prev);
  }

  const meshes = new Map<number, THREE.Mesh>();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  let body = new THREE.Vector3(0, 0, distance * .15);
  const camFocus = body.clone();
  let robotHeading = initialHeading;
  let camYaw = initialHeading;
  let cameraMode: CameraMode = 'chase';
  let shakeTime = 0;
  let first = true, active = true, follow = true, frame = 0, lastFrameT = performance.now() / 1000;
  const rotation = new THREE.Matrix4();
  const zAxis = new THREE.Vector3(0, 0, 1);

  function resetView() {
    camFocus.copy(body);
    camYaw = robotHeading;
    lastDragEnd = -10;
    if (cameraMode === 'chase') {
      // Heroic third-person chase camera behind robot looking slightly forward into the horizon
      const cos = Math.cos(camYaw);
      const sin = Math.sin(camYaw);
      controls.target.set(
        camFocus.x + cos * distance * 0.36,
        camFocus.y + sin * distance * 0.36,
        camFocus.z + distance * 0.09,
      );
      camera.position.set(
        camFocus.x - cos * distance * 1.32,
        camFocus.y - sin * distance * 1.32,
        camFocus.z + distance * 0.28,
      );
    } else {
      // Heroic 3/4 front-right showcase orbit angle with panoramic horizon visible
      const frontAngle = camYaw + 0.62;
      const cos = Math.cos(frontAngle);
      const sin = Math.sin(frontAngle);
      controls.target.set(camFocus.x, camFocus.y, camFocus.z + distance * 0.08);
      camera.position.set(
        camFocus.x + cos * distance * 1.28,
        camFocus.y + sin * distance * 1.28,
        camFocus.z + distance * 0.28,
      );
    }
    controls.update();
  }

  function setCameraMode(next: CameraMode) {
    cameraMode = next;
    resetView();
  }

  function triggerShake(duration = 0.28) {
    if (!reducedMotion) shakeTime = Math.max(shakeTime, duration);
  }

  function setDark(dark: boolean) {
    setBackdrop(dark ? 'night-observatory' : 'alpine-park');
  }
  resetView();
  setBackdrop('alpine-park');

  const resize = new ResizeObserver(() => {
    const {clientWidth: width, clientHeight: height} = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  });
  resize.observe(host);

  const tmpOffset = new THREE.Vector3();
  const tmpTargetOffset = new THREE.Vector3();
  const shakeVec = new THREE.Vector3();

  function render() {
    frame = requestAnimationFrame(render);
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0.001, t - lastFrameT));
    lastFrameT = t;
    if (!active || document.hidden) return;

    // Gimbal-stabilized follow camera: smooth horizontal tracking + heavily damped Z
    if (follow && !first) {
      const aXY = 1 - Math.exp(-(reducedMotion ? 10.0 : 7.5) * dt);
      const aZ = 1 - Math.exp(-1.5 * dt);
      const dx = (body.x - camFocus.x) * aXY;
      const dy = (body.y - camFocus.y) * aXY;
      const dz = (body.z - camFocus.z) * aZ;
      camFocus.x += dx; camFocus.y += dy; camFocus.z += dz;
      camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
      controls.target.x += dx; controls.target.y += dy; controls.target.z += dz;

      // In Chase mode, gently orbit behind the robot's heading when user isn't manually inspecting
      if (cameraMode === 'chase' && !userDragging && (t - lastDragEnd) > 2.2) {
        const yawDiff = wrapAngle(robotHeading - camYaw);
        if (Math.abs(yawDiff) > 0.0005) {
          const stepYaw = yawDiff * (1 - Math.exp(-(reducedMotion ? 6.0 : 3.4) * dt));
          camYaw = wrapAngle(camYaw + stepYaw);
          tmpOffset.copy(camera.position).sub(camFocus).applyAxisAngle(zAxis, stepYaw);
          tmpTargetOffset.copy(controls.target).sub(camFocus).applyAxisAngle(zAxis, stepYaw);
          camera.position.copy(camFocus).add(tmpOffset);
          controls.target.copy(camFocus).add(tmpTargetOffset);
        }
      }
    }

    // Subtle animated chevrons on launch pad
    if (!reducedMotion && playgroundGroup.visible) {
      for (let i = 0; i < chevMeshes.length; i++) {
        const m = chevMeshes[i].material as THREE.MeshBasicMaterial;
        const wave = 0.5 + 0.5 * Math.sin(t * 3.4 - i * 0.9);
        m.opacity = 0.16 + wave * 0.34;
      }
    }

    if (!reducedMotion && targetVisuals.length) {
      for (const tv of targetVisuals) {
        if (tv.kind === 'crystal' && tv.group.visible) {
          tv.coreMesh.rotation.z = t * 2.2;
          tv.coreMesh.rotation.x = Math.sin(t * 2.5) * 0.25;
          tv.coreMesh.position.z = Math.max(0.025, distance * 0.14) + Math.sin(t * 3.2) * (distance * 0.025);
        } else if (tv.id === activeId && !completedSet.has(tv.id)) {
          const pulse = 1 + Math.sin(t * 4.5) * 0.045;
          tv.coreMesh.scale.setScalar(pulse);
        } else {
          tv.coreMesh.scale.setScalar(1);
        }
      }
    }

    // Update checkpoint particle bursts
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dt;
      const p = b.age / b.duration;
      if (p >= 1) {
        scene.remove(b.mesh);
        b.mesh.dispose();
        b.mat.dispose();
        bursts.splice(i, 1);
        continue;
      }
      const ease = 1 - (1 - p) * (1 - p);
      const scale = Math.max(0.01, 1 - p);
      b.mat.opacity = 0.95 * (1 - p);
      for (let k = 0; k < b.vels.length; k++) {
        const v = b.vels[k];
        dummy.position.set(
          b.origin.x + v.x * ease * 0.65,
          b.origin.y + v.y * ease * 0.65,
          Math.max(0.01, b.origin.z + v.z * ease * 0.65 - 0.5 * distance * 1.2 * p * p),
        );
        dummy.rotation.set(p * 6 + k, p * 4, k);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        b.mesh.setMatrixAt(k, dummy.matrix);
      }
      b.mesh.instanceMatrix.needsUpdate = true;
    }

    if (activeTargetPos && guideArrow.visible) {
      if (activeId === null) {
        let best = activeTargetPos;
        let bestD = Infinity;
        for (const tv of targetVisuals) {
          if (completedSet.has(tv.id)) continue;
          const d = Math.hypot(tv.pos.x - body.x, tv.pos.y - body.y);
          if (d < bestD) { bestD = d; best = tv.pos; }
        }
        activeTargetPos = best;
      }
      const dx = activeTargetPos.x - body.x;
      const dy = activeTargetPos.y - body.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.02) {
        const ang = Math.atan2(dy, dx);
        const orbit = Math.min(dist * 0.45, Math.max(0.11, distance * 0.34));
        guideArrow.position.set(
          body.x + Math.cos(ang) * orbit,
          body.y + Math.sin(ang) * orbit,
          Math.max(0.025, distance * 0.08) + (reducedMotion ? 0 : Math.sin(t * 5) * distance * 0.012),
        );
        guideArrow.rotation.set(0, 0, ang);
      }
    }

    controls.update();

    // Transient impulse camera shake (applied only during render, restored immediately)
    let shook = false;
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      const amp = distance * 0.022 * (shakeTime / 0.28);
      shakeVec.set((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp * 0.6);
      camera.position.add(shakeVec);
      shook = true;
    }

    skyDome.position.set(camera.position.x, camera.position.y, 0);
    renderer.render(scene, camera);

    if (shook) camera.position.sub(shakeVec);
  }
  render();
  return {
    resetView, setDark, setBackdrop, setArena, updateArenaProgress, setCameraMode, triggerShake,
    setFollow(value: boolean) { follow = value; if (value) resetView(); },
    setVisible(value: boolean) { active = value; },
    load(items: Geometry[]) {
      for (const item of items) {
        const s = item.size ?? [1, 1, 1];
        let geometry: THREE.BufferGeometry;
        if (item.type === 7) {
          geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.BufferAttribute(item.vertices!, 3));
          geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(item.faces!), 1));
          geometry.computeVertexNormals();
        } else if (item.type === 6) geometry = new THREE.BoxGeometry(s[0] * 2, s[1] * 2, s[2] * 2);
        else if (item.type === 5) geometry = new THREE.CylinderGeometry(s[0], s[0], s[1] * 2, 24).rotateX(Math.PI / 2);
        else if (item.type === 3) geometry = new THREE.CapsuleGeometry(s[0], s[1] * 2, 6, 16).rotateX(Math.PI / 2);
        else geometry = new THREE.SphereGeometry(1, 20, 12).scale(s[0], item.type === 4 ? s[1] : s[0], item.type === 4 ? s[2] : s[0]);
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(item.color[0], item.color[1], item.color[2]), roughness: .52, metalness: .18,
          opacity: item.color[3], transparent: item.color[3] < 1,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh); meshes.set(item.id, mesh); geometries.add(geometry); materials.add(material);
      }
    },
    update(state: Snapshot) {
      const next = new THREE.Vector3().fromArray(state.position);
      if (typeof state.heading === 'number' && Number.isFinite(state.heading)) {
        robotHeading = state.heading;
      }
      if (first) {
        body.copy(next);
        camYaw = robotHeading;
        resetView();
        first = false;
      } else if (follow && next.distanceToSquared(body) > (distance * 1.5) ** 2) {
        body.copy(next);
        camYaw = robotHeading;
        resetView();
      } else {
        body.copy(next);
      }
      sun.position.copy(body).addScaledVector(sunDirVec, distance);
      sun.target.position.copy(body);
      skyDome.position.set(body.x, body.y, 0);
      floor.position.set(body.x, body.y, -.0002);
      if (activeFloorTex) {
        activeFloorTex.offset.set(body.x / tileWorldSize, body.y / tileWorldSize);
      }
      for (const [id, mesh] of meshes) {
        const r = id * 9, m = state.rotations;
        mesh.position.fromArray(state.positions, id * 3);
        rotation.set(m[r], m[r+1], m[r+2], 0, m[r+3], m[r+4], m[r+5], 0, m[r+6], m[r+7], m[r+8], 0, 0, 0, 0, 1);
        mesh.quaternion.setFromRotationMatrix(rotation);
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame); resize.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      clearArena();
      for (const b of bursts) { scene.remove(b.mesh); b.mesh.dispose(); b.mat.dispose(); }
      bursts.length = 0;
      burstGeo.dispose();
      for (const g of pgGeos) g.dispose();
      for (const m of pgMats) m.dispose();
      guideGeo.dispose(); guideMat.dispose();
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      floorGeo.dispose(); floorMat.dispose(); radialAlpha.dispose();
      skyGeo.dispose(); skyMat.dispose();
      floorTexCache.forEach(t => t.dispose());
      fallbackSkyCache.forEach(t => t.dispose());
      loadedSkyCache.forEach(({tex, envRT}) => { tex.dispose(); envRT.dispose(); });
      pmrem.dispose();
      sun.shadow.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
