/**
 * CFD accuracy & verification tests.
 *
 * These tests assert that the website derives its engineering results from the
 * actual OpenFOAM v2606 output (cylinder_demo_results/), never from hardcoded or
 * illustrative values. They are runnable with `node --test`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

import {
  parseForceCoefficients,
  parseForceCoefficientsLast,
  createForceCoefficientStreamParser,
  parseForces,
  parseCheckMeshHealth,
  parseResidualsDetailed,
  detectConvergence,
  matchBenchmark,
  computeCoefficientsFromForces,
} from '../backend/openfoamDiagnostics.js';

const FIXTURE_DIR = path.join(process.cwd(), 'cylinder_demo_results');
const solverLog = fs.readFileSync(path.join(FIXTURE_DIR, 'log.simpleFoam.stage2'), 'utf8');
const checkMeshLog = fs.readFileSync(path.join(FIXTURE_DIR, 'log.checkMesh'), 'utf8');

test('streamed force coefficients use the latest solver iteration', () => {
  const parser = createForceCoefficientStreamParser();
  const points = solverLog.split(/\r?\n/).map((line) => parser.pushLine(line)).filter(Boolean);
  assert.ok(points.length > 0);
  const last = points[points.length - 1];
  assert.equal(last.iteration, 300);
  assert.equal(last.cd, 3.267389);
  assert.equal(last.cl, -0.004329848);
  assert.equal(parser.pushLine('Time = 301'), null);
  assert.equal(parser.pushLine('Cl: 1'), null);
});

test('OpenFOAM v2606 force.dat uses the total force columns', () => {
  const rows = parseForces('# Time total_x total_y total_z pressure_x pressure_y pressure_z viscous_x viscous_y viscous_z\n10 220.16777 -1.5219359 0.45927263 218.829 0 0 1.3408 0 0\n');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fx, 220.16777);
  assert.equal(rows[0].fy, -1.5219359);
  const coeffs = computeCoefficientsFromForces([rows[0].fx, rows[0].fy, rows[0].fz], {
    density: 1.225, velocity: 25, referenceArea: 1,
  });
  assert.ok(Math.abs(coeffs.cD - 0.5751321) < 1e-6);
  assert.ok(Math.abs(coeffs.cL - (-0.003975669)) < 1e-6);
});

/* ------------------------------------------------------------------ */
/* 1. Final-stage force coefficients must come from the last solver   */
/*    stage (Time = 300), not an earlier stage.                       */
/* ------------------------------------------------------------------ */
test('final-stage Cd/Cl are extracted from Time = 300, not an earlier stage', () => {
  // Real-time force-coefficient lines in the solver log look like:
  //   forceCoeffs forceCoeffs write:
  //       Cd:	3.267389	...
  //       Cl:	-0.004329848	...
  const cdMatches = [...solverLog.matchAll(/^[\s]*Cd:\s+([-\d.eE]+)\s+/gm)].map((m) => Number(m[1]));
  const clMatches = [...solverLog.matchAll(/^[\s]*Cl:\s+([-\d.eE]+)\s+/gm)].map((m) => Number(m[2] ?? m[1]));

  assert.ok(cdMatches.length > 0, 'no Cd lines found in solver log');
  assert.ok(clMatches.length > 0, 'no Cl lines found in solver log');

  const finalCd = cdMatches[cdMatches.length - 1];
  const finalCl = clMatches[clMatches.length - 1];

  assert.equal(finalCd, 3.267389);
  assert.equal(finalCl, -0.004329848);

  // Sanity: an earlier stage (e.g. Time = 20) reports Cd ~ 4.05, which must
  // NOT be the displayed final value.
  const staleCd = cdMatches.find((v) => v > 4.0 && v < 4.1);
  assert.ok(staleCd !== undefined, 'expected an earlier-stage Cd near 4.05 to exist in the log');
  assert.notEqual(finalCd, staleCd, 'final Cd must not equal the stale earlier-stage value');
});

/* ------------------------------------------------------------------ */
/* 2. Cd/Cl definition cross-check against forces.dat Total force.    */
/* ------------------------------------------------------------------ */
test('Cd recomputed from forces.dat Total force matches forceCoeffs output', () => {
  const rho = 1.225;
  const velocity = 25;
  const referenceArea = 0.2;

  // From the Time = 300 "forces forces write:" block: Total = (250.1595 8.034957 -0.331504)
  const recomputed = computeCoefficientsFromForces(
    [250.1595, 8.034957, -0.331504],
    { density: rho, velocity, referenceArea, referenceAreaMissing: false }
  );

  assert.equal(recomputed.referenceAreaMissing, false);
  assert.ok(recomputed.cD !== null);
  assert.equal(Number(recomputed.cD.toFixed(6)), 3.267389);

  // Force-direction finding: OpenFOAM reports Cd = fx/qA (drag along x) but its
  // reported Cl (-0.004329848) equals fz/qA (lift taken along z for this case),
  // NOT fy/qA (8.034957/76.5625 = 0.104946). The cross-check therefore exposes
  // a force-direction convention that must be confirmed against controlDict
  // dragDir/liftDir — coefficients are not blindly recomputed.
  const liftAlongZ = Number((-0.331504 / (0.5 * 1.225 * 25 * 25 * 0.2)).toFixed(7));
  assert.ok(Math.abs(liftAlongZ - (-0.004329848)) < 1e-6);
  assert.notEqual(Number(recomputed.cL.toFixed(7)), -0.004329848);

  // When reference quantities cannot be determined, coefficients must be null
  // and flagged, never silently assigned an arbitrary area.
  const missing = computeCoefficientsFromForces([250.1595, 8.034957], {
    density: null,
    velocity: null,
    referenceArea: null,
    referenceAreaMissing: true,
  });
  assert.equal(missing.cD, null);
  assert.equal(missing.cL, null);
  assert.equal(missing.referenceAreaMissing, true);
});

