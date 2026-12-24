/**
 * OpenFOAM Pre-Flight Validation, Fatal Log Translation & 24h Disk Cleanup
 *
 * DEVELOPED by Akhil.A gmail :- akkedu01@gmail.com
 */

import fs from 'fs';
import path from 'path';
import logger from './logger.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_CASE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

function sanitizeLogExcerpt(raw = '') {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/\/tmp\/of_cases\/[0-9a-f-]+/gi, '/of_case')
    .replace(/\/home\/[^\s/:]+/gi, '/home/[user]')
    .replace(/[\r\0]+/g, '')
    .trim();
}

function extractFoamFatalDetail(rawLog = '') {
  const match = rawLog.match(/FOAM FATAL (?:IO )?ERROR:?\s*([\s\S]{1,500})/i);
  if (!match) return '';
  const lines = match[1]
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('From function') && !l.startsWith('in file'))
    .slice(0, 3);
  return sanitizeLogExcerpt(lines.join(' | ')).slice(0, 260);
}

/**
 * Translates raw OpenFOAM / MPI / meshing stdout & stderr logs into clear,
 * actionable engineering error messages without exposing host paths.
 */
function translateOpenFoamError(rawLog = '', stepName = 'solver', exitCode = null) {
  const text = typeof rawLog === 'string' ? rawLog : String(rawLog || '');
  const fatalDetail = extractFoamFatalDetail(text);

  // 1. User-initiated abort / termination
  if (
    exitCode === 130 ||
    exitCode === 143 ||
    /aborted by user|cancelled by user|simulation cancelled/i.test(text)
  ) {
    return {
      code: 'SIMULATION_ABORTED',
      title: 'Simulation Aborted',
      message: 'Simulation process was safely terminated by user request and temporary files were cleaned up.',
      remediation: 'Adjust solver parameters or click Run Simulation whenever you are ready to launch a new run.',
      detailExcerpt: '',
    };
  }

  // 2. Execution timeout
  if (exitCode === 124 || /timed out after/i.test(text)) {
    return {
      code: 'EXECUTION_TIMEOUT',
      title: 'Solver Execution Timed Out',
      message: `OpenFOAM step "${stepName}" exceeded the maximum execution wall-time limit.`,
      remediation: 'Enable 4-Core MPI Parallel Execution, choose a coarser mesh resolution, or reduce maxIterations.',
      detailExcerpt: fatalDetail,
    };
  }

  // 3. Missing OpenFOAM / MPI binary or unsourced bashrc
  if (
    /command not found|not available|no such file or directory.*openfoam|missing required openfoam/i.test(text) ||
    /(blockMesh|snappyHexMesh|checkMesh|simpleFoam|chtMultiRegionSimpleFoam|decomposePar|mpirun|reconstructPar|foamToVTK):\s*not found/i.test(text)
  ) {
    return {
      code: 'OPENFOAM_UNAVAILABLE',
      title: 'OpenFOAM v2606 Environment Unavailable',
      message: `Required OpenFOAM binary is missing or not sourced on PATH during "${stepName}".`,
      remediation: 'For this project, rebuild and run with `docker compose up --build` so the backend includes OpenCFD v2606. For direct npm run dev, install openfoam2606-default, source /usr/lib/openfoam/openfoam2606/etc/bashrc, and confirm /readyz returns HTTP 200.',
      detailExcerpt: sanitizeLogExcerpt(text).slice(0, 220),
    };
  }

  // 4. Floating Point Exception / Divergence / Continuity Errors
  if (/floating point exception|sigfpe|fpe trap|nan detected|div\([^)]+\)\s*=\s*nan/i.test(text)) {
    return {
      code: 'FLOATING_POINT_EXCEPTION',
      title: 'Numerical Divergence (Floating Point Exception)',
      message: `The ${stepName} solver encountered a Floating Point Exception (NaN/Inf divergence) during field iteration.`,
      remediation: 'Lower inlet velocity, reduce target Courant CFL number, check STL watertightness, or verify solid thermal/viscosity inputs.',
      detailExcerpt: fatalDetail || 'Solver matrix residuals diverged to non-finite values.',
      fixActions: [
        {
          label: 'Auto-Enable 100-Step Upwind Stabilization & Lower Relaxation',
          action: 'auto_stabilize_upwind',
          description: 'Switches to upwind scheme for first 100 iterations, reduces pressure relaxation to 0.2, velocity to 0.5',
        },
      ],
    };
  }

  // 5. Courant Number blowup / Continuity error
  const courantMatch = text.match(/Courant Number\s*(?:mean:\s*[0-9.eE+-]+\s*)?max:\s*([0-9.eE+-]+)/i);
  const maxCourant = courantMatch ? parseFloat(courantMatch[1]) : 0;
  if (
    /Courant Number.*?(exceeded|limit|inf|nan)|time step continuity errors.*\b(nan|inf|1e\+[0-9]+)/i.test(text) ||
    (Number.isFinite(maxCourant) && maxCourant > 10)
  ) {
    return {
      code: 'COURANT_LIMIT_EXCEEDED',
      title: 'Courant Number (CFL) Limit Exceeded',
      message:
        Number.isFinite(maxCourant) && maxCourant > 10
          ? `Max Courant Number reached ${maxCourant.toExponential(2)}, causing pressure-velocity coupling instability.`
          : 'Courant Number or continuity residual exceeded stability bounds during solver coupling.',
      remediation: 'Reduce inlet velocity, set a lower CFL target (< 1.0), or refine prism boundary layer spacing.',
      detailExcerpt: fatalDetail,
      fixActions: [
        {
          label: 'Auto-Lower CFL to 0.5 & Enable Upwind Stabilization',
          action: 'auto_lower_cfl',
          description: 'Sets maxCo=0.5, enables 100-step upwind, reduces relaxation factors',
        },
      ],
    };
  }

  // 5b. Continuity Errors / Divergence (catches "continuity errors" without FPE)
  if (/continuity errors.*(diverg|nan|inf|explod)/i.test(text) || /time step continuity errors.*[0-9]+\.[0-9]+e\+[0-9]+/i.test(text)) {
    return {
      code: 'CONTINUITY_DIVERGENCE',
      title: 'Continuity Error Divergence',
      message: 'Pressure-velocity coupling diverged — continuity residuals exploded during SIMPLE iterations.',
      remediation: 'Solver diverged due to steep pressure gradients or sharp edges.',
      detailExcerpt: fatalDetail || 'Continuity residual grew exponentially.',
      fixActions: [
        {
          label: 'Auto-Enable 100-Step Upwind Stabilization & Lower Relaxation',
          action: 'auto_stabilize_upwind',
          description: 'Switches to upwind scheme for first 100 iterations, reduces pressure relaxation to 0.2, velocity to 0.5',
        },
      ],
    };
  }

  // 6. MPI / Parallel Decomposition Failures
  if (
    stepName === 'decomposePar' ||
    stepName === 'reconstructPar' ||
    stepName === 'mpirun' ||
    /MPI_ABORT|not enough slots available|OpenRTE|PMIx|error in decomposePar|scotch/i.test(text)
  ) {
    return {
      code: 'MPI_EXECUTION_FAILED',
      title: 'MPI Parallel Execution Failed',
      message: `Parallel domain decomposition or 4-core MPI execution failed at step "${stepName}".`,
      remediation:
        'Verify OpenMPI and Scotch decomposition libraries are installed with 4 available CPU slots, or toggle off Multi-Core MPI mode for single-core execution.',
      detailExcerpt: fatalDetail || sanitizeLogExcerpt(text).slice(-240),
    };
  }

  // 7. snappyHexMesh / STL bounds / locationInMesh failures
  if (
    stepName === 'snappyHexMesh' ||
    /locationInMesh|Cannot find location in mesh|triSurfaceMesh|No surface intersections|Zero-sized cell/i.test(text)
  ) {
    return {
      code: 'MESH_GENERATION_FAILED',
      title: 'Surface Meshing Error (snappyHexMesh)',
      message: 'snappyHexMesh could not generate a valid volume mesh around the uploaded STL geometry.',
      remediation:
        'Ensure the STL mesh is watertight with consistent outward normals and fits comfortably inside the [-2, 4] x [-2, 2] x [-2, 2] meter domain.',
      detailExcerpt: fatalDetail || sanitizeLogExcerpt(text).slice(-240),
    };
  }

  // 8. checkMesh failures - Max skewness > 4
  const skewnessMatch = text.match(/Max skewness\s*=\s*([0-9.eE+-]+)/i);
  const maxSkewness = skewnessMatch ? parseFloat(skewnessMatch[1]) : 0;
  if (
    stepName === 'checkMesh' ||
    /Failed\s+[0-9]+\s+mesh checks|cells:\s*0\b|invalid or non-positive cell count/i.test(text) ||
    (Number.isFinite(maxSkewness) && maxSkewness > 4)
  ) {
    return {
      code: 'CHECK_MESH_FAILED',
      title: 'Mesh Quality Verification Failed (checkMesh)',
      message:
        Number.isFinite(maxSkewness) && maxSkewness > 4
          ? `Mesh cells are overly distorted around thin features (Max skewness = ${maxSkewness.toFixed(2)} > 4).`
          : 'checkMesh detected zero valid cells or excessive non-orthogonality / skewness in the generated mesh.',
      remediation: 'Re-export the STL with clean manifold triangles and avoid ultra-thin sharp slivers smaller than the base cell size.',
      detailExcerpt: fatalDetail || sanitizeLogExcerpt(text).slice(-240),
      fixActions: [
        {
          label: 'Increase Surface Refinement Level (+1)',
          action: 'increase_surface_refinement',
          description: 'Increases snappyHexMesh surface refinement level by 1 to better resolve thin features',
        },
        {
          label: 'Enable Feature Edge Refinement (Level 3)',
          action: 'enable_feature_refinement',
          description: 'Activates explicit feature edge extraction and refinement for sharp edges',
        },
      ],
    };
  }

  // 9. Explicit FOAM FATAL ERROR / FOAM FATAL IO ERROR
  if (/FOAM FATAL (?:IO )?ERROR/i.test(text)) {
    const isIOError = /FOAM FATAL IO ERROR/i.test(text);
    return {
      code: 'FOAM_FATAL_ERROR',
      title: `FOAM FATAL ${isIOError ? 'IO ' : ''}ERROR (${stepName})`,
      message: fatalDetail
        ? `OpenFOAM reported a fatal ${isIOError ? 'I/O ' : ''}error in "${stepName}": ${fatalDetail}`
        : `OpenFOAM reported a fatal ${isIOError ? 'I/O ' : ''}error while executing "${stepName}".`,
      remediation: isIOError
        ? 'Missing or mismatched boundary condition patch name. Check 0/ directory patch names match constant/polyMesh/boundary.'
        : 'Check patch boundaries, STL geometry alignment, and solver dictionary settings before re-running.',
      detailExcerpt: fatalDetail,
      fixActions: isIOError
        ? [
            {
              label: 'Auto-Regenerate 0/ Boundary Files',
              action: 'auto_regenerate_boundary_files',
              description: 'Regenerates all 0/ field files (U, p, k, omega, nut) with correct patch names from mesh',
            },
          ]
        : [],
    };
  }

  // 10. Generic failure
  const cleanSummary = sanitizeLogExcerpt(text).split('\n').slice(-4).join(' ').slice(0, 260);
  return {
    code: 'SOLVER_EXECUTION_FAILED',
    title: `OpenFOAM Step Failed (${stepName})`,
    message: cleanSummary || `OpenFOAM step "${stepName}" exited unexpectedly (code ${exitCode ?? 'unknown'}).`,
    remediation: 'Inspect Developer Diagnostic Details below for the exact solver stdout/stderr trace.',
    detailExcerpt: cleanSummary,
  };
}

