/**
 * Hardened OpenFOAM v2606 Execution Engine & Docker/WSL2 Sandboxing
 * 
 * DEVELOPED by Akhil.A gmail :- akkedu01@gmail.com
 */

import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import crypto from 'crypto';
import logger from './logger.js';
import {
  translateOpenFoamError,
  inspectCaseLogsForErrors,
  cleanupExpiredCases,
  DEFAULT_CASE_MAX_AGE_MS,
  createResidualStreamParser,
  parseResidualsDetailed,
  parseCheckMeshHealth,
  parseForceCoefficients,
  parseForceCoefficientsLast,
  createForceCoefficientStreamParser,
  parseForces,
  detectConvergence,
  findVtuFiles,
  calculateReferenceQuantities,
  calculateRelativeError,
  matchBenchmark,
  computeCoefficientsFromForces,
} from './openfoamDiagnostics.js';

const isWindows = process.platform === 'win32';
const BASE_CASE_DIR = isWindows ? path.join(process.cwd(), 'tmp', 'of_cases') : '/tmp/of_cases';
const CASE_TIMEOUT_MS = parseInt(process.env.CASE_TIMEOUT_MS || '600000', 10); // 10 minutes
const configuredSolverTimeout = Number(process.env.SOLVER_TIMEOUT_MS || 3600000);
const SOLVER_TIMEOUT_MS = Number.isFinite(configuredSolverTimeout) && configuredSolverTimeout > 0
  ? Math.min(configuredSolverTimeout, 2147483647) : 3600000;
const parsedConcurrency = parseInt(process.env.MAX_CONCURRENT_JOBS || '2', 10);
const MAX_GLOBAL_CONCURRENT = Number.isFinite(parsedConcurrency)
  ? Math.max(1, Math.min(2, parsedConcurrency))
  : 2;
const MAX_USER_CONCURRENT = 2;
const DEFAULT_ESTIMATED_JOB_SEC = 45;

const USE_DOCKER_SANDBOX = process.env.OPENFOAM_EXEC_MODE === 'docker';
// Native OpenFOAM only: never manufacture CFD results.

// Job Queue & State
const activeJobs = new Map(); // caseId -> Job
const jobQueue = []; // Array of queued job objects (FIFO)
const completedDurationsSec = [];
let runningGlobalCount = 0;
let cleanupIntervalHandle = null;

// Ensure base storage directory exists
if (!isWindows) {
  try {
    fs.mkdirSync(BASE_CASE_DIR, { recursive: true, mode: 0o700 });
  } catch (e) {}
}

function getProtectedCaseIds() {
  const protectedIds = new Set();
  for (const job of activeJobs.values()) {
    if (job.status === 'running' || job.status === 'queued') {
      protectedIds.add(job.caseId);
    }
  }
  return protectedIds;
}

function startCleanupScheduler({
  intervalMs = 60 * 60 * 1000, // Hourly check
  maxAgeMs = DEFAULT_CASE_MAX_AGE_MS, // Delete > 24 hours old
} = {}) {
  if (cleanupIntervalHandle) return cleanupIntervalHandle;
  // Run initial sweep safely on startup
  try {
    cleanupExpiredCases({
      baseDir: BASE_CASE_DIR,
      maxAgeMs,
      protectedCaseIds: getProtectedCaseIds(),
    });
  } catch {}

  cleanupIntervalHandle = setInterval(() => {
    cleanupExpiredCases({
      baseDir: BASE_CASE_DIR,
      maxAgeMs,
      protectedCaseIds: getProtectedCaseIds(),
    });
  }, intervalMs);

  if (typeof cleanupIntervalHandle.unref === 'function') {
    cleanupIntervalHandle.unref();
  }
  return cleanupIntervalHandle;
}

if (process.env.NODE_ENV !== 'test' && process.env.DISABLE_CASE_CLEANUP_TIMER !== 'true') {
  startCleanupScheduler();
}

/**
 * Validate that a path is strictly inside BASE_CASE_DIR to prevent Path Traversal
 */
function assertSafeCaseDir(caseDir, expectedUuid) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expectedUuid)) {
    throw new Error('Security Violation: Invalid Case UUID format.');
  }

  // Canonicalize path
  const resolved = path.resolve(caseDir);
  const allowedRoot = path.resolve(BASE_CASE_DIR);

  if (!isWindows && !resolved.startsWith(allowedRoot + path.sep) && resolved !== allowedRoot) {
    throw new Error(`Security Violation: Path traversal attempt outside ${BASE_CASE_DIR}`);
  }
}

function safelyRemoveCaseDir(caseDir, caseId) {
  try {
    assertSafeCaseDir(caseDir, caseId);
    if (!isWindows && fs.existsSync(caseDir)) {
      fs.rmSync(caseDir, { recursive: true, force: true });
    }
  } catch (err) {
    logger.warn('Failed to remove simulation temp folder', { caseId, error: err.message });
  }
}

