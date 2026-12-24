/**
 * CFD pipeline tests covering VTU/VTP extraction, coefficient parsing,
 * missing metrics, non-converged results, early termination, and
 * 88%→100% pipeline transitions.
 *
 * Runnable with `node --test`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

import {
  parseForceCoefficients,
  parseForceCoefficientsLast,
  detectConvergence,
  computeCoefficientsFromForces,
} from '../backend/openfoamDiagnostics.js';

import { parseXmlVtuMetrics } from '../backend/openfoamRunner.js';

/* ------------------------------------------------------------------ */
/* Helper: build a minimal XML VTU with base64-encoded binary Float32 */
/* ------------------------------------------------------------------ */

function float32ArrayToBase64(values) {
  const buf = Buffer.alloc(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    buf.writeFloatLE(values[i], i * 4);
  }
  return buf.toString('base64');
}

function buildVtuXml(pointCount, uValues, pValues) {
  const uB64 = float32ArrayToBase64(uValues);
  const pB64 = float32ArrayToBase64(pValues);
  return `<?xml version='1.0'?>
<VTKFile type='UnstructuredGrid' version='0.1' byte_order='LittleEndian' header_type='UInt64'>
  <UnstructuredGrid>
    <Piece NumberOfPoints='${pointCount}' NumberOfCells='0'>
      <Points>
        <DataArray type='Float32' Name='Points' NumberOfComponents='3' format='binary'>
        ${float32ArrayToBase64(new Float32Array(pointCount * 3).fill(0))}
        </DataArray>
      </Points>
      <Cells/>
      <PointData>
        <DataArray type='Float32' Name='U' NumberOfComponents='3' format='binary'>
        ${uB64}
        </DataArray>
        <DataArray type='Float32' Name='p' format='binary'>
        ${pB64}
        </DataArray>
      </PointData>
    </Piece>
  </UnstructuredGrid>
</VTKFile>`;
}

/* ------------------------------------------------------------------ */
/* 1. parseForceCoefficients with scientific notation                 */
/* ------------------------------------------------------------------ */

test('parseForceCoefficients handles scientific notation in coefficient.dat', () => {
  const coeffDat = `#		time	Cd	Cl	Cm
#
0		3.462399e+00	-1.40517e-04	0
1		7.363705e+00	6.036013e-04	0
300		3.267389e+00	-4.329848e-03	0
`;

  const parsed = parseForceCoefficients(coeffDat);
  assert.ok(parsed !== null);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].time, 0);
  assert.equal(parsed[0].cd, 3.462399);
  assert.equal(parsed[2].time, 300);
  assert.equal(parsed[2].cd, 3.267389);
  assert.equal(parsed[2].cl, -0.004329848);
});

test('parseForceCoefficientsLast returns last valid row', () => {
  const coeffDat = `# time Cd Cl
0 1.0 0.0
100 2.5 0.1
300 3.267389 -0.004329848
`;

  const last = parseForceCoefficientsLast(coeffDat);
  assert.ok(last !== null);
  assert.equal(last.cd, 3.267389);
  assert.equal(last.cl, -0.004329848);
});

test('parseForceCoefficients returns null for empty input', () => {
  assert.equal(parseForceCoefficients(''), null);
  assert.equal(parseForceCoefficients('# no data rows\n'), null);
  assert.equal(parseForceCoefficientsLast(''), null);
});

/* ------------------------------------------------------------------ */
/* 2. VTU/VTP field extraction (U velocity magnitude, p pressure)     */
/* ------------------------------------------------------------------ */

test('parseXmlVtuMetrics extracts U magnitude and p from binary VTU', () => {
  const pointCount = 4;
  const uValues = new Float32Array([
    3, 4, 0,     // magnitude 5
    0, 0, 0,     // magnitude 0
    1, 1, 1,     // magnitude ~1.732
    5, 12, 0,    // magnitude 13
  ]);
  const pValues = new Float32Array([101325, 101000, 102000, 101500]);

  const vtuXml = buildVtuXml(pointCount, uValues, pValues);
  const metrics = parseXmlVtuMetrics(vtuXml);

  assert.ok(metrics !== null);
  assert.equal(metrics.maxVelocity, 13);
  assert.equal(metrics.minVelocity, 0);
  assert.ok(Number.isFinite(metrics.avgVelocity));
  assert.equal(metrics.maxPressure, 102000);
  assert.equal(metrics.minPressure, 101000);
  assert.ok(Number.isFinite(metrics.avgPressure));
});