/**
 * Inspects persisted log.* files inside a case directory to surface the most specific OpenFOAM fatal diagnostic.
 */
function inspectCaseLogsForErrors(caseDir, preferredStep = 'solver') {
  const orderedLogs = [
    { file: 'log.chtMultiRegionSimpleFoam', step: 'chtMultiRegionSimpleFoam' },
    { file: 'log.simpleFoam', step: 'simpleFoam' },
    { file: 'log.reconstructPar', step: 'reconstructPar' },
    { file: 'log.decomposePar', step: 'decomposePar' },
    { file: 'log.checkMesh', step: 'checkMesh' },
    { file: 'log.snappyHexMesh', step: 'snappyHexMesh' },
    { file: 'log.blockMesh', step: 'blockMesh' },
    { file: 'log.foamToVTK', step: 'foamToVTK' },
  ];

  const resolvedCase = path.resolve(caseDir);
  for (const item of orderedLogs) {
    const candidate = path.resolve(resolvedCase, item.file);
    if (!candidate.startsWith(resolvedCase + path.sep) || !fs.existsSync(candidate)) continue;
    try {
      const content = fs.readFileSync(candidate, 'utf8');
      if (
        /FOAM FATAL|floating point exception|SIGFPE|Courant Number.*exceeded|Failed\s+[0-9]+\s+mesh checks|MPI_ABORT/i.test(
          content
        )
      ) {
        return translateOpenFoamError(content, item.step, 1);
      }
    } catch {
      // Ignore transient log read errors
    }
  }

  return translateOpenFoamError('', preferredStep, 1);
}

