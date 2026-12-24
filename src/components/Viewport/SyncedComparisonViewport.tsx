import React, { useRef, useEffect, useState, useCallback, useMemo, useImperativeHandle, forwardRef } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls, Html } from '@react-three/drei';
import { ParsedVtkMesh, VtkContourField, VtkColormap, mapScalarToColorArray, getColormapCssGradient, parseAsciiVtk, decodeVtkBase64, generateSampleCfdVtk } from '../../utils/vtkParser';
import { Link, Unlink, RotateCcw, Minimize2, Maximize2, Expand, Target, Eye, Layers, Scissors, Wind, HelpCircle, X, GitCompareArrows } from 'lucide-react';
import { Tooltip } from '../common/Tooltip';

interface SyncedViewportProps {
  vtkBase64A?: string | null;
  vtkBase64B?: string | null;
  vtkTextA?: string | null;
  vtkTextB?: string | null;
  labelA?: string;
  labelB?: string;
  inletVelocity?: number;
  height?: number;
  className?: string;
  onSnapshotA?: () => string;
  onSnapshotB?: () => string;
}

const COLORMAP_STOPS: Record<VtkColormap, [number, number, number][]> = {
  turbo: [
    [0.18995, 0.07176, 0.23217],
    [0.25107, 0.44522, 0.91638],
    [0.09778, 0.77933, 0.72899],
    [0.54534, 0.92891, 0.28162],
    [0.98301, 0.71346, 0.14568],
    [0.85597, 0.20714, 0.02943],
    [0.4796, 0.01583, 0.01055],
  ],
  coolwarm: [
    [0.2298, 0.2987, 0.7537],
    [0.436, 0.573, 0.941],
    [0.8654, 0.8654, 0.8654],
    [0.941, 0.562, 0.443],
    [0.7057, 0.0156, 0.1502],
  ],
  viridis: [
    [0.267, 0.0049, 0.3294],
    [0.2539, 0.2652, 0.5299],
    [0.1636, 0.4711, 0.5581],
    [0.1347, 0.6586, 0.5176],
    [0.4775, 0.8214, 0.3182],
    [0.9932, 0.9062, 0.1439],
  ],
};

function interpolateStops(t: number, stops: [number, number, number][]): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const maxIdx = stops.length - 1;
  const scaled = clamped * maxIdx;
  const i0 = Math.floor(scaled);
  const i1 = Math.min(maxIdx, i0 + 1);
  const frac = scaled - i0;
  const c0 = stops[i0];
  const c1 = stops[i1];
  return [
    c0[0] + (c1[0] - c0[0]) * frac,
    c0[1] + (c1[1] - c0[1]) * frac,
    c0[2] + (c1[2] - c0[2]) * frac,
  ];
}

function getColormapTexture(palette: VtkColormap = 'turbo'): THREE.DataTexture {
  const stops = COLORMAP_STOPS[palette] || COLORMAP_STOPS.turbo;
  const size = 256;
  const data = new Uint8Array(size * 3);
  for (let i = 0; i < size; i++) {
    const t = i / (size - 1);
    const maxIdx = stops.length - 1;
    const scaled = t * maxIdx;
    const i0 = Math.floor(scaled);
    const i1 = Math.min(maxIdx, i0 + 1);
    const frac = scaled - i0;
    const c0 = stops[i0];
    const c1 = stops[i1];
    data[i * 3] = Math.round((c0[0] + (c1[0] - c0[0]) * frac) * 255);
    data[i * 3 + 1] = Math.round((c0[1] + (c1[1] - c0[1]) * frac) * 255);
    data[i * 3 + 2] = Math.round((c0[2] + (c1[2] - c0[2]) * frac) * 255);
  }
  const texture = new THREE.DataTexture(data, size, 1, THREE.RGBFormat);
  texture.needsUpdate = true;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  return texture;
}