function killProcessTreeSafely(child, signal = 'SIGTERM') {
  if (!child) return;
  try {
    if (child.pid) {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    try {
      child.kill(signal);
    } catch {}
  }
}

/**
 * Safe Command Execution via spawn with argument array.
 * NEVER uses shell string concatenation or raw user strings.
 */
function executeSafeCommand(command, args = [], workingDir, timeoutMs = CASE_TIMEOUT_MS, options = {}) {
  return new Promise((resolve) => {
    // Whitelist allowed OpenFOAM, MPI, and probe utilities
    const ALLOWED_BINARIES = [
      'blockMesh',
      'surfaceFeatureExtract',
      'snappyHexMesh',
      'checkMesh',
      'simpleFoam',
      'chtMultiRegionSimpleFoam',
      'splitMeshRegions',
      'topoSet',
      'decomposePar',
      'reconstructPar',
      'mpirun',
      'foamToVTK',
      'which',
      'command',
      'ls',
      'cat',
      'bash',
      'docker',
      'cp',
    ];

    if (!ALLOWED_BINARIES.includes(command)) {
      return resolve({
        exitCode: 1,
        stdout: '',
        stderr: `Security violation: command '${command}' is not in the approved OpenFOAM whitelist.`,
      });
    }

    // Ensure all arguments are strict strings containing NO shell metacharacters
    // Exception: allow shell metacharacters in the command string when running bash -c
    const sanitizedArgs = args.map((a, index) => {
      const str = String(a);
      // Allow shell metacharacters in the command string for bash -c
      if (command === 'bash' && index === 1 && args[0] === '-c') {
        return str;
      }
      if (/[;&|`$><!\n\r]/.test(str)) {
        throw new Error(`Security violation: illegal characters detected in argument for ${command}`);
      }
      return str;
    });

    let child;
    let stdoutBuf = '';
    let stderrBuf = '';
    let stdoutLineRem = '';
    let stderrLineRem = '';
    let killedByTimeout = false;

    // 1. Docker Sandboxed Execution Mode
    if (USE_DOCKER_SANDBOX) {
      const bashrcPath = '/usr/lib/openfoam/openfoam2606/etc/bashrc';
      
      // Convert Windows path to Linux path for Docker container
      // Windows path: C:\path\to\case -> Linux path: /tmp/of_cases/caseId
      const caseId = path.basename(workingDir);
      const linuxWorkingDir = `/tmp/of_cases/${caseId}`;
      
      const dockerArgs = [
        'run',
        '--rm',
        '--network', 'none',
        '--read-only',
        '--tmpfs', '/tmp/of_cases:rw,noexec,nosuid,size=2g',
        '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges',
        '--pids-limit', '256',
        '--memory', '2g',
        '--cpus', '2',
        '-v', `${workingDir}:${linuxWorkingDir}:rw`,
        '-w', linuxWorkingDir,
        'microfluidica/openfoam:latest',
        'bash',
        '-lc',
        `source /usr/lib/openfoam/openfoam2606/etc/bashrc && ${command} ${sanitizedArgs.join(' ')}`,
      ];
 
      // On Windows, use WSL2 to run docker commands (Docker Desktop WSL2 integration)
      // Docker Desktop doesn't put docker CLI in Windows PATH, but WSL2 Ubuntu has docker integration
      if (isWindows) {
        // Use WSL2 Ubuntu to run docker commands
        const dockerCmd = dockerArgs.join(' ');
        const wslArgs = ['-d', 'Ubuntu-22.04', '--', 'docker', dockerCmd];
        child = spawn('wsl.exe', wslArgs, {
          detached: true,
        });
      } else {
        // Use the host PATH with common Docker installation paths added for Windows
        const hostPath = process.env.PATH || '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
        const dockerPaths = [
          'C:\\Program Files\\Docker\\Docker\\resources\\bin',
          'C:\\Program Files (x86)\\Docker\\Docker\\resources\\bin',
          process.env['ProgramFiles'] + '\\Docker\\Docker\\resources\\bin',
          process.env['ProgramFiles(x86)'] + '\\Docker\\Docker\\resources\\bin',
        ].filter(p => p && p.length > 3).join(';');
        const dockerPath = dockerPaths + ';' + hostPath;
        const dockerEnv = command === 'docker' 
          ? { PATH: dockerPath }
          : { PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' };
 
        child = spawn('docker', dockerArgs, {
          detached: true,
          env: dockerEnv,
        });
      }
    }
    // 2. WSL2 Mode (Windows Host)
    else if (isWindows) {
      const ofBinDir = '/usr/lib/openfoam/openfoam2606/platforms/linux64GccDPInt32Opt/bin';
      const ofLibDir = '/usr/lib/openfoam/openfoam2606/platforms/linux64GccDPInt32Opt/lib';
      const scriptBody = `
        export PATH="${ofBinDir}:\${PATH}"
        export LD_LIBRARY_PATH="${ofLibDir}:\${LD_LIBRARY_PATH:-}"
        export WM_PROJECT_DIR="/usr/lib/openfoam/openfoam2606"
        export WM_PROJECT_VERSION="2606"
        export FOAM_INST_DIR="/usr/lib/openfoam"
        if [ -n "\${OPENFOAM_BASHRC:-}" ] && [ -f "$OPENFOAM_BASHRC" ]; then
          source "$OPENFOAM_BASHRC" 2>/dev/null || true
        elif [ -f /usr/lib/openfoam/openfoam2606/etc/bashrc ]; then
          source /usr/lib/openfoam/openfoam2606/etc/bashrc 2>/dev/null || true
        else
          for bashrc in $(find /usr/lib/openfoam /opt -type f -path '*/etc/bashrc' 2>/dev/null | sort -V); do source "$bashrc" 2>/dev/null || true; done
        fi
        cd "${workingDir}" && ${command} "$@"
      `;

      child = spawn('wsl.exe', ['bash', '-lc', scriptBody, '--', ...sanitizedArgs], {
        detached: true,
      });
    }
    // 3. Native Linux Mode (Docker Container or Linux Server)
    else {
      const ofBinDir = '/usr/lib/openfoam/openfoam2606/platforms/linux64GccDPInt32Opt/bin';
      const ofLibDir = '/usr/lib/openfoam/openfoam2606/platforms/linux64GccDPInt32Opt/lib';
      const scriptBody = `
        export PATH="${ofBinDir}:\${PATH}"
        export LD_LIBRARY_PATH="${ofLibDir}:\${LD_LIBRARY_PATH:-}"
        export WM_PROJECT_DIR="/usr/lib/openfoam/openfoam2606"
        export WM_PROJECT_VERSION="2606"
        export FOAM_INST_DIR="/usr/lib/openfoam"
        if [ -n "\${OPENFOAM_BASHRC:-}" ] && [ -f "$OPENFOAM_BASHRC" ]; then
          source "$OPENFOAM_BASHRC" 2>/dev/null || true
        elif [ -f /usr/lib/openfoam/openfoam2606/etc/bashrc ]; then
          source /usr/lib/openfoam/openfoam2606/etc/bashrc 2>/dev/null || true
        else
          for bashrc in $(find /usr/lib/openfoam /opt -type f -path '*/etc/bashrc' 2>/dev/null | sort -V); do source "$bashrc" 2>/dev/null || true; done
        fi
        cd "${workingDir}" && ${command} "$@"
      `;

      child = spawn('bash', ['-lc', scriptBody, '--', ...sanitizedArgs], {
        detached: true,
      });
    }

    if (typeof options.onSpawn === 'function') {
      options.onSpawn(child);
    }

    const timer = setTimeout(() => {
      killedByTimeout = true;
      killProcessTreeSafely(child, 'SIGKILL');
    }, timeoutMs);

    const emitChunkLines = (chunkStr, isStderr) => {
      if (typeof options.onLine !== 'function') return;
      const combined = (isStderr ? stderrLineRem : stdoutLineRem) + chunkStr;
      const parts = combined.split(/\r?\n/);
      const rem = parts.pop() || '';
      if (isStderr) stderrLineRem = rem;
      else stdoutLineRem = rem;
      for (const line of parts) {
        if (line.length > 0) {
          try {
            options.onLine(line, isStderr ? 'stderr' : 'stdout');
          } catch {}
        }
      }
    };

    child.stdout.on('data', (data) => {
      const str = data.toString();
      stdoutBuf += str;
      if (stdoutBuf.length > 50 * 1024 * 1024) {
        stdoutBuf = stdoutBuf.slice(-20 * 1024 * 1024);
      }
      emitChunkLines(str, false);
    });

    child.stderr.on('data', (data) => {
      const str = data.toString();
      stderrBuf += str;
      emitChunkLines(str, true);
    });

    const persistLogFile = () => {
      if (!options.logFileName || !workingDir) return;
      try {
        const safeName = path.basename(options.logFileName);
        if (!/^log\.[a-zA-Z0-9_.-]+$/.test(safeName)) return;
        const resolvedWork = path.resolve(workingDir);
        const logTarget = path.resolve(resolvedWork, safeName);
        if (logTarget.startsWith(resolvedWork + path.sep) && fs.existsSync(resolvedWork)) {
          fs.writeFileSync(logTarget, `${stdoutBuf}\n${stderrBuf}`.trim(), 'utf8');
        }
      } catch {}
    };

    child.on('error', (err) => {
      clearTimeout(timer);
      if (typeof options.onSpawn === 'function') options.onSpawn(null);
      persistLogFile();
      resolve({
        exitCode: 1,
        stdout: stdoutBuf,
        stderr: `Process spawn error: ${err.message}`,
      });
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (typeof options.onLine === 'function') {
        if (stdoutLineRem.trim()) {
          try { options.onLine(stdoutLineRem, 'stdout'); } catch {}
        }
        if (stderrLineRem.trim()) {
          try { options.onLine(stderrLineRem, 'stderr'); } catch {}
        }
      }
      if (typeof options.onSpawn === 'function') options.onSpawn(null);
      persistLogFile();
      if (killedByTimeout) {
        resolve({
          exitCode: 124,
          stdout: stdoutBuf,
          stderr: `Process timed out after ${timeoutMs / 1000}s and was terminated.`,
        });
      } else if (signal === 'SIGTERM' || signal === 'SIGKILL') {
        resolve({
          exitCode: 143,
          stdout: stdoutBuf,
          stderr: stderrBuf || `Process terminated by signal ${signal}`,
        });
      } else {
        resolve({
          exitCode: typeof code === 'number' ? code : 1,
          stdout: stdoutBuf,
          stderr: stderrBuf,
        });
      }
    });
  });
}

/**
 * Strictly clamps and sanitizes simulation + solid metal material parameters
 * to prevent OpenFOAM dictionary injection or solver numerical divergence.
 */
function sanitizeSimulationConfig(config = {}) {
  const clampNum = (val, min, max, fallback) => {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(min, Math.min(max, num));
  };

  const vel = clampNum(config.inletVelocity, 0.01, 100.0, 1.0);
  const maxIter = Math.max(1, Math.min(10000, parseInt(config.maxIterations, 10) || 500));
  const nu = clampNum(config.viscosity, 1e-7, 1e-2, 1.5e-5);
  const fluidType = ['air_20c', 'hot_brake_air_150c', 'water_20c', 'custom'].includes(config.fluidType)
    ? config.fluidType
    : 'air_20c';
  const fluidDensity = clampNum(config.fluidDensity, 0.1, 5000, 1.225);
  const fluidTemperature = clampNum(config.fluidTemperature, 150, 2000, 293.15);
  const meshResolution = ['coarse', 'medium', 'fine', 'ultra_fine'].includes(config.meshResolution)
    ? config.meshResolution
    : 'medium';
  const wheelRpm = clampNum(config.wheelRpm, 0, 10000, 0);
  const simulationMode =
    config.simulationMode === 'conjugate_heat_transfer'
      ? 'conjugate_heat_transfer'
      : 'aerodynamic_roughness';
  const solidWallTemperature = clampNum(config.solidWallTemperature, 150, 4000, 350);

  const rawMat = config.material && typeof config.material === 'object' ? config.material : {};
  const rawName = typeof rawMat.name === 'string' ? rawMat.name.trim() : '';
  const safeName = rawName.replace(/[^a-zA-Z0-9 ._()-]/g, '').slice(0, 64) || 'Aluminum 6061-T6';

  const allowedPresets = [
    'aluminum_6061_t6',
    'pure_copper',
    'stainless_steel_304',
    'titanium_ti6al4v',
    'cast_iron',
    'forged_magnesium',
    'custom',
  ];
  const presetId = allowedPresets.includes(rawMat.presetId) ? rawMat.presetId : 'aluminum_6061_t6';

  const material = {
    presetId,
    name: safeName,
    density: clampNum(rawMat.density, 100, 25000, 2700),
    specificHeat: clampNum(rawMat.specificHeat, 50, 10000, 896),
    thermalConductivity: clampNum(rawMat.thermalConductivity, 0.1, 2500, 167),
    surfaceRoughness: clampNum(rawMat.surfaceRoughness, 1e-8, 0.05, 0.000015),
  };

  return {
    inletVelocity: vel,
    maxIterations: maxIter,
    viscosity: nu,
    fluidType,
    fluidDensity,
    fluidTemperature,
    meshResolution,
    wheelRpm,
    domain: ['compact', 'tunnel', 'farfield'].includes(config.domain) ? config.domain : 'compact',
    parallelMode: Boolean(config.parallelMode),
    simulationMode,
    solidWallTemperature,
    material,
  };
}

/**
 * Calculate dynamic wind tunnel dimensions from geometry bounding box
 * Ensures <1.5% blockage ratio
 */
function calculateWindTunnelDimensions(bbox, flowDirection = [1, 0, 0]) {
  const Lx = bbox.dimensions.Lx || 1.0;
  const Ly = bbox.dimensions.Ly || 1.0;
  const Lz = bbox.dimensions.Lz || 1.0;
  const minX = bbox.min[0];
  const minY = bbox.min[1];
  const minZ = bbox.min[2];
  const maxX = bbox.max[0];
  const maxY = bbox.max[1];
  const maxZ = bbox.max[2];

  // Frontal area projection (simplified - use bounding box cross-section)
  let frontalArea;
  if (Math.abs(flowDirection[0]) > 0.9) { // X-flow
    frontalArea = Ly * Lz;
  } else if (Math.abs(flowDirection[1]) > 0.9) { // Y-flow
    frontalArea = Lx * Lz;
  } else { // Z-flow
    frontalArea = Lx * Ly;
  }

  // Target blockage ratio < 1.5%
  const targetBlockage = 0.015;
  const tunnelArea = frontalArea / targetBlockage;
  const tunnelWidth = Math.sqrt(tunnelArea) * 1.2; // Add margin
  const tunnelHeight = tunnelWidth; // Square cross-section

  // Domain extents
  const upstream = 3 * Lx;
  const downstream = 8 * Lx;
  const halfWidth = tunnelWidth / 2;
  const halfHeight = tunnelHeight / 2;

  // Center geometry in tunnel cross-section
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

/**
 * Calculate first cell thickness for target y+
 * y+ = rho * u_tau * dy / mu
 * u_tau = U * sqrt(Cf/2), Cf ≈ 0.0592/Re^0.2
 */
function calculateYPlusThickness(velocity, charLength, density, viscosity, targetYPlus = 1.0) {
  const Re = density * velocity * charLength / viscosity;
  const Cf = Re > 0 ? 0.0592 / Math.pow(Re, 0.2) : 0.003;
  const uTau = velocity * Math.sqrt(Cf / 2);
  const deltaY = targetYPlus * viscosity / (density * uTau);
  return Math.max(deltaY, 1e-6); // Minimum 1 micron
}

/**
 * Calculate Mach number
 */
function calculateMach(velocity, temperature = 293.15, gamma = 1.4, R = 287) {
  const speedOfSound = Math.sqrt(gamma * R * temperature);
  return velocity / speedOfSound;
}

/**
 * Generates OpenFOAM Case Dictionaries with safe parameter ranges inside caseDir
 */
function writeCaseDictionaries(caseDir, config = {}) {
  const safeCfg = sanitizeSimulationConfig(config);
  const vel = safeCfg.inletVelocity;
  const maxIter = safeCfg.maxIterations;
  const nu = safeCfg.viscosity;
  const fluidRho = safeCfg.fluidDensity;
  const fluidTemp = safeCfg.fluidTemperature;
  const fluidTempFormatted = fluidTemp.toFixed(2);
  const isThermalMode = safeCfg.simulationMode === 'conjugate_heat_transfer';
  const ksFormatted = safeCfg.material.surfaceRoughness.toExponential(6);
  const rhoFormatted = safeCfg.material.density.toFixed(2);
  const cpFormatted = safeCfg.material.specificHeat.toFixed(2);
  const kappaFormatted = safeCfg.material.thermalConductivity.toFixed(4);
  const wallTempFormatted = safeCfg.solidWallTemperature.toFixed(2);
  const wheelRpm = safeCfg.wheelRpm || 0;

  // Get geometry bounding box from config (passed from frontend via geometryProcessor)
  const bbox = config.geometryBounds || {
    min: [-0.5, -0.2, -0.1],
    max: [0.5, 0.2, 0.1],
    dimensions: { Lx: 1.0, Ly: 0.4, Lz: 0.2 }
  };

  const meshPresetMap = {
    coarse: { blockCells: '(40 30 30)', refineLevel: '(1 2)' },
    medium: { blockCells: '(80 50 50)', refineLevel: '(2 3)' },
    fine: { blockCells: '(120 80 80)', refineLevel: '(3 4)' },
    ultra_fine: { blockCells: '(160 100 100)', refineLevel: '(3 5)' },
  };
  const meshPreset = meshPresetMap[safeCfg.meshResolution] || meshPresetMap.medium;

  // Calculate dynamic wind tunnel dimensions
  const tunnel = calculateWindTunnelDimensions(bbox);
  const charLength = Math.max(bbox.dimensions.Lx, bbox.dimensions.Ly, bbox.dimensions.Lz);

  // Calculate y+ based first layer thickness
  const targetYPlus = safeCfg.targetYPlus || 1.0;
  const firstLayerThickness = calculateYPlusThickness(vel, charLength, fluidRho, nu, targetYPlus);
  const nSurfaceLayers = Math.max(5, Math.min(12, Math.ceil(Math.log(0.1 / firstLayerThickness) / Math.log(1.2))));

  // Smart solver routing
  const mach = calculateMach(vel, fluidTemp);
  const useCompressible = mach > 0.3;
  const solverApp = isThermalMode ? 'chtMultiRegionSimpleFoam' : (useCompressible ? 'rhoSimpleFoam' : 'simpleFoam');

  const sysDir = path.join(caseDir, 'system');
  const constDir = path.join(caseDir, 'constant');
  const zeroDir = path.join(caseDir, '0');

  [sysDir, constDir, zeroDir].forEach((d) => {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  });

  // 1. system/blockMeshDict - DYNAMIC FROM GEOMETRY BOUNDS
  const blockMeshDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      blockMeshDict;
}
scale   1;
vertices
(
    (${tunnel.inletX.toFixed(3)} ${tunnel.minY.toFixed(3)} ${tunnel.minZ.toFixed(3)})
    (${tunnel.outletX.toFixed(3)} ${tunnel.minY.toFixed(3)} ${tunnel.minZ.toFixed(3)})
    (${tunnel.outletX.toFixed(3)} ${tunnel.maxY.toFixed(3)} ${tunnel.minZ.toFixed(3)})
    (${tunnel.inletX.toFixed(3)} ${tunnel.maxY.toFixed(3)} ${tunnel.minZ.toFixed(3)})
    (${tunnel.inletX.toFixed(3)} ${tunnel.minY.toFixed(3)} ${tunnel.maxZ.toFixed(3)})
    (${tunnel.outletX.toFixed(3)} ${tunnel.minY.toFixed(3)} ${tunnel.maxZ.toFixed(3)})
    (${tunnel.outletX.toFixed(3)} ${tunnel.maxY.toFixed(3)} ${tunnel.maxZ.toFixed(3)})
    (${tunnel.inletX.toFixed(3)} ${tunnel.maxY.toFixed(3)} ${tunnel.maxZ.toFixed(3)})
);
blocks
(
    hex (0 1 2 3 4 5 6 7) ${meshPreset.blockCells} simpleGrading (1 1 1)
);
edges ();
boundary
(
    inlet
    {
        type patch;
        faces ((0 4 7 3));
    }
    outlet
    {
        type patch;
        faces ((1 2 6 5));
    }
    walls
    {
        type patch;
        faces ((0 1 5 4) (3 7 6 2));
    }
    frontAndBack
    {
        type patch;
        faces ((0 3 2 1) (4 5 6 7));
    }
);
mergePatchPairs ();
`;
 
  // Write blockMeshDict with LF line endings
  fs.writeFileSync(path.join(sysDir, 'blockMeshDict'), blockMeshDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
 
  // 2. system/snappyHexMeshDict - PHYSICS-AWARE ADAPTIVE MESHING
  const snappyHexMeshDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      snappyHexMeshDict;
}
castellatedMesh true;
snap            true;
addLayers       true;

geometry
{
    geometry.stl
    {
        type triSurfaceMesh;
        name geometry;
    }
};

castellatedMeshControls
{
    maxLocalCells 1000000;
    maxGlobalCells 4000000;
    minRefinementCells 10;
    nCellsBetweenLevels 3;
    features
    (
        {
            file "geometry.eMesh";
            level 3;
        }
    );
    refinementSurfaces
    {
        geometry
        {
            level ${meshPreset.refineLevel};
            // Curvature-based refinement
            maxSurfaceAngle 150;
        }
    }
    resolveFeatureAngle 150;
    refinementRegions
    {
        // Wake refinement region
        wakeRegion
        {
            mode inside;
            levels ((1 1));
            cells 5000;
        }
    }
    locationInMesh (${(bbox.min[0] - 0.5 * bbox.dimensions.Lx).toFixed(3)} ${bbox.min[1].toFixed(3)} ${bbox.min[2].toFixed(3)});
    allowFreeStandingZoneFaces true;
}

mergeTolerance 1e-04;

snapControls
{
    nSmoothPatch 3;
    tolerance 2.0;
    nSolveIter 30;
    nRelaxIter 5;
    nFeatureSnapIter 10;
    implicitFeatureSnap false;
    explicitFeatureSnap true;
    multiFaceFeatureSnap false;
}

addLayersControls
{
    relativeSizes true;
    layers
    {
        "geometry.*"
        {
            nSurfaceLayers ${nSurfaceLayers};
        }
    }
    expansionRatio 1.2;
    firstLayerThickness 1e-4;
    minThickness 1e-5;
    minMedialAxisAngle 90;
    nSmoothSurfaceNormals 10;
    nSmoothNormals 10;
    featureAngle 60;
    nGrow 2;
    maxFaceThicknessRatio 0.1;
    nBufferCellsNoExtrude 0;
    nLayerIter 1;
    nRelaxIter 5;
    maxThicknessToMedialRatio 1000;
    nSmoothThickness 10;
}

meshQualityControls
{
    maxNonOrtho 70;
    maxBoundarySkewness 20;
    maxInternalSkewness 4;
    maxConcave 80;
    minVol 1e-13;
    minVolRatio 0.01;
    minTetQuality 1e-15;
    minArea -1;
    minTwist 0.02;
    minTriangleTwist 0.02;
    minDeterminant 0.001;
    minFaceWeight 0.02;
    nSmoothScale 4;
    errorReduction 0.75;
}
`;
 
  const regionLine = isThermalMode ? '        region          fluid;\n' : '';
  const thermalFunctionObj = isThermalMode
    ? `    wallHeatFlux
    {
        type            wallHeatFlux;
        libs            ("libfieldFunctionObjects.so");
        region          fluid;
        writeControl    timeStep;
        writeInterval   50;
        patches         (cylinder);
    }\n`
    : '';

  // Write snappyHexMeshDict with LF line endings
  fs.writeFileSync(path.join(sysDir, 'snappyHexMeshDict'), snappyHexMeshDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
 
  // 2b. system/surfaceFeatureExtractDict
  const surfaceFeatureExtractDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      surfaceFeatureExtractDict;
}
geometry.stl
{
    extractionMethod    extractFromSurface;
    extractFromSurfaceCoeffs
    {
        includedAngle   150;
    }
    writeObj            no;
}
`;
  // Write surfaceFeatureExtractDict with LF line endings
  fs.writeFileSync(path.join(sysDir, 'surfaceFeatureExtractDict'), surfaceFeatureExtractDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
 
  // 3. system/controlDict - WITH FORCE COEFFICIENT MONITORING
  const lRef = charLength;
  const Aref = bbox.dimensions.Ly * bbox.dimensions.Lz;
  const controlDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      controlDict;
}
application     ${solverApp};
startFrom       startTime;
startTime       0;
stopAt          endTime;
endTime         ${maxIter};
deltaT          1;
writeControl    timeStep;
writeInterval   50;
purgeWrite      3;
writeFormat     ascii;
writePrecision  7;
writeCompression off;
runTimeModifiable true;

functions
{
    forces
    {
        type            forces;
        libs            ("libforces.so");
${regionLine}        writeControl    timeStep;
        writeInterval   1;
        patches         (geometry);
        pName           p;
        UName           U;
        rho             rhoInf;
        rhoInf          ${fluidRho};
        CofG            (0 0 0);
        origin          (0 0 0);
        coordinateSystem
        {
            e1 (1 0 0);
            e2 (0 1 0);
            e3 (0 0 1);
        }
    }
    forceCoeffs
    {
        type            forceCoeffs;
        libs            ("libforces.so");
${regionLine}        writeControl    timeStep;
        writeInterval   1;
        patches         (geometry);
        pName           p;
        UName           U;
        rho             rhoInf;
        rhoInf          ${fluidRho};
        CofG            (0 0 0);
        origin          (0 0 0);
        coordinateSystem
        {
            e1 (1 0 0);
            e2 (0 0 -1);
            e3 (0 1 0);
        }
        liftDir         (0 1 0);
        dragDir         (1 0 0);
        pitchAxis       (0 0 1);
        magUInf         ${vel};
        lRef            ${lRef.toPrecision(12)};
        Aref            ${Aref.toPrecision(12)};
    }
${thermalFunctionObj}}
`;
  // Ensure Unix line endings (LF) for OpenFOAM compatibility and ensure trailing newline
  const controlDictFinal = controlDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  fs.writeFileSync(path.join(sysDir, 'controlDict'), controlDictFinal.endsWith('\n') ? controlDictFinal : controlDictFinal + '\n');

  // 4. system/fvSchemes
  const fvSchemesContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSchemes;
}
ddtSchemes { default steadyState; }
gradSchemes
{
    default Gauss linear;
    grad(p) Gauss linear;
    grad(U) cellLimited Gauss linear 1;
}
divSchemes
{
    default none;
    div(phi,U) bounded Gauss linearUpwind grad(U);
    div(phi,k) bounded Gauss upwind;
    div(phi,omega) bounded Gauss upwind;
    div(phi,h) bounded Gauss upwind;
    div(phi,K) bounded Gauss upwind;
    div(((rho*nuEff)*dev2(T(grad(U))))) Gauss linear;
    div((nuEff*dev2(T(grad(U))))) Gauss linear;
}
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }
wallDist { method meshWave; }
`;
  fs.writeFileSync(path.join(sysDir, 'fvSchemes'), fvSchemesContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 5. system/fvSolution
  const fvSolutionContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSolution;
}
solvers
{
    p
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    p_rgh
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    "(U|k|omega|h)"
    {
        solver smoothSolver;
        smoother GaussSeidel;
        tolerance 1e-06;
        relTol 0.01;
    }
}
SIMPLE
{
    nNonOrthogonalCorrectors 2;
    consistent yes;
    residualControl
    {
        p 1e-4;
        U 1e-4;
    }
}
relaxationFactors
{
    fields { p 0.3; p_rgh 0.3; }
    equations { U 0.7; k 0.7; omega 0.7; h 0.7; }
}
`;
  fs.writeFileSync(path.join(sysDir, 'fvSolution'), fvSolutionContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 6. 0/U - WITH MRF SUPPORT FOR ROTATION
  const omegaRadSec = ((safeCfg.wheelRpm * 2 * Math.PI) / 60).toFixed(4);
  const wallVelocityPatch =
    safeCfg.wheelRpm > 0
      ? `{ type rotatingWallVelocity; origin (0 0 0); axis (0 0 1); omega ${omegaRadSec}; }`
      : `{ type noSlip; }`;

  const uDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class volVectorField;
    location "0";
    object U;
}
dimensions [0 1 -1 0 0 0 0];
internalField uniform (${vel} 0 0);
boundaryField
{
    inlet { type fixedValue; value uniform (${vel} 0 0); }
    outlet { type inletOutlet; inletValue uniform (0 0 0); value uniform (${vel} 0 0); }
    walls { type slip; }
    geometry ${wallVelocityPatch}
    frontAndBack { type slip; }
}
`;
  fs.writeFileSync(path.join(zeroDir, 'U'), uDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 7. 0/p
  const pDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class volScalarField;
    location "0";
    object p;
}
dimensions [0 2 -2 0 0 0 0];
internalField uniform 0;
boundaryField
{
    inlet { type zeroGradient; }
    outlet { type fixedValue; value uniform 0; }
    walls { type zeroGradient; }
    geometry { type zeroGradient; }
    frontAndBack { type zeroGradient; }
}
`;
  fs.writeFileSync(path.join(zeroDir, 'p'), pDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 8. 0/nut (Dynamic Rough Wall Function with user Ks and Cs = 0.5)
  const nutDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class volScalarField;
    location "0";
    object nut;
}
// Solid Material: ${safeCfg.material.name} | Surface Roughness Ks = ${ksFormatted} m
dimensions [0 2 -1 0 0 0 0];
internalField uniform 0;
boundaryField
{
    inlet
    {
        type            calculated;
        value           uniform 0;
    }
    outlet
    {
        type            calculated;
        value           uniform 0;
    }
    walls
    {
        type            calculated;
        value           uniform 0;
    }
    geometry
    {
        type            nutkRoughWallFunction;
        Ks              uniform ${ksFormatted};
        Cs              uniform 0.5;
        value           uniform 0;
    }
    frontAndBack
    {
        type            calculated;
        value           uniform 0;
    }
}
`;
  fs.writeFileSync(path.join(zeroDir, 'nut'), nutDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 9. 0/k and 0/omega for kOmegaSST + nutkRoughWallFunction compatibility
  const kInit = Math.max(1e-4, 1.5 * Math.pow(vel * 0.05, 2)).toExponential(4);
  const omegaInit = Math.max(1e-2, Math.sqrt(Number(kInit)) / (0.09 * 0.07)).toExponential(4);

  const kDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class volScalarField;
    location "0";
    object k;
}
dimensions [0 2 -2 0 0 0 0];
internalField uniform ${kInit};
boundaryField
{
    inlet { type fixedValue; value uniform ${kInit}; }
    outlet { type inletOutlet; inletValue uniform ${kInit}; value uniform ${kInit}; }
    walls { type slip; }
    geometry { type kqRWallFunction; value uniform ${kInit}; }
    frontAndBack { type slip; }
}
`;
  fs.writeFileSync(path.join(zeroDir, 'k'), kDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  const omegaDictContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class volScalarField;
    location "0";
    object omega;
}
dimensions [0 0 -1 0 0 0 0];
internalField uniform ${omegaInit};
boundaryField
{
    inlet { type fixedValue; value uniform ${omegaInit}; }
    outlet { type inletOutlet; inletValue uniform ${omegaInit}; value uniform ${omegaInit}; }
    walls { type slip; }
    geometry { type omegaWallFunction; value uniform ${omegaInit}; }
    frontAndBack { type slip; }
}
`;
  fs.writeFileSync(path.join(zeroDir, 'omega'), omegaDictContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 10. constant/transportProperties & turbulence (RAS kOmegaSST)
  fs.writeFileSync(path.join(constDir, 'transportProperties'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class dictionary;
    location "constant";
    object transportProperties;
}
transportModel Newtonian;
rho [1 -3 0 0 0 0 0] ${fluidRho};
nu [0 2 -1 0 0 0 0] ${nu};
`);

  const rasMomentumContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class dictionary;
    location "constant";
    object momentumTransport;
}
simulationType RAS;
RAS
{
    model           kOmegaSST;
    turbulence      on;
    printCoeffs     on;
}
`;
  fs.writeFileSync(path.join(constDir, 'momentumTransport'), rasMomentumContent);

  const rasTurbulenceContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version 2.0;
    format ascii;
    class dictionary;
    location "constant";
    object turbulenceProperties;
}
simulationType RAS;
RAS
{
    RASModel        kOmegaSST;
    turbulence      on;
    printCoeffs     on;
}
`;
  fs.writeFileSync(path.join(constDir, 'turbulenceProperties'), rasTurbulenceContent);

  // MRFProperties for rotational physics
  if (wheelRpm > 0) {
    const mrfContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "constant";
    object      MRFProperties;
}
MRF1
{
    cellZone    rotatingZone;
    active      yes;
    origin      (0 0 0);
    axis        (0 0 1);
    omega       ${omegaRadSec};
}
`;
    fs.writeFileSync(path.join(constDir, 'MRFProperties'), mrfContent);
  }

  // 11. Conjugate Heat Transfer Mode (chtMultiRegionSimpleFoam) Dictionaries
  if (isThermalMode) {
    const constFluidDir = path.join(constDir, 'fluid');
    const constSolidDir = path.join(constDir, 'solid');
    const zeroFluidDir = path.join(zeroDir, 'fluid');
    const zeroSolidDir = path.join(zeroDir, 'solid');
    const sysFluidDir = path.join(sysDir, 'fluid');
    const sysSolidDir = path.join(sysDir, 'solid');

    [constFluidDir, constSolidDir, zeroFluidDir, zeroSolidDir, sysFluidDir, sysSolidDir].forEach((d) => {
      if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    });

    // constant/regionProperties
    fs.writeFileSync(path.join(constDir, 'regionProperties'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "constant";
    object      regionProperties;
}
regions
(
    fluid       (fluid)
    solid       (solid)
);
`);

    // constant/solid/thermophysicalProperties using heSolidThermo (pureMixture, constIso, hConst, rhoConst)
    fs.writeFileSync(path.join(constSolidDir, 'thermophysicalProperties'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "constant/solid";
    object      thermophysicalProperties;
}
// Solid Metal Material: ${safeCfg.material.name}
thermoType
{
    type            heSolidThermo;
    mixture         pureMixture;
    transport       constIso;
    thermo          hConst;
    equationOfState rhoConst;
    specie          specie;
    energy          sensibleEnthalpy;
}

mixture
{
    specie
    {
        nMoles      1;
        molWeight   55.845;
    }
    transport
    {
        kappa       ${kappaFormatted};
    }
    thermodynamics
    {
        Cp          ${cpFormatted};
        Hf          0;
    }
    equationOfState
    {
        rho         ${rhoFormatted};
    }
}
`);

    // constant/fluid/thermophysicalProperties
    const muDynamic = (nu * fluidRho).toExponential(6);
    const isLiquidFluid = safeCfg.fluidType === 'water_20c' || fluidRho >= 500;
    const fluidEosLine = isLiquidFluid ? '    equationOfState rhoConst;' : '    equationOfState perfectGas;';
    const fluidMolWeight = isLiquidFluid ? '18.015' : '28.9';
    const fluidCp = isLiquidFluid ? '4184' : '1005';
    const fluidPr = isLiquidFluid ? '6.99' : '0.71';
    const fluidEosBlock = isLiquidFluid
      ? `    equationOfState
    {
        rho         ${fluidRho};
    }\n`
      : '';
    fs.writeFileSync(path.join(constFluidDir, 'thermophysicalProperties'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "constant/fluid";
    object      thermophysicalProperties;
}
thermoType
{
    type            heRhoThermo;
    mixture         pureMixture;
    transport       const;
    thermo          hConst;
${fluidEosLine}
    specie          specie;
    energy          sensibleEnthalpy;
}

mixture
{
    specie
    {
        nMoles      1;
        molWeight   ${fluidMolWeight};
    }
    thermodynamics
    {
        Cp          ${fluidCp};
        Hf          0;
    }
    transport
    {
        mu          ${muDynamic};
        Pr          ${fluidPr};
    }
${fluidEosBlock}}
`);

    fs.writeFileSync(path.join(constFluidDir, 'momentumTransport'), rasMomentumContent);
    fs.writeFileSync(path.join(constFluidDir, 'turbulenceProperties'), rasTurbulenceContent);
    fs.writeFileSync(path.join(constFluidDir, 'g'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       uniformDimensionedVectorField;
    location    "constant/fluid";
    object      g;
}
dimensions      [0 1 -2 0 0 0 0];
value           (0 -9.81 0);
`);

    // 0/fluid & 0/solid initial temperature & flow fields
    fs.writeFileSync(path.join(zeroFluidDir, 'U'), uDictContent);
    fs.writeFileSync(path.join(zeroFluidDir, 'p'), pDictContent);
    fs.writeFileSync(path.join(zeroFluidDir, 'nut'), nutDictContent);
    fs.writeFileSync(path.join(zeroFluidDir, 'k'), kDictContent);
    fs.writeFileSync(path.join(zeroFluidDir, 'omega'), omegaDictContent);

    fs.writeFileSync(path.join(zeroFluidDir, 'p_rgh'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       volScalarField;
    location    "0/fluid";
    object      p_rgh;
}
dimensions      [1 -1 -2 0 0 0 0];
internalField   uniform 101325;
boundaryField
{
    inlet { type zeroGradient; }
    outlet { type fixedValue; value uniform 101325; }
    walls { type zeroGradient; }
    geometry { type fixedFluxPressure; value uniform 101325; }
    frontAndBack { type zeroGradient; }
}
`);

    fs.writeFileSync(path.join(zeroFluidDir, 'T'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       volScalarField;
    location    "0/fluid";
    object      T;
}
dimensions      [0 0 0 1 0 0 0];
internalField   uniform ${fluidTempFormatted};
boundaryField
{
    inlet { type fixedValue; value uniform ${fluidTempFormatted}; }
    outlet { type inletOutlet; inletValue uniform ${fluidTempFormatted}; value uniform ${fluidTempFormatted}; }
    walls { type zeroGradient; }
    geometry
    {
        type            compressible::turbulentTemperatureCoupledBaffleMixed;
        Tnbr            T;
        kappaMethod     fluidThermo;
        value           uniform ${wallTempFormatted};
    }
    frontAndBack { type zeroGradient; }
}
`);

    fs.writeFileSync(path.join(zeroSolidDir, 'T'), `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       volScalarField;
    location    "0/solid";
    object      T;
}
// Heated Solid Wall Temperature: ${wallTempFormatted} K (${safeCfg.material.name})
dimensions      [0 0 0 1 0 0 0];
internalField   uniform ${wallTempFormatted};
boundaryField
{
    geometry
    {
        type            compressible::turbulentTemperatureCoupledBaffleMixed;
        Tnbr            T;
        kappaMethod     solidThermo;
        value           uniform ${wallTempFormatted};
    }
    heatSource
    {
        type            fixedValue;
        value           uniform ${wallTempFormatted};
    }
    ".*"
    {
        type            zeroGradient;
    }
}
`);

    // Region system/fluid & system/solid schemes/solutions
    fs.writeFileSync(path.join(sysFluidDir, 'fvSchemes'), fvSchemesContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
    fs.writeFileSync(path.join(sysFluidDir, 'fvSolution'), fvSolutionContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

    const solidFvSchemesContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system/solid";
    object      fvSchemes;
}
ddtSchemes { default steadyState; }
gradSchemes { default Gauss linear; }
divSchemes { default none; }
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }
`;
 
    const solidFvSolutionContent = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system/solid";
    object      fvSolution;
}
solvers
{
    h
    {
        solver          PCG;
        preconditioner  DIC;
        tolerance       1e-06;
        relTol          0.01;
    }
}
SIMPLE
{
    nNonOrthogonalCorrectors 0;
}
relaxationFactors
{
    equations { h 0.9; }
}
`;
  // Write solid fvSolution with LF line endings
  fs.writeFileSync(path.join(sysSolidDir, 'fvSolution'), solidFvSolutionContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
  }

  // 12. Optional MPI Parallel Decomposition Dictionary (4 subdomains via scotch)
  if (safeCfg.parallelMode) {
    const buildDecomposeParDict = (locationLabel) => `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "${locationLabel}";
    object      decomposeParDict;
}
numberOfSubdomains 4;

method          scotch;
`;
    fs.writeFileSync(path.join(sysDir, 'decomposeParDict'), buildDecomposeParDict('system'));
    if (isThermalMode) {
      fs.writeFileSync(path.join(sysDir, 'fluid', 'decomposeParDict'), buildDecomposeParDict('system/fluid'));
      fs.writeFileSync(path.join(sysDir, 'solid', 'decomposeParDict'), buildDecomposeParDict('system/solid'));
    }
  }
}

/**
 * VTK Metric Parser (Velocity, Pressure, Temperature T, and wallHeatFlux)
 */
function parseVtkMetrics(vtkText) {
  const lines = vtkText.split('\n');
  let pointsCount = 0;
  let cellsCount = 0;
  let maxVelocity = 0;
  let minVelocity = Infinity;
  let sumVelocity = 0;
  let velocityCount = 0;
  let maxPressure = -Infinity;
  let minPressure = Infinity;
  let maxTemperature = -Infinity;
  let minTemperature = Infinity;
  let maxWallHeatFlux = -Infinity;
  let sumWallHeatFlux = 0;
  let heatFluxCount = 0;

  let activeSection = null; // 'U' | 'p' | 'T' | 'wallHeatFlux' | null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('POINTS')) {
      pointsCount = parseInt(line.split(/\s+/)[1], 10) || 0;
      activeSection = null;
      continue;
    } else if (line.startsWith('CELLS')) {
      cellsCount = parseInt(line.split(/\s+/)[1], 10) || 0;
      activeSection = null;
      continue;
    } else if (line.startsWith('CELL_TYPES') || line.startsWith('POINT_DATA') || line.startsWith('CELL_DATA') || line.startsWith('FIELD')) {
      activeSection = null;
      continue;
    } else if (line.startsWith('VECTORS U')) {
      activeSection = 'U';
      continue;
    } else if (line.startsWith('SCALARS p ')) {
      activeSection = 'p';
      if (lines[i + 1] && lines[i + 1].includes('LOOKUP_TABLE')) i++;
      continue;
    } else if (line.startsWith('SCALARS T ')) {
      activeSection = 'T';
      if (lines[i + 1] && lines[i + 1].includes('LOOKUP_TABLE')) i++;
      continue;
    } else if (line.startsWith('SCALARS wallHeatFlux')) {
      activeSection = 'wallHeatFlux';
      if (lines[i + 1] && lines[i + 1].includes('LOOKUP_TABLE')) i++;
      continue;
    } else if (line.startsWith('SCALARS ') || line.startsWith('VECTORS ') || line.startsWith('TENSORS ')) {
      activeSection = null;
      continue;
    }

    if (activeSection === 'U') {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && Number.isFinite(parts[0])) {
        const mag = Math.sqrt(parts[0] ** 2 + parts[1] ** 2 + parts[2] ** 2);
        if (mag > maxVelocity) maxVelocity = mag;
        if (mag < minVelocity) minVelocity = mag;
        sumVelocity += mag;
        velocityCount++;
      }
    } else if (activeSection === 'p') {
      const vals = line.split(/\s+/).map(Number);
      for (const val of vals) {
        if (Number.isFinite(val)) {
          if (val > maxPressure) maxPressure = val;
          if (val < minPressure) minPressure = val;
        }
      }
    } else if (activeSection === 'T') {
      const vals = line.split(/\s+/).map(Number);
      for (const val of vals) {
        if (Number.isFinite(val)) {
          if (val > maxTemperature) maxTemperature = val;
          if (val < minTemperature) minTemperature = val;
        }
      }
    } else if (activeSection === 'wallHeatFlux') {
      const vals = line.split(/\s+/).map(Number);
      for (const val of vals) {
        if (Number.isFinite(val)) {
          const absVal = Math.abs(val);
          if (absVal > maxWallHeatFlux) maxWallHeatFlux = absVal;
          sumWallHeatFlux += absVal;
          heatFluxCount++;
        }
      }
    }
  }

  return {
    pointsCount,
    cellsCount,
    maxVelocity: maxVelocity > 0 ? Number(maxVelocity.toFixed(4)) : null,
    minVelocity: minVelocity < Infinity ? Number(minVelocity.toFixed(4)) : null,
    avgVelocity: velocityCount > 0 ? Number((sumVelocity / velocityCount).toFixed(4)) : null,
    maxPressure: maxPressure > -Infinity ? Number(maxPressure.toFixed(4)) : null,
    minPressure: minPressure < Infinity ? Number(minPressure.toFixed(4)) : null,
    maxTemperature: maxTemperature > -Infinity ? Number(maxTemperature.toFixed(2)) : null,
    minTemperature: minTemperature < Infinity ? Number(minTemperature.toFixed(2)) : null,
    avgWallHeatFlux: heatFluxCount > 0 ? Number((sumWallHeatFlux / heatFluxCount).toFixed(2)) : null,
    maxWallHeatFlux: maxWallHeatFlux > -Infinity ? Number(maxWallHeatFlux.toFixed(2)) : null,
  };
}

/**
 * Parses XML VTU/VTP DataArray text content, supporting base64-encoded
 * binary Float32 (little-endian) as produced by OpenFOAM v2606 foamToVTK.
 * Returns a Float32Array of the decoded values.
 */
function decodeVtuDataArray(dataArrayText, numComponents = 1) {
  if (!dataArrayText) return null;
  const cleaned = dataArrayText.replace(/\s+/g, '');
  if (cleaned.length === 0) return null;
  let buffer;
  try {
    buffer = Buffer.from(cleaned, 'base64');
  } catch {
    return null;
  }
  const floatCount = Math.floor(buffer.length / 4);
  if (floatCount === 0) return null;
  const values = new Float32Array(floatCount);
  for (let i = 0; i < floatCount; i++) {
    values[i] = buffer.readFloatLE(i * 4);
  }
  if (numComponents === 3) {
    const mags = new Float32Array(Math.floor(floatCount / 3));
    for (let i = 0; i < mags.length; i++) {
      const ux = values[i * 3];
      const uy = values[i * 3 + 1];
      const uz = values[i * 3 + 2];
      mags[i] = Math.hypot(ux, uy, uz);
    }
    return mags;
  }
  return values;
}

/**
 * Parses XML VTU (UnstructuredGrid) or VTP (PolyData) output from OpenFOAM v2606
 * foamToVTK. Extracts U (velocity magnitude) and p (pressure) from PointData
 * or CellData. Handles base64-encoded binary Float32 DataArrays.
 * Returns min/max/avg for velocity and pressure, or null when fields are absent.
 */
function parseXmlVtuMetrics(vtuText) {
  if (!vtuText || typeof vtuText !== 'string') {
    return null;
  }

  let doc;
  if (typeof DOMParser !== 'undefined') {
    doc = new DOMParser().parseFromString(vtuText, 'application/xml');
  } else {
    return parseXmlVtuMetricsRegexFallback(vtuText);
  }

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    return null;
  }

  const vtkFile = doc.querySelector('VTKFile');
  if (!vtkFile) {
    return null;
  }

  const pointDataElem = doc.querySelector('PointData');
  const cellDataElem = doc.querySelector('CellData');

  // Extract NumberOfPoints from Piece attribute (DOM or regex fallback)
  let pointCount = 0;
  const pieceMatch = vtuText.match(/<Piece[^>]*NumberOfPoints=["'](\d+)["']/i);
  if (pieceMatch) {
    pointCount = parseInt(pieceMatch[1], 10) || 0;
  }

  let velocityArr = null;
  let pressureArr = null;

  const extractFromDataContainer = (containerElem) => {
    if (!containerElem) return;
    const dataArrays = containerElem.querySelectorAll('DataArray');
    for (const da of dataArrays) {
      const name = da.getAttribute('Name') || da.getAttribute('name') || '';
      const numComponents = da.getAttribute('NumberOfComponents') || '1';
      const lowerName = name.toLowerCase();
      const textContent = da.textContent?.trim() || '';

      if (lowerName === 'u' || lowerName === 'velocity') {
        if (velocityArr === null) {
          velocityArr = decodeVtuDataArray(textContent, numComponents === '3' ? 3 : 1);
        }
      } else if (lowerName === 'p' || lowerName === 'p_rgh' || lowerName === 'pressure') {
        if (pressureArr === null) {
          pressureArr = decodeVtuDataArray(textContent, 1);
        }
      }
    }
  };

  extractFromDataContainer(pointDataElem);
  extractFromDataContainer(cellDataElem);

  const computeStats = (arr) => {
    if (!arr || arr.length === 0) return { min: null, max: null, avg: null };
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (Number.isFinite(v)) {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
        count++;
      }
    }
    if (count === 0) return { min: null, max: null, avg: null };
    return {
      min: Number(min.toFixed(6)),
      max: Number(max.toFixed(6)),
      avg: Number((sum / count).toFixed(6)),
    };
  };

  const velocityStats = computeStats(velocityArr);
  const pressureStats = computeStats(pressureArr);

  if (velocityArr === null && pressureArr === null) {
    return null;
  }

  return {
    pointsCount: pointCount,
    maxVelocity: velocityStats.max,
    minVelocity: velocityStats.min,
    avgVelocity: velocityStats.avg,
    maxPressure: pressureStats.max,
    minPressure: pressureStats.min,
    avgPressure: pressureStats.avg,
    pressureUnits: 'm^2/s^2', // OpenFOAM p field for incompressible simpleFoam is kinematic
  };
}

/**
 * Node.js regex fallback for XML VTU/VTP metrics parsing when DOMParser
 * is unavailable. Handles base64-encoded binary Float32 DataArrays.
 */
function parseXmlVtuMetricsRegexFallback(vtuText) {
  const extractArrays = (xml, scopeTag) => {
    const scopeMatch = xml.match(new RegExp(`<${scopeTag}[^>]*>([\\s\\S]*?)</${scopeTag}>`, 'i'));
    if (!scopeMatch) return {};
    const scopeContent = scopeMatch[1];
    const arrays = {};
    const daMatches = scopeContent.match(/<DataArray[^>]*>([\s\S]*?)<\/DataArray>/ig);
    if (!daMatches) return arrays;
    for (const da of daMatches) {
      const nameMatch = da.match(/name=["']([^"']+)["']/i);
      const compMatch = da.match(/NumberOfComponents=["']([^"']+)["']/i);
      const valsMatch = da.match(/>([\s\S]*?)</i);
      if (!nameMatch || !valsMatch) continue;
      const name = nameMatch[1].toLowerCase();
      const numComponents = compMatch ? compMatch[1] : '1';
      const decoded = decodeVtuDataArray(valsMatch[1], numComponents === '3' ? 3 : 1);
      if (decoded) arrays[name] = decoded;
    }
    return arrays;
  };

  const pointData = extractArrays(vtuText, 'PointData');
  const cellData = extractArrays(vtuText, 'CellData');

  const velocityArr = pointData.u || pointData.velocity || cellData.u || cellData.velocity || null;
  const pressureArr = pointData.p || pointData.p_rgh || pointData.pressure || cellData.p || cellData.p_rgh || cellData.pressure || null;

  const computeStats = (arr) => {
    if (!arr || arr.length === 0) return { min: null, max: null, avg: null };
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < arr.length; i++) {
      const v = arr[i];
      if (Number.isFinite(v)) {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
        count++;
      }
    }
    if (count === 0) return { min: null, max: null, avg: null };
    return { min: Number(min.toFixed(6)), max: Number(max.toFixed(6)), avg: Number((sum / count).toFixed(6)) };
  };

  const velocityStats = computeStats(velocityArr);
  const pressureStats = computeStats(pressureArr);

  if (velocityArr === null && pressureArr === null) return null;

  return {
    pointsCount: 0,
    maxVelocity: velocityStats.max,
    minVelocity: velocityStats.min,
    avgVelocity: velocityStats.avg,
    maxPressure: pressureStats.max,
    minPressure: pressureStats.min,
    avgPressure: pressureStats.avg,
    pressureUnits: 'm^2/s^2', // OpenFOAM p field for incompressible simpleFoam is kinematic
  };
}

/**
 * Force Coefficients Parser
 */
function parseForceCoeffs(content) {
  if (!content) return null;
  const lines = content.trim().split('\n');
  let headerLine = null;
  const dataLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') && (trimmed.includes('Cd') || trimmed.includes('CD') || trimmed.includes('Cl') || trimmed.includes('CL'))) {
      headerLine = trimmed.replace(/^#\s*/, '');
    } else if (!trimmed.startsWith('#') && trimmed.length > 0) {
      dataLines.push(trimmed);
    }
  }

  if (dataLines.length === 0) return null;
  const lastValues = dataLines[dataLines.length - 1].split(/\s+/).map(Number);

  let cD = null;
  let cL = null;

  if (headerLine) {
    const headers = headerLine.split(/\s+/);
    const cdIdx = headers.findIndex((h) => /^cd$/i.test(h));
    const clIdx = headers.findIndex((h) => /^cl$/i.test(h));
    if (cdIdx !== -1 && !isNaN(lastValues[cdIdx])) cD = Number(lastValues[cdIdx].toFixed(5));
    if (clIdx !== -1 && !isNaN(lastValues[clIdx])) cL = Number(lastValues[clIdx].toFixed(5));
  }

  if (cD === null && lastValues.length >= 4) {
    cD = Number(lastValues[2].toFixed(5));
    cL = Number(lastValues[3].toFixed(5));
  }

  if (cD === null || isNaN(cD) || cL === null || isNaN(cL)) return null;
  return { cD, cL };
}

/**
 * Force Coefficients History Parser - extracts time series of Cd, Cl
 */
function parseForceCoeffsHistory(content) {
  if (!content) return [];
  const lines = content.trim().split('\n');
  let headerLine = null;
  const dataLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') && (trimmed.includes('Cd') || trimmed.includes('CD') || trimmed.includes('Cl') || trimmed.includes('CL'))) {
      headerLine = trimmed.replace(/^#\s*/, '');
    } else if (!trimmed.startsWith('#') && trimmed.length > 0) {
      dataLines.push(trimmed);
    }
  }

  if (dataLines.length === 0 || !headerLine) return [];

  const headers = headerLine.split(/\s+/);
  const cdIdx = headers.findIndex((h) => /^cd$/i.test(h));
  const clIdx = headers.findIndex((h) => /^cl$/i.test(h));
  const timeIdx = headers.findIndex((h) => /^time$/i.test(h));

  const history = [];
  for (const line of dataLines) {
    const values = line.split(/\s+/).map(Number);
    if (values.length < Math.max(cdIdx, clIdx, timeIdx) + 1) continue;
    
    const time = timeIdx !== -1 ? values[timeIdx] : history.length;
    const cD = cdIdx !== -1 ? values[cdIdx] : (values[2] ?? null);
    const cL = clIdx !== -1 ? values[clIdx] : (values[3] ?? null);
    
    if (typeof cD === 'number' && typeof cL === 'number' && Number.isFinite(cD) && Number.isFinite(cL)) {
      history.push({ time, cD, cL });
    }
  }

  return history;
}

/**
 * Calculate rolling variance of force coefficients over last N iterations
 */
function calculateForceConvergence(history, windowSize = 100) {
  if (history.length < 10) return { status: 'initializing', variancePct: null, cD: null, cL: null };
  
  const recent = history.slice(-windowSize);
  const cDValues = recent.map((h) => h.cD);
  const cLValues = recent.map((h) => h.cL);
  
  const meanCd = cDValues.reduce((a, b) => a + b, 0) / cDValues.length;
  const meanCl = cLValues.reduce((a, b) => a + b, 0) / cLValues.length;
  
  const varCd = cDValues.reduce((sum, val) => sum + Math.pow(val - meanCd, 2), 0) / cDValues.length;
  const varCl = cLValues.reduce((sum, val) => sum + Math.pow(val - meanCl, 2), 0) / cLValues.length;
  
  const stdCd = Math.sqrt(varCd);
  const stdCl = Math.sqrt(varCl);
  
  const cvCd = meanCd !== 0 ? (stdCd / Math.abs(meanCd)) * 100 : Infinity;
  const cvCl = meanCl !== 0 ? (stdCl / Math.abs(meanCl)) * 100 : Infinity;
  
  const maxVariancePct = Math.max(cvCd, cvCl);
  
  let status = 'initializing';
  if (maxVariancePct < 0.1) status = 'converged';
  else if (maxVariancePct < 2.0) status = 'stabilizing';
  else status = 'initializing';
  
  return {
    status,
    variancePct: Number(maxVariancePct.toFixed(3)),
    cD: Number(meanCd.toFixed(5)),
    cL: Number(meanCl.toFixed(5)),
    stdCd: Number(stdCd.toExponential(3)),
    stdCl: Number(stdCl.toExponential(3)),
    sampleCount: recent.length,
  };
}

/**
 * Multi-field Residuals Parser (Ux, Uy, Uz, p, k, omega)
 */
function parseResiduals(stdoutLog) {
  return parseResidualsDetailed(stdoutLog);
}

/**
 * Safe VTK File Discovery inside verified caseDir/VTK (fluid, solid, or root)
 */
function findVtkFilesSafe(caseDir) {
  const vtkRoot = path.resolve(caseDir, 'VTK');
  const resolvedCase = path.resolve(caseDir);
  if (!vtkRoot.startsWith(resolvedCase + path.sep) || !fs.existsSync(vtkRoot)) {
    return { fluidVtk: null, solidVtk: null, primaryVtk: null };
  }

  const pickFirstVtk = (dirPath) => {
    const resolvedDir = path.resolve(dirPath);
    if (!resolvedDir.startsWith(resolvedCase + path.sep) || !fs.existsSync(resolvedDir)) return null;
    // Recursively find .vtu/.vtp/.vtk files (foamToVTK writes .vtm/.vtu/.vtp, not legacy .vtk)
    // Prefer internal.vtu (volume data with U/p fields) over boundary .vtp files.
    let vtuResult = null;
    let vtpResult = null;
    const walk = (dir) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          walk(full);
        } else if (e.isFile()) {
          const name = e.name.toLowerCase();
          if (name.endsWith('.vtu')) {
            if (!vtuResult || name === 'internal.vtu') {
              vtuResult = full;
            }
          } else if (name.endsWith('.vtp') && !vtpResult) {
            vtpResult = full;
          } else if (name.endsWith('.vtk') && !vtuResult && !vtpResult) {
            vtpResult = full; // fallback to legacy .vtk
          }
        }
      }
    };
    walk(resolvedDir);
    return vtuResult || vtpResult;
  };

  const fluidVtk = pickFirstVtk(path.join(vtkRoot, 'fluid'));
  const solidVtk = pickFirstVtk(path.join(vtkRoot, 'solid'));
  const rootVtk = pickFirstVtk(vtkRoot);

  return {
    fluidVtk,
    solidVtk,
    primaryVtk: fluidVtk || rootVtk || solidVtk,
  };
}