/**
 * Safely deletes expired /tmp/of_cases/<uuid>/ directories older than maxAgeMs (default 24 hours).
 * Never removes symlinks, non-UUID directories, or currently running/queued cases.
 */
function cleanupExpiredCases({
  baseDir = '/tmp/of_cases',
  maxAgeMs = DEFAULT_CASE_MAX_AGE_MS,
  nowMs = Date.now(),
  protectedCaseIds = new Set(),
} = {}) {
  const result = { scanned: 0, deleted: [], skipped: 0 };
  const resolvedBase = path.resolve(baseDir);

  if (!fs.existsSync(resolvedBase)) {
    return result;
  }

  let entries;
  try {
    entries = fs.readdirSync(resolvedBase, { withFileTypes: true });
  } catch (err) {
    logger.warn('Failed to scan temporary OpenFOAM case directory for cleanup', {
      error: err.message,
    });
    return result;
  }

  for (const entry of entries) {
    result.scanned++;
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      result.skipped++;
      continue;
    }
    if (!UUID_REGEX.test(entry.name) || protectedCaseIds.has(entry.name)) {
      result.skipped++;
      continue;
    }

    const candidate = path.resolve(resolvedBase, entry.name);
    if (!candidate.startsWith(resolvedBase + path.sep)) {
      result.skipped++;
      continue;
    }

    try {
      const stat = fs.statSync(candidate);
      const ageMs = nowMs - stat.mtimeMs;
      if (ageMs >= maxAgeMs) {
        fs.rmSync(candidate, { recursive: true, force: true });
        result.deleted.push(entry.name);
      } else {
        result.skipped++;
      }
    } catch (err) {
      logger.warn('Failed to remove expired simulation case directory', {
        caseId: entry.name,
        error: err.message,
      });
      result.skipped++;
    }
  }

  if (result.deleted.length > 0) {
    logger.info('Completed scheduled /tmp/of_cases cleanup', {
      deletedCount: result.deleted.length,
      maxAgeHours: Number((maxAgeMs / (60 * 60 * 1000)).toFixed(1)),
    });
  }

  return result;
}