interface ViewportState {
  camera: {
    position: [number, number, number];
    target: [number, number, number];
    zoom: number;
  };
  contourField: VtkContourField;
  colormap: VtkColormap;
  showWireframe: boolean;
  showCutPlane: boolean;
  cutPlaneAxis: 'x' | 'y' | 'z';
  cutPlanePosition: number;
}

const defaultViewportState: ViewportState = {
  camera: {
    position: [1.6, 1.05, 1.9],
    target: [0, 0, 0],
    zoom: 1,
  },
  contourField: 'velocity',
  colormap: 'turbo',
  showWireframe: false,
  showCutPlane: false,
  cutPlaneAxis: 'x',
  cutPlanePosition: 0,
};

const ViewportRenderer = forwardRef<HTMLDivElement, {
  vtkBase64?: string | null;
  vtkText?: string | null;
  label: string;
  inletVelocity: number;
  viewportId: 'A' | 'B';
  synced: boolean;
  syncedState: ViewportState;
  setSyncedState: React.Dispatch<React.SetStateAction<ViewportState>>;
  localState: ViewportState;
  setLocalState: React.Dispatch<React.SetStateAction<ViewportState>>;
  height: number;
}>(({
  vtkBase64,
  vtkText,
  label,
  inletVelocity,
  viewportId,
  synced,
  syncedState,
  setSyncedState,
  localState,
  setLocalState,
  height,
}, ref) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: any;
    mesh: THREE.Mesh | null;
    wireframeMesh: THREE.Mesh | null;
    cutPlane: THREE.Mesh | null;
    requestRender: () => void;
    colormapTexture: THREE.DataTexture | null;
  } | null>(null);
  const [parsedMesh, setParsedMesh] = useState<ParsedVtkMesh | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const activeBounds = useMemo(() => {
    if (!parsedMesh) return null;
    return parsedMesh.bounds[localState.contourField] || null;
  }, [parsedMesh, localState.contourField]);

  const resolvedVtkSource = useMemo(() => {
    if (vtkText && vtkText.trim().length > 0) {
      return { text: vtkText, sourceLabel: 'VTK' };
    }
    if (vtkBase64 && vtkBase64.trim().length > 0) {
      try {
        return { text: decodeVtkBase64(vtkBase64), sourceLabel: 'Base64 VTK' };
      } catch {
        return null;
      }
    }
    return null;
  }, [vtkBase64, vtkText]);

  useEffect(() => {
    if (resolvedVtkSource) {
      try {
        setParseError(null);
        const mesh = parseAsciiVtk(resolvedVtkSource.text);
        setParsedMesh(mesh);
      } catch (err: any) {
        setParseError(err?.message || 'Failed to parse VTK');
      }
    } else {
      setParsedMesh(null);
    }
  }, [resolvedVtkSource]);

  // Sync camera state when synced mode is enabled
  useEffect(() => {
    if (!synced || !threeRef.current) return;
    const { camera, controls } = threeRef.current;
    if (!controls) return;

    const { position, target, zoom } = syncedState.camera;
    camera.position.set(...position);
    controls.target.set(...target);
    controls.update();
    threeRef.current.requestRender();
  }, [synced, syncedState.camera]);

  // Initialize Three.js scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = false;
    const width = Math.max(280, container.clientWidth || 400);
    const viewHeight = Math.max(240, height);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, viewHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0B1120');

    const camera = new THREE.PerspectiveCamera(42, width / viewHeight, 0.05, 100);
    camera.position.set(...syncedState.camera.position);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 0.85);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    fillLight.position.set(-4, -2, -3);
    scene.add(fillLight);

    const gridHelper = new THREE.GridHelper(3.2, 16, 0x334155, 0x1e293b);
    gridHelper.position.y = -0.85;
    scene.add(gridHelper);

    const controls = null as any;
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.autoRotate = false;
    controls.minDistance = 0.4;
    controls.maxDistance = 12;

    let renderPending = false;
    const requestRender = () => {
      if (renderPending) return;
      renderPending = true;
      requestAnimationFrame(() => {
        renderPending = false;
        renderer.render(scene, camera);
      });
    };

    controls.addEventListener('change', () => {
      if (synced) {
        setSyncedState(prev => ({
          ...prev,
          camera: {
            position: camera.position.toArray() as [number, number, number],
            target: controls.target.toArray() as [number, number, number],
            zoom: 1,
          },
        }));
      }
      requestRender();
    });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        const h = Math.max(240, height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    threeRef.current = {
      renderer,
      scene,
      camera,
      controls,
      mesh: null,
      wireframeMesh: null,
      cutPlane: null,
      requestRender,
      colormapTexture: null,
    };

    requestRender();

    return () => {
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      if (threeRef.current?.mesh) {
        threeRef.current.mesh.geometry.dispose();
        (threeRef.current.mesh.material as THREE.Material).dispose();
      }
      if (threeRef.current?.wireframeMesh) {
        threeRef.current.wireframeMesh.geometry.dispose();
        (threeRef.current.wireframeMesh.material as THREE.Material).dispose();
      }
      if (threeRef.current?.cutPlane) {
        threeRef.current.cutPlane.geometry.dispose();
        (threeRef.current.cutPlane.material as THREE.Material).dispose();
      }
      renderer.dispose();
      container.innerHTML = '';
      threeRef.current = null;
    };
  }, [height, syncedState.camera]);

  // Update mesh when parsedMesh or localState changes
  useEffect(() => {
    const ctx = threeRef.current;
    if (!ctx || !parsedMesh) return;

    if (ctx.mesh) {
      ctx.scene.remove(ctx.mesh);
      ctx.mesh.geometry.dispose();
      (ctx.mesh.material as THREE.Material).dispose();
      ctx.mesh = null;
    }
    if (ctx.wireframeMesh) {
      ctx.scene.remove(ctx.wireframeMesh);
      ctx.wireframeMesh.geometry.dispose();
      (ctx.wireframeMesh.material as THREE.Material).dispose();
      ctx.wireframeMesh = null;
    }
    if (ctx.cutPlane) {
      ctx.scene.remove(ctx.cutPlane);
      ctx.cutPlane.geometry.dispose();
      (ctx.cutPlane.material as THREE.Material).dispose();
      ctx.cutPlane = null;
    }

    const geometry = new THREE.BufferGeometry();
    const [cx, cy, cz] = parsedMesh.spatialBounds.center;
    const scale = 0.85 / Math.max(0.05, parsedMesh.spatialBounds.radius);
    const normalizedPos = new Float32Array(parsedMesh.positions.length);
    for (let i = 0; i < parsedMesh.pointCount; i++) {
      normalizedPos[i * 3] = (parsedMesh.positions[i * 3] - cx) * scale;
      normalizedPos[i * 3 + 1] = (parsedMesh.positions[i * 3 + 1] - cy) * scale;
      normalizedPos[i * 3 + 2] = (parsedMesh.positions[i * 3 + 2] - cz) * scale;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(normalizedPos, 3));
    if (parsedMesh.indices.length > 0) {
      geometry.setIndex(new THREE.BufferAttribute(parsedMesh.indices, 1));
    }
    geometry.computeVertexNormals();

    const scalarValues = parsedMesh.fields[localState.contourField] || parsedMesh.fields.velocity || parsedMesh.fields.pressure || parsedMesh.fields.temperature;
    const activeBounds = parsedMesh.bounds[localState.contourField];

    if (scalarValues && activeBounds) {
      const colors = mapScalarToColorArray(scalarValues, activeBounds.min, activeBounds.max, localState.colormap);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    } else {
      const fallbackColors = new Float32Array(parsedMesh.pointCount * 3);
      fallbackColors.fill(0.55);
      geometry.setAttribute('color', new THREE.BufferAttribute(fallbackColors, 3));
    }

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.1,
      roughness: 0.58,
      side: THREE.DoubleSide,
      clippingPlanes: localState.showCutPlane ? [
        new THREE.Plane(
          new THREE.Vector3(localState.cutPlaneAxis === 'x' ? 1 : 0, localState.cutPlaneAxis === 'y' ? 1 : 0, localState.cutPlaneAxis === 'z' ? 1 : 0),
          -localState.cutPlanePosition * scale
        )
      ] : [],
      clipShadows: true,
    });

    const surfaceMesh = new THREE.Mesh(geometry, material);
    surfaceMesh.name = `surfaceMesh_${viewportId}`;
    ctx.scene.add(surfaceMesh);
    ctx.mesh = surfaceMesh;

    if (localState.showWireframe) {
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        wireframe: true,
        transparent: true,
        opacity: 0.25,
        clippingPlanes: localState.showCutPlane ? [
          new THREE.Plane(
            new THREE.Vector3(localState.cutPlaneAxis === 'x' ? 1 : 0, localState.cutPlaneAxis === 'y' ? 1 : 0, localState.cutPlaneAxis === 'z' ? 1 : 0),
            -localState.cutPlanePosition * scale
          )
        ] : [],
      });
      const wireMesh = new THREE.Mesh(geometry, wireMat);
      ctx.scene.add(wireMesh);
      ctx.wireframeMesh = wireMesh;
    }

    if (localState.showCutPlane && activeBounds) {
      const radius = parsedMesh.spatialBounds.radius * scale * 1.2;
      const planeGeo = new THREE.PlaneGeometry(radius * 2, radius * 2, 64, 64);
      const posAttr = planeGeo.getAttribute('position');
      const colors = mapScalarToColorArray(
        scalarValues || new Float32Array(),
        activeBounds.min,
        activeBounds.max,
        localState.colormap
      );
      const newColors = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const u = (x + radius) / (radius * 2);
        const v = (y + radius) / (radius * 2);
        const idx = Math.floor(u * 63) * 64 + Math.floor(v * 63);
        const colorIdx = Math.min(idx, colors.length / 3 - 1);
        newColors[i * 3] = colors[colorIdx * 3];
        newColors[i * 3 + 1] = colors[colorIdx * 3 + 1];
        newColors[i * 3 + 2] = colors[colorIdx * 3 + 2];
      }
      planeGeo.setAttribute('color', new THREE.BufferAttribute(newColors, 3));

      const planeMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });

      const planeMesh = new THREE.Mesh(planeGeo, planeMat);
      planeMesh.name = `cutPlane_${viewportId}`;
      const axisVector = localState.cutPlaneAxis === 'x' ? new THREE.Vector3(1, 0, 0) :
                        localState.cutPlaneAxis === 'y' ? new THREE.Vector3(0, 1, 0) :
                        new THREE.Vector3(0, 0, 1);
      planeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axisVector.normalize());
      planeMesh.position.copy(axisVector.clone().multiplyScalar(localState.cutPlanePosition * scale));
      ctx.scene.add(planeMesh);
      ctx.cutPlane = planeMesh;
    }

    ctx.colormapTexture = getColormapTexture(localState.colormap);
    ctx.requestRender();
  }, [parsedMesh, localState, viewportId]);

  return (
    <div
      ref={mountRef}
      className="relative h-full w-full"
      style={{ height }}
    >
      <Canvas
        camera={{ position: syncedState.camera.position, fov: 42, near: 0.05, far: 100 }}
        style={{ width: '100%', height: '100%' }}
        gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
      >
        <color attach="background" args={['#0B1120']} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[4, 6, 4]} intensity={0.85} color="#f8fafc" />
        <directionalLight position={[-4, -2, -3]} intensity={0.55} color="#93c5fd" />
        <gridHelper args={[3.2, 16, '#334155', '#1e293b']} position={[0, -0.85, 0]} />
        
        <OrbitControls
          enableDamping={true}
          dampingFactor={0.05}
          autoRotate={false}
          minDistance={0.4}
          maxDistance={12}
        />

        {activeBounds && (
          <Html
            position={[0, 0, 0]}
            transform
            style={{
              position: 'absolute',
              bottom: '12px',
              right: '12px',
              pointerEvents: 'none',
              zIndex: 10,
            }}
          >
            <div className="bg-[#0F172A] border border-[#334155] rounded-lg px-3 py-2 text-[10px] font-mono text-[#F8FAFC] space-y-1 min-w-[180px]">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span className="font-bold text-[#F8FAFC]">{activeBounds.label}</span>
                <span>{activeBounds.unit}</span>
              </div>
              <div
                className="h-2.5 w-full rounded border border-[#475569]"
                style={{ background: getColormapCssGradient(localState.colormap) }}
              />
              <div className="flex items-center justify-between text-[#CBD5E1]">
                <span>{activeBounds.min.toFixed(2)}</span>
                <span>{((activeBounds.min + activeBounds.max) * 0.5).toFixed(2)}</span>
                <span>{activeBounds.max.toFixed(2)}</span>
              </div>
            </div>
          </Html>
        )}

        <Html
          position={[0, 0, 0]}
          transform
          style={{
            position: 'absolute',
            top: '8px',
            left: '8px',
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          <div className="bg-[#0F172A] border border-[#334155] rounded-lg px-2 py-1 text-[9px] font-mono text-[#E2E8F0] flex items-center gap-1.5">
            <span className="font-bold text-[#38BDF8]">{label}</span>
            <span className="text-[#64748B]">U∞ = {inletVelocity} m/s</span>
          </div>
        </Html>
      </Canvas>

      <div className="absolute top-2 right-2 z-10 flex items-center gap-1">
        <Tooltip title="Sync Camera" content={synced ? 'Cameras are synced. Click to unsync.' : 'Cameras are independent. Click to sync.'}>
          <button
            onClick={() => {
              if (synced) {
                // Unsync - keep current state but stop syncing
              }
            }}
            className={`p-1.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1 ${synced ? 'bg-sky-100 dark:bg-sky-950/40 border-sky-500 text-sky-700' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-50'}`}
            title={synced ? 'Unsync Cameras' : 'Sync Cameras'}
          >
            {synced ? <Link className="w-3.5 h-3.5" /> : <Unlink className="w-3.5 h-3.5" />}
            <span>{synced ? 'SYNCED' : 'INDEPENDENT'}</span>
          </button>
        </Tooltip>

        {parseError && (
          <div className="absolute bottom-2 left-2 right-2 p-2 bg-rose-500/90 text-white text-[10px] rounded-lg">
            {parseError}
          </div>
        )}
      </div>
    </div>
  );
});