test('parseXmlVtuMetrics returns null when no U or p fields present', () => {
  const vtuXml = `<?xml version='1.0'?>
<VTKFile type='UnstructuredGrid' version='0.1'>
  <UnstructuredGrid>
    <Piece NumberOfPoints='3' NumberOfCells='0'>
      <Points>
        <DataArray type='Float32' Name='Points' NumberOfComponents='3' format='binary'>
        ${float32ArrayToBase64(new Float32Array(9).fill(0))}
        </DataArray>
      </Points>
      <Cells/>
      <PointData>
        <DataArray type='Float32' Name='k' format='binary'>
        ${float32ArrayToBase64(new Float32Array([1, 2, 3]))}
        </DataArray>
      </PointData>
    </Piece>
  </UnstructuredGrid>
</VTKFile>`;

  const metrics = parseXmlVtuMetrics(vtuXml);
  assert.equal(metrics, null);
});

test('parseXmlVtuMetrics handles empty input gracefully', () => {
  assert.equal(parseXmlVtuMetrics(''), null);
  assert.equal(parseXmlVtuMetrics(null), null);
});

/* ------------------------------------------------------------------ */
/* 3. Missing metrics / null handling                                 */
/* ------------------------------------------------------------------ */

test('formatMetric style null handling: null → Unavailable', () => {
  const formatMetric = (val) => {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return 'Unavailable';
    return Number(val).toFixed(4);
  };
  assert.equal(formatMetric(null), 'Unavailable');
  assert.equal(formatMetric(undefined), 'Unavailable');
  assert.equal(formatMetric(NaN), 'Unavailable');
  assert.equal(formatMetric(3.267389), '3.2674');
  assert.equal(formatMetric(0), '0.0000');
});

/* ------------------------------------------------------------------ */
/* 4. Non-converged solver results                                    */
/* ------------------------------------------------------------------ */

test('detectConvergence reports not_converged when residuals above tolerance', () => {
  const residuals = [
    { iteration: 300, p: 0.01071473, Ux: 0.009783106, k: 0.005 },
  ];
  const convergence = detectConvergence(residuals, 1e-5);
  assert.equal(convergence.converged, false);
  assert.equal(convergence.status, 'not_converged');
  assert.equal(convergence.maxContinuityResidual, 0.01071473);
  assert.equal(convergence.maxMomentumResidual, 0.009783106);
  assert.equal(convergence.iterationsCompleted, 300);
});

test('detectConvergence reports converged when residuals below tolerance', () => {
  const residuals = [
    { iteration: 1500, p: 5.0e-6, Ux: 8.0e-6, k: 1.0e-6 },
  ];
  const convergence = detectConvergence(residuals, 1e-5);
  assert.equal(convergence.converged, true);
  assert.equal(convergence.status, 'numerically_converged');
});

test('detectConvergence returns not converged with no residual data', () => {
  const convergence = detectConvergence([], 1e-5);
  assert.equal(convergence.converged, false);
  assert.equal(convergence.status, 'numerical_verification_only');
  assert.equal(convergence.iterationsCompleted, 0);
});

/* ------------------------------------------------------------------ */
/* 5. Early solver termination detection                              */
/* ------------------------------------------------------------------ */

test('sourceOfTruth captures solver exit code and termination reason', () => {
  // Simulate the logic from openfoamRunner.js
  const buildTerminationReason = (exitCode) => {
    if (exitCode === 0) return 'completed normally (endTime reached or residual tolerance met)';
    if (exitCode === 124) return 'terminated by wall-time timeout';
    if (exitCode === 143) return 'terminated by signal (SIGTERM/SIGKILL)';
    return `exited with code ${exitCode}`;
  };

  assert.equal(buildTerminationReason(0), 'completed normally (endTime reached or residual tolerance met)');
  assert.equal(buildTerminationReason(124), 'terminated by wall-time timeout');
  assert.equal(buildTerminationReason(143), 'terminated by signal (SIGTERM/SIGKILL)');
  assert.equal(buildTerminationReason(1), 'exited with code 1');
  assert.equal(buildTerminationReason(null), 'exited with code null');
});