/**
 * Stateful incremental parser for OpenFOAM solver residual stdout lines.
 * Tracks Time = <iter> blocks and extracts Ux, Uy, Uz, p, p_rgh, k, omega, h.
 */
function createResidualStreamParser() {
  let currentIter = 0;
  let activePoint = null;
  const points = [];

  const finalizePoint = (pt) => {
    if (!pt) return null;
    const hasAnyField =
      pt.Ux !== undefined ||
      pt.Uy !== undefined ||
      pt.Uz !== undefined ||
      pt.p !== undefined ||
      pt.k !== undefined ||
      pt.omega !== undefined;
    if (!hasAnyField) return null;
    return {
      iteration: pt.iteration,
      ...(pt.Ux !== undefined ? { Ux: pt.Ux, xMomentum: pt.Ux } : {}),
      ...(pt.Uy !== undefined ? { Uy: pt.Uy, yMomentum: pt.Uy } : {}),
      ...(pt.Uz !== undefined ? { Uz: pt.Uz } : {}),
      ...(pt.p !== undefined ? { p: pt.p, continuity: pt.p } : {}),
      ...(pt.k !== undefined ? { k: pt.k, kTurbulence: pt.k } : {}),
      ...(pt.omega !== undefined ? { omega: pt.omega, omegaDissipation: pt.omega } : {}),
      ...(pt.h !== undefined ? { h: pt.h } : {}),
    };
  };

  const pushLine = (rawLine) => {
    if (typeof rawLine !== 'string') return { completedPoint: null, updatedPoint: null };
    const line = rawLine.trim();
    if (!line) return { completedPoint: null, updatedPoint: null };

    if (line.startsWith('Time = ')) {
      const completedPoint = finalizePoint(activePoint);
      if (completedPoint) {
        points.push(completedPoint);
      }
      const parsedIter = parseInt(line.replace('Time = ', '').trim(), 10);
      currentIter = Number.isFinite(parsedIter) && parsedIter > 0 ? parsedIter : currentIter + 1;
      activePoint = { iteration: currentIter };
      return { completedPoint, updatedPoint: null };
    }

    const solveMatch = line.match(
      /Solving for (Ux|Uy|Uz|p_rgh|p|k|omega|h),\s*Initial residual = ([0-9.eE+-]+)/
    );
    if (solveMatch) {
      const rawField = solveMatch[1];
      const field = rawField === 'p_rgh' ? 'p' : rawField;
      const val = parseFloat(solveMatch[2]);
      if (!Number.isFinite(val) || val <= 0) {
        return { completedPoint: null, updatedPoint: null };
      }

      if (!activePoint) {
        currentIter = currentIter || 1;
        activePoint = { iteration: currentIter };
      }
      activePoint[field] = val;
      return { completedPoint: null, updatedPoint: finalizePoint(activePoint) };
    }

    return { completedPoint: null, updatedPoint: null };
  };

  const flush = () => {
    const completedPoint = finalizePoint(activePoint);
    if (completedPoint) {
      points.push(completedPoint);
      activePoint = null;
    }
    return [...points];
  };

  const getPoints = () => {
    const list = [...points];
    const current = finalizePoint(activePoint);
    if (current) list.push(current);
    return list;
  };

  return { pushLine, flush, getPoints };
}

