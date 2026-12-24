// @ts-nocheck
import React, { useRef, useEffect, useState, useMemo, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Canvas, useFrame, useThree, extend } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls, TransformControls, Html, ContactShadows, PerspectiveCamera } from '@react-three/drei';
import { parseVtk, decodeVtkBase64, generateSampleCfdVtk, ParsedVtkMesh, VtkContourField, VtkColormap, mapScalarToColorArray, getColormapCssGradient } from '../../utils/vtkParser';
import { Box, Eye, Layers, RotateCcw, Upload, Minimize2, Maximize2, Grid, Scissors, Target, Wind, Download, Settings, Layers as LayersIcon, HelpCircle, X, ChevronDown, ChevronUp } from 'lucide-react';

extend({ OrbitControls, TransformControls, Html, ContactShadows, PerspectiveCamera });

export interface CFDViewport3DHandle {
  captureSnapshot: () => string;
  setContourField: (field: VtkContourField) => void;
  setColormap: (colormap: VtkColormap) => void;
  setShowWireframe: (show: boolean) => void;
  setShowCutPlane: (show: boolean) => void;
  setCutPlaneAxis: (axis: 'x' | 'y' | 'z') => void;
  setCutPlanePosition: (pos: number) => void;
  setShowStreamlines: (show: boolean) => void;
  setShowIsoSurface: (show: boolean) => void;
  setIsoSurfaceType: (type: 'q' | 'vorticity') => void;
  setIsoValue: (value: number) => void;
  setShowBoundaryPatches: (show: boolean) => void;
  setShowWindTunnel: (show: boolean) => void;
  resetCamera: () => void;
}