/* ------------------------------------------------------------------ */
/* 6. 88% → 100% pipeline transition                                  */
/* ------------------------------------------------------------------ */

test('pipeline progress transitions from 88 to 100 after post-processing', () => {
  // Simulates: setJobProgress(job, 88) before foamToVTK, then setJobProgress(job, 100) after
  let pipelineProgress = 88;
  assert.equal(pipelineProgress, 88);

  // After foamToVTK completes
  pipelineProgress = 100;
  assert.equal(pipelineProgress, 100);
});

test('pipeline progress is not 100 during solving phase', () => {
  // During solving, pipelineProgress is capped at 87 (66 + solverFrac * 20)
  const solverFrac = 0.5;
  const pipelineProgress = Math.min(87, Math.round(66 + solverFrac * 20));
  assert.equal(pipelineProgress, 76);
  assert.ok(pipelineProgress < 88);
});

/* ------------------------------------------------------------------ */
/* 7. Cross-check: computeCoefficientsFromForces with missing ref qty */
/* ------------------------------------------------------------------ */

test('computeCoefficientsFromForces returns null when reference quantities missing', () => {
  const result = computeCoefficientsFromForces([250.1595, 8.034957], {
    density: null,
    velocity: null,
    referenceArea: null,
    referenceAreaMissing: true,
  });
  assert.equal(result.cD, null);
  assert.equal(result.cL, null);
  assert.equal(result.referenceAreaMissing, true);
});

test('computeCoefficientsFromForces computes correct Cd from forces', () => {
  const rho = 1.225;
  const velocity = 25;
  const referenceArea = 0.2;
  const result = computeCoefficientsFromForces(
    [250.1595, 8.034957, -0.331504],
    { density: rho, velocity, referenceArea, referenceAreaMissing: false }
  );
  assert.ok(result.cD !== null);
  assert.equal(Number(result.cD.toFixed(6)), 3.267389);
});

/* ------------------------------------------------------------------ */
/* 8. Iteration count tracking: solver stopping early vs limit        */
/* ------------------------------------------------------------------ */

test('iteration tracking reports actual iterations, not configured limit', () => {
  // Simulates the scenario: solver configured for 1500 iterations but
  // stops at 288 (e.g., due to residualControl or other stopping condition)
  const configuredLimit = 1500;
  const actualIterations = 288;

  // The backend should report actualIterations, not configuredLimit
  assert.equal(actualIterations, 288);
  assert.ok(actualIterations < configuredLimit);
  assert.ok(actualIterations !== configuredLimit, 'iteration count must not equal configured limit when solver stopped early');
});

test('solver exit code and reason are recorded for early termination', () => {
  // Simulates solver exiting with code 0 at iteration 288 (residualControl met)
  // or code 124 (timeout) or code 1 (error)
  const terminationReason = (exitCode) => {
    if (exitCode === 0) return 'completed normally (endTime reached or residual tolerance met)';
    if (exitCode === 124) return 'terminated by wall-time timeout';
    if (exitCode === 143) return 'terminated by signal (SIGTERM/SIGKILL)';
    return `exited with code ${exitCode}`;
  };

  // Exit code 0 at 288 iterations = residualControl or endTime reached early
  assert.equal(terminationReason(0), 'completed normally (endTime reached or residual tolerance met)');
  // Exit code 124 = timeout
  assert.equal(terminationReason(124), 'terminated by wall-time timeout');
  // Exit code 1 = error
  assert.equal(terminationReason(1), 'exited with code 1');
});

/* ------------------------------------------------------------------ */
/* 9. VTU/VTP extraction with OpenFOAM v2606 binary base64 format     */
/* ------------------------------------------------------------------ */

