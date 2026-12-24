/**
 * Shared engineering calculation helpers used by the UI, exports, and reports.
 * These mirror the backend OpenFOAM diagnostics so API, UI, and reports compute
 * identical values from the same final result record.
 */

/**
 * Relative error (%) = |simulated - experimental| / |experimental| * 100.
 * For values near zero, relative error is undefined (returns null); callers
 * should use an absolute-error metric instead.
 */
export function calculateRelativeError(
  simulated: number | null,
  experimental: number | null,
  experimentalUncertainty: number | null = null
) {
  if (
    simulated === null || simulated === undefined ||
    experimental === null || experimental === undefined
  ) {
    return {
      difference: null,
      relativeErrorPercent: null,
      absoluteError: null,
      withinUncertainty: null,
    };
  }

  const difference = Number(((simulated as number) - experimental) as number);
  const absoluteError = Math.abs(difference);
  const denom = Math.abs(experimental);
  const relativeErrorPercent = denom > 1e-12 ? Number((absoluteError / denom) * 100) : null;

  let withinUncertainty: boolean | null = null;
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
 * Dynamic pressure q = 0.5 * rho * V^2 (Pa).
 */
export function dynamicPressure(density: number, velocity: number): number {
  return 0.5 * density * velocity * velocity;
}

/**
 * Drag/lift coefficient from force and reference quantities.
 * Cd = Fdrag / (0.5 * rho * V^2 * A), Cl = Flift / (0.5 * rho * V^2 * A).
 * Returns null for either coefficient when reference quantities are missing.
 */
export function computeCoefficientsFromForces(
  dragForce: number | null,
  liftForce: number | null,
  density: number | null,
  velocity: number | null,
  referenceArea: number | null
) {
  const missing =
    density == null || velocity == null || referenceArea == null || referenceArea <= 0 ||
    !Number.isFinite(density) || !Number.isFinite(velocity) || !Number.isFinite(referenceArea);

  const q = missing ? null : dynamicPressure(density as number, velocity as number);
  const referenceForce = missing ? null : q! * referenceArea;

  const cD = missing || dragForce == null || !referenceForce
    ? null
    : dragForce / referenceForce;
  const cL = missing || liftForce == null || !referenceForce
    ? null
    : liftForce / referenceForce;

  return {
    dynamicPressure: q,
    referenceForce,
    referenceAreaMissing: missing,
    cD: cD != null && Number.isFinite(cD) ? cD : null,
    cL: cL != null && Number.isFinite(cL) ? cL : null,
  };
}