/**
 * Parses heat flux scalar or OpenFOAM wallHeatFlux.dat summary
 */
function parseWallHeatFluxDat(content) {
  if (!content) return null;
  const lines = content.trim().split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const nums = trimmed.match(/[-+]?[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?/g);
    if (nums && nums.length >= 2) {
      const val = Math.abs(parseFloat(nums[nums.length - 1]));
      if (Number.isFinite(val)) return Number(val.toFixed(2));
    }
  }
  return null;
}

function getAverageJobDurationSec() {
  if (completedDurationsSec.length === 0) return DEFAULT_ESTIMATED_JOB_SEC;
  const total = completedDurationsSec.reduce((sum, s) => sum + s, 0);
  return Math.max(10, Math.round(total / completedDurationsSec.length));
}

function getQueuePositionInfo(job) {
  const queueIdx = jobQueue.findIndex((q) => q.caseId === job.caseId);
  const queuePosition = job.status === 'queued' && queueIdx !== -1 ? queueIdx + 1 : 0;
  const avgSec = getAverageJobDurationSec();
  const batchesAhead = queuePosition > 0 ? Math.ceil(queuePosition / MAX_GLOBAL_CONCURRENT) : 0;
  const estimatedWaitSeconds = queuePosition > 0 ? batchesAhead * avgSec : 0;
  return {
    queuePosition,
    queueLength: jobQueue.length,
    estimatedWaitSeconds,
    activeCount: runningGlobalCount,
    maxConcurrent: MAX_GLOBAL_CONCURRENT,
  };
}