function parseResidualsDetailed(stdoutLog = '') {
  if (!stdoutLog || typeof stdoutLog !== 'string') return [];
  const parser = createResidualStreamParser();
  const lines = stdoutLog.split('\n');
  for (const line of lines) {
    parser.pushLine(line);
  }
  return parser.flush();
}

/**
 * Parses OpenFOAM checkMesh stdout into a structured Mesh Health summary.
 */
function parseCheckMeshHealth(rawStdout = '') {
  const text = typeof rawStdout === 'string' ? rawStdout : String(rawStdout || '');
  const cellMatch = text.match(/cells:\s+([0-9]+)/i);
  const totalCells = cellMatch ? parseInt(cellMatch[1], 10) : 0;

  const nonOrthoMatch = text.match(
    /Mesh non-orthogonality\s+Max:\s*([0-9.eE+-]+)|Max non-orthogonality\s*=\s*([0-9.eE+-]+)/i
  );
  const rawNonOrtho = nonOrthoMatch ? parseFloat(nonOrthoMatch[1] || nonOrthoMatch[2]) : null;
  const maxNonOrthogonality = rawNonOrtho !== null && Number.isFinite(rawNonOrtho) ? Number(rawNonOrtho.toFixed(2)) : null;

  const skewMatch = text.match(/Max skewness\s*=\s*([0-9.eE+-]+)/i);
  const rawSkew = skewMatch ? parseFloat(skewMatch[1]) : null;
  const maxSkewness = rawSkew !== null && Number.isFinite(rawSkew) ? Number(rawSkew.toFixed(2)) : null;

  const failedChecksMatch = text.match(/Failed\s+([1-9]\d*)\s+mesh checks/i);
  let status = 'PASS';
  if (totalCells <= 0 || failedChecksMatch) {
    status = 'FAIL';
  } else if (
    (maxNonOrthogonality !== null && maxNonOrthogonality > 65) ||
    (maxSkewness !== null && maxSkewness > 4)
  ) {
    status = 'WARNING';
  }

  const summaryParts = [`${totalCells.toLocaleString()} cells`];
  if (maxNonOrthogonality !== null) summaryParts.push(`Max non-ortho ${maxNonOrthogonality}°`);
  if (maxSkewness !== null) summaryParts.push(`Max skewness ${maxSkewness}`);

  return {
    status,
    totalCells,
    maxNonOrthogonality,
    maxSkewness,
    summary: summaryParts.join(' · '),
  };
}

/**
 * Parses OpenFOAM forceCoeffs.dat (postProcessing/forceCoeffs/<time>/coefficient.dat)
 * into structured coefficient time series.
 *
 * OpenFOAM writes the column header as a commented line, e.g.
 *   #   time  Cd  Cl  Cm  Cd(f)  Cd(r) ...
 * followed by numeric rows starting with the time value. The parser accepts
 * either the commented header or positional inference (time, Cd, Cl, Cm, ...).
 * Returns null when no coefficient rows can be parsed (never a stale partial).
 */