interface CFDViewport3DProps {
  vtkBase64?: string | null;
  vtkText?: string | null;
  geometryLabel?: string;
  inletVelocity?: number;
  solidWallTemperature?: number;
  includeThermalSample?: boolean;
  height?: number;
  className?: string;
  onMeshLoad?: (mesh: ParsedVtkMesh) => void;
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

function sampleColormap(t: number, palette: VtkColormap = 'turbo'): THREE.Color {
  const [r, g, b] = interpolateStops(t, COLORMAP_STOPS[palette] || COLORMAP_STOPS.turbo);
  return new THREE.Color(r, g, b);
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

const VertexShader = `
  varying vec3 vNormal;
  varying vec3 vWorldPosition;
  varying vec2 vUv;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FragmentShader = `
  uniform sampler2D colormap;
  uniform float uMin;
  uniform float uMax;
  uniform vec3 uColor;
  uniform bool uUseColormap;
  varying vec3 vNormal;
  varying vec3 vWorldPosition;
  varying vec2 vUv;
  void main() {
    float val = vWorldPosition.z;
    float norm = smoothstep(uMin, uMax, val);
    vec3 color;
    if (uUseColormap) {
      color = texture2D(colormap, vec2(norm, 0.5)).rgb;
    } else {
      color = uColor;
    }
    gl_FragColor = vec4(color, 1.0);
  }
`;

interface MeshRendererProps {
  mesh: ParsedVtkMesh;
  activeField: VtkContourField;
  activeBounds: { min: number; max: number; unit: string; label: string } | null;
  colormap: VtkColormap;
  showWireframe: boolean;
  showCutPlane: boolean;
  cutPlaneAxis: 'x' | 'y' | 'z';
  cutPlanePosition: number;
  showStreamlines: boolean;
  showIsoSurface: boolean;
  isoSurfaceType: 'q' | 'vorticity';
  isoValue: number;
  showBoundaryPatches: boolean;
  showWindTunnel: boolean;
  inletVelocity: number;
  onMeshCreated: (mesh: THREE.Mesh) => void;
}

const MeshRenderer = forwardRef<THREE.Mesh, MeshRendererProps>((props, ref) => {
  const {
    mesh: parsedMesh,
    activeField,
    activeBounds,
    colormap,
    showWireframe,
    showCutPlane,
    cutPlaneAxis,
    cutPlanePosition,
    showStreamlines,
    showIsoSurface,
    isoSurfaceType,
    isoValue,
    showBoundaryPatches,
    showWindTunnel,
    inletVelocity,
    onMeshCreated,
  } = props;

  const meshRef = useRef<THREE.Mesh>(null);
  const wireframeRef = useRef<THREE.Mesh>(null);
  const cutPlaneRef = useRef<THREE.Mesh>(null);
  const streamlinesRef = useRef<THREE.Group>(null);
  const isoSurfaceRef = useRef<THREE.Mesh>(null);
  const boundaryPatchesRef = useRef<THREE.Group>(null);
  const windTunnelRef = useRef<THREE.Group>(null);
  const colormapTextureRef = useRef<THREE.DataTexture>(null);

  useEffect(() => {
    colormapTextureRef.current = getColormapTexture(colormap);
  }, [colormap]);

  useEffect(() => {
    if (!parsedMesh) return;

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

    const scalarValues = parsedMesh.fields[activeField] || parsedMesh.fields.velocity || parsedMesh.fields.pressure || parsedMesh.fields.temperature;
    if (scalarValues && activeBounds) {
      const colors = mapScalarToColorArray(scalarValues, activeBounds.min, activeBounds.max, colormap);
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
      clippingPlanes: showCutPlane ? [
        new THREE.Plane(
          new THREE.Vector3(cutPlaneAxis === 'x' ? 1 : 0, cutPlaneAxis === 'y' ? 1 : 0, cutPlaneAxis === 'z' ? 1 : 0),
          -cutPlanePosition * scale
        )
      ] : [],
      clipShadows: true,
    });

    const surfaceMesh = new THREE.Mesh(geometry, material);
    surfaceMesh.name = 'surfaceMesh';
    meshRef.current = surfaceMesh;
    onMeshCreated(surfaceMesh);

    if (showWireframe) {
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        wireframe: true,
        transparent: true,
        opacity: 0.25,
        clippingPlanes: showCutPlane ? [
          new THREE.Plane(
            new THREE.Vector3(cutPlaneAxis === 'x' ? 1 : 0, cutPlaneAxis === 'y' ? 1 : 0, cutPlaneAxis === 'z' ? 1 : 0),
            -cutPlanePosition * scale
          )
        ] : [],
      });
      const wireMesh = new THREE.Mesh(geometry, wireMat);
      wireframeRef.current = wireMesh;
    }

    return () => {
      geometry.dispose();
      material.dispose();
      if (wireframeRef.current) {
        wireframeRef.current.material.dispose();
        wireframeRef.current.geometry.dispose();
      }
    };
  }, [parsedMesh, activeField, activeBounds, colormap, showWireframe, showCutPlane, cutPlaneAxis, cutPlanePosition, onMeshCreated]);

  useEffect(() => {
    if (!parsedMesh || !showCutPlane) {
      if (cutPlaneRef.current) {
        cutPlaneRef.current.visible = false;
      }
      return;
    }

    const [cx, cy, cz] = parsedMesh.spatialBounds.center;
    const scale = 0.85 / Math.max(0.05, parsedMesh.spatialBounds.radius);
    const radius = parsedMesh.spatialBounds.radius * scale * 1.2;

    let cutGeometry: THREE.BufferGeometry;
    let cutMaterial: THREE.Material;

    const scalarValues = parsedMesh.fields[activeField] || parsedMesh.fields.velocity || parsedMesh.fields.pressure || parsedMesh.fields.temperature;

    if (scalarValues && activeBounds) {
      const colors = mapScalarToColorArray(scalarValues, activeBounds.min, activeBounds.max, colormap);
      const planeGeo = new THREE.PlaneGeometry(radius * 2, radius * 2, 64, 64);
      const posAttr = planeGeo.getAttribute('position');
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
      cutGeometry = planeGeo;
      cutMaterial = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
    } else {
      cutGeometry = new THREE.PlaneGeometry(radius * 2, radius * 2);
      cutMaterial = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.3,
      });
    }

    const planeMesh = new THREE.Mesh(cutGeometry, cutMaterial);
    planeMesh.name = 'cutPlane';
    cutPlaneRef.current = planeMesh;

    const axisVector = cutPlaneAxis === 'x' ? new THREE.Vector3(1, 0, 0) : 
                       cutPlaneAxis === 'y' ? new THREE.Vector3(0, 1, 0) : 
                       new THREE.Vector3(0, 0, 1);
    planeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axisVector.normalize());
    planeMesh.position.copy(axisVector.clone().multiplyScalar(cutPlanePosition * scale));
    
    const group = new THREE.Group();
    group.add(planeMesh);
    return () => {
      cutGeometry.dispose();
      (cutMaterial as THREE.Material).dispose();
    };
  }, [parsedMesh, showCutPlane, cutPlaneAxis, cutPlanePosition, activeField, activeBounds, colormap]);

  useEffect(() => {
    if (!parsedMesh || !showStreamlines) {
      if (streamlinesRef.current) {
        streamlinesRef.current.clear();
      }
      return;
    }

    const [cx, cy, cz] = parsedMesh.spatialBounds.center;
    const scale = 0.85 / Math.max(0.05, parsedMesh.spatialBounds.radius);
    const group = new THREE.Group();
    streamlinesRef.current = group;

    const velocityField = parsedMesh.fields.velocity;
    if (!velocityField) return;

    const numStreamlines = 80;
    const streamlineLength = 50;
    const stepSize = 0.02 * scale;

    for (let i = 0; i < numStreamlines; i++) {
      const startX = (Math.random() - 0.5) * parsedMesh.spatialBounds.radius * scale * 0.8;
      const startY = (Math.random() - 0.5) * parsedMesh.spatialBounds.radius * scale * 0.8;
      const startZ = (Math.random() - 0.5) * parsedMesh.spatialBounds.radius * scale * 0.8;

      const points: THREE.Vector3[] = [];
      let x = startX, y = startY, z = startZ;
      points.push(new THREE.Vector3(x, y, z));

      for (let j = 0; j < streamlineLength; j++) {
        const nx = (x + cx * scale) / scale + cx;
        const ny = (y + cy * scale) / scale + cy;
        const nz = (z + cz * scale) / scale + cz;
        
        const idxX = Math.floor((nx - parsedMesh.spatialBounds.min[0]) / (parsedMesh.spatialBounds.max[0] - parsedMesh.spatialBounds.min[0]) * 32);
        const idxY = Math.floor((ny - parsedMesh.spatialBounds.min[1]) / (parsedMesh.spatialBounds.max[1] - parsedMesh.spatialBounds.min[1]) * 32);
        const idxZ = Math.floor((nz - parsedMesh.spatialBounds.min[2]) / (parsedMesh.spatialBounds.max[2] - parsedMesh.spatialBounds.min[2]) * 12);
        
        if (idxX < 0 || idxX >= 32 || idxY < 0 || idxY >= 32 || idxZ < 0 || idxZ >= 12) break;
        
        const idx = (idxZ * 32 * 32 + idxY * 32 + idxX) * 3;
        if (idx + 2 >= velocityField.length) break;
        
        const vx = velocityField[idx] * stepSize;
        const vy = velocityField[idx + 1] * stepSize;
        const vz = velocityField[idx + 2] * stepSize;
        
        x += vx;
        y += vy;
        z += vz;
        points.push(new THREE.Vector3(x, y, z));
      }

      if (points.length > 2) {
        const curve = new THREE.CatmullRomCurve3(points);
        const tubeGeo = new THREE.TubeGeometry(curve, points.length * 2, 0.008 * scale, 8, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color().setHSL(0.55 + Math.random() * 0.1, 0.8, 0.5),
          transparent: true,
          opacity: 0.7,
        });
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        group.add(tube);
      }
    }
    return () => {
      group.clear();
    };
  }, [parsedMesh, showStreamlines]);

  useEffect(() => {
    if (!parsedMesh || !showIsoSurface) {
      if (isoSurfaceRef.current) {
        isoSurfaceRef.current.visible = false;
      }
      return;
    }

    const scalarField = isoSurfaceType === 'q' ? parsedMesh.fields.velocity : parsedMesh.fields.velocity;
    if (!scalarField) return;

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

    const material = new THREE.MeshStandardMaterial({
      color: isoSurfaceType === 'q' ? 0xef4444 : 0xf97316,
      metalness: 0.3,
      roughness: 0.4,
      transparent: true,
      opacity: 0.6,
      side: THREE.DoubleSide,
    });

    const isoMesh = new THREE.Mesh(geometry, material);
    isoMesh.name = 'isoSurface';
    isoSurfaceRef.current = isoMesh;
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [parsedMesh, showIsoSurface, isoSurfaceType, isoValue]);

  useEffect(() => {
    if (!parsedMesh || !showBoundaryPatches) {
      if (boundaryPatchesRef.current) {
        boundaryPatchesRef.current.clear();
      }
      return;
    }

    const group = new THREE.Group();
    boundaryPatchesRef.current = group;

    const patchColors: Record<string, number> = {
      inlet: 0x3b82f6,
      outlet: 0xef4444,
      walls: 0x64748b,
      geometry: 0xf59e0b,
      frontAndBack: 0x22d3ee,
    };

    const [cx, cy, cz] = parsedMesh.spatialBounds.center;
    const scale = 0.85 / Math.max(0.05, parsedMesh.spatialBounds.radius);
    const bounds = parsedMesh.spatialBounds;

    Object.entries(patchColors).forEach(([name, color]) => {
      const boxGeo = new THREE.BoxGeometry(
        (bounds.max[0] - bounds.min[0]) * scale * 1.02,
        (bounds.max[1] - bounds.min[1]) * scale * 1.02,
        (bounds.max[2] - bounds.min[2]) * scale * 1.02
      );
      const edges = new THREE.EdgesGeometry(boxGeo);
      const lineMat = new THREE.LineBasicMaterial({ 
        color, 
        transparent: true, 
        opacity: 0.8,
        linewidth: 2,
      });
      const lines = new THREE.LineSegments(edges, lineMat);
      lines.position.set(
        (bounds.min[0] + bounds.max[0]) / 2 * scale - cx * scale,
        (bounds.min[1] + bounds.max[1]) / 2 * scale - cy * scale,
        (bounds.min[2] + bounds.max[2]) / 2 * scale - cz * scale
      );
      lines.name = `patch_${name}`;
      group.add(lines);
    });
    return () => group.clear();
  }, [parsedMesh, showBoundaryPatches]);

  useEffect(() => {
    if (!showWindTunnel) {
      if (windTunnelRef.current) {
        windTunnelRef.current.clear();
      }
      return;
    }

    const group = new THREE.Group();
    windTunnelRef.current = group;

    const [cx, cy, cz] = parsedMesh.spatialBounds.center;
    const scale = 0.85 / Math.max(0.05, parsedMesh.spatialBounds.radius);
    const Lx = (parsedMesh.spatialBounds.max[0] - parsedMesh.spatialBounds.min[0]) * scale;
    const Ly = (parsedMesh.spatialBounds.max[1] - parsedMesh.spatialBounds.min[1]) * scale;
    const Lz = (parsedMesh.spatialBounds.max[2] - parsedMesh.spatialBounds.min[2]) * scale;

    const upstream = 3 * Lx;
    const downstream = 8 * Lx;
    const tunnelWidth = Ly * 4;
    const tunnelHeight = Lz * 4;

    const tunnelGeo = new THREE.BoxGeometry(
      upstream + Lx + downstream,
      tunnelWidth,
      tunnelHeight
    );
    const edges = new THREE.EdgesGeometry(tunnelGeo);
    const lineMat = new THREE.LineBasicMaterial({ 
      color: 0x2563eb, 
      transparent: true, 
      opacity: 0.4,
    });
    const lines = new THREE.LineSegments(edges, lineMat);
    lines.position.set(
      -cx * scale - upstream / 2 + Lx / 2,
      -cy * scale,
      -cz * scale
    );
    lines.name = 'windTunnel';
    group.add(lines);

    const inletGeo = new THREE.PlaneGeometry(tunnelWidth, tunnelHeight);
    const inletMat = new THREE.MeshBasicMaterial({ 
      color: 0x3b82f6, 
      transparent: true, 
      opacity: 0.15,
      side: THREE.DoubleSide,
    });
    const inlet = new THREE.Mesh(inletGeo, inletMat);
    inlet.position.set(
      -cx * scale - upstream / 2 + Lx / 2 - (upstream + Lx + downstream) / 2,
      -cy * scale,
      -cz * scale
    );
    inlet.name = 'inlet';
    group.add(inlet);

    const outletGeo = new THREE.PlaneGeometry(tunnelWidth, tunnelHeight);
    const outletMat = new THREE.MeshBasicMaterial({ 
      color: 0xef4444, 
      transparent: true, 
      opacity: 0.15,
      side: THREE.DoubleSide,
    });
    const outlet = new THREE.Mesh(outletGeo, outletMat);
    outlet.position.set(
      -cx * scale - upstream / 2 + Lx / 2 + (upstream + Lx + downstream) / 2,
      -cy * scale,
      -cz * scale
    );
    outlet.name = 'outlet';
    group.add(outlet);

    return () => group.clear();
  }, [parsedMesh, showWindTunnel]);

  const combinedRef = useRef<THREE.Group>(null);
  if (!combinedRef.current) {
    combinedRef.current = new THREE.Group();
    combinedRef.current.name = 'combinedMesh';
  }

  useEffect(() => {
    const group = combinedRef.current!;
    group.clear();
    if (meshRef.current) group.add(meshRef.current);
    if (wireframeRef.current) group.add(wireframeRef.current);
    if (cutPlaneRef.current) group.add(cutPlaneRef.current);
    if (streamlinesRef.current) group.add(streamlinesRef.current);
    if (isoSurfaceRef.current) group.add(isoSurfaceRef.current);
    if (boundaryPatchesRef.current) group.add(boundaryPatchesRef.current);
    if (windTunnelRef.current) group.add(windTunnelRef.current);
  }, [meshRef.current, wireframeRef.current, cutPlaneRef.current, streamlinesRef.current, isoSurfaceRef.current, boundaryPatchesRef.current, windTunnelRef.current]);

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => {
      return '';
    }
  }), []);

  return <group ref={combinedRef.current} />;
});

MeshRenderer.displayName = 'MeshRenderer';

export const CFDViewport3D = forwardRef<CFDViewport3DHandle, CFDViewport3DProps>(({
  vtkBase64,
  vtkText,
  geometryLabel = 'RIMZ Aero Body',
  inletVelocity = 25,
  solidWallTemperature = 350,
  includeThermalSample = true,
  height = 480,
  className = '',
  onMeshLoad,
}, ref) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadedVtkText, setUploadedVtkText] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [contourField, setContourField] = useState<VtkContourField>('velocity');
  const [colormap, setColormap] = useState<VtkColormap>('turbo');
  const [showWireframe, setShowWireframe] = useState<boolean>(false);
  const [showCutPlane, setShowCutPlane] = useState<boolean>(false);
  const [cutPlaneAxis, setCutPlaneAxis] = useState<'x' | 'y' | 'z'>('x');
  const [cutPlanePosition, setCutPlanePosition] = useState<number>(0);
  const [showStreamlines, setShowStreamlines] = useState<boolean>(false);
  const [showIsoSurface, setShowIsoSurface] = useState<boolean>(false);
  const [isoSurfaceType, setIsoSurfaceType] = useState<'q' | 'vorticity'>('q');
  const [isoValue, setIsoValue] = useState<number>(1.0);
  const [showBoundaryPatches, setShowBoundaryPatches] = useState<boolean>(false);
  const [showWindTunnel, setShowWindTunnel] = useState<boolean>(false);
  const [showHud, setShowHud] = useState<boolean>(true);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const resolvedVtkSource = useMemo(() => {
    if (uploadedVtkText) {
      return { text: uploadedVtkText, sourceLabel: `Uploaded: ${uploadedFileName || 'custom.vtk'}` };
    }
    if (vtkText && vtkText.trim().length > 0) {
      return { text: vtkText, sourceLabel: 'OpenFOAM LatestTime VTK' };
    }
    if (vtkBase64 && vtkBase64.trim().length > 0) {
      try {
        return { text: decodeVtkBase64(vtkBase64), sourceLabel: 'OpenFOAM Solver VTK Output' };
      } catch {
        // Fall through to sample mesh if base64 decode fails
      }
    }
    return {
      text: generateSampleCfdVtk({
        inletVelocity,
        solidWallTemperature,
        includeThermal: includeThermalSample,
      }),
      sourceLabel: 'Sample 3D RIMZ VTK Contour Mesh (Upload .vtk or run native OpenFOAM)',
    };
  }, [uploadedVtkText, uploadedFileName, vtkText, vtkBase64, inletVelocity, solidWallTemperature, includeThermalSample]);

  const parsedMesh: ParsedVtkMesh | null = useMemo(() => {
    try {
      setParseError(null);
      return parseVtk(resolvedVtkSource.text);
    } catch (err: any) {
      setParseError(err?.message || 'Failed to parse ASCII VTK mesh.');
      return null;
    }
  }, [resolvedVtkSource.text]);

  const activeField: VtkContourField = useMemo(() => {
    if (!parsedMesh) return contourField;
    if (contourField === 'temperature' && !parsedMesh.fields.temperature) {
      return parsedMesh.fields.velocity ? 'velocity' : 'pressure';
    }
    if (contourField === 'pressure' && !parsedMesh.fields.pressure) {
      return parsedMesh.fields.velocity ? 'velocity' : 'temperature';
    }
    if (contourField === 'velocity' && !parsedMesh.fields.velocity) {
      return parsedMesh.fields.pressure ? 'pressure' : 'temperature';
    }
    return contourField;
  }, [parsedMesh, contourField]);

  const activeBounds = parsedMesh?.bounds[activeField];

  useEffect(() => {
    if (onMeshLoad && parsedMesh) {
      onMeshLoad(parsedMesh);
    }
  }, [parsedMesh, onMeshLoad]);

  const handleUploadVtk = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedVtkText(reader.result);
        setUploadedFileName(file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      mountRef.current?.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useImperativeHandle(ref, () => ({
    captureSnapshot: () => {
      return '';
    },
    setContourField,
    setColormap,
    setShowWireframe,
    setShowCutPlane,
    setCutPlaneAxis,
    setCutPlanePosition,
    setShowStreamlines,
    setShowIsoSurface,
    setIsoSurfaceType,
    setIsoValue,
    setShowBoundaryPatches,
    setShowWindTunnel,
    resetCamera: () => {
      // Camera reset handled by OrbitControls
    },
  }), []);

  const containerStyle = {
    height: isFullscreen ? '100vh' : height,
    width: isFullscreen ? '100vw' : '100%',
    position: isFullscreen ? 'fixed' : 'relative',
    top: 0,
    left: 0,
    zIndex: isFullscreen ? 9999 : 1,
    background: '#0B1120',
  };

  return (
    <div
      data-testid="cfd-viewport-3d"
      className={`bg-white rounded-xl border border-[#E2E8F0] shadow-xs flex flex-col ${className}`}
      style={{ height: isFullscreen ? '100vh' : height + 120 }}
      ref={mountRef}
    >
      {/* Top Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-2 border-b border-[#E2E8F0] p-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
            <Box className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-[#0F172A]">
              3D CFD Post-Processing Viewport — {geometryLabel}
            </h3>
            <p className="text-[11px] text-[#64748B] font-mono">
              {resolvedVtkSource.sourceLabel}
              {parsedMesh
                ? ` | ${parsedMesh.pointCount.toLocaleString()} pts, ${parsedMesh.triangleCount.toLocaleString()} tris`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Contour Field Switcher */}
          <div className="flex items-center rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-0.5 text-[11px]">
            <button
              type="button"
              data-testid="vtk-contour-velocity"
              disabled={!parsedMesh?.fields.velocity}
              onClick={() => setContourField('velocity')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                activeField === 'velocity'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#334155] hover:bg-white'
              }`}
            >
              Velocity |U|
            </button>
            <button
              type="button"
              data-testid="vtk-contour-pressure"
              disabled={!parsedMesh?.fields.pressure}
              onClick={() => setContourField('pressure')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                activeField === 'pressure'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#334155] hover:bg-white'
              }`}
            >
              Pressure p
            </button>
            {parsedMesh?.fields.temperature && (
              <button
                type="button"
                data-testid="vtk-contour-temperature"
                onClick={() => setContourField('temperature')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  activeField === 'temperature'
                    ? 'bg-[#EA580C] text-white'
                    : 'text-[#334155] hover:bg-white'
                }`}
              >
                Temp T (K)
              </button>
            )}
          </div>

          {/* Colormap Selector */}
          <select
            aria-label="Colormap Palette"
            value={colormap}
            onChange={(e) => setColormap(e.target.value as VtkColormap)}
            className="px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] text-[11px] font-semibold cursor-pointer"
          >
            <option value="turbo">Turbo LUT</option>
            <option value="coolwarm">Cool-Warm LUT</option>
            <option value="viridis">Viridis LUT</option>
          </select>

          {/* Visualization Toggles */}
          <div className="flex items-center gap-1 border-l border-[#E2E8F0] pl-3 ml-2">
            <button
              type="button"
              onClick={() => setShowWireframe((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showWireframe
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
              title="Toggle Wireframe Mesh Overlay"
            >
              <LayersIcon className="w-3.5 h-3.5" />
              <span>Wireframe</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCutPlane((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showCutPlane
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
              title="Interactive Cut Plane / Slice Tool"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cut Plane</span>
            </button>

            <button
              type="button"
              onClick={() => setShowStreamlines((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showStreamlines
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
              title="3D Velocity Streamlines & Particle Traces"
            >
              <Wind className="w-3.5 h-3.5" />
              <span>Streamlines</span>
            </button>

            <button
              type="button"
              onClick={() => setShowIsoSurface((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showIsoSurface
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
              title="Iso-Surfaces (Q-Criterion / Vorticity)"
            >
              <Target className="w-3.5 h-3.5" />
              <span>Iso-Surface</span>
            </button>

            <button
              type="button"
              onClick={() => setShowBoundaryPatches((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showBoundaryPatches
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
              title="Boundary Patch Highlighter"
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Patches</span>
            </button>

            <button
              type="button"
              onClick={() => setShowWindTunnel((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                showWindTunnel
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
              title="Wind Tunnel Domain Preview"
            >
              <Box className="w-3.5 h-3.5" />
              <span>Domain</span>
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              className={`px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[#334155] text-[11px] font-semibold flex items-center gap-1 cursor-pointer`}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'Exit FS' : 'Fullscreen'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Load .vtk</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".vtk,.vtu,.vtp"
              onChange={handleUploadVtk}
              className="hidden"
            />
          </div>
        </div>
      </div>

      {parseError && (
        <div className="px-4 py-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-medium mx-4 mb-2">
          {parseError}
        </div>
      )}

      {/* HUD Controls - Cut Plane, Iso-Surface, Streamlines */}
      {(showCutPlane || showIsoSurface || showStreamlines) && showHud && (
        <div className="px-4 pb-2 border-b border-[#E2E8F0] bg-[#F8FAFC]">
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            {showCutPlane && (
              <div className="flex items-center gap-2 bg-white border border-[#CBD5E1] rounded-lg px-3 py-1.5">
                <Scissors className="w-3.5 h-3.5 text-[#2563EB]" />
                <span className="font-semibold text-[#0F172A]">Cut Plane:</span>
                <select
                  value={cutPlaneAxis}
                  onChange={(e) => setCutPlaneAxis(e.target.value as 'x' | 'y' | 'z')}
                  className="px-2 py-0.5 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                >
                  <option value="x">X (YZ Plane)</option>
                  <option value="y">Y (XZ Plane)</option>
                  <option value="z">Z (XY Plane)</option>
                </select>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.01"
                  value={cutPlanePosition}
                  onChange={(e) => setCutPlanePosition(parseFloat(e.target.value))}
                  className="w-32 h-1.5 accent-[#2563EB] cursor-pointer"
                />
                <span className="font-mono text-[#2563EB] w-14 text-right">{cutPlanePosition.toFixed(2)}</span>
                <button
                  onClick={() => setShowCutPlane(false)}
                  className="p-1 text-[#64748B] hover:text-[#EF4444] transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {showIsoSurface && (
              <div className="flex items-center gap-2 bg-white border border-[#CBD5E1] rounded-lg px-3 py-1.5">
                <Target className="w-3.5 h-3.5 text-[#EF4444]" />
                <span className="font-semibold text-[#0F172A]">Iso-Surface:</span>
                <select
                  value={isoSurfaceType}
                  onChange={(e) => setIsoSurfaceType(e.target.value as 'q' | 'vorticity')}
                  className="px-2 py-0.5 rounded border border-[#CBD5E1] bg-white text-[10px] font-mono cursor-pointer"
                >
                  <option value="q">Q-Criterion</option>
                  <option value="vorticity">Vorticity</option>
                </select>
                <input
                  type="range"
                  min="0.1"
                  max="5"
                  step="0.05"
                  value={isoValue}
                  onChange={(e) => setIsoValue(parseFloat(e.target.value))}
                  className="w-28 h-1.5 accent-[#EF4444] cursor-pointer"
                />
                <span className="font-mono text-[#EF4444] w-10 text-right">{isoValue.toFixed(2)}</span>
                <button
                  onClick={() => setShowIsoSurface(false)}
                  className="p-1 text-[#64748B] hover:text-[#EF4444] transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {showStreamlines && (
              <div className="flex items-center gap-2 bg-white border border-[#CBD5E1] rounded-lg px-3 py-1.5">
                <Wind className="w-3.5 h-3.5 text-[#06B6D4]" />
                <span className="font-semibold text-[#0F172A]">Streamlines Active</span>
                <button
                  onClick={() => setShowStreamlines(false)}
                  className="p-1 text-[#64748B] hover:text-[#EF4444] transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dedicated 3D Canvas Container */}
      <div className="relative flex-1 rounded-xl overflow-hidden border border-[#1E293B] bg-[#0B1120]">
        <Canvas
          camera={{ position: [1.6, 1.05, 1.9], fov: 42, near: 0.05, far: 100 }}
          style={{ width: '100%', height: '100%' }}
          gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        >
          <color attach="background" args={['#0B1120']} />
          <ambientLight intensity={0.55} />
          <directionalLight position={[4, 6, 4]} intensity={0.85} color="#f8fafc" />
          <directionalLight position={[-4, -2, -3]} intensity={0.55} color="#93c5fd" />
          <gridHelper args={[3.2, 16, '#334155', '#1e293b']} position={[0, -0.85, 0]} />
          
          <MeshRenderer
            mesh={parsedMesh!}
            activeField={activeField}
            activeBounds={activeBounds}
            colormap={colormap}
            showWireframe={showWireframe}
            showCutPlane={showCutPlane}
            cutPlaneAxis={cutPlaneAxis}
            cutPlanePosition={cutPlanePosition}
            showStreamlines={showStreamlines}
            showIsoSurface={showIsoSurface}
            isoSurfaceType={isoSurfaceType}
            isoValue={isoValue}
            showBoundaryPatches={showBoundaryPatches}
            showWindTunnel={showWindTunnel}
            inletVelocity={inletVelocity}
            onMeshCreated={onMeshLoad || (() => {})}
          />

          <OrbitControls
            enableDamping={true}
            dampingFactor={0.05}
            autoRotate={false}
            minDistance={0.4}
            maxDistance={12}
            enablePan={true}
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
              <div className="bg-[#0F172A] border border-[#334155] rounded-lg px-3 py-2 text-[10px] font-mono text-[#F8FAFC] space-y-1 min-w-[210px]">
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span className="font-bold text-[#F8FAFC]">{activeBounds.label}</span>
                  <span>{activeBounds.unit}</span>
                </div>
                <div
                  className="h-2.5 w-full rounded border border-[#475569]"
                  style={{ background: getColormapCssGradient(colormap) }}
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
              top: '12px',
              left: '12px',
              pointerEvents: 'none',
              zIndex: 10,
            }}
          >
            <div className="bg-[#0F172A] border border-[#334155] rounded-lg px-2.5 py-1 text-[10px] font-mono text-[#E2E8F0] flex items-center gap-2">
              <Eye className="w-3 h-3 text-[#38BDF8]" />
              <span>Drag to Orbit • Scroll to Zoom • Right-Drag to Pan</span>
            </div>
          </Html>
        </Canvas>

        {/* Solid high-contrast overlay controls (zero backdrop-blur over WebGL) */}
        <div className="absolute top-3 left-3 bg-[#0F172A] border border-[#334155] rounded-lg px-2.5 py-1 text-[10px] font-mono text-[#E2E8F0] pointer-events-none flex items-center gap-2">
          <Eye className="w-3 h-3 text-[#38BDF8]" />
          <span>Drag to Orbit • Scroll to Zoom • Right-Drag to Pan</span>
        </div>
      </div>
    </div>
  );
});

CFDViewport3D.displayName = 'CFDViewport3D';
export default CFDViewport3D;