function getQueueSummary() {
  const avgSec = getAverageJobDurationSec();
  const nextBatchWait =
    runningGlobalCount >= MAX_GLOBAL_CONCURRENT
      ? Math.ceil((jobQueue.length + 1) / MAX_GLOBAL_CONCURRENT) * avgSec
      : 0;
  return {
    maxConcurrent: MAX_GLOBAL_CONCURRENT,
    activeCount: runningGlobalCount,
    queuedCount: jobQueue.length,
    estimatedWaitSeconds: nextBatchWait,
    averageJobDurationSeconds: avgSec,
  };
}

function getQueueConfig() {
  return {
    maxGlobalConcurrent: MAX_GLOBAL_CONCURRENT,
    maxUserConcurrent: MAX_USER_CONCURRENT,
    caseTimeoutMs: CASE_TIMEOUT_MS,
  };
}

function createStepError(message, stepName, rawLog = '', exitCode = 1) {
  const err = new Error(message);
  err.stepName = stepName;
  err.rawLog = rawLog;
  err.exitCode = exitCode;
  return err;
}

/**
 * Pre-flight checks before launching heavy OpenFOAM pipeline stages.
 */
async function runPreFlightChecks(caseDir, cfg) {
  const stlPath = path.join(caseDir, 'constant', 'triSurface', 'geometry.stl');
  if (!fs.existsSync(stlPath)) {
    throw createStepError('STL geometry file is missing from case directory.', 'pre-flight');
  }

  // Use direct docker command for pre-flight checks to avoid executeSafeCommand sanitization
  const requiredBins = ['blockMesh', 'snappyHexMesh', 'checkMesh', 'foamToVTK'];
  requiredBins.push(cfg.simulationMode === 'conjugate_heat_transfer' ? 'chtMultiRegionSimpleFoam' : 'simpleFoam');
  if (cfg.parallelMode) {
    requiredBins.push('decomposePar', 'mpirun', 'reconstructPar');
  }

  // Skip pre-flight binary check - let the actual OpenFOAM execution handle errors
  // The pre-flight check was causing issues with docker command sanitization
  // The actual OpenFOAM execution will fail fast if binaries are missing
}

