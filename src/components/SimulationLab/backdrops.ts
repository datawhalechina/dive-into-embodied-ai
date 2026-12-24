import * as THREE from 'three';

export type BackdropId = 'studio-lab' | 'alpine-park' | 'sunset-track' | 'night-observatory';

export interface BackdropTheme {
  id: BackdropId;
  file: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  groundTint: string;
  floorBase: string;
  floorAlt: string;
  gridMajor: string;
  gridMinor: string;
  gridAccent: string;
  sunColor: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  envIntensity: number;
  exposure: number;
  roughness: number;
  metalness: number;
}

export const BACKDROP_ORDER: BackdropId[] = [
  'studio-lab',
  'alpine-park',
  'sunset-track',
  'night-observatory',
];

export const BACKDROP_THEMES: Record<BackdropId, BackdropTheme> = {
  'studio-lab': {
    id: 'studio-lab',
    file: 'studio-lab.webp',
    skyTop: '#9fc8f2',
    skyMid: '#d9ecfc',
    skyHorizon: '#eef3f8',
    groundTint: '#cfd6de',
    floorBase: '#e8edf2',
    floorAlt: '#dfe6ee',
    gridMajor: '#8fa3b8',
    gridMinor: '#c5d0dc',
    gridAccent: '#2563eb',
    sunColor: 0xfff7ea,
    sunIntensity: 2.35,
    sunDir: [1.1, -0.9, 2.6],
    hemiSky: 0xffffff,
    hemiGround: 0x7b8ea3,
    hemiIntensity: 1.5,
    envIntensity: 0.72,
    exposure: 1.05,
    roughness: 0.72,
    metalness: 0.06,
  },
  'alpine-park': {
    id: 'alpine-park',
    file: 'alpine-park.webp',
    skyTop: '#2c6ec2',
    skyMid: '#7ab6ea',
    skyHorizon: '#e9f0f5',
    groundTint: '#a5ba93',
    floorBase: '#dfe6da',
    floorAlt: '#d4decc',
    gridMajor: '#6f8b6b',
    gridMinor: '#b2c2aa',
    gridAccent: '#16a34a',
    sunColor: 0xfff3d4,
    sunIntensity: 2.65,
    sunDir: [0.9, -1.2, 2.4],
    hemiSky: 0xdff0ff,
    hemiGround: 0x677e59,
    hemiIntensity: 1.4,
    envIntensity: 0.75,
    exposure: 1.06,
    roughness: 0.78,
    metalness: 0.04,
  },
  'sunset-track': {
    id: 'sunset-track',
    file: 'sunset-track.webp',
    skyTop: '#3d5a94',
    skyMid: '#d58a68',
    skyHorizon: '#f8cc92',
    groundTint: '#c8a582',
    floorBase: '#e2d5c6',
    floorAlt: '#d7c6b3',
    gridMajor: '#9a785c',
    gridMinor: '#c7b39d',
    gridAccent: '#ea580c',
    sunColor: 0xffca8a,
    sunIntensity: 2.75,
    sunDir: [1.5, -0.6, 1.4],
    hemiSky: 0xffe4c4,
    hemiGround: 0x7d6048,
    hemiIntensity: 1.32,
    envIntensity: 0.78,
    exposure: 1.04,
    roughness: 0.74,
    metalness: 0.06,
  },
  'night-observatory': {
    id: 'night-observatory',
    file: 'night-observatory.webp',
    skyTop: '#071122',
    skyMid: '#122642',
    skyHorizon: '#1f3a59',
    groundTint: '#141e2e',
    floorBase: '#1d283b',
    floorAlt: '#172132',
    gridMajor: '#3e6a92',
    gridMinor: '#273d58',
    gridAccent: '#38bdf8',
    sunColor: 0xc2e4ff,
    sunIntensity: 2.1,
    sunDir: [1.0, -1.0, 2.4],
    hemiSky: 0x90c6ff,
    hemiGround: 0x1e2c42,
    hemiIntensity: 1.38,
    envIntensity: 0.85,
    exposure: 1.12,
    roughness: 0.62,
    metalness: 0.12,
  },
};

export function createProceduralSkyTexture(theme: BackdropTheme): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, theme.skyTop);
  grad.addColorStop(0.32, theme.skyMid);
  grad.addColorStop(0.50, theme.skyHorizon);
  grad.addColorStop(0.56, theme.groundTint);
  grad.addColorStop(1.0, theme.groundTint);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export function createFloorTexture(theme: BackdropTheme, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Subtle 2x2 architectural tile checkerboard base
  ctx.fillStyle = theme.floorBase;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = theme.floorAlt;
  ctx.fillRect(0, 0, size / 2, size / 2);
  ctx.fillRect(size / 2, size / 2, size / 2, size / 2);

  // Subtle surface micro-grain so floor feels like satin concrete / studio deck, not flat plastic
  const isDark = theme.id === 'night-observatory';
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.022)';
  for (let i = 0; i < 900; i++) {
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Minor sub-grid lines (4 subdivisions per tile)
  const step = size / 4;
  ctx.strokeStyle = theme.gridMinor;
  ctx.globalAlpha = isDark ? 0.42 : 0.55;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 1; i < 4; i++) {
    if (i === 2) continue;
    const p = i * step + 0.5;
    ctx.moveTo(p, 0); ctx.lineTo(p, size);
    ctx.moveTo(0, p); ctx.lineTo(size, p);
  }
  ctx.stroke();

  // Major tile seams
  ctx.strokeStyle = theme.gridMajor;
  ctx.globalAlpha = isDark ? 0.58 : 0.62;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const pos of [0.5, size / 2 + 0.5]) {
    ctx.moveTo(pos, 0); ctx.lineTo(pos, size);
    ctx.moveTo(0, pos); ctx.lineTo(size, pos);
  }
  ctx.stroke();

  // Subtle precision crosshairs at major intersections
  ctx.strokeStyle = theme.gridAccent;
  ctx.globalAlpha = isDark ? 0.45 : 0.34;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const x of [0, size / 2]) {
    for (const y of [0, size / 2]) {
      ctx.moveTo(x - 10, y + 0.5); ctx.lineTo(x + 10, y + 0.5);
      ctx.moveTo(x + 0.5, y - 10); ctx.lineTo(x + 0.5, y + 10);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createRadialAlphaTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c * 0.99);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.56, '#ffffff');
  grad.addColorStop(0.76, '#a0a0a0');
  grad.addColorStop(0.91, '#282828');
  grad.addColorStop(1.0, '#000000');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}