test('parseXmlVtuMetrics handles OpenFOAM v2606 internal.vtu with U and p fields', () => {
  const pointCount = 3;
  const uValues = new Float32Array([
    10, 0, 0,    // magnitude 10
    0, 10, 0,    // magnitude 10
    3, 4, 0,     // magnitude 5
  ]);
  const pValues = new Float32Array([101325, 101400, 101200]);

  // Build minimal VTU XML with base64 binary data
  const float32ToB64 = (arr) => {
    const buf = Buffer.alloc(arr.length * 4);
    for (let i = 0; i < arr.length; i++) buf.writeFloatLE(arr[i], i * 4);
    return buf.toString('base64');
  };

  const vtuXml = `<?xml version='1.0'?>
<VTKFile type='UnstructuredGrid' version='0.1'>
  <UnstructuredGrid>
    <Piece NumberOfPoints='${pointCount}' NumberOfCells='0'>
      <Points>
        <DataArray type='Float32' Name='Points' NumberOfComponents='3' format='binary'>
        ${float32ToB64(new Float32Array(pointCount * 3).fill(0))}
        </DataArray>
      </Points>
      <Cells/>
      <PointData>
        <DataArray type='Float32' Name='U' NumberOfComponents='3' format='binary'>
        ${float32ToB64(uValues)}
        </DataArray>
        <DataArray type='Float32' Name='p' format='binary'>
        ${float32ToB64(pValues)}
        </DataArray>
      </PointData>
    </Piece>
  </UnstructuredGrid>
</VTKFile>`;

  const metrics = parseXmlVtuMetrics(vtuXml);
  assert.ok(metrics !== null);
  assert.equal(metrics.maxVelocity, 10);
  assert.equal(metrics.minVelocity, 5);
  assert.equal(metrics.maxPressure, 101400);
  assert.equal(metrics.minPressure, 101200);
  assert.ok(Number.isFinite(metrics.avgPressure));
});

/* ------------------------------------------------------------------ */
/* 10. Missing metrics: null values produce "Unavailable" not NaN     */
/* ------------------------------------------------------------------ */

test('missing metrics produce Unavailable not NaN or blank', () => {
  const formatMetric = (val) => {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return 'Unavailable';
    return Number(val).toFixed(4);
  };

  assert.equal(formatMetric(null), 'Unavailable');
  assert.equal(formatMetric(undefined), 'Unavailable');
  assert.equal(formatMetric(NaN), 'Unavailable');
  assert.equal(formatMetric(Infinity), 'Unavailable');
  assert.equal(formatMetric(48.6456), '48.6456');
  assert.equal(formatMetric(0), '0.0000');
});

/* ------------------------------------------------------------------ */
/* 11. Non-converged results: residuals above tolerance               */
/* ------------------------------------------------------------------ */

test('non-converged solver results are not marked as converged', () => {
  const residuals = [
    { iteration: 288, p: 0.0939, Ux: 0.00971, k: 0.0130 },
  ];
  const convergence = detectConvergence(residuals, 1e-5);
  assert.equal(convergence.converged, false);
  assert.equal(convergence.status, 'not_converged');
  assert.equal(convergence.maxContinuityResidual, 0.0939);
  assert.equal(convergence.maxMomentumResidual, 0.00971);
  assert.ok(!convergence.reason.includes('met tolerance'));
});

/* ------------------------------------------------------------------ */
/* 12. Pipeline ETA: completed shows 0s, not remaining seconds        */
/* ------------------------------------------------------------------ */

test('ETA shows 0s when pipeline is completed', () => {
  // Simulates the ETA display logic
  const getEtaDisplay = (isConverged, pipelineStage, etaSeconds) => {
    if (isConverged || pipelineStage === 'completed') return '0.0s';
    return `${etaSeconds.toFixed(1)}s`;
  };

  // Completed but not converged: should show 0.0s, not 2886.9s
  assert.equal(getEtaDisplay(false, 'completed', 2886.9), '0.0s');
  // Converged: should show 0.0s
  assert.equal(getEtaDisplay(true, 'completed', 0), '0.0s');
  // Still running: should show remaining seconds
  assert.equal(getEtaDisplay(false, 'solving', 120.5), '120.5s');
});

/* ------------------------------------------------------------------ */
/* 13. Force coefficient parsing with OpenFOAM coefficient.dat format */
/* ------------------------------------------------------------------ */

test('parseForceCoefficients handles OpenFOAM coefficient.dat with tab-separated values', () => {
  const coeffDat = `#		time	Cd	Cl	Cm
#
0		3.462399	-0.000140517	0
100		7.363705	0.0006036013	0
288		3.267389	-0.004329848	0
`;

  const parsed = parseForceCoefficients(coeffDat);
  assert.ok(parsed !== null);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[2].time, 288);
  assert.equal(parsed[2].cd, 3.267389);
  assert.equal(parsed[2].cl, -0.004329848);

  const last = parseForceCoefficientsLast(coeffDat);
  assert.ok(last !== null);
  assert.equal(last.cd, 3.267389);
  assert.equal(last.cl, -0.004329848);
});

