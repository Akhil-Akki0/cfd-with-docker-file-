/**
 * Node.js wrapper for Python geometryProcessor.py
 * Called by backend on file upload to process geometry
 */

import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export async function processGeometry(inputPath, outputPath, options = {}) {
  const {
    units = null,
    yPlus = 1.0,
    velocity = 25.0,
    density = 1.225,
    viscosity = 1.5e-5
  } = options;

  const pythonScript = path.join(process.cwd(), 'geometryProcessor.py');
  
  if (!fs.existsSync(pythonScript)) {
    throw new Error('geometryProcessor.py not found');
  }

  const args = [
    pythonScript,
    inputPath,
    outputPath,
    '--y-plus', String(yPlus),
    '--velocity', String(velocity),
    '--density', String(density),
    '--viscosity', String(viscosity)
  ];

  if (units) {
    args.push('--units', units);
  }

  return new Promise((resolve, reject) => {
    const proc = spawn('python3', args, {
      cwd: process.cwd(),
      env: { ...process.env, PYTHONPATH: process.cwd() }
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.on('close', (code) => {
      if (code === 0) {
        try {
          const result = JSON.parse(stdout.trim().split('\n').pop());
          
          const maxDim = Math.max(
            result.bounding_box?.dimensions?.Lx || 0,
            result.bounding_box?.dimensions?.Ly || 0,
            result.bounding_box?.dimensions?.Lz || 0
          );
          
          let unitWarning = null;
          if (maxDim > 20) {
            unitWarning = {
              type: 'oversized',
              message: `Detected model length: ${maxDim.toFixed(1)}m. Did you export in millimeters?`,
              suggestedScale: 0.001,
              suggestedLength: (maxDim * 0.001).toFixed(3),
              originalLength: maxDim.toFixed(1)
            };
          } else if (maxDim < 0.005) {
            unitWarning = {
              type: 'undersized',
              message: `Detected model length: ${(maxDim * 1000).toFixed(1)}mm. Did you export in kilometers?`,
              suggestedScale: 1000,
              suggestedLength: (maxDim * 1000).toFixed(3),
              originalLength: (maxDim * 1000).toFixed(1)
            };
          }
          
          result.unitWarning = unitWarning;
          result.maxDimension = maxDim;
          
          resolve(result);
        } catch (e) {
          reject(new Error(`Failed to parse geometry processor output: ${stdout}`));
        }
      } else {
        reject(new Error(`Geometry processing failed (code ${code}): ${stderr}`));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to spawn geometry processor: ${err.message}`));
    });
  });
}

export function calculateYPlus(velocity, charLength, density, viscosity, targetYPlus = 1.0) {
  const Re = density * velocity * charLength / viscosity;
  const Cf = Re > 0 ? 0.0592 / Math.pow(Re, 0.2) : 0.003;
  const uTau = velocity * Math.sqrt(Cf / 2);
  const deltaY = targetYPlus * viscosity / (density * uTau);
  return Math.max(deltaY, 1e-6);
}

export function calculateMach(velocity, temperature = 293.15) {
  const gamma = 1.4;
  const R = 287;
  const speedOfSound = Math.sqrt(gamma * R * temperature);
  return velocity / speedOfSound;
}

export function calculateWindTunnelDimensions(bbox, flowDirection = [1, 0, 0]) {
  const Lx = bbox.dimensions?.Lx || 1.0;
  const Ly = bbox.dimensions?.Ly || 1.0;
  const Lz = bbox.dimensions?.Lz || 1.0;
  const minX = bbox.min?.[0] || -0.5;
  const minY = bbox.min?.[1] || -0.2;
  const minZ = bbox.min?.[2] || -0.1;
  const maxX = bbox.max?.[0] || 0.5;
  const maxY = bbox.max?.[1] || 0.2;
  const maxZ = bbox.max?.[2] || 0.1;

  let frontalArea;
  if (Math.abs(flowDirection[0]) > 0.9) {
    frontalArea = Ly * Lz;
  } else if (Math.abs(flowDirection[1]) > 0.9) {
    frontalArea = Lx * Lz;
  } else {
    frontalArea = Lx * Ly;
  }

  const targetBlockage = 0.015;
  const tunnelArea = frontalArea / targetBlockage;
  const tunnelWidth = Math.sqrt(tunnelArea) * 1.2;
  const tunnelHeight = tunnelWidth;

  const upstream = 3 * Lx;
  const downstream = 8 * Lx;
  const halfWidth = tunnelWidth / 2;
  const halfHeight = tunnelHeight / 2;

  const centerY = (minY + maxY) / 2;
  const centerZ = (minZ + maxZ) / 2;

  const inletX = minX - upstream;
  const outletX = maxX + downstream;

  return {
    inletX,
    outletX,
    minY: centerY - halfWidth,
    maxY: centerY + halfWidth,
    minZ: centerZ - halfHeight,
    maxZ: centerZ + halfHeight,
    blockageRatio: (frontalArea / (tunnelWidth * tunnelHeight)).toFixed(4),
    tunnelWidth,
    tunnelHeight,
    upstream,
    downstream
  };
}

export default {
  processGeometry,
  calculateYPlus,
  calculateMach,
  calculateWindTunnelDimensions
};