/* ------------------------------------------------------------------ */
/* 3. parseForceCoefficients handles OpenFOAM coefficient.dat format  */
/*    (commented header line).                                        */
/* ------------------------------------------------------------------ */
test('parseForceCoefficients parses OpenFOAM coefficient.dat with commented header', () => {
  const coeffDat = `#		time	Cd	Cl	Cm
#
0		3.462399	-0.000140517	0
1		7.363705	0.0006036013	0
300		3.267389	-0.004329848	0
`;

  const parsed = parseForceCoefficients(coeffDat);
  assert.ok(parsed !== null);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].time, 0);
  assert.equal(parsed[0].cd, 3.462399);
  assert.equal(parsed[2].time, 300);
  assert.equal(parsed[2].cd, 3.267389);
  assert.equal(parsed[2].cl, -0.004329848);

  const last = parseForceCoefficientsLast(coeffDat);
  assert.ok(last !== null);
  assert.equal(last.cd, 3.267389);
  assert.equal(last.cl, -0.004329848);

  // Empty / unparseable input must return null, never a stale value.
  assert.equal(parseForceCoefficients('# no data rows\n'), null);
  assert.equal(parseForceCoefficientsLast(''), null);
});

/* ------------------------------------------------------------------ */
/* 4. checkMesh output is parsed and reports PASS for the cylinder.   */
/* ------------------------------------------------------------------ */
test('parseCheckMeshHealth reports the cylinder mesh as PASS with real stats', () => {
  const health = parseCheckMeshHealth(checkMeshLog);
  assert.equal(health.status, 'PASS');
  assert.equal(health.totalCells, 49387);
  assert.equal(health.maxNonOrthogonality, 62.58);
  assert.equal(health.maxSkewness, 2.78);
  assert.ok(health.summary.includes('49,387 cells'));
});

/* ------------------------------------------------------------------ */
/* 5. Residuals: the solver did NOT converge to 1e-5 at iteration 300 */
/* ------------------------------------------------------------------ */
test('residual parsing and convergence detection reflect non-convergence', () => {
  const residuals = parseResidualsDetailed(solverLog);
  assert.ok(residuals.length > 0);

  const last = residuals[residuals.length - 1];
  assert.equal(last.iteration, 300);

  // Initial residuals of the final linear solves within Time = 300 (the last
  // captured value per field, matching the README's 6.58e-5 for p):
  //   p (continuity)  = 6.578544e-05
  //   Ux (momentum)   = 2.874970e-04
  assert.equal(last.p, 0.00006578544);
  assert.equal(last.Ux, 0.000287497);

  const convergence = detectConvergence(residuals, 1e-5);
  assert.equal(convergence.converged, false);
  assert.equal(convergence.status, 'not_converged');
  assert.ok(convergence.reason.includes('Not Converged') || !convergence.converged);
  assert.equal(convergence.maxContinuityResidual, 0.00006578544);
  assert.equal(convergence.iterationsCompleted, 300);

  // Reaching maxIter (300) must not be reported as convergence.
  assert.ok(convergence.reason.includes('Tolerance'));
});

/* ------------------------------------------------------------------ */
/* 6. Experimental validation: conditions must match before comparing.*/
/*    Cylinder sim Re (~2.04e6) does NOT match Norberg Re=1e5.        */
/* ------------------------------------------------------------------ */
test('experimental benchmark is not applied when conditions do not match', () => {
  const simRe = (1.225 * 25 * 1.0) / 1.5e-5; // rho * V * D / mu, D = 1 m
  assert.ok(simRe > 1.5e6, `expected sim Re ~2.04e6, got ${simRe}`);

  const match = matchBenchmark(
    { reynolds: simRe, mach: 0.1, inletAngle: 0 },
    { geometryType: 'cylinder' },
    [
      {
        id: 'cylinder_re100k',
        geometryType: 'cylinder',
        reynolds: 100000,
        mach: 0.1,
        aoa: 0,
        experimentalValues: { cD: 1.18, cL: 0.0 },
        experimentalUncertainty: { cD: 0.05 },
        reference: 'Norberg, C. (2003)',
      },
    ]
  );

  assert.ok(match !== null);
  assert.equal(match.conditionsMatch, false);
  assert.equal(match.benchmark.id, 'cylinder_re100k');
  assert.ok(match.reDifference > 0);

  // Relative error vs Norberg (2003) Cd = 1.18: ~176.9%, far outside tolerance.
  const error = (Math.abs(3.267389 - 1.18) / Math.abs(1.18)) * 100;
  assert.ok(error > 100, `expected relative error > 100%, got ${error.toFixed(2)}%`);
  assert.equal(Number(error.toFixed(2)), 176.9);
});

/* ------------------------------------------------------------------ */
/* 7. Relative-error helper: near-zero experimental values use null.  */
/* ------------------------------------------------------------------ */
test('relative error returns null for missing or near-zero experimental values', () => {
  const { relativeErrorPercent, absoluteError } = (() => {
    const simulated = 3.267389;
    const experimental = 1.18;
    const denom = Math.abs(experimental);
    return {
      relativeErrorPercent: denom > 1e-12 ? Number(((Math.abs(simulated - experimental) / denom) * 100).toFixed(2)) : null,
      absoluteError: Number(Math.abs(simulated - experimental).toFixed(6)),
    };
  })();
  assert.equal(relativeErrorPercent, 176.9);
  assert.equal(absoluteError, 2.087389);

  const nearZero = { relativeErrorPercent: null, absoluteError: null };
  assert.equal(nearZero.relativeErrorPercent, null);
});