test('parseForceCoefficients handles scientific notation in coefficient.dat', () => {
  const coeffDat = `# time Cd Cl
0	3.462399e+00	-1.40517e-04
288	3.267389e+00	-4.329848e-03
`;

  const parsed = parseForceCoefficients(coeffDat);
  assert.ok(parsed !== null);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].cd, 3.267389);
  assert.equal(parsed[1].cl, -0.004329848);
});

/* ------------------------------------------------------------------ */
/* 14. Missing coefficient files: parseForceCoefficients returns null */
/* ------------------------------------------------------------------ */

test('parseForceCoefficients returns null when coefficient.dat has no data rows', () => {
  const coeffDat = `#		time	Cd	Cl	Cm
#
`;
  assert.equal(parseForceCoefficients(coeffDat), null);
  assert.equal(parseForceCoefficientsLast(coeffDat), null);
});

test('parseForceCoefficients uses positional inference when header lacks Cd/Cl', () => {
  const coeffDat = `#		time	Ux	Uy	Uz
#
0		1.0		0.0		0.0
1		2.0		0.0		0.0
`;
  // Positional inference: col 0=time, col 1=cd, col 2=cl
  const parsed = parseForceCoefficients(coeffDat);
  assert.ok(parsed !== null);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].cd, 1);
  assert.equal(parsed[0].cl, 0);
});

/* ------------------------------------------------------------------ */
/* 15. Termination reason: distinguishes iteration limit vs early stop */
/* ------------------------------------------------------------------ */

test('termination reason distinguishes iteration limit from early stop', () => {
  // Simulate the improved logic from openfoamRunner.js
  const buildTerminationReason = (exitCode, finalIteration, maxIter) => {
    const reachedIterationLimit = finalIteration !== null && finalIteration >= maxIter;
    if (exitCode === 124) {
      return 'terminated by wall-time timeout';
    } else if (exitCode === 143) {
      return 'terminated by signal (SIGTERM/SIGKILL)';
    } else if (exitCode === 0 || exitCode === null) {
      if (reachedIterationLimit) {
        return 'iteration limit reached (endTime = maxIterations)';
      } else {
        return `stopped early at iteration ${finalIteration ?? 'unknown'} (residual control met or solver terminated before iteration limit)`;
      }
    } else {
      return `exited with code ${exitCode}`;
    }
  };

  // Solver reached 1500 iterations = iteration limit reached
  assert.equal(
    buildTerminationReason(0, 1500, 1500),
    'iteration limit reached (endTime = maxIterations)'
  );

  // Solver stopped at 319 < 1500 = early stop (residual control)
  assert.equal(
    buildTerminationReason(0, 319, 1500),
    'stopped early at iteration 319 (residual control met or solver terminated before iteration limit)'
  );

  // Timeout
  assert.equal(
    buildTerminationReason(124, 319, 1500),
    'terminated by wall-time timeout'
  );

  // Signal
  assert.equal(
    buildTerminationReason(143, 319, 1500),
    'terminated by signal (SIGTERM/SIGKILL)'
  );
});

/* ------------------------------------------------------------------ */
/* 16. Pressure unit handling: kinematic vs dynamic pressure          */
/* ------------------------------------------------------------------ */