ViewportRenderer.displayName = 'ViewportRenderer';

export const SyncedComparisonViewport = forwardRef<{ captureSnapshotA: () => string; captureSnapshotB: () => string }, SyncedViewportProps>(({
  vtkBase64A,
  vtkBase64B,
  vtkTextA,
  vtkTextB,
  labelA = 'Run A (Baseline)',
  labelB = 'Run B (Comparison)',
  inletVelocity = 25,
  height = 400,
  className = '',
}, ref) => {
  const [synced, setSynced] = useState(true);
  const [syncedState, setSyncedState] = useState<ViewportState>(defaultViewportState);
  const [localStateA, setLocalStateA] = useState<ViewportState>(defaultViewportState);
  const [localStateB, setLocalStateB] = useState<ViewportState>(defaultViewportState);
  const [showControlsA, setShowControlsA] = useState(false);
  const [showControlsB, setShowControlsB] = useState(false);

  useImperativeHandle(ref, () => ({
    captureSnapshotA: () => '',
    captureSnapshotB: () => '',
  }), []);

  return (
    <div className={`bg-white rounded-xl border border-[#E2E8F0] shadow-xs flex flex-col ${className}`} style={{ height: height + 140 }}>
      {/* Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2 border-b border-[#E2E8F0] p-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
            <GitCompareArrows className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-[#0F172A]">
              Synced 3D A/B Comparison Viewport
            </h3>
            <p className="text-[11px] text-[#64748B] font-mono">
              {labelA} vs {labelB} — {synced ? 'Cameras Synced' : 'Independent Cameras'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sync Toggle */}
          <Tooltip title="Sync Cameras" content={synced ? 'Cameras are synced. Pan/zoom/rotate on one viewport mirrors the other.' : 'Cameras are independent. Each viewport has its own camera.'}>
            <button
              onClick={() => setSynced(!synced)}
              className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${synced ? 'bg-sky-100 dark:bg-sky-950/40 border-sky-500 text-sky-700' : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-50'}`}
            >
              <Link className="w-4 h-4" />
              <span>{synced ? 'SYNCED' : 'INDEPENDENT'}</span>
            </button>
          </Tooltip>

          <Tooltip title="Reset Both Cameras" content="Reset both viewports to default camera position.">
            <button
              onClick={() => {
                setSyncedState(defaultViewportState);
                setLocalStateA(defaultViewportState);
                setLocalStateB(defaultViewportState);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset View</span>
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Dual Viewports */}
      <div className="flex-1 flex overflow-hidden">
        {/* Viewport A */}
        <div className="flex-1 relative border-r border-[#E2E8F0] bg-[#F8FAFC]">
          <ViewportRenderer
            vtkBase64={vtkBase64A}
            vtkText={vtkTextA}
            label={labelA}
            inletVelocity={inletVelocity}
            viewportId="A"
            synced={synced}
            syncedState={syncedState}
            setSyncedState={setSyncedState}
            localState={localStateA}
            setLocalState={setLocalStateA}
            height={height}
          />
          {/* Controls Overlay A */}
          <div className="absolute bottom-2 left-2 right-2 z-10">
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-[#E2E8F0] rounded-lg p-2 text-[10px]">
              <div className="flex flex-wrap items-center gap-2">
                <Tooltip title="Contour Field" content="Select the scalar field to visualize.">
                  <select
                    value={localStateA.contourField}
                    onChange={(e) => setLocalStateA(prev => ({ ...prev, contourField: e.target.value as VtkContourField }))}
                    className="px-2 py-1 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                  >
                    <option value="velocity">Velocity |U|</option>
                    <option value="pressure">Pressure p</option>
                    <option value="temperature">Temp T</option>
                  </select>
                </Tooltip>
                <Tooltip title="Colormap" content="Select the color palette.">
                  <select
                    value={localStateA.colormap}
                    onChange={(e) => setLocalStateA(prev => ({ ...prev, colormap: e.target.value as VtkColormap }))}
                    className="px-2 py-1 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                  >
                    <option value="turbo">Turbo</option>
                    <option value="coolwarm">Cool-Warm</option>
                    <option value="viridis">Viridis</option>
                  </select>
                </Tooltip>
                <Tooltip title="Wireframe" content="Toggle mesh wireframe overlay.">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localStateA.showWireframe}
                      onChange={(e) => setLocalStateA(prev => ({ ...prev, showWireframe: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-sky-500"
                    />
                    <span>Wireframe</span>
                  </label>
                </Tooltip>
                <Tooltip title="Cut Plane" content="Toggle interactive cut plane.">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localStateA.showCutPlane}
                      onChange={(e) => setLocalStateA(prev => ({ ...prev, showCutPlane: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-sky-500"
                    />
                    <span>Cut Plane</span>
                  </label>
                </Tooltip>
                {localStateA.showCutPlane && (
                  <>
                    <Tooltip title="Cut Plane Axis" content="Select the axis for the cut plane.">
                      <select
                        value={localStateA.cutPlaneAxis}
                        onChange={(e) => setLocalStateA(prev => ({ ...prev, cutPlaneAxis: e.target.value as 'x' | 'y' | 'z' }))}
                        className="px-2 py-1 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                      >
                        <option value="x">X (YZ)</option>
                        <option value="y">Y (XZ)</option>
                        <option value="z">Z (XY)</option>
                      </select>
                    </Tooltip>
                    <Tooltip title="Cut Plane Position" content="Adjust the position of the cut plane.">
                      <input
                        type="range"
                        min="-1"
                        max="1"
                        step="0.02"
                        value={localStateA.cutPlanePosition}
                        onChange={(e) => setLocalStateA(prev => ({ ...prev, cutPlanePosition: parseFloat(e.target.value) }))}
                        className="w-24 h-1.5 accent-sky-500 cursor-pointer"
                      />
                    </Tooltip>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Viewport B */}
        <div className="flex-1 relative bg-[#F8FAFC]">
          <ViewportRenderer
            vtkBase64={vtkBase64B}
            vtkText={vtkTextB}
            label={labelB}
            inletVelocity={inletVelocity}
            viewportId="B"
            synced={synced}
            syncedState={syncedState}
            setSyncedState={setSyncedState}
            localState={localStateB}
            setLocalState={setLocalStateB}
            height={height}
          />
          {/* Controls Overlay B */}
          <div className="absolute bottom-2 left-2 right-2 z-10">
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-[#E2E8F0] rounded-lg p-2 text-[10px]">
              <div className="flex flex-wrap items-center gap-2">
                <Tooltip title="Contour Field" content="Select the scalar field to visualize.">
                  <select
                    value={localStateB.contourField}
                    onChange={(e) => setLocalStateB(prev => ({ ...prev, contourField: e.target.value as VtkContourField }))}
                    className="px-2 py-1 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                  >
                    <option value="velocity">Velocity |U|</option>
                    <option value="pressure">Pressure p</option>
                    <option value="temperature">Temp T</option>
                  </select>
                </Tooltip>
                <Tooltip title="Colormap" content="Select the color palette.">
                  <select
                    value={localStateB.colormap}
                    onChange={(e) => setLocalStateB(prev => ({ ...prev, colormap: e.target.value as VtkColormap }))}
                    className="px-2 py-1 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                  >
                    <option value="turbo">Turbo</option>
                    <option value="coolwarm">Cool-Warm</option>
                    <option value="viridis">Viridis</option>
                  </select>
                </Tooltip>
                <Tooltip title="Wireframe" content="Toggle mesh wireframe overlay.">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localStateB.showWireframe}
                      onChange={(e) => setLocalStateB(prev => ({ ...prev, showWireframe: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-sky-500"
                    />
                    <span>Wireframe</span>
                  </label>
                </Tooltip>
                <Tooltip title="Cut Plane" content="Toggle interactive cut plane.">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localStateB.showCutPlane}
                      onChange={(e) => setLocalStateB(prev => ({ ...prev, showCutPlane: e.target.checked }))}
                      className="w-3.5 h-3.5 accent-sky-500"
                    />
                    <span>Cut Plane</span>
                  </label>
                </Tooltip>
                {localStateB.showCutPlane && (
                  <>
                    <Tooltip title="Cut Plane Axis" content="Select the axis for the cut plane.">
                      <select
                        value={localStateB.cutPlaneAxis}
                        onChange={(e) => setLocalStateB(prev => ({ ...prev, cutPlaneAxis: e.target.value as 'x' | 'y' | 'z' }))}
                        className="px-2 py-1 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                      >
                        <option value="x">X (YZ)</option>
                        <option value="y">Y (XZ)</option>
                        <option value="z">Z (XY)</option>
                      </select>
                    </Tooltip>
                    <Tooltip title="Cut Plane Position" content="Adjust the position of the cut plane.">
                      <input
                        type="range"
                        min="-1"
                        max="1"
                        step="0.02"
                        value={localStateB.cutPlanePosition}
                        onChange={(e) => setLocalStateB(prev => ({ ...prev, cutPlanePosition: parseFloat(e.target.value) }))}
                        className="w-24 h-1.5 accent-sky-500 cursor-pointer"
                      />
                    </Tooltip>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

SyncedComparisonViewport.displayName = 'SyncedComparisonViewport';
export default SyncedComparisonViewport;