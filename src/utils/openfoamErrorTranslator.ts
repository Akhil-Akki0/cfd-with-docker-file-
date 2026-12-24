export interface TranslatedOpenFoamError {
  code: string;
  title: string;
  message: string;
  remediation: string;
  detailExcerpt?: string;
  fixActions?: Array<{
    label: string;
    action: string;
    description: string;
  }>;
}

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

export function translateOpenFoamError(rawLog = '', stepName = 'solver', exitCode = null): TranslatedOpenFoamError {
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

  // 4. Floating Point Exception / Divergence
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

  // 5b. Continuity Errors / Divergence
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

export default {
  translateOpenFoamError,
};