function parseForceCoefficients(rawLog = '') {
  const text = typeof rawLog === 'string' ? rawLog : String(rawLog || '');
  const lines = text.split(/\r?\n/);
  const coefficients = [];
  let header = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // OpenFOAM writes the column header as a comment line.
    if (trimmed.startsWith('#')) {
      const commentTokens = trimmed.replace(/^#\s*/, '').split(/\s+/).map((t) => t.toLowerCase());
      if (!header && commentTokens.includes('time') && (commentTokens.includes('cd') || commentTokens.includes('cl'))) {
        header = commentTokens;
      }
      continue;
    }

    const tokens = trimmed.split(/\s+/);
    if (!header) {
      // Positional inference: first column is time, then Cd, Cl, Cm, ...
      if (tokens.length >= 3 && Number.isFinite(parseFloat(tokens[0]))) {
        header = ['time', 'cd', 'cl', 'cm', ...Array(Math.max(0, tokens.length - 4)).fill(null).map((_, i) => `col${i + 4}`)];
      } else {
        continue;
      }
    }

    const time = parseFloat(tokens[0]);
    if (!Number.isFinite(time)) continue;

    const get = (name) => {
      const idx = header.indexOf(name);
      return idx >= 0 && idx < tokens.length ? parseFloat(tokens[idx]) : null;
    };
    const cd = get('cd');
    const cl = get('cl');
    const cm = get('cm');

    coefficients.push({
      time,
      iteration: Math.round(time),
      cd: Number.isFinite(cd) ? cd : null,
      cl: Number.isFinite(cl) ? cl : null,
      cm: Number.isFinite(cm) ? cm : null,
    });
  }

  return coefficients.length > 0 ? coefficients : null;
}

/**
 * Returns the final (latest-time) force coefficient record from a coefficient.dat
 * file, or null when unavailable. This is the source-of-truth entry for Cd/Cl.
 */
function parseForceCoefficientsLast(rawLog = '') {
  const coefficients = parseForceCoefficients(rawLog);
  if (!coefficients || coefficients.length === 0) return null;
  return coefficients[coefficients.length - 1];
}

// Read the total Cd and Cl from OpenFOAM's forceCoeffs console output.
function createForceCoefficientStreamParser() {
  let iteration = null;
  let cd = null;
  return {
    pushLine(line) {
      const timeMatch = line.match(/^Time =\s*([\d.eE+-]+)/);
      if (timeMatch) {
        iteration = Number(timeMatch[1]);
        cd = null;
      }
      const cdMatch = line.match(/^\s*Cd:\s*([-+\d.eE]+)/);
      const clMatch = line.match(/^\s*Cl:\s*([-+\d.eE]+)/);
      if (cdMatch) cd = Number(cdMatch[1]);
      if (!clMatch || !Number.isFinite(cd) || !Number.isFinite(iteration)) return null;
      const cl = Number(clMatch[1]);
      if (!Number.isFinite(cl)) return null;
      const point = { iteration, cd, cl, timestamp: Date.now() };
      cd = null;
      return point;
    },
  };
}

/**
 * Independently recomputes Cd and Cl from the OpenFOAM forces.dat "Sum of forces"
 * Total vector and the reference quantities, to cross-check forceCoeffs output.
 *
 * Cd = Fdrag / (0.5 * density * velocity^2 * referenceArea)
 * Cl = Flift / (0.5 * density * velocity^2 * referenceArea)
 *
 * The drag/lift directions come from the controlDict coordinateSystem
 * (dragDir = e1, liftDir = e2 by default in this backend).
 */
function computeCoefficientsFromForces(forceVector, referenceQuantities) {
  const { density, velocity, referenceArea, referenceAreaMissing } = referenceQuantities || {};
  if (!forceVector || !Number.isFinite(forceVector[0]) || !Number.isFinite(forceVector[1])) {
    return null;
  }
  if (!Number.isFinite(density) || !Number.isFinite(velocity) || referenceArea == null || referenceArea <= 0) {
    return { dragForce: forceVector[0], liftForce: forceVector[1], cD: null, cL: null, referenceAreaMissing: true };
  }

  const dynamicPressure = 0.5 * density * velocity * velocity;
  const referenceForce = dynamicPressure * referenceArea;
  const cD = referenceForce > 0 ? forceVector[0] / referenceForce : null;
  const cL = referenceForce > 0 ? forceVector[1] / referenceForce : null;

  return {
    dragForce: forceVector[0],
    liftForce: forceVector[1],
    dynamicPressure,
    referenceForce,
    cD: Number.isFinite(cD) ? cD : null,
    cL: Number.isFinite(cL) ? cL : null,
    referenceAreaMissing: Boolean(referenceAreaMissing),
  };
}

/**
 * Parses OpenFOAM forces.dat (postProcessing/forces/0/forces.dat)
 * into force and moment time series.
 * Expected format: time fx fy fz mx my mz ...
 */
