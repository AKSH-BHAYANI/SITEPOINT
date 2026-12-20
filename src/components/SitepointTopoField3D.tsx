import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface SitepointTopoField3DProps {
  isDark: boolean;
  className?: string;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return true;
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  let gpu = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    gpu = String(gl.getParameter(param) || '');
  } catch {
    gpu = '';
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function createBeaconSprite(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 224, 178, 1)');
  grad.addColorStop(0.28, 'rgba(249, 115, 22, 0.72)');
  grad.addColorStop(0.65, 'rgba(249, 115, 22, 0.14)');
  grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Universal 3D Topographic Survey & LiDAR Elevation Field background.
 * Designed for all construction sectors — highways, bridges, pipelines,
 * industrial plants, residential, and commercial projects.
 */
export const SitepointTopoField3D: React.FC<SitepointTopoField3DProps> = ({
  isDark,
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const isDarkRef = useRef(isDark);
  const themeDirtyRef = useRef(false);
  isDarkRef.current = isDark;

  useEffect(() => {
    themeDirtyRef.current = true;
  }, [isDark]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const scene = new THREE.Scene();
    const bgDark = 0x08090c;
    const bgLight = 0xf2f4f7;
    scene.background = new THREE.Color(isDarkRef.current ? bgDark : bgLight);
    scene.fog = new THREE.FogExp2(isDarkRef.current ? bgDark : bgLight, 0.032);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 110);
    camera.position.set(0, 12.2, 23.5);
    camera.lookAt(0, -1.5, -6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(d: T): T => {
      disposables.push(d);
      return d;
    };

    // ---------------------------------------------------------
    // 1. Procedural Sweeping Topographic Terrain Mesh
    // ---------------------------------------------------------
    const segX = 72;
    const segZ = 52;
    const planeW = 78;
    const planeD = 58;

    const terrainGeo = track(new THREE.PlaneGeometry(planeW, planeD, segX, segZ));
    terrainGeo.rotateX(-Math.PI / 2);

    const basePos = terrainGeo.getAttribute('position') as THREE.BufferAttribute;
    const baseXZ = new Float32Array(basePos.count * 2);
    const colors = new Float32Array(basePos.count * 3);
    for (let i = 0; i < basePos.count; i++) {
      baseXZ[i * 2] = basePos.getX(i);
      baseXZ[i * 2 + 1] = basePos.getZ(i);
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const terrainSolidMat = track(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: isDarkRef.current ? 0.85 : 0.72,
      })
    );
    const terrainSolid = new THREE.Mesh(terrainGeo, terrainSolidMat);
    terrainSolid.position.set(0, -3.5, -9);
    scene.add(terrainSolid);

    // Architectural survey wireframe grid lifted gently over terrain
    const wireMat = track(
      new THREE.MeshBasicMaterial({
        color: isDarkRef.current ? 0xf97316 : 0xc2410c,
        wireframe: true,
        transparent: true,
        opacity: isDarkRef.current ? 0.24 : 0.14,
      })
    );
    const terrainWire = new THREE.Mesh(terrainGeo, wireMat);
    terrainWire.position.set(0, -3.44, -9);
    scene.add(terrainWire);

    // Subtle secondary cool-slate structural mesh underneath for layered depth
    const underWireMat = track(
      new THREE.MeshBasicMaterial({
        color: isDarkRef.current ? 0x3b4252 : 0x64748b,
        wireframe: true,
        transparent: true,
        opacity: isDarkRef.current ? 0.14 : 0.08,
      })
    );
    const underGridGeo = track(new THREE.PlaneGeometry(88, 66, 26, 20));
    underGridGeo.rotateX(-Math.PI / 2);
    const underGrid = new THREE.Mesh(underGridGeo, underWireMat);
    underGrid.position.set(0, -6.2, -10);
    scene.add(underGrid);

    // ---------------------------------------------------------
    // 2. Glowing Horizon Surveying Arc Rings (Architectural Motif)
    // ---------------------------------------------------------
    const arcGroup = new THREE.Group();
    arcGroup.position.set(0, -3.2, -14);
    const arcMat1 = track(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: isDarkRef.current ? 0.34 : 0.22,
        side: THREE.DoubleSide,
      })
    );
    const arcMat2 = track(
      new THREE.MeshBasicMaterial({
        color: isDarkRef.current ? 0xfdba74 : 0xea580c,
        transparent: true,
        opacity: isDarkRef.current ? 0.18 : 0.12,
        side: THREE.DoubleSide,
      })
    );
    const arcRing1 = new THREE.Mesh(track(new THREE.RingGeometry(11.8, 11.92, 96)), arcMat1);
    arcRing1.rotation.x = -Math.PI / 2;
    const arcRing2 = new THREE.Mesh(track(new THREE.RingGeometry(17.5, 17.6, 96)), arcMat2);
    arcRing2.rotation.x = -Math.PI / 2;
    const arcRing3 = new THREE.Mesh(track(new THREE.RingGeometry(24.0, 24.08, 96)), arcMat2);
    arcRing3.rotation.x = -Math.PI / 2;
    arcGroup.add(arcRing1, arcRing2, arcRing3);
    scene.add(arcGroup);

    // ---------------------------------------------------------
    // 3. Elevated GPS / LiDAR Surveying Nodes (Points)
    // ---------------------------------------------------------
    const nodeCount = 52;
    const nodeXZ = new Float32Array(nodeCount * 2);
    const nodePos = new Float32Array(nodeCount * 3);
    const nodePhase = new Float32Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) {
      nodeXZ[i * 2] = (Math.random() - 0.5) * 56;
      nodeXZ[i * 2 + 1] = (Math.random() - 0.5) * 38;
      nodePhase[i] = Math.random() * Math.PI * 2;
    }
    const nodeGeo = track(new THREE.BufferGeometry());
    nodeGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
    const nodeTex = track(createBeaconSprite());
    const nodeMat = track(
      new THREE.PointsMaterial({
        size: isDarkRef.current ? 0.85 : 0.62,
        map: nodeTex,
        transparent: true,
        opacity: isDarkRef.current ? 0.78 : 0.45,
        depthWrite: false,
        blending: isDarkRef.current ? THREE.AdditiveBlending : THREE.NormalBlending,
      })
    );
    const nodes = new THREE.Points(nodeGeo, nodeMat);
    nodes.position.set(0, -3.2, -9);
    scene.add(nodes);

    // Heightfield evaluation (smooth highway-corridor valley + rolling hills)
    const sampleHeight = (x: number, z: number, t: number): number => {
      const corridor = Math.exp(-(x * x) / 145) * -1.4; // subtle smooth civil corridor trough
      const ridge1 = Math.sin(x * 0.14 + t * 0.28) * Math.cos(z * 0.13 + t * 0.18) * 2.15;
      const ridge2 = Math.sin((x * 0.08 - z * 0.11) + t * 0.2) * 1.45;
      const micro = Math.cos(x * 0.34 + z * 0.26 - t * 0.35) * 0.35;
      const sideLift = Math.pow(Math.abs(x) / 36, 1.8) * 3.8;
      return corridor + ridge1 + ridge2 + micro + sideLift;
    };

    const _lowCol = new THREE.Color();
    const _highCol = new THREE.Color();
    const _tmpCol = new THREE.Color();

    const updateTerrain = (t: number) => {
      const dark = isDarkRef.current;
      _lowCol.setHex(dark ? 0x090a0e : 0xe9edf3);
      _highCol.setHex(dark ? 0x2f180c : 0xfde2c9);

      const posAttr = terrainGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = terrainGeo.getAttribute('color') as THREE.BufferAttribute;

      for (let i = 0; i < posAttr.count; i++) {
        const x = baseXZ[i * 2];
        const z = baseXZ[i * 2 + 1];
        const y = sampleHeight(x, z, t);
        posAttr.setY(i, y);

        const norm = THREE.MathUtils.clamp((y + 2.4) / 6.2, 0, 1);
        _tmpCol.copy(_lowCol).lerp(_highCol, Math.pow(norm, 1.45));
        colAttr.setXYZ(i, _tmpCol.r, _tmpCol.g, _tmpCol.b);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      // Keep LiDAR survey nodes riding cleanly above terrain crests
      const npAttr = nodeGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < nodeCount; i++) {
        const nx = nodeXZ[i * 2];
        const nz = nodeXZ[i * 2 + 1];
        const ny = sampleHeight(nx, nz, t) + 0.55 + Math.sin(t * 1.1 + nodePhase[i]) * 0.25;
        npAttr.setXYZ(i, nx, ny, nz);
      }
      npAttr.needsUpdate = true;
    };

    // Initial wave frame so it looks breathtaking immediately on first paint
    updateTerrain(0);

    // Subtle Mouse Parallax Drift
    let mouseTargetX = 0;
    let mouseTargetY = 0;
    let mouseCurX = 0;
    let mouseCurY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      mouseTargetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      mouseTargetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(240, container.clientWidth);
      const h = Math.max(200, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 90);
      }
    };

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.05, clock.getDelta());
      const elapsed = prefersReducedMotion ? 0 : clock.getElapsedTime();

      if (themeDirtyRef.current) {
        themeDirtyRef.current = false;
        const dark = isDarkRef.current;
        const bgCol = dark ? bgDark : bgLight;
        (scene.background as THREE.Color).setHex(bgCol);
        (scene.fog as THREE.FogExp2).color.setHex(bgCol);
        terrainSolidMat.opacity = dark ? 0.85 : 0.72;
        wireMat.color.setHex(dark ? 0xf97316 : 0xc2410c);
        wireMat.opacity = dark ? 0.24 : 0.14;
        underWireMat.color.setHex(dark ? 0x3b4252 : 0x64748b);
        underWireMat.opacity = dark ? 0.14 : 0.08;
        arcMat1.opacity = dark ? 0.34 : 0.22;
        arcMat2.color.setHex(dark ? 0xfdba74 : 0xea580c);
        arcMat2.opacity = dark ? 0.18 : 0.12;
        nodeMat.size = dark ? 0.85 : 0.62;
        nodeMat.opacity = dark ? 0.78 : 0.45;
        nodeMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
        nodeMat.needsUpdate = true;
      }

      if (!prefersReducedMotion) {
        updateTerrain(elapsed);
        arcGroup.rotation.y = elapsed * 0.05;
      }

      // Smooth damped parallax camera drift
      mouseCurX = THREE.MathUtils.damp(mouseCurX, mouseTargetX, 2.2, delta);
      mouseCurY = THREE.MathUtils.damp(mouseCurY, mouseTargetY, 2.2, delta);
      camera.position.x = mouseCurX * 2.4 + Math.sin(elapsed * 0.11) * 0.9;
      camera.position.y = 12.2 - mouseCurY * 1.15;
      camera.lookAt(0, -1.5, -7);

      renderer.render(scene, camera);

      if (prefersReducedMotion) {
        return;
      }
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl && !prefersReducedMotion) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      resizeObserver.disconnect();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    />
  );
};
