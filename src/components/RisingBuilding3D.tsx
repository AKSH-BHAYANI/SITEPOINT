import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Pause, Play, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';

type CameraPreset = 'hero' | 'iso' | 'aerial';

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  // Shifted target left so the skyscraper rises dramatically on the right-center behind hero copy
  hero: { pos: [11.5, 4.6, 17.5], target: [-3.4, 5.4, 0] },
  iso: { pos: [16.5, 11.8, 17.8], target: [-1.8, 4.8, 0] },
  aerial: { pos: [12.5, 22.0, 14.5], target: [-0.8, 2.8, 0] },
};

const TOTAL_FLOORS = 11;
const FLOOR_HEIGHT = 1.04;
const BUILDING_W = 5.8;
const BUILDING_D = 4.8;

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createConcreteTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 512;
  cCanvas.height = 512;
  const ctx = cCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d');

  if (ctx && bCtx) {
    ctx.fillStyle = '#4B4E58';
    ctx.fillRect(0, 0, 512, 512);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, 512, 512);

    // Aggregate speckle & weathering streaks
    for (let i = 0; i < 8000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 56 + Math.floor(Math.random() * 38);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 7})`;
      ctx.fillRect(x, y, 2, 2);

      const bv = 100 + Math.floor(Math.random() * 60);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Subtle board-form panel seams
    ctx.strokeStyle = 'rgba(18,18,24,0.45)';
    ctx.lineWidth = 2;
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 2.5;
    for (let p = 0; p < 512; p += 128) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(p, 0);
      bCtx.lineTo(p, 512);
      bCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, p);
      bCtx.lineTo(512, p);
      bCtx.stroke();
    }

    // Formwork tie-rod indentations
    for (let y = 32; y < 512; y += 64) {
      for (let x = 32; x < 512; x += 64) {
        ctx.fillStyle = 'rgba(16,16,22,0.55)';
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();

        bCtx.fillStyle = '#202020';
        bCtx.beginPath();
        bCtx.arc(x, y, 3, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createCurtainWallTexture(maxAnisotropy: number, seedOffset = 0): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 512;
  cCanvas.height = 128;
  const ctx = cCanvas.getContext('2d');

  const eCanvas = document.createElement('canvas');
  eCanvas.width = 512;
  eCanvas.height = 128;
  const eCtx = eCanvas.getContext('2d');

  if (ctx && eCtx) {
    // Deep architectural glass gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 128);
    bgGrad.addColorStop(0, '#1B283C');
    bgGrad.addColorStop(0.55, '#111927');
    bgGrad.addColorStop(1, '#0C121D');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 512, 128);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 512, 128);

    const panes = 8;
    const pw = 512 / panes;

    for (let i = 0; i < panes; i++) {
      const hash = Math.sin((i + 1) * 12.9898 + seedOffset * 78.233) * 43758.5453;
      const r = hash - Math.floor(hash);

      // Subtle cool sky reflection variation per pane
      const shade = 14 + Math.floor(r * 26);
      ctx.fillStyle = `rgba(${shade + 10}, ${shade + 24}, ${shade + 48}, 0.45)`;
      ctx.fillRect(i * pw + 4, 5, pw - 8, 118);

      // Select warmly lit interior architectural bays
      if (r > 0.62) {
        const wGrad = eCtx.createLinearGradient(i * pw, 0, i * pw, 128);
        wGrad.addColorStop(0, r > 0.82 ? '#FDBA74' : '#9A3412');
        wGrad.addColorStop(0.4, r > 0.82 ? '#F97316' : '#7C2D12');
        wGrad.addColorStop(1, '#1A0B04');
        eCtx.fillStyle = wGrad;
        eCtx.fillRect(i * pw + 6, 8, pw - 12, 110);

        // Bright ceiling strip fixture
        eCtx.fillStyle = '#FFEDD5';
        eCtx.fillRect(i * pw + 12, 14, pw - 24, 5);
      }

      // Dark anodized aluminum vertical mullion
      ctx.fillStyle = '#0D0E12';
      ctx.fillRect(i * pw, 0, 5, 128);
      ctx.fillStyle = '#272933';
      ctx.fillRect(i * pw + 5, 0, 1.5, 128);
    }

    // Horizontal transom bars
    ctx.fillStyle = '#0D0E12';
    ctx.fillRect(0, 0, 512, 7);
    ctx.fillRect(0, 96, 512, 5);
    ctx.fillRect(0, 121, 512, 7);
  }

  const map = new THREE.CanvasTexture(cCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const emissiveMap = new THREE.CanvasTexture(eCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = maxAnisotropy;

  return { map, emissiveMap };
}

function createGroundGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#08080A';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.08)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHazardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#F97316';
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = '#141418';
    for (let x = -64; x < 320; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 64);
      ctx.lineTo(x + 22, 64);
      ctx.lineTo(x + 48, 0);
      ctx.lineTo(x + 26, 0);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSafetyNetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(234, 88, 12, 0.25)';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(249, 115, 22, 0.72)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 128; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(128, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 237, 213, 0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 4, 128, 4);
    ctx.strokeRect(0, 120, 128, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSkylineWindowTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, 128, 256);
    for (let y = 12; y < 248; y += 16) {
      for (let x = 10; x < 118; x += 14) {
        if (Math.random() > 0.72) {
          ctx.fillStyle = Math.random() > 0.5 ? '#FB923C' : '#FDE68A';
          ctx.globalAlpha = 0.25 + Math.random() * 0.45;
          ctx.fillRect(x, y, 6, 4);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function easeOutCubic(x: number): number {
  const t = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - t, 3);
}

export interface RisingBuilding3DProps {
  className?: string;
  showControls?: boolean;
}

export const RisingBuilding3D: React.FC<RisingBuilding3DProps> = ({
  className = '',
  showControls = true,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);

  const [autoPlay, setAutoPlay] = useState(true);
  const [progressPct, setProgressPct] = useState(56);
  const [preset, setPreset] = useState<CameraPreset>('hero');
  const [controlsOpen, setControlsOpen] = useState(false);

  const autoPlayRef = useRef(true);
  const progressRef = useRef(0.56);
  const manualProgressRef = useRef<number | null>(null);
  const activePresetRef = useRef<CameraPreset>('hero');
  const transitionActiveRef = useRef(false);
  const lastUiSyncRef = useRef(0);

  useEffect(() => {
    autoPlayRef.current = autoPlay;
  }, [autoPlay]);

  const handlePresetClick = (nextPreset: CameraPreset) => {
    setPreset(nextPreset);
    activePresetRef.current = nextPreset;
    transitionActiveRef.current = true;
  };

  const handleScrub = (val: number) => {
    const clamped = Math.max(5, Math.min(100, val));
    setProgressPct(clamped);
    setAutoPlay(false);
    autoPlayRef.current = false;
    manualProgressRef.current = clamped / 100;
    progressRef.current = clamped / 100;
  };

  const handleReset = () => {
    manualProgressRef.current = null;
    progressRef.current = 0.08;
    setProgressPct(8);
    setAutoPlay(true);
    autoPlayRef.current = true;
    handlePresetClick('hero');
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 720;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#09090B');
    scene.fog = new THREE.FogExp2('#09090B', 0.022);

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.2, 160);
    camera.position.set(...CAMERA_PRESETS.hero.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Studio environment reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // OrbitControls — gentle zoom/rotate while keeping user-friendly bounds
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.hero.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minDistance = 12;
    controls.maxDistance = 34;
    controls.minPolarAngle = 0.3;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.update();

    const onControlStart = () => {
      transitionActiveRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // ------------------------------------------------------------------
    // Lighting Rig — Twilight Amber Rim + Warm Construction Key + Cool Sky
    // ------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight('#6B82B8', '#231710', 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFE2BF', 2.5);
    keyLight.position.set(14, 20, 14);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 52;
      keyLight.shadow.camera.left = -14;
      keyLight.shadow.camera.right = 14;
      keyLight.shadow.camera.top = 18;
      keyLight.shadow.camera.bottom = -8;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    // Dramatic warm amber rim backlight outlining crane & steel frame
    const rimLight = new THREE.DirectionalLight('#F97316', 2.1);
    rimLight.position.set(-14, 11, -12);
    scene.add(rimLight);

    // Cool moonlight fill on opposite flank
    const fillLight = new THREE.DirectionalLight('#5E83B8', 0.85);
    fillLight.position.set(-11, 6, 12);
    scene.add(fillLight);

    // Moving amber work floodlight following active top floor
    const activeFloorLight = new THREE.PointLight('#FB923C', 24, 16, 1.7);
    activeFloorLight.position.set(0, 5, 3);
    scene.add(activeFloorLight);

    // Second warm site yard light near excavator/foundation
    const yardLight = new THREE.PointLight('#F97316', 12, 12, 1.9);
    yardLight.position.set(5.5, 3.2, 3.5);
    scene.add(yardLight);

    // ------------------------------------------------------------------
    // Procedural PBR Textures & Materials
    // ------------------------------------------------------------------
    const { map: concreteMap, bumpMap: concreteBump } = createConcreteTextures(maxAniso);
    const groundGridTex = createGroundGridTexture(maxAniso);
    const hazardTex = createHazardTexture(maxAniso);
    const safetyNetTex = createSafetyNetTexture(maxAniso);
    const skylineWinTex = createSkylineWindowTexture(maxAniso);

    const glassSets = [
      createCurtainWallTexture(maxAniso, 1),
      createCurtainWallTexture(maxAniso, 2),
      createCurtainWallTexture(maxAniso, 3),
    ];

    const disposables: Array<{ dispose: () => void }> = [
      concreteMap,
      concreteBump,
      groundGridTex,
      hazardTex,
      safetyNetTex,
      skylineWinTex,
      envTex,
      ...glassSets.flatMap((g) => [g.map, g.emissiveMap]),
    ];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposables.push(m);
      return m;
    };

    const matConcrete = trackMat(
      new THREE.MeshStandardMaterial({
        map: concreteMap,
        bumpMap: concreteBump,
        bumpScale: 0.04,
        color: '#6A6E7A',
        roughness: 0.88,
        metalness: 0.06,
      })
    );
    const matSlabEdge = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#464954',
        roughness: 0.72,
        metalness: 0.25,
      })
    );
    const matSteel = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2A2D36',
        roughness: 0.3,
        metalness: 0.88,
      })
    );
    const matCore = trackMat(
      new THREE.MeshStandardMaterial({
        map: concreteMap,
        bumpMap: concreteBump,
        bumpScale: 0.05,
        color: '#525662',
        roughness: 0.9,
        metalness: 0.05,
      })
    );
    const matGlassList = glassSets.map((set) =>
      trackMat(
        new THREE.MeshPhysicalMaterial({
          map: set.map,
          emissive: '#FFFFFF',
          emissiveMap: set.emissiveMap,
          emissiveIntensity: 0.95,
          roughness: 0.14,
          metalness: 0.45,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          transparent: true,
          opacity: 0.9,
        })
      )
    );
    const matWarmStrip = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FFEDD5',
        emissive: '#F97316',
        emissiveIntensity: 2.2,
        roughness: 0.2,
      })
    );
    const matSafetyNet = trackMat(
      new THREE.MeshStandardMaterial({
        map: safetyNetTex,
        transparent: true,
        opacity: 0.86,
        emissive: '#EA580C',
        emissiveIntensity: 0.25,
        roughness: 0.75,
        side: THREE.DoubleSide,
      })
    );
    const matCraneSteel = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#F97316',
        roughness: 0.36,
        metalness: 0.58,
      })
    );
    const matRebar = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#78716C',
        roughness: 0.42,
        metalness: 0.86,
      })
    );
    const matTimber = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#785A3C',
        roughness: 0.85,
        metalness: 0.05,
      })
    );
    const matHazard = trackMat(
      new THREE.MeshStandardMaterial({
        map: hazardTex,
        roughness: 0.58,
        metalness: 0.12,
      })
    );
    const matBeacon = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FEF08A',
        emissive: '#F97316',
        emissiveIntensity: 3.0,
        roughness: 0.1,
      })
    );
    const matRedBeacon = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FCA5A5',
        emissive: '#EF4444',
        emissiveIntensity: 3.2,
        roughness: 0.1,
      })
    );

    // ------------------------------------------------------------------
    // Ground Site, Survey Grid & Distant Twilight City Skyline
    // ------------------------------------------------------------------
    const ground = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(75, 72)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: groundGridTex,
          roughness: 0.94,
          metalness: 0.06,
        })
      )
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Distant twilight city skyline blocks ringing the horizon
    const skylineMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#0D0E13',
        emissive: '#FFFFFF',
        emissiveMap: skylineWinTex,
        emissiveIntensity: 0.65,
        roughness: 0.9,
        metalness: 0.2,
      })
    );
    const skylineSpecs: Array<[number, number, number, number, number]> = [
      [-26, -24, 5.5, 16, 5],
      [-18, -28, 6.2, 22, 6],
      [-9, -30, 5.0, 12, 5],
      [2, -32, 7.0, 19, 6],
      [14, -28, 6.0, 24, 5],
      [24, -23, 5.8, 15, 6],
      [30, -10, 5.2, 13, 5.5],
      [-29, -11, 5.4, 14, 5.2],
      [-24, 8, 4.8, 10, 5],
      [27, 10, 5.0, 11, 4.8],
    ];
    for (const [bx, bz, bw, bh, bd] of skylineSpecs) {
      const bMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, bh, bd)), skylineMat);
      bMesh.position.set(bx, bh / 2, bz);
      scene.add(bMesh);
    }

    // Foundation slab pad + perimeter barriers + warm horizon halo
    const foundationGroup = new THREE.Group();
    const raftSlab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(BUILDING_W + 3.2, 0.42, BUILDING_D + 3.2)),
      matConcrete
    );
    raftSlab.position.y = 0.21;
    raftSlab.receiveShadow = true;
    raftSlab.castShadow = true;
    foundationGroup.add(raftSlab);

    // Hazard perimeter curb strip
    const curbGeo = trackGeo(new THREE.BoxGeometry(BUILDING_W + 3.35, 0.14, 0.16));
    const curbN = new THREE.Mesh(curbGeo, matHazard);
    curbN.position.set(0, 0.36, (BUILDING_D + 3.25) / 2);
    const curbS = curbN.clone();
    curbS.position.z = -(BUILDING_D + 3.25) / 2;
    foundationGroup.add(curbN, curbS);

    const curbGeoSide = trackGeo(new THREE.BoxGeometry(0.16, 0.14, BUILDING_D + 3.35));
    const curbE = new THREE.Mesh(curbGeoSide, matHazard);
    curbE.position.set((BUILDING_W + 3.25) / 2, 0.36, 0);
    const curbW = curbE.clone();
    curbW.position.x = -(BUILDING_W + 3.25) / 2;
    foundationGroup.add(curbE, curbW);

    // Site perimeter fence posts around outer apron
    const postGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.0, 0.08));
    for (let x = -7; x <= 7; x += 2.33) {
      const p = new THREE.Mesh(postGeo, matSteel);
      p.position.set(x, 0.5, 6.2);
      foundationGroup.add(p);
    }
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.2, 0.08, 0.05)), matCraneSteel);
    rail.position.set(0, 0.92, 6.2);
    foundationGroup.add(rail);

    // Rebar & timber formwork material stacks on west yard
    const rebarStack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.8, 0.26, 0.6)), matRebar);
    rebarStack.position.set(-5.4, 0.13, 2.4);
    rebarStack.rotation.y = 0.22;
    rebarStack.castShadow = true;
    const timberStack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 0.34, 0.72)), matTimber);
    timberStack.position.set(-5.3, 0.17, 1.25);
    timberStack.rotation.y = -0.1;
    timberStack.castShadow = true;
    foundationGroup.add(rebarStack, timberStack);

    // Portable site floodlight tower
    const lightTower = new THREE.Group();
    const ltBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.32, 0.45)), matCraneSteel);
    ltBase.position.y = 0.16;
    const ltMast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 2.9, 6)), matSteel);
    ltMast.position.y = 1.6;
    const ltHead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.18, 0.16)), matWarmStrip);
    ltHead.position.set(0, 3.05, 0);
    ltHead.rotation.x = 0.45;
    lightTower.add(ltBase, ltMast, ltHead);
    lightTower.position.set(4.9, 0, 4.4);
    lightTower.rotation.y = -0.7;
    foundationGroup.add(lightTower);

    // Ground Excavator (composite multi-part)
    const excavator = new THREE.Group();
    const excTracks = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.3, 0.9)), matSteel);
    excTracks.position.y = 0.15;
    const excBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.0, 0.48, 0.72)), matCraneSteel);
    excBody.position.set(-0.1, 0.52, 0);
    const excCab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.4, 0.58)), matGlassList[0]);
    excCab.position.set(0.24, 0.78, 0);
    const excBoom1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 0.15, 0.15)), matCraneSteel);
    excBoom1.position.set(0.75, 0.98, 0);
    excBoom1.rotation.z = 0.68;
    const excBoom2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 0.11, 0.11)), matCraneSteel);
    excBoom2.position.set(1.55, 1.05, 0);
    excBoom2.rotation.z = -0.82;
    excavator.add(excTracks, excBody, excCab, excBoom1, excBoom2);
    excavator.position.set(5.9, 0, 2.7);
    excavator.rotation.y = -2.35;
    excavator.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    foundationGroup.add(excavator);

    // Subtle amber radial ground glow rings
    const glowMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#F97316',
        transparent: true,
        opacity: 0.08,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const glowRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(4.8, 7.6, 56)), glowMat);
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = 0.02;
    foundationGroup.add(glowRing);

    scene.add(foundationGroup);

    // ------------------------------------------------------------------
    // Rising 11-Story Tower (Detailed Structural + Architectural Assembly)
    // ------------------------------------------------------------------
    const buildingGroup = new THREE.Group();
    buildingGroup.position.y = 0.42;
    scene.add(buildingGroup);

    // Central Reinforced Concrete Shear Core rising ahead of slabs
    const maxCoreHeight = TOTAL_FLOORS * FLOOR_HEIGHT + 1.4;
    const coreGeo = trackGeo(new THREE.BoxGeometry(1.95, 1, 1.65));
    coreGeo.translate(0, 0.5, 0);
    const coreMesh = new THREE.Mesh(coreGeo, matCore);
    coreMesh.castShadow = true;
    coreMesh.receiveShadow = true;
    buildingGroup.add(coreMesh);

    // Climbing hydraulic formwork collar with orange safety skirt
    const collarGroup = new THREE.Group();
    const collarWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.3, 0.42, 2.0)), matCraneSteel);
    const collarStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.34, 0.08, 2.04)), matWarmStrip);
    collarStrip.position.y = -0.18;
    collarGroup.add(collarWall, collarStrip);
    buildingGroup.add(collarGroup);

    // Mechanical penthouse & rooftop parapet crowning the tower near 100%
    const crownGroup = new THREE.Group();
    crownGroup.position.y = TOTAL_FLOORS * FLOOR_HEIGHT;
    const parapetN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(BUILDING_W + 0.14, 0.45, 0.18)), matConcrete);
    parapetN.position.set(0, 0.22, BUILDING_D / 2);
    const parapetS = parapetN.clone();
    parapetS.position.z = -BUILDING_D / 2;
    const parapetE = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.45, BUILDING_D + 0.14)), matConcrete);
    parapetE.position.set(BUILDING_W / 2, 0.22, 0);
    const parapetW = parapetE.clone();
    parapetW.position.x = -BUILDING_W / 2;
    const penthouse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.0, 2.1)), matSteel);
    penthouse.position.y = 0.5;
    const crownBeacon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(BUILDING_W + 0.16, 0.06, BUILDING_D + 0.16)), matWarmStrip);
    crownBeacon.position.y = 0.46;
    crownGroup.add(parapetN, parapetS, parapetE, parapetW, penthouse, crownBeacon);
    buildingGroup.add(crownGroup);

    interface FloorRef {
      group: THREE.Group;
      columns: THREE.Group;
      slab: THREE.Group;
      props: THREE.Group;
      glass: THREE.Group;
      safetyNet: THREE.Group;
      workLights: THREE.Group;
      rebarTop: THREE.Group;
    }

    const slabBoxGeo = trackGeo(new THREE.BoxGeometry(BUILDING_W, 0.15, BUILDING_D));
    const edgeBeamFrontGeo = trackGeo(new THREE.BoxGeometry(BUILDING_W + 0.08, 0.22, 0.15));
    const edgeBeamSideGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.22, BUILDING_D + 0.08));
    const colGeo = trackGeo(new THREE.BoxGeometry(0.24, FLOOR_HEIGHT, 0.24));
    colGeo.translate(0, FLOOR_HEIGHT / 2, 0);
    const propGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, FLOOR_HEIGHT - 0.1, 6));
    propGeo.translate(0, (FLOOR_HEIGHT - 0.1) / 2, 0);
    const rebarStubGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 6));
    rebarStubGeo.translate(0, 0.26, 0);
    const glassFrontGeo = trackGeo(new THREE.PlaneGeometry(BUILDING_W - 0.12, FLOOR_HEIGHT - 0.16));
    const glassSideGeo = trackGeo(new THREE.PlaneGeometry(BUILDING_D - 0.12, FLOOR_HEIGHT - 0.16));
    const netFrontGeo = trackGeo(new THREE.PlaneGeometry(BUILDING_W + 0.14, FLOOR_HEIGHT * 0.78));
    const netSideGeo = trackGeo(new THREE.PlaneGeometry(BUILDING_D + 0.14, FLOOR_HEIGHT * 0.78));
    const stripGeo = trackGeo(new THREE.BoxGeometry(BUILDING_W - 1.4, 0.055, 0.08));

    const colPositions: Array<[number, number]> = [];
    const xs = [-BUILDING_W / 2 + 0.2, -0.95, 0.95, BUILDING_W / 2 - 0.2];
    const zs = [-BUILDING_D / 2 + 0.2, 0, BUILDING_D / 2 - 0.2];
    for (const x of xs) {
      for (const z of zs) {
        if (Math.abs(x) < 1.15 && Math.abs(z) < 0.5) continue;
        colPositions.push([x, z]);
      }
    }

    const floors: FloorRef[] = [];

    for (let f = 0; f < TOTAL_FLOORS; f++) {
      const floorGroup = new THREE.Group();
      floorGroup.position.y = f * FLOOR_HEIGHT;

      // 1. Structural Steel Columns
      const colGroup = new THREE.Group();
      for (const [cx, cz] of colPositions) {
        const col = new THREE.Mesh(colGeo, matSteel);
        col.position.set(cx, 0, cz);
        col.castShadow = true;
        colGroup.add(col);
      }
      floorGroup.add(colGroup);

      // 2. Concrete Floor Slab + Steel Spandrel Perimeter
      const slabGroup = new THREE.Group();
      slabGroup.position.y = FLOOR_HEIGHT;
      const slab = new THREE.Mesh(slabBoxGeo, matConcrete);
      slab.castShadow = true;
      slab.receiveShadow = true;
      slabGroup.add(slab);

      const bfN = new THREE.Mesh(edgeBeamFrontGeo, matSlabEdge);
      bfN.position.z = BUILDING_D / 2;
      const bfS = bfN.clone();
      bfS.position.z = -BUILDING_D / 2;
      const bsE = new THREE.Mesh(edgeBeamSideGeo, matSlabEdge);
      bsE.position.x = BUILDING_W / 2;
      const bsW = bsE.clone();
      bsW.position.x = -BUILDING_W / 2;
      slabGroup.add(bfN, bfS, bsE, bsW);
      floorGroup.add(slabGroup);

      // 3. Temporary vertical formwork shore props (visible on active pour zone)
      const propsGroup = new THREE.Group();
      for (let px = -BUILDING_W / 2 + 0.85; px <= BUILDING_W / 2 - 0.85; px += 1.35) {
        for (const pz of [-BUILDING_D / 2 + 0.65, BUILDING_D / 2 - 0.65]) {
          const prop = new THREE.Mesh(propGeo, matRebar);
          prop.position.set(px, 0, pz);
          propsGroup.add(prop);
        }
      }
      floorGroup.add(propsGroup);

      // 4. Warm interior work light strips under slab ceiling
      const workLightsGroup = new THREE.Group();
      const sFront = new THREE.Mesh(stripGeo, matWarmStrip);
      sFront.position.set(0, FLOOR_HEIGHT - 0.14, BUILDING_D / 2 - 0.65);
      const sBack = sFront.clone();
      sBack.position.z = -BUILDING_D / 2 + 0.65;
      workLightsGroup.add(sFront, sBack);
      floorGroup.add(workLightsGroup);

      // 5. Realistic Mullioned Curtain-Wall Glass Panels (varied per floor)
      const gMat = matGlassList[f % matGlassList.length];
      const glassGroup = new THREE.Group();
      const gFront = new THREE.Mesh(glassFrontGeo, gMat);
      gFront.position.set(0, FLOOR_HEIGHT / 2, BUILDING_D / 2 - 0.06);
      const gBack = new THREE.Mesh(glassFrontGeo, gMat);
      gBack.rotation.y = Math.PI;
      gBack.position.set(0, FLOOR_HEIGHT / 2, -BUILDING_D / 2 + 0.06);
      const gRight = new THREE.Mesh(glassSideGeo, gMat);
      gRight.rotation.y = Math.PI / 2;
      gRight.position.set(BUILDING_W / 2 - 0.06, FLOOR_HEIGHT / 2, 0);
      const gLeft = new THREE.Mesh(glassSideGeo, gMat);
      gLeft.rotation.y = -Math.PI / 2;
      gLeft.position.set(-BUILDING_W / 2 + 0.06, FLOOR_HEIGHT / 2, 0);
      glassGroup.add(gFront, gBack, gRight, gLeft);
      floorGroup.add(glassGroup);

      // 6. Orange Debris Safety Mesh Netting
      const netGroup = new THREE.Group();
      const nf = new THREE.Mesh(netFrontGeo, matSafetyNet);
      nf.position.set(0, FLOOR_HEIGHT * 0.4, BUILDING_D / 2 + 0.08);
      const nb = nf.clone();
      nb.position.z = -BUILDING_D / 2 - 0.08;
      const nr = new THREE.Mesh(netSideGeo, matSafetyNet);
      nr.rotation.y = Math.PI / 2;
      nr.position.set(BUILDING_W / 2 + 0.08, FLOOR_HEIGHT * 0.4, 0);
      const nl = nr.clone();
      nl.position.x = -BUILDING_W / 2 - 0.08;
      netGroup.add(nf, nb, nr, nl);
      floorGroup.add(netGroup);

      // 7. Rebar Starter Bars protruding from top slab
      const rebarGroup = new THREE.Group();
      rebarGroup.position.y = FLOOR_HEIGHT + 0.08;
      for (const [cx, cz] of colPositions) {
        const stub = new THREE.Mesh(rebarStubGeo, matRebar);
        stub.position.set(cx, 0, cz);
        rebarGroup.add(stub);
      }
      floorGroup.add(rebarGroup);

      buildingGroup.add(floorGroup);
      floors.push({
        group: floorGroup,
        columns: colGroup,
        slab: slabGroup,
        props: propsGroup,
        glass: glassGroup,
        safetyNet: netGroup,
        workLights: workLightsGroup,
        rebarTop: rebarGroup,
      });
    }

    // ------------------------------------------------------------------
    // External Dual-Rail Construction Hoist Elevator
    // ------------------------------------------------------------------
    const hoistH = TOTAL_FLOORS * FLOOR_HEIGHT + 0.8;
    const hoistRailGeo = trackGeo(new THREE.BoxGeometry(0.11, hoistH, 0.11));
    const hRail1 = new THREE.Mesh(hoistRailGeo, matSteel);
    hRail1.position.set(-BUILDING_W / 2 - 0.44, hoistH / 2, 0.35);
    const hRail2 = hRail1.clone();
    hRail2.position.z = 0.85;
    buildingGroup.add(hRail1, hRail2);

    const hoistCar = new THREE.Group();
    const carFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.82, 0.96)), matCraneSteel);
    carFrame.position.y = 0.41;
    const carGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.34, 0.56)), matWarmStrip);
    carGlow.position.y = 0.45;
    hoistCar.add(carFrame, carGlow);
    hoistCar.position.set(-BUILDING_W / 2 - 0.62, 0.6, 0.6);
    buildingGroup.add(hoistCar);

    // ------------------------------------------------------------------
    // True X-Braced Lattice Tower Crane + Volumetric Floodlight Cones
    // ------------------------------------------------------------------
    const craneGroup = new THREE.Group();
    craneGroup.position.set(BUILDING_W / 2 + 1.85, 0, -BUILDING_D / 2 + 0.35);
    scene.add(craneGroup);

    const craneBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 0.65, 2.0)), matConcrete);
    craneBase.position.y = 0.325;
    craneBase.castShadow = true;
    craneBase.receiveShadow = true;
    craneGroup.add(craneBase);

    const mastH = 14.2;
    const mastHalf = 0.38;
    const mastChordGeo = trackGeo(new THREE.BoxGeometry(0.11, mastH, 0.11));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const chord = new THREE.Mesh(mastChordGeo, matCraneSteel);
        chord.position.set(sx * mastHalf, 0.65 + mastH / 2, sz * mastHalf);
        chord.castShadow = true;
        craneGroup.add(chord);
      }
    }

    // Horizontal frames + diagonal truss bracing along every mast bay
    const bayH = 1.25;
    const frameBarGeo = trackGeo(new THREE.BoxGeometry(mastHalf * 2 + 0.1, 0.06, mastHalf * 2 + 0.1));
    const diagLen = Math.hypot(mastHalf * 2, bayH);
    const diagGeo = trackGeo(new THREE.BoxGeometry(0.055, diagLen, 0.055));
    const diagAngle = Math.atan2(mastHalf * 2, bayH);

    for (let y = 0; y < mastH - 0.5; y += bayH) {
      const collar = new THREE.Mesh(frameBarGeo, matSteel);
      collar.position.y = 0.65 + y + bayH;
      craneGroup.add(collar);

      // Front/Back X-brace
      const dF = new THREE.Mesh(diagGeo, matCraneSteel);
      dF.position.set(0, 0.65 + y + bayH / 2, mastHalf);
      dF.rotation.z = (Math.round(y / bayH) % 2 === 0 ? 1 : -1) * diagAngle;
      const dB = dF.clone();
      dB.position.z = -mastHalf;
      dB.rotation.z = -dF.rotation.z;
      craneGroup.add(dF, dB);

      // Left/Right X-brace
      const dR = new THREE.Mesh(diagGeo, matCraneSteel);
      dR.position.set(mastHalf, 0.65 + y + bayH / 2, 0);
      dR.rotation.x = (Math.round(y / bayH) % 2 === 0 ? 1 : -1) * diagAngle;
      const dL = dR.clone();
      dL.position.x = -mastHalf;
      dL.rotation.x = -dR.rotation.x;
      craneGroup.add(dR, dL);
    }

    // Slewing upper assembly
    const slewGroup = new THREE.Group();
    slewGroup.position.y = 0.65 + mastH;
    craneGroup.add(slewGroup);

    const slewRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.34, 16)), matSteel);
    slewRing.position.y = 0.17;
    slewGroup.add(slewRing);

    // Operator Cab with lit interior amber glow
    const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 1.0, 0.78)), matCraneSteel);
    cab.position.set(0.35, 0.66, 0.68);
    const cabGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.5, 0.82)), matWarmStrip);
    cabGlass.position.set(0.45, 0.74, 0.68);
    slewGroup.add(cab, cabGlass);

    // Spire & red aviation warning beacon
    const apexSpire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.5, 2.5, 4)), matCraneSteel);
    apexSpire.position.y = 1.95;
    apexSpire.rotation.y = Math.PI / 4;
    slewGroup.add(apexSpire);

    const aviationBeacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 12, 12)), matRedBeacon);
    aviationBeacon.position.y = 3.25;
    slewGroup.add(aviationBeacon);

    // Triangular Lattice Jib Boom
    const jibLen = 10.6;
    const jibBottomChordGeo = trackGeo(new THREE.BoxGeometry(jibLen, 0.08, 0.08));
    const jBot1 = new THREE.Mesh(jibBottomChordGeo, matCraneSteel);
    jBot1.position.set(-jibLen / 2 + 0.5, 0.78, 0.3);
    const jBot2 = jBot1.clone();
    jBot2.position.z = -0.3;
    const jTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(jibLen, 0.085, 0.085)), matCraneSteel);
    jTop.position.set(-jibLen / 2 + 0.5, 1.32, 0);
    slewGroup.add(jBot1, jBot2, jTop);

    // Jib lattice diagonal struts
    const jStrutGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.66, 0.05));
    for (let x = 0; x > -jibLen + 0.8; x -= 0.75) {
      const s1 = new THREE.Mesh(jStrutGeo, matCraneSteel);
      s1.position.set(x, 1.05, 0.15);
      s1.rotation.x = -0.5;
      s1.rotation.z = (Math.round(Math.abs(x) / 0.75) % 2 === 0 ? 1 : -1) * 0.42;
      const s2 = s1.clone();
      s2.position.z = -0.15;
      s2.rotation.x = 0.5;
      slewGroup.add(s1, s2);
    }

    // Counter-jib + concrete ballast plates
    const counterJib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.34, 0.68)), matSteel);
    counterJib.position.set(2.2, 0.88, 0);
    const ballast1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 1.0, 1.0)), matConcrete);
    ballast1.position.set(3.05, 0.86, 0);
    const ballast2 = ballast1.clone();
    ballast2.position.x = 3.58;
    slewGroup.add(counterJib, ballast1, ballast2);

    // Tie-back suspension rods from apex to jib & counter-jib
    const fTie = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 7.6, 6)), matSteel);
    fTie.position.set(-3.65, 2.15, 0);
    fTie.rotation.z = Math.PI / 2 + 0.25;
    const bTie = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 4.1, 6)), matSteel);
    bTie.position.set(1.75, 1.98, 0);
    bTie.rotation.z = Math.PI / 2 - 0.58;
    slewGroup.add(fTie, bTie);

    // Volumetric Floodlight Light Cone sweeping below jib
    const coneMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: '#F97316',
        transparent: true,
        opacity: 0.055,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const floodCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.6, 11.5, 24, 1, true)), coneMat);
    floodCone.position.set(-4.6, -5.0, 0.35);
    slewGroup.add(floodCone);

    // Moving Trolley + Swaying Steel I-Beam with orange slings
    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(-5.0, 0.65, 0);
    slewGroup.add(trolleyGroup);

    const trolleyBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.66, 0.24, 0.72)), matSteel);
    trolleyGroup.add(trolleyBox);

    const hookSwingGroup = new THREE.Group();
    trolleyGroup.add(hookSwingGroup);

    const cableGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 1, 6));
    cableGeo.translate(0, -0.5, 0);
    const hoistCable1 = new THREE.Mesh(cableGeo, matRebar);
    hoistCable1.position.x = -0.09;
    const hoistCable2 = new THREE.Mesh(cableGeo, matRebar);
    hoistCable2.position.x = 0.09;
    hookSwingGroup.add(hoistCable1, hoistCable2);

    const loadGroup = new THREE.Group();
    const hookBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.3, 0.28)), matCraneSteel);
    // Rigged H-Beam (top flange, web, bottom flange)
    const beamTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.07, 0.38)), matSteel);
    beamTop.position.y = -0.68;
    const beamWeb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.24, 0.1)), matSteel);
    beamWeb.position.y = -0.82;
    const beamBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.07, 0.38)), matSteel);
    beamBot.position.y = -0.96;
    const slingL = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.92, 6)), matCraneSteel);
    slingL.position.set(-0.55, -0.35, 0);
    slingL.rotation.z = -0.78;
    const slingR = slingL.clone();
    slingR.position.x = 0.55;
    slingR.rotation.z = 0.78;
    const loadMarker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.02, 0.04, 0.4)), matBeacon);
    loadMarker.position.y = -0.64;
    loadGroup.add(hookBlock, beamTop, beamWeb, beamBot, slingL, slingR, loadMarker);
    hookSwingGroup.add(loadGroup);

    // ------------------------------------------------------------------
    // Ambient Floating Warm Welding Sparks / Dust Motes
    // ------------------------------------------------------------------
    const particleCount = 130;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 26;
      pPositions[i * 3 + 1] = Math.random() * 17;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 22;
    }
    const particleGeo = trackGeo(new THREE.BufferGeometry());
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particleMat = trackMat(
      new THREE.PointsMaterial({
        color: '#FB923C',
        size: 0.085,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 720;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let frameId = 0;
    let isDisposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function applyBuildState(progress: number, timeSec: number) {
      const clamped = Math.max(0.05, Math.min(1, progress));
      const floorFloat = clamped * TOTAL_FLOORS;
      const activeFloorIdx = Math.min(TOTAL_FLOORS - 1, Math.floor(floorFloat));

      // Core rises slightly ahead
      const coreTargetH = Math.min(maxCoreHeight, (floorFloat + 0.9) * FLOOR_HEIGHT);
      coreMesh.scale.y = Math.max(0.8, coreTargetH);
      collarGroup.position.y = Math.max(0.95, coreTargetH);

      // Rooftop crown settles as tower approaches completion
      const crownT = easeOutCubic(Math.max(0, Math.min(1, (clamped - 0.88) / 0.12)));
      crownGroup.visible = crownT > 0.02;
      crownGroup.position.y = TOTAL_FLOORS * FLOOR_HEIGHT + (1 - crownT) * 0.9;
      crownGroup.scale.setScalar(0.94 + 0.06 * crownT);

      for (let f = 0; f < TOTAL_FLOORS; f++) {
        const ref = floors[f];
        const localT = floorFloat - f;

        if (localT <= 0) {
          ref.group.visible = false;
          continue;
        }
        ref.group.visible = true;

        const riseEase = easeOutCubic(Math.min(1, localT / 0.62));
        ref.columns.scale.y = Math.max(0.01, riseEase);

        const slabT = easeOutCubic(Math.max(0, Math.min(1, (localT - 0.18) / 0.55)));
        ref.slab.visible = slabT > 0.02;
        ref.slab.position.y = FLOOR_HEIGHT + (1 - slabT) * 1.45;
        ref.slab.scale.setScalar(0.94 + 0.06 * slabT);

        // Formwork props show while slab is pouring/curing
        ref.props.visible = f >= activeFloorIdx - 2 && f <= activeFloorIdx && clamped < 0.97;

        // Ceiling strip lights glow inside open construction zone
        ref.workLights.visible = f >= activeFloorIdx - 2 && f <= activeFloorIdx && riseEase > 0.35;

        // Curtain wall installs ~1.6 floors below crest
        const glassT = Math.max(0, Math.min(1, (floorFloat - f - 1.55) / 0.75));
        ref.glass.visible = glassT > 0.02;
        ref.glass.scale.y = Math.max(0.01, easeOutCubic(glassT));

        // Safety debris netting wraps top active construction band
        ref.safetyNet.visible = f >= activeFloorIdx - 1 && f <= activeFloorIdx && riseEase > 0.35 && clamped < 0.98;

        // Protruding rebar stubs on topmost active slab
        ref.rebarTop.visible = f === activeFloorIdx && slabT > 0.6 && clamped < 0.97;
      }

      const crestY = Math.max(2.0, (floorFloat + 0.5) * FLOOR_HEIGHT);
      activeFloorLight.position.set(
        Math.sin(timeSec * 0.5) * 2.6,
        crestY,
        BUILDING_D / 2 + 1.6
      );

      // Crane slewing, trolley & hoisting beam
      slewGroup.rotation.y = Math.sin(timeSec * 0.25) * 0.48 + 0.25;
      trolleyGroup.position.x = -4.6 - Math.sin(timeSec * 0.4) * 1.9;
      floodCone.position.x = trolleyGroup.position.x;

      const cableLen = Math.max(1.8, slewGroup.position.y + 0.4 - crestY - Math.sin(timeSec * 0.65) * 0.75);
      hoistCable1.scale.y = cableLen;
      hoistCable2.scale.y = cableLen;
      loadGroup.position.y = -cableLen;
      hookSwingGroup.rotation.z = Math.sin(timeSec * 1.2) * 0.04;
      hookSwingGroup.rotation.x = Math.cos(timeSec * 0.95) * 0.025;

      // Hoist elevator smoothly cycling
      const maxHoistY = Math.max(0.6, floorFloat * FLOOR_HEIGHT - 0.6);
      hoistCar.position.y = 0.25 + ((Math.sin(timeSec * 0.58) + 1) * 0.5) * maxHoistY;

      // Aviation beacon gentle blink (3D mesh only)
      const beaconPulse = Math.sin(timeSec * 3.8) > 0.15 ? 1.15 : 0.78;
      aviationBeacon.scale.setScalar(beaconPulse);
      matRedBeacon.emissiveIntensity = beaconPulse > 1 ? 3.5 : 0.8;

      particles.rotation.y = timeSec * 0.018;
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function tick() {
      if (isDisposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      if (autoPlayRef.current) {
        const cycle = (progressRef.current + dt * 0.052) % 1.24;
        progressRef.current = cycle > 1 ? 1 : cycle;
        if (cycle > 1.2) {
          progressRef.current = 0.08;
        }
        if (now - lastUiSyncRef.current > 180) {
          lastUiSyncRef.current = now;
          setProgressPct(Math.round(progressRef.current * 100));
        }
      } else if (manualProgressRef.current !== null) {
        progressRef.current = THREE.MathUtils.damp(
          progressRef.current,
          manualProgressRef.current,
          6,
          dt
        );
      }

      if (transitionActiveRef.current) {
        const cfg = CAMERA_PRESETS[activePresetRef.current];
        _targetPos.set(...cfg.pos);
        _targetLook.set(...cfg.target);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetPos.x, 4.2, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetPos.y, 4.2, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetPos.z, 4.2, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLook.x, 4.2, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLook.y, 4.2, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLook.z, 4.2, dt);
        if (camera.position.distanceTo(_targetPos) < 0.06) {
          transitionActiveRef.current = false;
        }
      }

      applyBuildState(progressRef.current, elapsed);
      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    applyBuildState(progressRef.current, 0);
    tick();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const currentFloor = Math.max(1, Math.min(TOTAL_FLOORS, Math.ceil((progressPct / 100) * TOTAL_FLOORS)));

  return (
    <div className={`relative w-full h-full select-none ${className}`}>
      {/* Isolated WebGL mount container */}
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D rising construction skyscraper background"
      />

      {/* Sleek collapsible bottom control dock tucked at bottom-right so center hero remains unobstructed */}
      {showControls && (
        <div className="absolute bottom-4 right-4 sm:right-6 flex flex-col items-end z-20">
          <button
            type="button"
            onClick={() => setControlsOpen((prev) => !prev)}
            aria-label={controlsOpen ? 'Hide 3D scene controls' : 'Show 3D scene controls'}
            className="px-3 py-1 rounded-lg bg-[#0E0E12]/90 hover:bg-[#16161C] border border-[#27272E] hover:border-[#F97316]/50 text-[11px] font-medium text-[#D4D4D8] hover:text-[#FB923C] transition-colors flex items-center gap-2 cursor-pointer"
          >
            <span className="font-mono text-[#FB923C] tabular-nums">
              L{currentFloor}/{TOTAL_FLOORS}
            </span>
            <span className="text-[#3F3F46]">·</span>
            <span className="tabular-nums">{progressPct}%</span>
            {controlsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          {controlsOpen && (
            <div className="mt-2 flex flex-wrap sm:flex-nowrap items-center gap-2.5 px-3 py-2 rounded-xl bg-[#0E0E12]/95 border border-[#27272E] shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  manualProgressRef.current = null;
                  setAutoPlay((p) => !p);
                }}
                aria-label={autoPlay ? 'Pause construction animation' : 'Play construction animation'}
                className="w-7 h-7 rounded-lg bg-[#1A1A22] hover:bg-[#F97316] border border-[#2A2A34] hover:border-[#F97316] text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>

              <input
                type="range"
                min={5}
                max={100}
                value={progressPct}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Building construction progress"
                className="w-24 sm:w-28 h-1.5 accent-[#F97316] bg-[#27272E] rounded-full cursor-pointer"
              />

              <div className="h-4 w-px bg-[#27272E] hidden sm:block" aria-hidden="true" />

              <div className="flex items-center gap-1">
                {(['hero', 'iso', 'aerial'] as CameraPreset[]).map((key) => {
                  const active = preset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handlePresetClick(key)}
                      className={`px-2 py-1 rounded-md text-[10px] font-semibold uppercase tracking-wide transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#F97316] text-white'
                          : 'text-[#A1A1AA] hover:text-[#FB923C] hover:bg-[#1C1C23]'
                      }`}
                    >
                      {key}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleReset}
                title="Reset view & replay"
                aria-label="Reset 3D view and replay build"
                className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#FB923C] hover:bg-[#1C1C23] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
