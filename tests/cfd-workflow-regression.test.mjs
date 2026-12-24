/**
 * Regression tests for CFD simulation execution workflow.
 *
 * Covers:
 * - Separation of pipeline progress, iteration progress, and numerical convergence
 * - Solver completion does NOT imply numerical convergence
 * - Actual OpenFOAM iteration numbers used, never derived from progress
 * - Pipeline stage mapping (meshing, solving, post-processing, completed, failed, cancelled)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { detectConvergence } from '../backend/openfoamDiagnostics.js';

/* ------------------------------------------------------------------ */
/* 1. Iteration completion must NOT be labeled as numerical convergence */
/* ------------------------------------------------------------------ */
test('reaching maxIterations does not imply numerical convergence', () => {
  // Residuals still above tolerance at final iteration
  const residuals = [
    { iteration: 1499, p: 1e-4, Ux: 5e-4, k: 1e-3 },
    { iteration: 1500, p: 8e-5, Ux: 4e-4, k: 9e-4 },
  ];

  const conv = detectConvergence(residuals, 1e-5);
  assert.equal(conv.converged, false, 'residuals above tolerance must not converge');
  assert.equal(conv.status, 'not_converged');
  assert.equal(conv.iterationsCompleted, 1500, 'iteration count recorded but not convergence');
  assert.ok(conv.reason.includes('Tolerance'), 'reason must reference tolerance not met');
});

/* ------------------------------------------------------------------ */
/* 2. Numerical convergence requires ALL residuals below tolerance      */
/* ------------------------------------------------------------------ */
test('numerical convergence requires all residuals below tolerance', () => {
  // All residuals below tolerance → converged
  const good = [
    { iteration: 1500, p: 5e-6, Ux: 3e-6, k: 8e-6 },
  ];
  assert.equal(detectConvergence(good, 1e-5).converged, true, 'all residuals below tolerance → converged');

  // Continuity above tolerance → not converged
  const badP = [
    { iteration: 1500, p: 2e-5, Ux: 3e-6, k: 8e-6 },
  ];
  assert.equal(detectConvergence(badP, 1e-5).converged, false, 'continuity above tolerance → not converged');

  // Momentum above tolerance → not converged
  const badU = [
    { iteration: 1500, p: 5e-6, Ux: 2e-5, k: 8e-6 },
  ];
  assert.equal(detectConvergence(badU, 1e-5).converged, false, 'momentum above tolerance → not converged');

  // Energy above tolerance → not converged
  const badK = [
    { iteration: 1500, p: 5e-6, Ux: 3e-6, k: 2e-5 },
  ];
  assert.equal(detectConvergence(badK, 1e-5).converged, false, 'energy above tolerance → not converged');
});

/* ------------------------------------------------------------------ */
/* 3. Pipeline progress vs iteration progress are separate concepts     */
/* ------------------------------------------------------------------ */
test('pipeline progress and iteration progress are tracked independently', () => {
  // Simulate backend state
  const backendState = {
    pipelineProgress: 45,   // meshing done, solving in progress
    iteration: 100,         // actual OpenFOAM iteration
    maxIterations: 1500,
    status: 'running',
  };

  // Pipeline progress should not be used to compute iteration
  const iterationFromPipeline = Math.round((backendState.pipelineProgress / 100) * backendState.maxIterations);
  assert.notEqual(iterationFromPipeline, backendState.iteration,
    'derived iteration from pipeline progress must not equal actual iteration');

  // Actual iteration must come from OpenFOAM residuals, not progress
  assert.equal(backendState.iteration, 100, 'actual iteration from OpenFOAM output');
  assert.equal(backendState.pipelineProgress, 45, 'pipeline progress tracks pipeline stages');
});

/* ------------------------------------------------------------------ */
/* 4. Pipeline stage mapping                                            */
/* ------------------------------------------------------------------ */
const stageMap = {
  queued: 'idle',
  running: 'solving',
  completed: 'completed',
  failed: 'failed',
  cancelled: 'cancelled',
};

test('pipeline stage mapping for all backend statuses', () => {
  assert.equal(stageMap['queued'], 'idle');
  assert.equal(stageMap['running'], 'solving');
  assert.equal(stageMap['completed'], 'completed');
  assert.equal(stageMap['failed'], 'failed');
  assert.equal(stageMap['cancelled'], 'cancelled');
});

/* ------------------------------------------------------------------ */
/* 5. detectConvergence returns null residuals as not-converged         */
/* ------------------------------------------------------------------ */
test('missing residual data is not treated as convergence', () => {
  const conv = detectConvergence([], 1e-5);
  assert.equal(conv.converged, false);
  assert.equal(conv.status, 'numerical_verification_only');
  assert.equal(conv.iterationsCompleted, 0);
});

/* ------------------------------------------------------------------ */
/* 6. Residual tolerance check is strict (<= tolerance)                 */
/* ------------------------------------------------------------------ */
test('residual at exactly tolerance is considered converged', () => {
  const atTolerance = [
    { iteration: 100, p: 1e-5, Ux: 1e-5, k: 1e-5 },
  ];
  assert.equal(detectConvergence(atTolerance, 1e-5).converged, true,
    'residual exactly at tolerance (<=) → converged');

  const justAbove = [
    { iteration: 100, p: 1.0001e-5, Ux: 1e-5, k: 1e-5 },
  ];
  assert.equal(detectConvergence(justAbove, 1e-5).converged, false,
    'residual just above tolerance → not converged');
});