function parseForces(rawLog = '') {
  const text = typeof rawLog === 'string' ? rawLog : String(rawLog || '');
  const lines = text.split(/\r?\n/);
  const forces = [];
  let totalIndex = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const columns = trimmed.slice(1).trim().split(/\s+/);
      const index = columns.indexOf('total_x');
      if (columns[0].toLowerCase() === 'time' && index >= 0 &&
          columns[index + 1] === 'total_y' && columns[index + 2] === 'total_z') totalIndex = index;
      continue;
    }

    const tokens = trimmed.split(/\s+/);
    const time = parseFloat(tokens[0]);
    if (!Number.isFinite(time)) continue;
    if (totalIndex !== null) {
      const vector = tokens.slice(totalIndex, totalIndex + 3).map(Number);
      if (vector.length !== 3 || !vector.every(Number.isFinite)) continue;
      forces.push({ time, iteration: Math.round(time), fx: vector[0], fy: vector[1], fz: vector[2], mx: null, my: null, mz: null });
      continue;
    }

    forces.push({
      time,
      iteration: Math.round(time),
      fx: Number.isFinite(parseFloat(tokens[1])) ? parseFloat(tokens[1]) : null,
      fy: Number.isFinite(parseFloat(tokens[2])) ? parseFloat(tokens[2]) : null,
      fz: Number.isFinite(parseFloat(tokens[3])) ? parseFloat(tokens[3]) : null,
      mx: Number.isFinite(parseFloat(tokens[4])) ? parseFloat(tokens[4]) : null,
      my: Number.isFinite(parseFloat(tokens[5])) ? parseFloat(tokens[5]) : null,
      mz: Number.isFinite(parseFloat(tokens[6])) ? parseFloat(tokens[6]) : null,
    });
  }

  return forces;
}

/**
 * Detects whether the solver actually converged based on residual history.
 * Returns convergence status with supporting evidence.
 */
function detectConvergence(residuals, convergenceTolerance = 1e-5) {
  if (!residuals || residuals.length === 0) {
    return {
      converged: false,
      status: 'numerical_verification_only',
      reason: 'No residual data available to assess convergence.',
      maxContinuityResidual: null,
      maxMomentumResidual: null,
      maxEnergyResidual: null,
      iterationsCompleted: 0,
      tolerance: convergenceTolerance,
    };
  }

  const last = residuals[residuals.length - 1];
  const continuity = last.p ?? last.continuity ?? null;
  const momentum = last.Ux ?? last.xMomentum ?? last.Uy ?? last.yMomentum ?? null;
  const energy = last.h ?? last.k ?? last.kTurbulence ?? last.omegaDissipation ?? null;

  const continuityOk = continuity !== null && continuity <= convergenceTolerance;
  const momentumOk = momentum !== null && momentum <= convergenceTolerance;
  const energyOk = energy !== null && energy <= convergenceTolerance;

  // For incompressible flows (simpleFoam without energy equation), energy
  // residual may not be available. Convergence requires continuity and
  // momentum; energy is optional (if present, must also be below tolerance).
  const converged = continuityOk && momentumOk && (energy === null || energyOk);

  const missing = [];
  if (continuity === null) missing.push('continuity');
  if (momentum === null) missing.push('momentum');
  if (energy === null) missing.push('energy');

  return {
    converged,
    status: converged ? 'numerically_converged' : 'not_converged',
    reason: converged
      ? `All available residuals <= tolerance (${convergenceTolerance}) at final iteration.`
      : continuity === null
        ? 'Continuity residual not available in solver output.'
        : momentum === null
          ? 'Momentum residual not available in solver output.'
          : energy === null
            ? `Continuity=${continuity.toExponential(3)}, Momentum=${momentum ? momentum.toExponential(3) : 'N/A'}. Energy residual not available (incompressible flow). Tolerance: ${convergenceTolerance}.`
            : `Continuity=${continuity.toExponential(3)}, Momentum=${momentum ? momentum.toExponential(3) : 'N/A'}, Energy=${energy.toExponential(3)}. Tolerance: ${convergenceTolerance}.`,
    maxContinuityResidual: continuity,
    maxMomentumResidual: momentum,
    maxEnergyResidual: energy,
    iterationsCompleted: last.iteration ?? residuals.length,
    tolerance: convergenceTolerance,
    missingResiduals: missing.length > 0 ? missing : null,
  };
}

/**
 * Discovers XML VTU/VTP output files from foamToVTK in a case directory.
 * Returns paths relative to the case directory.
 */