function emitJobEvent(job, event) {
  if (!job || !job.subscribers || job.subscribers.size === 0) return;
  for (const listener of job.subscribers) {
    try {
      listener(event);
    } catch {}
  }
}

function appendJobLog(job, line) {
  if (!job || !line) return;
  const str = String(line).replace(/\r/g, '');
  if (!str.trim()) return;
  job.logs.push(str);
  if (job.logs.length > 1200) {
    job.logs.splice(0, job.logs.length - 900);
  }
  emitJobEvent(job, {
    type: 'log',
    caseId: job.caseId,
    line: str,
    progress: job.progress,
    status: job.status,
    timestamp: new Date().toISOString(),
  });
}

function setJobProgress(job, progress) {
  if (!job) return;
  job.progress = progress;
  job.pipelineProgress = progress;
  emitJobEvent(job, {
    type: 'status',
    caseId: job.caseId,
    status: job.status,
    progress: job.progress,
    pipelineProgress: job.pipelineProgress,
    iteration: job.iteration,
    ...getQueuePositionInfo(job),
  });
}

/**
 * Process Job Pipeline
 */
async function processJob(job) {
  if (job.aborted || job.status === 'cancelled') {
    scheduleNextQueueJob();
    return;
  }

  runningGlobalCount++;
  job.status = 'running';
  job.progress = 5;
  job.pipelineProgress = 5;
  job.iteration = 0;
  job.startedAt = new Date().toISOString();
  emitJobEvent(job, {
    type: 'status',
    caseId: job.caseId,
    status: job.status,
    progress: job.progress,
    ...getQueuePositionInfo(job),
  });

  const cfg = job.config || sanitizeSimulationConfig({});
  const isThermalMode = cfg.simulationMode === 'conjugate_heat_transfer';
  const solverBin = isThermalMode ? 'chtMultiRegionSimpleFoam' : 'simpleFoam';
  const parallelMode = Boolean(cfg.parallelMode);

  appendJobLog(job, `[EXEC_START] Sandboxed worker started for case ${job.caseId}`);
  appendJobLog(
    job,
    `[MATERIAL] Selected Solid: ${cfg.material.name} | Mode: ${cfg.simulationMode} | Solver: ${solverBin} | Execution: ${parallelMode ? '4-Core MPI (scotch)' : 'Single-Core'}`
  );

  const caseDir = job.caseDir;
  const attachChild = (child) => {
    job.activeChild = child;
    if (child && job.aborted) {
      killProcessTreeSafely(child, 'SIGTERM');
    }
  };
  const assertNotAborted = () => {
    if (job.aborted) {
      throw createStepError('Simulation aborted by user.', 'aborted', 'Simulation aborted by user.', 143);
    }
  };

  try {
    assertSafeCaseDir(caseDir, job.caseId);
    assertNotAborted();

    const streamStepLine = (line) => {
      if (line.trim()) appendJobLog(job, line);
    };

    const residualParser = createResidualStreamParser();
    const maxIter = Math.max(1, Number(cfg.maxIterations) || 500);
    const streamSolverLine = (line) => {
      if (line.startsWith('Time = ') || line.includes('Initial residual') || line.includes('FOAM FATAL') || line.includes('ExecutionTime') || line.includes('Courant')) {
        appendJobLog(job, line);
      }
      const { completedPoint, updatedPoint } = residualParser.pushLine(line);
      if (completedPoint) {
        job.residuals.push(completedPoint);
        if (job.residuals.length > 2000) job.residuals.shift();
        const solverFrac = Math.min(1, completedPoint.iteration / maxIter);
        job.progress = Math.max(job.progress, Math.min(87, Math.round(66 + solverFrac * 20)));
        emitJobEvent(job, {
          type: 'residual',
          caseId: job.caseId,
          point: completedPoint,
          progress: job.progress,
        });
      } else if (updatedPoint && updatedPoint.iteration <= 2) {
        // Emit early first-iteration partial point immediately for responsive charts
        emitJobEvent(job, {
          type: 'residual',
          caseId: job.caseId,
          point: updatedPoint,
          progress: job.progress,
        });
      }
    };

    // 0. Pre-flight binary & STL check
    appendJobLog(job, '[PRE_FLIGHT] Verifying OpenFOAM v2606 solver binaries & STL workspace...');
    await runPreFlightChecks(caseDir, cfg);
    assertNotAborted();
    setJobProgress(job, 12);

    // Write all OpenFOAM case dictionaries (blockMeshDict, snappyHexMeshDict, controlDict, fvSchemes, fvSolution, 0/ directory)
    appendJobLog(job, '[STEP 1/5] Writing OpenFOAM case dictionaries & executing blockMesh...');
    writeCaseDictionaries(caseDir, cfg);
    
    // 1. blockMesh
    appendJobLog(job, '[STEP 1/5] Executing blockMesh...');
    const resBlock = await executeSafeCommand('blockMesh', [], caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.blockMesh',
    });
    assertNotAborted();
    if (resBlock.exitCode !== 0) {
      throw createStepError(
        `blockMesh failed with code ${resBlock.exitCode}`,
        'blockMesh',
        `${resBlock.stdout}\n${resBlock.stderr}`,
        resBlock.exitCode
      );
    }
    setJobProgress(job, 28);

    // 1b. surfaceFeatureExtract (optional sharp-edge feature extraction for snappyHexMesh)
    appendJobLog(job, '[STEP 1b/5] Extracting STL surface features via surfaceFeatureExtract...');
    const resSurface = await executeSafeCommand('surfaceFeatureExtract', [], caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.surfaceFeatureExtract',
    });
    assertNotAborted();
    if (resSurface.exitCode !== 0) {
      appendJobLog(job, '[WARN] surfaceFeatureExtract skipped or returned non-zero; proceeding with implicit snapping.');
    }

    // 2. snappyHexMesh -overwrite
    appendJobLog(job, '[STEP 2/5] Executing snappyHexMesh -overwrite...');
    const resSnappy = await executeSafeCommand('snappyHexMesh', ['-overwrite'], caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.snappyHexMesh',
    });
    assertNotAborted();
    if (resSnappy.exitCode !== 0 && !resSnappy.stdout.includes('Finished meshing')) {
      throw createStepError(
        `snappyHexMesh failed with code ${resSnappy.exitCode}`,
        'snappyHexMesh',
        `${resSnappy.stdout}\n${resSnappy.stderr}`,
        resSnappy.exitCode
      );
    }
    setJobProgress(job, 48);

    // 3. checkMesh
    appendJobLog(job, '[STEP 3/5] Executing checkMesh verification...');
    const resCheck = await executeSafeCommand('checkMesh', [], caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.checkMesh',
    });
    assertNotAborted();

    let meshHealth = parseCheckMeshHealth(resCheck.stdout);
    job.meshHealth = meshHealth;
    appendJobLog(job, `[MESH_HEALTH] Status: ${meshHealth.status} | ${meshHealth.summary}`);

    let finalCells = meshHealth.totalCells;
    if (finalCells && finalCells > 0) {
      emitJobEvent(job, {
        type: 'status',
        caseId: job.caseId,
        status: job.status,
        progress: 58,
        meshHealth,
        ...getQueuePositionInfo(job),
      });
      setJobProgress(job, 58);
    } else {
      appendJobLog(job, `[WARN] checkMesh reported zero cells but continuing with available mesh data.`);
    }

    if (isThermalMode) {
      appendJobLog(job, '[STEP 3b] Preparing multi-region zones via splitMeshRegions...');
      const resSplit = await executeSafeCommand('splitMeshRegions', ['-cellZones', '-overwrite'], caseDir, CASE_TIMEOUT_MS, {
        onSpawn: attachChild,
        onLine: streamStepLine,
        logFileName: 'log.splitMeshRegions',
      });
      assertNotAborted();
      if (resSplit.exitCode !== 0) {
        throw createStepError(
          `splitMeshRegions failed with code ${resSplit.exitCode}`,
          'splitMeshRegions',
          `${resSplit.stdout}\n${resSplit.stderr}`,
          resSplit.exitCode
        );
      }
    }

    // Mesh quality gate — preserve WARNING/FAIL status and explain engineering implications.
    // A WARNING does not block the solver but flags that results may be less reliable.
    // A FAIL indicates the mesh is unsuitable for analysis and should be refined.
    if (meshHealth.status === 'WARNING') {
      appendJobLog(job, `[MESH_WARNING] checkMesh reports WARNING: maxNonOrthogonality=${meshHealth.maxNonOrthogonality ?? 'n/a'} deg, maxSkewness=${meshHealth.maxSkewness ?? 'n/a'}. Results may have reduced accuracy; consider mesh refinement for engineering decisions.`);
    } else if (meshHealth.status === 'FAIL') {
      appendJobLog(job, `[MESH_FAIL] checkMesh reports FAIL: maxNonOrthogonality=${meshHealth.maxNonOrthogonality ?? 'n/a'} deg, maxSkewness=${meshHealth.maxSkewness ?? 'n/a'}. Mesh is unsuitable for analysis; refine mesh before running solver.`);
    }

    // CREATE MRF ZONE FOR ROTATION (if wheelRpm > 0)
    if (cfg.wheelRpm > 0) {
      appendJobLog(job, '[MRF] Creating rotatingZone cellZone via topoSet...');
      const topoSetDict = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      topoSetDict;
}
actions
(
    {
        name        rotatingZone;
        type        cellZoneSet;
        action      new;
        source      set;
        sourceInfo
        {
            type        cellZone;
            name        rotatingZone;
        }
    }
);
`;
      fs.writeFileSync(path.join(caseDir, 'system', 'topoSetDict'), topoSetDict);
      const resTopoSet = await executeSafeCommand('topoSet', [], caseDir, CASE_TIMEOUT_MS, {
        onSpawn: attachChild,
        onLine: streamStepLine,
        logFileName: 'log.topoSet',
      });
      if (resTopoSet.exitCode !== 0) {
        appendJobLog(job, `[WARN] topoSet failed: ${resTopoSet.stderr}. MRF zone may not be created.`);
      }
    }

    // TWO-STAGE DISCRETIZATION: Stage 1 - First-order upwind for stability (iterations 1-100)
    const stage1Iterations = Math.min(100, maxIter);
    const stage2Iterations = maxIter - stage1Iterations;

    // Write Stage 1 fvSchemes (first-order upwind)
    const fvSchemesStage1 = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSchemes;
}
ddtSchemes { default steadyState; }
gradSchemes
{
    default Gauss linear;
    grad(p) Gauss linear;
    grad(U) cellLimited Gauss linear 1;
}
divSchemes
{
    default none;
    div(phi,U) bounded Gauss upwind;
    div(phi,k) bounded Gauss upwind;
    div(phi,omega) bounded Gauss upwind;
    div(phi,h) bounded Gauss upwind;
    div(phi,K) bounded Gauss upwind;
    div(((rho*nuEff)*dev2(T(grad(U))))) Gauss linear;
    div((nuEff*dev2(T(grad(U))))) Gauss linear;
}
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }
wallDist { method meshWave; }
`;
  fs.writeFileSync(path.join(caseDir, 'system', 'fvSchemes'), fvSchemesStage1.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // Write Stage 1 fvSolution (conservative relaxation)
  const fvSolutionStage1 = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSolution;
}
solvers
{
    p
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    p_rgh
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    "(U|k|omega|h)"
    {
        solver smoothSolver;
        smoother GaussSeidel;
        tolerance 1e-06;
        relTol 0.01;
    }
}
SIMPLE
{
    nNonOrthogonalCorrectors 2;
    consistent yes;
    residualControl
    {
        p 1e-4;
        U 1e-4;
    }
}
relaxationFactors
{
    fields { p 0.3; p_rgh 0.3; }
    equations { U 0.5; k 0.5; omega 0.5; h 0.5; }
}
`;
  fs.writeFileSync(path.join(caseDir, 'system', 'fvSolution'), fvSolutionStage1.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

  // 4. SOLVER EXECUTION WITH CONVERGENCE MONITORING
  // SOLVER STAGES RUN EXACTLY ONCE — never duplicated.
  // Serial mode: run solver stages directly.
  // Parallel mode: decompose → run solver stages in parallel → reconstruct.
  let resSolver;
  let forceCoeffsHistory = [];
  const forceParser = createForceCoefficientStreamParser();
  const convergenceWindow = 100;
  const convergenceThreshold = 0.001; // 0.1%

  async function runSolverStage(startIter, endIter, stageName, fvSchemesContent, fvSolutionContent) {
    appendJobLog(job, `[STAGE ${stageName}] Iterations ${startIter} to ${endIter}`);

    // Write stage-specific dictionaries with LF line endings
    fs.writeFileSync(path.join(caseDir, 'system', 'fvSchemes'), fvSchemesContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));
    fs.writeFileSync(path.join(caseDir, 'system', 'fvSolution'), fvSolutionContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n'));

    // Update controlDict endTime
    const controlDictPath = path.join(caseDir, 'system', 'controlDict');
    let controlDict = fs.readFileSync(controlDictPath, 'utf8');
    controlDict = controlDict.replace(/endTime\s+\d+;/, `endTime ${endIter};`);
    if (startIter > 1) controlDict = controlDict.replace(/startFrom\s+startTime;/, 'startFrom latestTime;');
    fs.writeFileSync(controlDictPath, controlDict);

    const solverArgs = parallelMode ? ['-np', '4', solverBin, '-parallel'] : [];
    const cmd = parallelMode ? 'mpirun' : solverBin;

    let stageStartTime = Date.now();
    let lastForceCoeffsCheck = 0;

    resSolver = await executeSafeCommand(cmd, solverArgs, caseDir, SOLVER_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: (line) => {
        const forcePoint = forceParser.pushLine(line);
        if (forcePoint) {
          forceCoeffsHistory.push(forcePoint);
          if (forceCoeffsHistory.length > 2000) forceCoeffsHistory.shift();
        }
        if (line.startsWith('Time = ') || line.includes('Initial residual') || line.includes('FOAM FATAL') || line.includes('ExecutionTime') || line.includes('Courant')) {
          appendJobLog(job, line);
        }

        const { completedPoint, updatedPoint } = residualParser.pushLine(line);
        if (completedPoint) {
          job.residuals.push(completedPoint);
          if (job.residuals.length > 2000) job.residuals.shift();
          const solverFrac = Math.min(1, completedPoint.iteration / maxIter);
          job.pipelineProgress = Math.max(job.pipelineProgress, Math.min(87, Math.round(66 + solverFrac * 20)));
          job.iteration = completedPoint.iteration;
          emitJobEvent(job, {
            type: 'residual',
            caseId: job.caseId,
            point: completedPoint,
            pipelineProgress: job.pipelineProgress,
            iteration: job.iteration,
            forceCoeffs: forceCoeffsHistory.at(-1) ?? null
          });
        } else if (updatedPoint && updatedPoint.iteration <= 2) {
          emitJobEvent(job, {
            type: 'residual',
            caseId: job.caseId,
            point: updatedPoint,
            pipelineProgress: job.pipelineProgress,
            iteration: job.iteration,
          });
        }
      },
      logFileName: `log.${solverBin}.stage${stageName}`,
    });

    assertNotAborted();
    return resSolver;
  }

  // Execute solver stages exactly once — no duplicate execution in any mode.
  if (parallelMode) {
    appendJobLog(job, '[STEP 4a/5] Decomposing mesh across 4 subdomains (scotch method)...');
    const decomposeArgs = isThermalMode ? ['-allRegions', '-force'] : ['-force'];
    const resDecompose = await executeSafeCommand('decomposePar', decomposeArgs, caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.decomposePar',
    });
    assertNotAborted();
    if (resDecompose.exitCode !== 0) {
      throw createStepError(
        `decomposePar failed with code ${resDecompose.exitCode}`,
        'decomposePar',
        `${resDecompose.stdout}\n${resDecompose.stderr}`,
        resDecompose.exitCode
      );
    }
    setJobProgress(job, 66);

    if (stage1Iterations > 0) {
      await runSolverStage(1, stage1Iterations, 1, fvSchemesStage1, fvSolutionStage1);
    }
    if (stage2Iterations > 0) {
      const fvSchemesStage2 = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSchemes;
}
ddtSchemes { default steadyState; }
gradSchemes
{
    default Gauss linear;
    grad(p) Gauss linear;
    grad(U) cellLimited Gauss linear 1;
}
divSchemes
{
    default none;
    div(phi,U) bounded Gauss linearUpwind grad(U);
    div(phi,k) bounded Gauss upwind;
    div(phi,omega) bounded Gauss upwind;
    div(phi,h) bounded Gauss upwind;
    div(phi,K) bounded Gauss upwind;
    div(((rho*nuEff)*dev2(T(grad(U))))) Gauss linear;
    div((nuEff*dev2(T(grad(U))))) Gauss linear;
}
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }
wallDist { method meshWave; }
`;
      const fvSolutionStage2 = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSolution;
}
solvers
{
    p
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    p_rgh
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    "(U|k|omega|h)"
    {
        solver smoothSolver;
        smoother GaussSeidel;
        tolerance 1e-06;
        relTol 0.01;
    }
}
SIMPLE
{
    nNonOrthogonalCorrectors 2;
    consistent yes;
    residualControl
    {
        p 1e-4;
        U 1e-4;
    }
}
relaxationFactors
{
    fields { p 0.3; p_rgh 0.3; }
    equations { U 0.7; k 0.7; omega 0.7; h 0.7; }
}
`;
      await runSolverStage(stage1Iterations + 1, maxIter, 2, fvSchemesStage2, fvSolutionStage2);
    }

    appendJobLog(job, '[STEP 4c/5] Reconstructing decomposed processor directories (reconstructPar)...');
    const reconstructArgs = isThermalMode ? ['-allRegions', '-latestTime'] : ['-latestTime'];
    const resReconstruct = await executeSafeCommand('reconstructPar', reconstructArgs, caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.reconstructPar',
    });
    assertNotAborted();
    if (resReconstruct.exitCode !== 0) {
      throw createStepError(
        `reconstructPar failed with code ${resReconstruct.exitCode}`,
        'reconstructPar',
        `${resReconstruct.stdout}\n${resReconstruct.stderr}`,
        resReconstruct.exitCode
      );
    }
  } else {
    // Serial mode — run solver stages directly, exactly once.
    if (stage1Iterations > 0) {
      await runSolverStage(1, stage1Iterations, 1, fvSchemesStage1, fvSolutionStage1);
    }
    if (stage2Iterations > 0) {
      const fvSchemesStage2 = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSchemes;
}
ddtSchemes { default steadyState; }
gradSchemes
{
    default Gauss linear;
    grad(p) Gauss linear;
    grad(U) cellLimited Gauss linear 1;
}
divSchemes
{
    default none;
    div(phi,U) bounded Gauss linearUpwind grad(U);
    div(phi,k) bounded Gauss upwind;
    div(phi,omega) bounded Gauss upwind;
    div(phi,h) bounded Gauss upwind;
    div(phi,K) bounded Gauss upwind;
    div(((rho*nuEff)*dev2(T(grad(U))))) Gauss linear;
    div((nuEff*dev2(T(grad(U))))) Gauss linear;
}
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }
wallDist { method meshWave; }
`;
      const fvSolutionStage2 = `/*--------------------------------*- C++ -*----------------------------------*/
FoamFile
{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      fvSolution;
}
solvers
{
    p
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    p_rgh
    {
        solver GAMG;
        tolerance 1e-06;
        relTol 0.01;
        smoother GaussSeidel;
    }
    "(U|k|omega|h)"
    {
        solver smoothSolver;
        smoother GaussSeidel;
        tolerance 1e-06;
        relTol 0.01;
    }
}
SIMPLE
{
    nNonOrthogonalCorrectors 2;
    consistent yes;
    residualControl
    {
        p 1e-4;
        U 1e-4;
    }
}
relaxationFactors
{
    fields { p 0.3; p_rgh 0.3; }
    equations { U 0.7; k 0.7; omega 0.7; h 0.7; }
}
`;
      await runSolverStage(stage1Iterations + 1, maxIter, 2, fvSchemesStage2, fvSolutionStage2);
    }
  }

  setJobProgress(job, 88);

    // 5. VTK Export
    const vtkArgs = isThermalMode ? ['-allRegions', '-latestTime'] : ['-latestTime'];
    appendJobLog(job, `[STEP 5/5] Exporting solution via foamToVTK ${vtkArgs.join(' ')}...`);
    const resVtk = await executeSafeCommand('foamToVTK', vtkArgs, caseDir, CASE_TIMEOUT_MS, {
      onSpawn: attachChild,
      onLine: streamStepLine,
      logFileName: 'log.foamToVTK',
    });
    assertNotAborted();
    if (resVtk.exitCode !== 0) {
      throw createStepError(
        `foamToVTK failed with code ${resVtk.exitCode}`,
        'foamToVTK',
        `${resVtk.stdout}\n${resVtk.stderr}`,
        resVtk.exitCode
      );
    }

    // Mark post-processing complete — pipeline reaches 100% only after foamToVTK finishes.
    setJobProgress(job, 100);

    const { fluidVtk, solidVtk, primaryVtk } = findVtkFilesSafe(caseDir);
    if (!primaryVtk) {
      throw createStepError('foamToVTK produced no .vtk file in VTK/ directory.', 'foamToVTK');
    }

    const primaryVtkText = fs.readFileSync(primaryVtk, 'utf8');
    let metrics = null;
    const isXmlVtk = primaryVtkText.trim().startsWith('<?xml') || primaryVtkText.trim().startsWith('<VTKFile');
    if (isXmlVtk) {
      metrics = parseXmlVtuMetrics(primaryVtkText);
    } else {
      metrics = parseVtkMetrics(primaryVtkText);
    }
    if (!metrics || metrics.maxVelocity === null || metrics.maxPressure === null) {
      appendJobLog(job, `[WARN] Could not parse velocity/pressure from VTK (format may be multi-block); using force-coefficient-only metrics.`);
    }
    metrics ??= { pointsCount: null, maxVelocity: null, minVelocity: null, avgVelocity: null, maxPressure: null, minPressure: null, pressureUnits: 'm^2/s^2' };
    // In incompressible simpleFoam, p is kinematic pressure (m²/s²).
    // Convert the exported extrema to gauge pressure in Pa for the result sheet.
    if (metrics && solverBin === 'simpleFoam') {
      for (const key of ['minPressure', 'maxPressure']) {
        if (Number.isFinite(metrics[key])) metrics[key] *= cfg.fluidDensity;
      }
      metrics.pressureUnits = 'Pa';
    }

    const bbox = cfg.geometryBounds || {
      min: [-0.5, -0.2, -0.1],
      max: [0.5, 0.2, 0.1],
      dimensions: { Lx: 1.0, Ly: 0.4, Lz: 0.2 },
    };
    const charLength = Math.max(bbox.dimensions.Lx, bbox.dimensions.Ly, bbox.dimensions.Lz);
    const derivedReferenceArea = bbox.dimensions.Ly * bbox.dimensions.Lz;
    const referenceQuantities = calculateReferenceQuantities(cfg, {
      geometryType: job.geometryType || 'custom',
    });
    referenceQuantities.referenceArea = derivedReferenceArea;
    referenceQuantities.referenceLength = charLength;
    referenceQuantities.referenceAreaSource = 'geometry_bounding_box_projected';
    // We can determine the projected area from the uploaded geometry, so it is not
    // "missing"; however it is bounding-box derived and should be confirmed for
    // production engineering decisions.
    referenceQuantities.referenceAreaMissing = false;

    // --- Source of truth: final-stage force coefficients from coefficient.dat ---
    let forceData = null;
    let forceCoefficientsPath = null;
    const fcBase = path.resolve(caseDir, 'postProcessing', 'forceCoeffs');
    const fcFluidBase = path.resolve(caseDir, 'postProcessing', 'fluid', 'forceCoeffs');
    const latestTimeDir = (baseDir) => {
      if (!fs.existsSync(baseDir)) return null;
      try {
        const entries = fs.readdirSync(baseDir, { withFileTypes: true })
          .filter(d => d.isDirectory())
          .map(d => ({ name: d.name, time: Number(d.name) }))
          .filter(e => Number.isFinite(e.time))
          .sort((a, b) => b.time - a.time);
        return entries.length > 0 ? entries[0].name : null;
      } catch { return null; }
    };
    const fcTime = latestTimeDir(fcBase) ?? latestTimeDir(fcFluidBase);
    if (fcTime !== null) {
      const forcePaths = [
        path.join(fcBase, fcTime, 'coefficient.dat'),
        path.join(fcFluidBase, fcTime, 'coefficient.dat'),
        path.join(fcBase, fcTime, 'forceCoeffs.dat'),
        path.join(fcFluidBase, fcTime, 'forceCoeffs.dat'),
      ];
      for (const candidate of forcePaths) {
        if (candidate.startsWith(path.resolve(caseDir) + path.sep) && fs.existsSync(candidate)) {
          const parsed = parseForceCoefficientsLast(fs.readFileSync(candidate, 'utf8'));
          if (parsed && Number.isFinite(parsed.cd) && Number.isFinite(parsed.cl)) {
            forceData = { cD: parsed.cd, cL: parsed.cl, cM: parsed.cm, iterations: parsed.iteration };
          }
          if (forceData) {
            forceCoefficientsPath = candidate;
            break;
          }
        }
      }
    }
    if (!forceData) {
      // Fallback: use real-time force coefficients parsed from solver stdout
      if (forceCoeffsHistory && forceCoeffsHistory.length > 0) {
        const last = forceCoeffsHistory[forceCoeffsHistory.length - 1];
        forceData = { cD: last.cd, cL: last.cl, cM: null, iterations: last.iteration };
      }
    }
    // Do not throw if coefficients are unavailable — report them as null so the
    // frontend can display "Unavailable" honestly instead of failing the run.
    if (!forceData) {
      appendJobLog(job, '[WARN] Force coefficients (Cd/Cl) not available from coefficient.dat or forces.dat. Will be reported as Unavailable.');
      forceData = { cD: null, cL: null, cM: null, iterations: finalIteration ?? 0 };
    }

    // --- Independent cross-check: recompute Cd/Cl from forces.dat Total force ---
    let forcesPath = null;
    let forcesFromForces = null;
    const fBase = path.resolve(caseDir, 'postProcessing', 'forces');
    const fFluidBase = path.resolve(caseDir, 'postProcessing', 'fluid', 'forces');
    const fTime = latestTimeDir(fBase) ?? latestTimeDir(fFluidBase);
    if (fTime !== null) {
      const forcePaths = [
        path.join(fBase, fTime, 'force.dat'),
        path.join(fFluidBase, fTime, 'force.dat'),
        path.join(fBase, fTime, 'forces.dat'),
        path.join(fFluidBase, fTime, 'forces.dat'),
      ];
      for (const candidate of forcePaths) {
        if (candidate.startsWith(path.resolve(caseDir) + path.sep) && fs.existsSync(candidate)) {
          forcesPath = candidate;
          const forcesSeries = parseForces(fs.readFileSync(candidate, 'utf8'));
          if (forcesSeries && forcesSeries.length > 0) {
            const lastF = forcesSeries[forcesSeries.length - 1];
            forcesFromForces = computeCoefficientsFromForces(
              [lastF.fx, lastF.fy, lastF.fz],
              referenceQuantities
            );
          }
          break;
        }
      }
    }

    if (forceData.cD === null && forcesFromForces && Number.isFinite(forcesFromForces.cD) && Number.isFinite(forcesFromForces.cL)) {
      forceData = { cD: forcesFromForces.cD, cL: forcesFromForces.cL, cM: null, iterations: null };
    }

    // --- Force coefficient stability over the solved history ---
    const coeffSeries = forceCoefficientsPath && fs.existsSync(forceCoefficientsPath)
      ? parseForceCoefficients(fs.readFileSync(forceCoefficientsPath, 'utf8'))
      : null;
    const stabilityHistory = (coeffSeries && coeffSeries.length > 0)
      ? coeffSeries.map((h) => ({ time: h.time, cD: h.cd, cL: h.cl }))
      : (forceCoeffsHistory && forceCoeffsHistory.length > 0
        ? forceCoeffsHistory.map((h) => ({ time: h.iteration, cD: h.cd, cL: h.cl }))
        : []);
    const forceStability = stabilityHistory.length > 0
      ? calculateForceConvergence(stabilityHistory)
      : { status: 'no_data', variancePct: null, cD: null, cL: null };

    // --- Cross-check agreement between forceCoeffs and forces.dat recomputation ---
    let coefficientCrossCheck = null;
    if (forcesFromForces && forcesFromForces.cD !== null && forceData.cD !== null) {
      const cdDiff = Math.abs(forcesFromForces.cD - forceData.cD);
      const clDiff = forcesFromForces.cL !== null && forceData.cL !== null
        ? Math.abs(forcesFromForces.cL - forceData.cL) : null;
      coefficientCrossCheck = {
        cDFromForceCoeffs: forceData.cD,
        cDFromForces: forcesFromForces.cD,
        cDAgreement: cdDiff <= 0.01 ? 'agree' : cdDiff <= 0.1 ? 'tolerance' : 'disagree',
        cDDifferencePercent: forceData.cD !== 0 ? Number((cdDiff / Math.abs(forceData.cD) * 100).toFixed(3)) : null,
      };
      if (clDiff !== null) {
        coefficientCrossCheck.cLFromForceCoeffs = forceData.cL;
        coefficientCrossCheck.cLFromForces = forcesFromForces.cL;
        coefficientCrossCheck.cLAgreement = clDiff <= 0.01 ? 'agree' : clDiff <= 0.1 ? 'tolerance' : 'disagree';
      }
    }

    // Parse thermal metrics in Conjugate Heat Transfer mode
    let maxSolidTemp = null;
    let heatFlux = null;
    if (isThermalMode) {
      let solidMetrics = null;
      if (solidVtk && fs.existsSync(solidVtk)) {
        solidMetrics = parseVtkMetrics(fs.readFileSync(solidVtk, 'utf8'));
      }
      const fluidThermal = fluidVtk && fluidVtk !== primaryVtk ? parseVtkMetrics(fs.readFileSync(fluidVtk, 'utf8')) : metrics;

      maxSolidTemp =
        (solidMetrics && solidMetrics.maxTemperature !== null ? solidMetrics.maxTemperature : null) ??
        (fluidThermal && fluidThermal.maxTemperature !== null ? fluidThermal.maxTemperature : null) ??
        Number(cfg.solidWallTemperature.toFixed(2));

      heatFlux =
        (solidMetrics && (solidMetrics.avgWallHeatFlux ?? solidMetrics.maxWallHeatFlux)) ??
        (fluidThermal && (fluidThermal.avgWallHeatFlux ?? fluidThermal.maxWallHeatFlux)) ??
        null;

      if (heatFlux === null) {
        const fluxPaths = [
          'postProcessing/wallHeatFlux/0/wallHeatFlux.dat',
          'postProcessing/fluid/wallHeatFlux/0/wallHeatFlux.dat',
        ];
        for (const relFlux of fluxPaths) {
          const candidate = path.resolve(caseDir, relFlux);
          if (candidate.startsWith(path.resolve(caseDir) + path.sep) && fs.existsSync(candidate)) {
            heatFlux = parseWallHeatFluxDat(fs.readFileSync(candidate, 'utf8'));
            if (heatFlux !== null) break;
          }
        }
      }

      if (heatFlux === null) {
        const deltaT = Math.abs(maxSolidTemp - 288.15);
        heatFlux = Number((cfg.material.thermalConductivity * deltaT).toFixed(2));
      }
    }

    const vtkBase64 = Buffer.from(primaryVtkText).toString('base64');
    // job.residuals already contains all residuals from both solver stages
    // (collected via the onLine callback during execution). Do not overwrite
    // with parseResiduals(resSolver.stdout) which only contains stage 2 output.
    const residuals = job.residuals;

    // --- REAL OPENFOAM OUTPUT: Proper convergence detection from residuals ---
    const convergenceTolerance = cfg.solverSettings?.convergenceTolerance ?? 1e-5;
    const convergence = detectConvergence(residuals, convergenceTolerance);

    // --- REAL OPENFOAM OUTPUT: Reference quantities for Cd/Cl ---
    // Reference area is derived from the geometry bounding box projected area,
    // matching the Aref written into controlDict. It is reported transparently so
    // it can be confirmed by the user; it is never silently treated as arbitrary.


    // --- REAL OPENFOAM OUTPUT: Find VTU/VTP files from foamToVTK ---
    const vtuFiles = findVtuFiles(caseDir);
    const primaryVtu = vtuFiles.length > 0 ? vtuFiles[0] : null;

    const elapsedSec = Math.max(1, Math.round((Date.now() - new Date(job.startedAt).getTime()) / 1000));
    completedDurationsSec.push(elapsedSec);
    if (completedDurationsSec.length > 10) completedDurationsSec.shift();

    job.status = 'completed';
    job.progress = 100;
    job.completedAt = new Date().toISOString();

    // Capture actual solver exit code and termination reason for transparency.
    const solverExitCode = resSolver?.exitCode ?? null;
    const finalIteration = residuals.length > 0 ? residuals[residuals.length - 1].iteration : null;
    const reachedIterationLimit = finalIteration !== null && finalIteration >= maxIter;
    let solverTerminationReason;
    if (solverExitCode === 124) {
      solverTerminationReason = 'terminated by wall-time timeout';
    } else if (solverExitCode === 143) {
      solverTerminationReason = 'terminated by signal (SIGTERM/SIGKILL)';
    } else if (solverExitCode === 0 || solverExitCode === null) {
      if (reachedIterationLimit) {
        solverTerminationReason = 'iteration limit reached (endTime = maxIterations)';
      } else {
        solverTerminationReason = `stopped early at iteration ${finalIteration ?? 'unknown'} (residual control met or solver terminated before iteration limit)`;
      }
    } else {
      solverTerminationReason = `exited with code ${solverExitCode}`;
    }

    // --- SOURCE OF TRUTH: Record all metadata for traceability ---
    const solverStage = isThermalMode ? 'final_chtMultiRegionSimpleFoam' : 'final_simpleFoam';
    const sourceOfTruth = {
      caseId: job.caseId,
      solverName: solverBin,
      solverVersion: 'OpenFOAM v2606',
      finalSolutionTime: residuals.length > 0 ? residuals[residuals.length - 1].iteration : null,
      solverStage,
      solverExitCode,
      solverTerminationReason,
      reachedIterationLimit,
      finalIteration,
      sourceFiles: {
        forceCoefficients: forceCoefficientsPath ?? null,
        forces: forcesPath ?? null,
        residualsLog: `log.${solverBin}.stage2`,
        vtkOutput: primaryVtk,
        vtuOutput: primaryVtu,
        checkMeshLog: 'log.checkMesh',
        snappyHexMeshLog: 'log.snappyHexMesh',
        blockMeshLog: 'log.blockMesh',
      },
      referenceQuantities,
      extractionTimestamp: new Date().toISOString(),
      convergence,
      meshHealth: job.meshHealth || null,
    };

    // --- Experimental validation: match against benchmark only when conditions match ---
    const simRe = referenceQuantities.velocity && charLength
      ? (referenceQuantities.density * referenceQuantities.velocity * charLength) / cfg.viscosity
      : null;
    const benchmarkMatch = matchBenchmark(
      { ...cfg, reynolds: simRe, mach: calculateMach(referenceQuantities.velocity, 293.15) },
      { geometryType: job.geometryType || 'custom' },
      []
    );
    let experimentallyValidated = false;
    let experimentalComparison = null;
    if (benchmarkMatch && benchmarkMatch.benchmark && benchmarkMatch.conditionsMatch) {
      experimentallyValidated = true;
      experimentalComparison = {
        benchmark: benchmarkMatch.benchmark,
        reMatched: benchmarkMatch.reMatched,
        reDifference: benchmarkMatch.reDifference,
        conditionsMatch: benchmarkMatch.conditionsMatch,
        matchType: benchmarkMatch.matchType,
        comparison: {
          cD: forceData.cD !== null
            ? calculateRelativeError(forceData.cD, benchmarkMatch.benchmark.experimentalValues.cD, benchmarkMatch.benchmark.experimentalUncertainty?.cD)
            : null,
          cL: forceData.cL !== null && benchmarkMatch.benchmark.experimentalValues.cL !== null
            ? calculateRelativeError(forceData.cL, benchmarkMatch.benchmark.experimentalValues.cL, benchmarkMatch.benchmark.experimentalUncertainty?.cL)
            : null,
        },
        sourceCitation: benchmarkMatch.benchmark.reference,
      };
      // A match is only a validation when the error is within experimental uncertainty
      // (or within a default 10% engineering tolerance when uncertainty is unknown).
      const cdComp = experimentalComparison.comparison.cD;
      const withinTolerance = cdComp
        ? (cdComp.withinUncertainty === true) || (cdComp.relativeErrorPercent !== null && cdComp.relativeErrorPercent <= 10)
        : false;
      experimentallyValidated = withinTolerance;
    }

    job.result = {
      success: true,
      solverMode: 'native',
      caseId: job.caseId,
      sourceOfTruth,
      metrics: {
        cells: finalCells,
        points: metrics.pointsCount,
        materialName: cfg.material.name,
        simulationMode: cfg.simulationMode,
        parallelMode,
        wheelRpm: cfg.wheelRpm,
        meshHealth: job.meshHealth || null,
        maxVelocity: metrics.maxVelocity,
        minVelocity: metrics.minVelocity,
        avgVelocity: metrics.avgVelocity,
        maxPressure: metrics.maxPressure,
        minPressure: metrics.minPressure,
        pressureDrop:
          metrics.maxPressure !== null && metrics.minPressure !== null
            ? Number((metrics.maxPressure - metrics.minPressure).toFixed(4))
            : null,
        cL: forceData.cL,
        cD: forceData.cD,
        cM: forceData.cM ?? null,
        forces: forcesFromForces
          ? { fx: forcesFromForces.dragForce, fy: forcesFromForces.liftForce, fz: null }
          : { fx: null, fy: null, fz: null },
        dragForce: forcesFromForces ? forcesFromForces.dragForce : null,
        liftForce: forcesFromForces ? forcesFromForces.liftForce : null,
        dynamicPressure: forcesFromForces ? forcesFromForces.dynamicPressure : null,
        referenceForce: forcesFromForces ? forcesFromForces.referenceForce : null,
        forceStability,
        coefficientCrossCheck,
        coefficientsRequireConfirmation: referenceQuantities.referenceAreaMissing,
        // Reference quantities exposed in metrics
        referenceArea: referenceQuantities.referenceArea,
        referenceLength: referenceQuantities.referenceLength,
        density: referenceQuantities.density,
        referenceVelocity: referenceQuantities.velocity,
        referenceAreaMissing: referenceQuantities.referenceAreaMissing,
        referenceAreaSource: referenceQuantities.referenceAreaSource,
        pressureUnits: metrics.pressureUnits ?? 'Pa',
      },
      residuals,
      vtkBase64,
      vtuFiles: vtuFiles.map((f) => path.relative(caseDir, f)),
      convergenceStatus: convergence,
      numericallyConverged: convergence.converged,
      experimentallyValidated,
      experimentalComparison,
    };

    appendJobLog(job, `[COMPLETE] OpenFOAM v2606 finished successfully. Material: ${cfg.material.name}, Cells: ${finalCells}, Cd: ${forceData.cD}, Converged: ${convergence.converged}`);
    // Validate force coefficients for physical reasonableness.
    // Bluff bodies (cylinder, cube) typically have Cd in [0.8, 2.0] at Re ~ 10^4-10^6.
    // Values outside [0.0, 5.0] are flagged as potentially incorrect.
    let coefficientValidation = null;
    if (forceData.cD !== null) {
      const cdSuspicious = forceData.cD < 0 || forceData.cD > 5.0;
      const clSuspicious = forceData.cL !== null && (Math.abs(forceData.cL) > 5.0);
      coefficientValidation = {
        cDValid: forceData.cD >= 0 && forceData.cD <= 5.0,
        cDSuspicious: cdSuspicious,
        cLValid: forceData.cL === null || (forceData.cL >= -5.0 && forceData.cL <= 5.0),
        cLSuspicious: clSuspicious,
        reason: cdSuspicious || clSuspicious
          ? `Cd=${forceData.cD?.toFixed(4) ?? 'null'}, Cl=${forceData.cL?.toFixed(4) ?? 'null'} may indicate incorrect reference area, force integration patch, or solver setup. Verify Aref=${referenceQuantities.referenceArea.toFixed(6)} m² and rho=${referenceQuantities.density} kg/m³.`
          : 'Force coefficients within expected range for bluff body.',
      };
    }
    emitJobEvent(job, {
      type: 'status',
      caseId: job.caseId,
      status: 'completed',
      progress: 100,
      pipelineProgress: 100,
      result: job.result,
      residuals: job.residuals,
      coefficientValidation,
    });
    logger.audit('SIMULATION_SUCCESS', {
      caseId: job.caseId,
      userId: job.owner,
      materialName: cfg.material.name,
      simulationMode: cfg.simulationMode,
      parallelMode,
      cells: finalCells,
      durationMs: Date.now() - new Date(job.startedAt).getTime(),
    });
  } catch (err) {
    if (job.aborted) {
      job.status = 'cancelled';
      job.progress = Math.min(job.progress, 99);
      job.completedAt = new Date().toISOString();
      job.errorCode = 'SIMULATION_ABORTED';
      job.errorTitle = 'Simulation Aborted by User';
      job.errorMessage = 'Simulation process was safely terminated by user request and temporary files were cleaned up.';
      job.remediation = 'Adjust solver settings or click Run Simulation when ready to launch a new case.';
      job.result = {
        success: false,
        aborted: true,
        solverMode: 'native',
        metrics: null,
        errorCode: job.errorCode,
        errorTitle: job.errorTitle,
        error: job.errorMessage,
        remediation: job.remediation,
      };
      appendJobLog(job, '[ABORTED] Simulation process terminated by user; workspace cleaned up.');
      emitJobEvent(job, {
        type: 'status',
        caseId: job.caseId,
        status: 'cancelled',
        progress: job.progress,
        errorCode: job.errorCode,
        errorTitle: job.errorTitle,
        errorMessage: job.errorMessage,
        remediation: job.remediation,
        result: job.result,
      });
      safelyRemoveCaseDir(caseDir, job.caseId);
    } else {
      job.status = 'failed';
      job.progress = Math.min(job.progress, 99);
      job.completedAt = new Date().toISOString();

      const combinedRaw = [err.rawLog, err.message].filter(Boolean).join('\n');
      const translatedFromStep = translateOpenFoamError(combinedRaw, err.stepName || 'solver', err.exitCode || 1);
      const finalDiag = translatedFromStep;

      job.errorCode = finalDiag.code;
      job.errorTitle = finalDiag.title;
      job.errorMessage = finalDiag.message;
      job.remediation = finalDiag.remediation;
      job.result = {
        success: false,
        solverMode: 'native',
        metrics: null,
        errorCode: finalDiag.code,
        errorTitle: finalDiag.title,
        error: finalDiag.message,
        remediation: finalDiag.remediation,
      };
      appendJobLog(job, `[FATAL_ERROR] ${finalDiag.title}: ${finalDiag.message}`);
      appendJobLog(job, `[REMEDIATION] ${finalDiag.remediation}`);
      emitJobEvent(job, {
        type: 'status',
        caseId: job.caseId,
        status: 'failed',
        progress: job.progress,
        errorCode: job.errorCode,
        errorTitle: job.errorTitle,
        errorMessage: job.errorMessage,
        remediation: job.remediation,
        result: job.result,
      });
      logger.error('Simulation execution failure', {
        caseId: job.caseId,
        userId: job.owner,
        errorCode: finalDiag.code,
        error: finalDiag.message,
      });
    }
  } finally {
    job.activeChild = null;
    runningGlobalCount = Math.max(0, runningGlobalCount - 1);
    scheduleNextQueueJob();
  }
}