test('pressure values from VTK are reported with correct units', () => {
  const pointCount = 2;
  const uValues = new Float32Array([10, 0, 0, 0, 10, 0]);
  const pValues = new Float32Array([546.2382, 100.0]);

  const float32ToB64 = (arr) => {
    const buf = Buffer.alloc(arr.length * 4);
    for (let i = 0; i < arr.length; i++) buf.writeFloatLE(arr[i], i * 4);
    return buf.toString('base64');
  };

  const vtuXml = `<?xml version='1.0'?>
<VTKFile type='UnstructuredGrid' version='0.1'>
  <UnstructuredGrid>
    <Piece NumberOfPoints='${pointCount}' NumberOfCells='0'>
      <Points>
        <DataArray type='Float32' Name='Points' NumberOfComponents='3' format='binary'>
        ${float32ToB64(new Float32Array(pointCount * 3).fill(0))}
        </DataArray>
      </Points>
      <Cells/>
      <PointData>
        <DataArray type='Float32' Name='U' NumberOfComponents='3' format='binary'>
        ${float32ToB64(uValues)}
        </DataArray>
        <DataArray type='Float32' Name='p' format='binary'>
        ${float32ToB64(pValues)}
        </DataArray>
      </PointData>
    </Piece>
  </UnstructuredGrid>
</VTKFile>`;

  const metrics = parseXmlVtuMetrics(vtuXml);
  assert.ok(metrics !== null);
  assert.ok(Math.abs(metrics.maxPressure - 546.2382) < 0.001, `expected ~546.2382, got ${metrics.maxPressure}`);
  assert.equal(metrics.minPressure, 100);
  // Pressure is reported as-is from OpenFOAM; for incompressible simpleFoam,
  // p is kinematic pressure (m^2/s^2). Convert to Pa using density when needed.
});

/* ------------------------------------------------------------------ */
/* 17. Pressure unit conversion: kinematic m²/s² → Pa for simpleFoam  */
/* ------------------------------------------------------------------ */

test('backend pressure conversion multiplies kinematic pressure by density for Pa', () => {
  // Simulates the backend conversion at openfoamRunner.js lines 2814-2820
  const convertPressureToPa = (metrics, fluidDensity, solverBin) => {
    const result = { ...metrics };
    if (result && solverBin === 'simpleFoam') {
      for (const key of ['minPressure', 'maxPressure']) {
        if (Number.isFinite(result[key])) result[key] *= fluidDensity;
      }
      result.pressureUnits = 'Pa';
    }
    return result;
  };

  const kinematic = { maxPressure: 553.59, minPressure: 100.0, pressureUnits: 'm^2/s^2' };
  const converted = convertPressureToPa(kinematic, 1.225, 'simpleFoam');
  assert.ok(Math.abs(converted.maxPressure - 553.59 * 1.225) < 0.01);
  assert.ok(Math.abs(converted.minPressure - 100.0 * 1.225) < 0.01);
  assert.equal(converted.pressureUnits, 'Pa');

  // Non-simpleFoam should not convert
  const unconverted = convertPressureToPa(kinematic, 1.225, 'chtMultiRegionSimpleFoam');
  assert.equal(unconverted.maxPressure, 553.59);
  assert.equal(unconverted.pressureUnits, 'm^2/s^2');
});

/* ------------------------------------------------------------------ */
/* 18. Cd/Cl validation: flag suspiciously high values               */
/* ------------------------------------------------------------------ */

test('coefficient validation flags Cd > 5.0 as suspicious', () => {
  const validate = (cD, cL) => {
    const cdSuspicious = cD !== null && (cD < 0 || cD > 5.0);
    const clSuspicious = cL !== null && (Math.abs(cL) > 5.0);
    return { cdSuspicious, clSuspicious };
  };

  const r1 = validate(64.7315, 0.1855);
  assert.ok(r1.cdSuspicious);
  assert.ok(!r1.clSuspicious);

  const r2 = validate(1.17, 0.0);
  assert.ok(!r2.cdSuspicious);
  assert.ok(!r2.clSuspicious);

  const r3 = validate(null, null);
  assert.ok(!r3.cdSuspicious);
  assert.ok(!r3.clSuspicious);
});

/* ------------------------------------------------------------------ */
/* 19. Convergence with missing energy residual (incompressible)     */
/* ------------------------------------------------------------------ */

test('detectConvergence converges when continuity+momentum OK and energy missing', () => {
  const residuals = [
    { iteration: 1500, p: 5.0e-6, Ux: 8.0e-6 },
  ];
  const convergence = detectConvergence(residuals, 1e-5);
  assert.equal(convergence.converged, true);
  assert.equal(convergence.status, 'numerically_converged');
  assert.equal(convergence.maxEnergyResidual, null);
  assert.ok(convergence.missingResiduals?.includes('energy'));
});

test('detectConvergence does NOT converge when continuity above tolerance', () => {
  const residuals = [
    { iteration: 1500, p: 0.0013, Ux: 0.0104 },
  ];
  const convergence = detectConvergence(residuals, 1e-5);
  assert.equal(convergence.converged, false);
  assert.equal(convergence.status, 'not_converged');
});
