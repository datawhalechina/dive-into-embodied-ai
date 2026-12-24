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

export type Geometry = {id: number; type: number; size?: Float64Array; mesh?: number; vertices?: Float32Array; faces?: Int32Array; color: Float32Array};
export type Snapshot = {
  time: number;
  paused: boolean;
  mode: 'manual' | 'showcase';
  position: Float64Array;
  positions: Float64Array;
  rotations: Float64Array;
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

export function createScene(
  host: HTMLElement,
  distance: number,
  label: string,
  onLost: () => void,
  backdropBaseUrl = '',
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
  const camera = new THREE.PerspectiveCamera(42, 1, .001, Math.max(500, distance * 90));
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reducedMotion;
  controls.enablePan = false;
  controls.minDistance = distance * .4;
  controls.maxDistance = distance * 4.5;
  controls.maxPolarAngle = Math.PI / 2 - .02;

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
  let sunDirVec = new THREE.Vector3(1.1, -0.9, 2.6);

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

  // Backdrop asset caches (instant switching after first load)
  const floorTexCache = new Map<BackdropId, THREE.CanvasTexture>();
  const fallbackSkyCache = new Map<BackdropId, THREE.CanvasTexture>();
  const loadedSkyCache = new Map<BackdropId, {tex: THREE.Texture; envRT: THREE.WebGLRenderTarget}>();
  const pendingLoads = new Set<BackdropId>();
  let currentBackdrop: BackdropId = 'studio-lab';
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

  function applyTargetStates() {
    activeTargetPos = null;
    let nearestDist = Infinity;
    for (const tv of targetVisuals) {
      const done = completedSet.has(tv.id);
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
    completedSet = new Set(completedIds);
    activeId = nextActiveId;
    applyTargetStates();
  }

  const meshes = new Map<number, THREE.Mesh>();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  let body = new THREE.Vector3(0, 0, distance * .15);
  const camFocus = body.clone();
  let first = true, active = true, follow = true, frame = 0, lastFrameT = performance.now() / 1000;
  const rotation = new THREE.Matrix4();
  function resetView() {
    camFocus.copy(body);
    controls.target.copy(camFocus).add(new THREE.Vector3(0, 0, distance * .06));
    camera.position.copy(camFocus).add(new THREE.Vector3(distance * .88, -distance * 1.02, distance * .38));
    controls.update();
  }
  function setDark(dark: boolean) {
    setBackdrop(dark ? 'night-observatory' : 'studio-lab');
  }
  resetView();
  setBackdrop('studio-lab');

  const resize = new ResizeObserver(() => {
    const {clientWidth: width, clientHeight: height} = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  });
  resize.observe(host);
  function render() {
    frame = requestAnimationFrame(render);
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0.001, t - lastFrameT));
    lastFrameT = t;
    if (!active || document.hidden) return;
    // Gimbal-stabilized follow camera: smooth horizontal tracking + heavily damped Z so footsteps never shake the horizon
    if (follow && !first) {
      const aXY = 1 - Math.exp(-(reducedMotion ? 10.0 : 7.5) * dt);
      const aZ = 1 - Math.exp(-1.4 * dt);
      const dx = (body.x - camFocus.x) * aXY;
      const dy = (body.y - camFocus.y) * aXY;
      const dz = (body.z - camFocus.z) * aZ;
      camFocus.x += dx; camFocus.y += dy; camFocus.z += dz;
      camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
      controls.target.x += dx; controls.target.y += dy; controls.target.z += dz;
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
    skyDome.position.set(camera.position.x, camera.position.y, 0);
    renderer.render(scene, camera);
  }
  render();
  return {
    resetView, setDark, setBackdrop, setArena, updateArenaProgress,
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
      if (first) { body.copy(next); resetView(); first = false; }
      else if (follow && next.distanceToSquared(body) > (distance * 1.5) ** 2) {
        body.copy(next); resetView();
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