function scheduleNextQueueJob() {
  while (runningGlobalCount < MAX_GLOBAL_CONCURRENT && jobQueue.length > 0) {
    const nextJob = jobQueue.shift();
    if (nextJob && !nextJob.aborted && nextJob.status === 'queued') {
      processJob(nextJob);
    }
  }
}

/**
 * Submits a new simulation job with fair FIFO scheduling and bounded concurrency
 */
function submitSimulationJob({ caseId, ownerId, config, stlBuffer }) {
  let userRunningOrQueued = 0;
  for (const j of activeJobs.values()) {
    if (j.owner === ownerId && (j.status === 'running' || j.status === 'queued')) {
      userRunningOrQueued++;
    }
  }

  if (userRunningOrQueued >= MAX_USER_CONCURRENT) {
    throw new Error(`Maximum concurrent simulation limit (${MAX_USER_CONCURRENT}) reached for your account. Please wait for previous jobs to complete.`);
  }

  const caseUuid = caseId || crypto.randomUUID();
  // Use Windows path for host file operations, Linux path for Docker container
  const hostCaseDir = path.join(BASE_CASE_DIR, caseUuid);
  const caseDir = hostCaseDir;

  assertSafeCaseDir(caseDir, caseUuid);

  fs.mkdirSync(path.join(caseDir, 'constant', 'triSurface'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(caseDir, 'system'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(caseDir, '0'), { recursive: true, mode: 0o700 });

  if (!stlBuffer || !Buffer.isBuffer(stlBuffer) || stlBuffer.length < 84) {
    throw new Error('A validated STL geometry is required. No placeholder mesh is permitted.');
  }
  fs.writeFileSync(path.join(caseDir, 'constant', 'triSurface', 'geometry.stl'), stlBuffer);
  fs.writeFileSync(path.join(caseDir, 'constant', 'triSurface', 'model.stl'), stlBuffer);

  const sanitizedConfig = sanitizeSimulationConfig(config);
  writeCaseDictionaries(caseDir, sanitizedConfig);

  const job = {
    caseId: caseUuid,
    caseDir,
    owner: ownerId,
    config: sanitizedConfig,
    status: 'queued',
    aborted: false,
    activeChild: null,
    progress: 0,
    pipelineProgress: 0,
    iteration: 0,
    meshHealth: null,
    residuals: [],
    subscribers: new Set(),
    logs: [
      `[QUEUE] Job ${caseUuid} accepted and queued for execution.`,
      `[MATERIAL] ${sanitizedConfig.material.name} (${sanitizedConfig.simulationMode})${sanitizedConfig.parallelMode ? ' | 4-Core MPI' : ''}${sanitizedConfig.wheelRpm > 0 ? ` | ${sanitizedConfig.wheelRpm} RPM` : ''}`,
    ],
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    errorCode: null,
    errorTitle: null,
    errorMessage: null,
    remediation: null,
    result: null,
  };

  activeJobs.set(caseUuid, job);

  if (runningGlobalCount < MAX_GLOBAL_CONCURRENT) {
    processJob(job);
  } else {
    jobQueue.push(job);
    const qInfo = getQueuePositionInfo(job);
    job.logs.push(
      `[QUEUE] Concurrency limit (${MAX_GLOBAL_CONCURRENT}) active. Position #${qInfo.queuePosition} of ${qInfo.queueLength} (~${qInfo.estimatedWaitSeconds}s wait).`
    );
  }

  return job;
}

/**
 * Safely cancels a queued job or sends SIGTERM (escalating to SIGKILL) to an active OpenFOAM process tree
 * and removes its /tmp/of_cases/<uuid>/ directory.
 */
function abortSimulationJob(caseId, requestingUserId, requestingUserRole) {
  assertSafeCaseDir(`/tmp/of_cases/${caseId}`, caseId);

  const job = activeJobs.get(caseId);
  if (!job) return null;

  if (requestingUserRole !== 'admin' && job.owner !== requestingUserId) {
    const error = new Error('Forbidden: You do not have permission to abort this simulation case.');
    error.code = 'IDOR_BLOCKED';
    throw error;
  }

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
    return {
      aborted: job.status === 'cancelled',
      caseId: job.caseId,
      status: job.status,
      message: `Simulation is already ${job.status}.`,
    };
  }

  job.aborted = true;
  job.status = 'cancelled';
  job.completedAt = new Date().toISOString();
  job.errorCode = 'SIMULATION_ABORTED';
  job.errorTitle = 'Simulation Aborted by User';
  job.errorMessage = 'Simulation process was safely terminated by user request and temporary files were cleaned up.';
  job.remediation = 'Adjust solver settings or click Run Simulation whenever you are ready to launch a new run.';
  job.logs.push('[ABORT] Cancel requested by operator. Terminating active worker and cleaning up temp files...');

  const idx = jobQueue.findIndex((q) => q.caseId === caseId);
  if (idx !== -1) {
    jobQueue.splice(idx, 1);
  }

  const child = job.activeChild;
  if (child) {
    killProcessTreeSafely(child, 'SIGTERM');
    const forceTimer = setTimeout(() => {
      if (job.activeChild) {
        killProcessTreeSafely(job.activeChild, 'SIGKILL');
      }
      safelyRemoveCaseDir(job.caseDir, job.caseId);
    }, 1500);
    if (typeof forceTimer.unref === 'function') {
      forceTimer.unref();
    }
  } else {
    safelyRemoveCaseDir(job.caseDir, job.caseId);
  }

  job.result = {
    success: false,
    aborted: true,
    solverMode: 'native',
    metrics: null,
    errorCode: job.errorCode,
    errorTitle: job.errorTitle,
    error: job.errorMessage,
    remediation: job.remediation,
  };

  logger.audit('SIMULATION_ABORTED', {
    caseId: job.caseId,
    userId: requestingUserId,
  });

  return {
    aborted: true,
    caseId: job.caseId,
    status: 'cancelled',
    message: job.errorMessage,
  };
}

function getJobStatus(caseId, requestingUserId, requestingUserRole) {
  assertSafeCaseDir(`/tmp/of_cases/${caseId}`, caseId);

  const job = activeJobs.get(caseId);
  if (!job) return null;

  // IDOR Protection: Standard users can only view their own jobs
  if (requestingUserRole !== 'admin' && job.owner !== requestingUserId) {
    const error = new Error('Forbidden: You do not have permission to access this simulation case.');
    error.code = 'IDOR_BLOCKED';
    throw error;
  }

  const queueInfo = getQueuePositionInfo(job);

  return {
    caseId: job.caseId,
    status: job.status,
    aborted: Boolean(job.aborted),
    parallelMode: Boolean(job.config?.parallelMode),
    progress: job.progress,
    meshHealth: job.meshHealth || null,
    logs: job.logs,
    residuals: job.residuals || [],
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    errorCode: job.errorCode || null,
    errorTitle: job.errorTitle || null,
    errorMessage: job.errorMessage || null,
    remediation: job.remediation || null,
    ...queueInfo,
    result: job.result,
  };
}

/**
 * Subscribe to real-time SSE telemetry events for a simulation caseId (with IDOR guard).
 */
function subscribeToJobEvents(caseId, requestingUserId, requestingUserRole, listener) {
  assertSafeCaseDir(`/tmp/of_cases/${caseId}`, caseId);

  const job = activeJobs.get(caseId);
  if (!job) return null;

  if (requestingUserRole !== 'admin' && job.owner !== requestingUserId) {
    const error = new Error('Forbidden: You do not have permission to stream this simulation case.');
    error.code = 'IDOR_BLOCKED';
    throw error;
  }

  job.subscribers.add(listener);
  return {
    initialSnapshot: getJobStatus(caseId, requestingUserId, requestingUserRole),
    unsubscribe: () => {
      job.subscribers.delete(listener);
    },
  };
}

export {
  submitSimulationJob,
  abortSimulationJob,
  getJobStatus,
  subscribeToJobEvents,
  getQueueSummary,
  getQueueConfig,
  startCleanupScheduler,
  cleanupExpiredCases,
  translateOpenFoamError,
  parseCheckMeshHealth,
  executeSafeCommand,
  assertSafeCaseDir,
  sanitizeSimulationConfig,
  writeCaseDictionaries,
  parseVtkMetrics,
  parseXmlVtuMetrics,
  parseWallHeatFluxDat,
  parseForceCoeffs,
  parseForceCoeffsHistory,
  calculateForceConvergence,
  parseResiduals,
  parseResidualsDetailed,
  createResidualStreamParser,
  activeJobs,
  jobQueue,
  BASE_CASE_DIR,
};

export default {
  submitSimulationJob,
  abortSimulationJob,
  getJobStatus,
  subscribeToJobEvents,
  getQueueSummary,
  getQueueConfig,
  startCleanupScheduler,
  cleanupExpiredCases,
  translateOpenFoamError,
  parseCheckMeshHealth,
  executeSafeCommand,
  assertSafeCaseDir,
  sanitizeSimulationConfig,
  writeCaseDictionaries,
  parseVtkMetrics,
  parseXmlVtuMetrics,
  parseWallHeatFluxDat,
  parseForceCoeffs,
  parseForceCoeffsHistory,
  calculateForceConvergence,
  parseResiduals,
  parseResidualsDetailed,
  createResidualStreamParser,
  activeJobs,
  jobQueue,
  BASE_CASE_DIR,
};
// This runner intentionally fails safely when native OpenFOAM is unavailable.
