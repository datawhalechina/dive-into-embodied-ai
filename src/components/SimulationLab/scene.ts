import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {ArenaSpec} from '@site/simulation/runtime/arenas.mjs';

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

export function createScene(host: HTMLElement, distance: number, label: string, onLost: () => void) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', label);
  host.appendChild(renderer.domElement);
  const lost = (event: Event) => { event.preventDefault(); onLost(); };
  renderer.domElement.addEventListener('webglcontextlost', lost);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, .001, 500);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !reducedMotion;
  controls.enablePan = false;
  controls.minDistance = distance * .4;
  controls.maxDistance = distance * 4.5;
  controls.maxPolarAngle = Math.PI / 2 - .02;
  const ambient = new THREE.HemisphereLight(0xffffff, 0x52657d, 2);
  ambient.up.set(0, 0, 1);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff5e4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {left: -distance * 3, right: distance * 3, top: distance * 3, bottom: -distance * 3, near: .001, far: distance * 14});
  sun.shadow.bias = -.0001;
  sun.shadow.normalBias = distance * .002;
  scene.add(sun, sun.target);
  const floorMaterial = new THREE.MeshStandardMaterial({roughness: 1});
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), floorMaterial);
  floor.position.z = -.0002; floor.receiveShadow = true; scene.add(floor);
  const tile = distance <= 0.8 ? distance / 5 : distance / 2;
  const grid = new THREE.GridHelper(tile * 160, 160, '#788ca2', '#a8b6c7');
  grid.rotation.x = Math.PI / 2; grid.position.z = .0001; scene.add(grid);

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
      group.add(ring);
      arenaGeos.push(ringGeo);
      arenaMats.push(ringMat);

      if (target.kind === 'crystal') {
        const size = Math.max(0.022, target.radius * 0.34);
        const coreGeo = new THREE.OctahedronGeometry(size, 0);
        const coreMat = new THREE.MeshStandardMaterial({color: '#f59e0b', emissive: '#d97706', emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.35});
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
        const coreMat = new THREE.MeshStandardMaterial({color: '#0a84ff', emissive: '#0a84ff', emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.2, transparent: true, opacity: 0.9});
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
  let first = true, active = true, follow = true, frame = 0;
  const rotation = new THREE.Matrix4();
  function resetView() {
    controls.target.copy(body);
    camera.position.copy(body).add(new THREE.Vector3(distance * .85, -distance, distance * .6));
    controls.update();
  }
  function setDark(dark: boolean) {
    const color = dark ? '#1b2433' : '#edf2f7';
    renderer.setClearColor(color);
    scene.fog = new THREE.Fog(color, distance * 8, distance * 35);
    floorMaterial.color.set(dark ? '#293548' : '#e4ebf3');
    (grid.material as THREE.LineBasicMaterial).opacity = dark ? .26 : .46;
    (grid.material as THREE.LineBasicMaterial).transparent = true;
  }
  resetView(); setDark(false);
  const resize = new ResizeObserver(() => {
    const {clientWidth: width, clientHeight: height} = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
  });
  resize.observe(host);
  function render() {
    frame = requestAnimationFrame(render);
    if (!active || document.hidden) return;
    const t = performance.now() / 1000;
    if (!reducedMotion && targetVisuals.length) {
      for (const tv of targetVisuals) {
        if (tv.kind === 'crystal' && tv.group.visible) {
          tv.coreMesh.rotation.z = t * 2.2;
          tv.coreMesh.rotation.x = Math.sin(t * 2.5) * 0.25;
          tv.coreMesh.position.z = Math.max(0.025, tv.pos.z * 0 + distance * 0.14) + Math.sin(t * 3.2) * (distance * 0.025);
        } else if (tv.id === activeId && !completedSet.has(tv.id)) {
          const pulse = 1 + Math.sin(t * 4.5) * 0.045;
          tv.coreMesh.scale.setScalar(pulse);
        } else {
          tv.coreMesh.scale.setScalar(1);
        }
      }
    }
    if (activeTargetPos && guideArrow.visible) {
      // For unordered crystal arenas, point to the closest remaining crystal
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
    renderer.render(scene, camera);
  }
  render();
  return {
    resetView, setDark, setArena, updateArenaProgress,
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
          color: new THREE.Color(item.color[0], item.color[1], item.color[2]), roughness: .6, metalness: .15,
          opacity: item.color[3], transparent: item.color[3] < 1,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh); meshes.set(item.id, mesh); geometries.add(geometry); materials.add(material);
      }
    },
    update(state: Snapshot) {
      const next = new THREE.Vector3().fromArray(state.position);
      if (first) { body = next; resetView(); first = false; }
      else if (follow) { const delta = next.clone().sub(body); camera.position.add(delta); controls.target.add(delta); }
      body = next;
      sun.position.copy(body).add(new THREE.Vector3(distance, -distance, distance * 3));
      sun.target.position.copy(body);
      grid.position.x = Math.round(body.x / tile) * tile;
      grid.position.y = Math.round(body.y / tile) * tile;
      floor.position.x = body.x; floor.position.y = body.y;
      for (const [id, mesh] of meshes) {
        const r = id * 9, m = state.rotations;
        mesh.position.fromArray(state.positions, id * 3);
        rotation.set(m[r], m[r+1], m[r+2], 0, m[r+3], m[r+4], m[r+5], 0, m[r+6], m[r+7], m[r+8], 0, 0, 0, 0, 1);
        mesh.quaternion.setFromRotationMatrix(rotation);
      }
    },
    dispose() {
      cancelAnimationFrame(frame); resize.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      clearArena();
      guideGeo.dispose(); guideMat.dispose();
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      floor.geometry.dispose(); floorMaterial.dispose(); grid.geometry.dispose();
      (grid.material as THREE.Material).dispose(); sun.shadow.dispose();
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    },
  };
}
