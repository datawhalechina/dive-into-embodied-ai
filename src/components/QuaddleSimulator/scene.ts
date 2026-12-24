import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {
  BACKDROP_THEMES,
  createFloorTexture,
  createProceduralSkyTexture,
  createRadialAlphaTexture,
  type BackdropId,
} from '../SimulationLab/backdrops';

export type Geometry = {id: number; mesh: number; vertices: Float32Array; faces: Int32Array; color: Float32Array};
export type Snapshot = {
  time: number;
  mode: 'walk' | 'stand';
  skill?: string | null;
  gyroEnabled?: boolean;
  recoveryStatus?: string;
  pitchDeg?: number;
  rollDeg?: number;
  paused: boolean;
  position: Float64Array;
  speed: number;
  upright: number;
  positions: Float64Array;
  rotations: Float64Array;
};

export function createScene(
  host: HTMLElement,
  onLost: () => void,
  ariaLabel = 'Quaddle real-time physics simulation',
  backdropBaseUrl = '',
) {
  const renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label', ariaLabel);
  renderer.domElement.setAttribute('role', 'img');
  host.appendChild(renderer.domElement);
  renderer.domElement.addEventListener('webglcontextlost', onLost);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .001, 120);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = .15;
  controls.maxDistance = 1.5;
  controls.maxPolarAngle = Math.PI / 2 - .02;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const loader = new THREE.TextureLoader();

  const hemi = new THREE.HemisphereLight(0xffffff, 0x7b8ea3, 1.5);
  hemi.up.set(0, 0, 1);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff7ea, 2.35);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.01, far: 4});
  key.shadow.bias = -0.0001;
  key.shadow.normalBias = 0.001;
  scene.add(key, key.target);

  const skyGeo = new THREE.SphereGeometry(28, 64, 32);
  const skyMat = new THREE.MeshBasicMaterial({side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false});
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.rotation.x = Math.PI / 2;
  skyDome.renderOrder = -2;
  scene.add(skyDome);

  const floorRadius = 5.5;
  const tileSize = 0.22;
  const floorRepeats = (floorRadius * 2) / tileSize;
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
  floor.position.z = -0.0001;
  floor.receiveShadow = true;
  floor.renderOrder = -1;
  scene.add(floor);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const floorTexCache = new Map<BackdropId, THREE.CanvasTexture>();
  const fallbackCache = new Map<BackdropId, THREE.CanvasTexture>();
  const skyCache = new Map<BackdropId, {tex: THREE.Texture; envRT: THREE.WebGLRenderTarget}>();
  const loading = new Set<BackdropId>();
  let currentId: BackdropId = 'studio-lab';
  let activeFloorTex: THREE.CanvasTexture | null = null;
  let disposed = false;

  const applyTheme = (id: BackdropId) => {
    currentId = id;
    const theme = BACKDROP_THEMES[id];
    renderer.setClearColor(theme.skyHorizon);
    renderer.toneMappingExposure = theme.exposure;
    hemi.color.setHex(theme.hemiSky);
    hemi.groundColor.setHex(theme.hemiGround);
    hemi.intensity = theme.hemiIntensity;
    key.color.setHex(theme.sunColor);
    key.intensity = theme.sunIntensity;

    let fTex = floorTexCache.get(id);
    if (!fTex) {
      fTex = createFloorTexture(theme, maxAniso);
      fTex.repeat.set(floorRepeats, floorRepeats);
      floorTexCache.set(id, fTex);
    }
    activeFloorTex = fTex;
    fTex.offset.set(body.x / tileSize, body.y / tileSize);
    floorMat.map = fTex;
    floorMat.roughness = theme.roughness;
    floorMat.metalness = theme.metalness;
    floorMat.needsUpdate = true;

    const cached = skyCache.get(id);
    if (cached) {
      skyMat.map = cached.tex;
      skyMat.needsUpdate = true;
      scene.environment = cached.envRT.texture;
      scene.environmentRotation.set(Math.PI / 2, 0, 0);
      scene.environmentIntensity = theme.envIntensity;
      return;
    }

    let fb = fallbackCache.get(id);
    if (!fb) {
      fb = createProceduralSkyTexture(theme);
      fallbackCache.set(id, fb);
    }
    skyMat.map = fb;
    skyMat.needsUpdate = true;

    if (!backdropBaseUrl || loading.has(id)) return;
    loading.add(id);
    loader.load(
      `${backdropBaseUrl}${theme.file}`,
      tex => {
        loading.delete(id);
        if (disposed) { tex.dispose(); return; }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.wrapS = THREE.RepeatWrapping;
        const envRT = pmrem.fromEquirectangular(tex);
        skyCache.set(id, {tex, envRT});
        if (currentId === id) {
          skyMat.map = tex;
          skyMat.needsUpdate = true;
          scene.environment = envRT.texture;
          scene.environmentRotation.set(Math.PI / 2, 0, 0);
          scene.environmentIntensity = theme.envIntensity;
        }
      },
      undefined,
      () => { loading.delete(id); },
    );
  };

  const robot = new Map<number, THREE.Mesh>();
  const geometries = new Map<number, THREE.BufferGeometry>();
  const materials: THREE.Material[] = [];
  let body = new THREE.Vector3(0, 0, .05);
  const camFocus = body.clone();
  let first = true, active = true, frame = 0, lastFrameT = performance.now() / 1000;
  const rotation = new THREE.Matrix4();
  function resetView() {
    camFocus.copy(body);
    controls.target.copy(camFocus).add(new THREE.Vector3(0, 0, .02));
    camera.position.copy(camFocus).add(new THREE.Vector3(.27, -.30, .14));
    controls.update();
  }
  resetView();
  applyTheme('studio-lab');

  const resize = new ResizeObserver(() => {
    const width = host.clientWidth, height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  });
  resize.observe(host);
  function render() {
    frame = requestAnimationFrame(render);
    const t = performance.now() / 1000;
    const dt = Math.min(0.05, Math.max(0.001, t - lastFrameT));
    lastFrameT = t;
    if (active && !document.hidden) {
      if (!first) {
        const aXY = 1 - Math.exp(-7.5 * dt);
        const aZ = 1 - Math.exp(-1.4 * dt);
        const dx = (body.x - camFocus.x) * aXY;
        const dy = (body.y - camFocus.y) * aXY;
        const dz = (body.z - camFocus.z) * aZ;
        camFocus.x += dx; camFocus.y += dy; camFocus.z += dz;
        camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
        controls.target.x += dx; controls.target.y += dy; controls.target.z += dz;
      }
      controls.update();
      skyDome.position.set(camera.position.x, camera.position.y, 0);
      renderer.render(scene, camera);
    }
  }
  render();
  return {
    resetView,
    setVisible(value: boolean) { active = value; },
    setDark(dark: boolean) { applyTheme(dark ? 'night-observatory' : 'studio-lab'); },
    load(meshes: Geometry[]) {
      for (const item of meshes) {
        let geo = geometries.get(item.mesh);
        if (!geo) {
          geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(item.vertices, 3));
          geo.setIndex(new THREE.BufferAttribute(new Uint32Array(item.faces), 1));
          geo.computeVertexNormals();
          geometries.set(item.mesh, geo);
        }
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(item.color[0], item.color[1], item.color[2]),
          roughness: .52,
          metalness: .18,
        });
        materials.push(material);
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        robot.set(item.id, mesh);
      }
    },
    update(state: Snapshot) {
      const next = new THREE.Vector3(...Array.from(state.position) as [number, number, number]);
      if (first || next.distanceToSquared(body) > 0.36) {
        body.copy(next); resetView(); first = false;
      } else {
        body.copy(next);
      }
      key.position.copy(body).add(new THREE.Vector3(.55, -.45, 1.1));
      key.target.position.copy(body);
      skyDome.position.set(body.x, body.y, 0);
      floor.position.set(body.x, body.y, -.0001);
      if (activeFloorTex) activeFloorTex.offset.set(body.x / tileSize, body.y / tileSize);
      for (const [id, mesh] of robot) {
        const p = id * 3, r = id * 9, m = state.rotations;
        mesh.position.fromArray(state.positions, p);
        rotation.set(m[r], m[r+1], m[r+2], 0, m[r+3], m[r+4], m[r+5], 0, m[r+6], m[r+7], m[r+8], 0, 0, 0, 0, 1);
        mesh.quaternion.setFromRotationMatrix(rotation);
      }
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      for (const geo of geometries.values()) geo.dispose();
      for (const material of materials) material.dispose();
      floorGeo.dispose(); floorMat.dispose(); radialAlpha.dispose();
      skyGeo.dispose(); skyMat.dispose();
      floorTexCache.forEach(t => t.dispose());
      fallbackCache.forEach(t => t.dispose());
      skyCache.forEach(({tex, envRT}) => { tex.dispose(); envRT.dispose(); });
      pmrem.dispose(); key.shadow.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