function findVtuFiles(caseDir) {
  const vtuFiles = [];

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && (entry.name.endsWith('.vtu') || entry.name.endsWith('.vtp') || entry.name.endsWith('.vtm'))) {
        vtuFiles.push(fullPath);
      }
    }
  }

  walk(caseDir);
  return vtuFiles;
}

/**
 * Calculates reference quantities for Cd/Cl definitions.
 * Cd = Fdrag / (0.5 * density * velocity^2 * referenceArea)
 * Cl = Flift / (0.5 * density * velocity^2 * referenceArea)
 */
function calculateReferenceQuantities(config, geometry) {
  const density = config?.fluidDensity ?? config?.fluid?.density ?? 1.225;
  const velocity = config?.inletVelocity ?? 1.0;
  const referenceArea = config?.referenceArea ?? null;
  const referenceLength = config?.referenceLength ?? null;

  const dynamicPressure = 0.5 * density * velocity * velocity;
  const referenceForce = referenceArea ? dynamicPressure * referenceArea : null;

  return {
    density,
    velocity,
    referenceArea,
    referenceLength,
    dynamicPressure,
    referenceForce,
    cdFormula: 'Cd = Fdrag / (0.5 * density * velocity^2 * referenceArea)',
    clFormula: 'Cl = Flift / (0.5 * density * velocity^2 * referenceArea)',
    referenceAreaMissing: referenceArea === null,
  };
}

/**
 * Computes relative error vs experimental benchmark.
 */
function calculateRelativeError(simulated, experimental, experimentalUncertainty = null) {
  if (simulated === null || simulated === undefined || experimental === null || experimental === undefined) {
    return {
      difference: null,
      relativeErrorPercent: null,
      absoluteError: null,
      withinUncertainty: null,
    };
  }

  const difference = simulated - experimental;
  const absoluteError = Math.abs(difference);
  const denom = Math.abs(experimental);
  const relativeErrorPercent = denom > 1e-12 ? (absoluteError / denom) * 100 : null;

  let withinUncertainty = null;
  if (experimentalUncertainty !== null && experimentalUncertainty !== undefined) {
    withinUncertainty = absoluteError <= experimentalUncertainty;
  }

  return {
    difference: Number(difference.toFixed(6)),
    relativeErrorPercent: relativeErrorPercent !== null ? Number(relativeErrorPercent.toFixed(2)) : null,
    absoluteError: Number(absoluteError.toFixed(6)),
    withinUncertainty,
  };
}

/**
 * Matches a user simulation to a benchmark case based on geometry type,
 * Reynolds number, Mach number, and angle of attack.
 */
function matchBenchmark(simConfig, geometry, benchmarks) {
  if (!benchmarks || benchmarks.length === 0) return null;

  const simRe = simConfig?.reynolds ?? null;
  const simMach = simConfig?.mach ?? null;
  const simAoA = simConfig?.inletAngle ?? simConfig?.aoa ?? 0;
  const geomType = geometry?.geometryType ?? 'custom';

  // Exact geometry type match first
  const typeMatches = benchmarks.filter((b) => b.geometryType === geomType);

  if (typeMatches.length > 0) {
    // Among same geometry type, find closest Reynolds number match
    if (simRe !== null) {
      const sorted = [...typeMatches].sort((a, b) => {
        const da = Math.abs((a.reynolds ?? 0) - simRe);
        const db = Math.abs((b.reynolds ?? 0) - simRe);
        return da - db;
      });
      const best = sorted[0];
      const reTolerance = 0.5; // 50% tolerance for Re matching
      const reDiff = Math.abs((best.reynolds ?? 0) - simRe);
      const reMatchOk = simRe > 0 ? reDiff / simRe <= reTolerance : false;

      return {
        benchmark: best,
        reMatched: reMatchOk,
        reDifference: reDiff,
        conditionsMatch: reMatchOk,
        matchType: 'geometry_type_and_reynolds',
      };
    }
  }

  // No matching benchmark
  return {
    benchmark: null,
    reMatched: false,
    reDifference: null,
    conditionsMatch: false,
    matchType: 'no_match',
  };
}

export {
  DEFAULT_CASE_MAX_AGE_MS,
  sanitizeLogExcerpt,
  extractFoamFatalDetail,
  translateOpenFoamError,
  inspectCaseLogsForErrors,
  cleanupExpiredCases,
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
};

export default {
  DEFAULT_CASE_MAX_AGE_MS,
  sanitizeLogExcerpt,
  extractFoamFatalDetail,
  translateOpenFoamError,
  inspectCaseLogsForErrors,
  cleanupExpiredCases,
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
};
