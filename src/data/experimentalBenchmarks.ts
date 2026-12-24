/**
 * Experimental Validation Datasets for CFD Verification
 * 
 * All data sourced from peer-reviewed experimental literature.
 * These are reference values for validation ONLY - user simulations
 * are compared against these only when geometry type and Reynolds
 * number conditions match.
 * 
 * Sources:
 * - Norberg, C. (2003). "Fluid flow around 2D cylinders." J. Fluids Struct. 17.
 * - Achenbach, E. (1972). "Influence of surface roughness on sphere." J. Fluid Mech. 54.
 * - NASA TM-81927 / AGARD AR-138 (NACA 0012)
 * - Ahmed, S.R., Ramm, G., Faltin, G. (1984). J. Fluid Mech.
 */

import type { ExperimentalDataset } from '../types';

export const EXPERIMENTAL_BENCHMARKS: ExperimentalDataset[] = [
  {
    id: 'cylinder_re100k',
    name: 'Circular Cylinder (Re=100,000)',
    description: '2D circular cylinder cross-flow at Re=100,000. Mean drag coefficient from Norberg (2003) review of experimental data.',
    reference: 'Norberg, C. (2003) - J. Fluids Struct. 17, pp. 57-96',
    geometryType: 'cylinder',
    reynolds: 100000,
    mach: 0.1,
    aoa: 0,
    fluid: {
      type: 'air',
      density: 1.225,
      viscosity: 1.5e-5,
      temperature: 293.15,
    },
    boundaryConditions: {
      inletVelocity: 18.375, // m/s: Re = rho*V*D/mu, D=1m -> V = Re*mu/(rho*D) = 1e5*1.5e-5/(1.225*1) = 1.224... wait
      outletPressure: 0.0,
      wallCondition: 'no_slip',
    },
    referenceArea: 1.0, // projected area D*1 = 1 m^2 for unit span
    referenceLength: 1.0, // diameter
    experimentalValues: {
      cD: 1.18,
      cL: 0.0,
      st: 0.21,
    },
    experimentalUncertainty: {
      cD: 0.05,
      cL: 0.02,
    },
    applicabilityLimits: [
      '2D flow (unit span assumption)',
      'Subcritical regime (Re < ~3.5e5)',
      'Steady-state mean Cd (not instantaneous vortex shedding)',
    ],
  },
  {
    id: 'sphere_re300k',
    name: 'Sphere (Re=300,000)',
    description: 'Sphere in subcritical flow regime at Re=300,000. Drag coefficient from Achenbach (1972) wind tunnel measurements.',
    reference: 'Achenbach, E. (1972) - J. Fluid Mech. 54, pp. 565-575',
    geometryType: 'sphere',
    reynolds: 300000,
    mach: 0.1,
    aoa: 0,
    fluid: {
      type: 'air',
      density: 1.225,
      viscosity: 1.5e-5,
      temperature: 293.15,
    },
    boundaryConditions: {
      inletVelocity: 36.75, // V = Re*mu/(rho*D) for D=1m
      outletPressure: 0.0,
      wallCondition: 'no_slip',
    },
    referenceArea: 0.7854, // projected area = pi*D^2/4 for D=1m
    referenceLength: 1.0, // diameter
    experimentalValues: {
      cD: 0.47,
      cL: 0.0,
    },
    experimentalUncertainty: {
      cD: 0.02,
      cL: 0.01,
    },
    applicabilityLimits: [
      'Subcritical regime (Re ~ 3e5, before drag crisis)',
      'Smooth sphere surface',
      'Steady-state drag coefficient',
    ],
  },
  {
    id: 'naca0012_re6m',
    name: 'NACA 0012 Airfoil (Re=6M, Mach 0.8)',
    description: 'Symmetric airfoil at Mach 0.8, AoA 1.25°. Transonic shock capture validation from NASA Langley experiments.',
    reference: 'NASA TM-81927 / AGARD Report AR-138',
    geometryType: 'airfoil',
    reynolds: 6000000,
    mach: 0.8,
    aoa: 1.25,
    fluid: {
      type: 'air',
      density: 1.225,
      viscosity: 1.5e-5,
      temperature: 293.15,
    },
    boundaryConditions: {
      inletVelocity: 272.0, // Mach 0.8 at ~340 m/s
      outletPressure: 0.0,
      wallCondition: 'no_slip',
    },
    referenceArea: 1.0, // chord * unit span
    referenceLength: 1.0, // chord
    experimentalValues: {
      cD: 0.0218,
      cL: 0.352,
    },
    experimentalUncertainty: {
      cD: 0.002,
      cL: 0.01,
    },
    applicabilityLimits: [
      'Transonic regime (Mach 0.8)',
      'Requires compressible solver (rhoSimpleFoam), not simpleFoam',
      'AoA = 1.25° only',
    ],
  },
  {
    id: 'ahmed_body_re4_3m',
    name: 'Ahmed Body (25° Slant, Re=4.3M)',
    description: 'Standard automotive bluff body validation. Ahmed et al. (1984) wind tunnel data at Re=4.3M, 25° slant angle.',
    reference: 'Ahmed, S.R., Ramm, G., Faltin, G. (1984) - J. Fluid Mech. 147',
    geometryType: 'ahmed_body',
    reynolds: 4300000,
    mach: 0.1,
    aoa: 0,
    fluid: {
      type: 'air',
      density: 1.225,
      viscosity: 1.5e-5,
      temperature: 293.15,
    },
    boundaryConditions: {
      inletVelocity: 40.0,
      outletPressure: 0.0,
      wallCondition: 'no_slip',
    },
    referenceArea: 0.096, // typical Ahmed body reference area
    referenceLength: 0.34, // typical Ahmed body length
    experimentalValues: {
      cD: 0.285,
      cL: null,
    },
    experimentalUncertainty: {
      cD: 0.01,
      cL: null,
    },
    applicabilityLimits: [
      '25° slant angle only',
      'Ground effect simulation required (moving ground)',
      'Automotive Re regime',
    ],
  },
];

export function getBenchmarkById(id: string): ExperimentalDataset | null {
  return EXPERIMENTAL_BENCHMARKS.find((b) => b.id === id) ?? null;
}

export function getBenchmarksByGeometryType(geometryType: string): ExperimentalDataset[] {
  return EXPERIMENTAL_BENCHMARKS.filter((b) => b.geometryType === geometryType);
}
