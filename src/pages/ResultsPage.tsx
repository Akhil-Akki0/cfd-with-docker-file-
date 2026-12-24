"use client";

import React, { useState, useEffect, useMemo } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { CfdLogo } from '../components/common/CfdLogo';
import {
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Info,
  FileText,
  Download,
  ExternalLink,
  ChevronRight,
  Wind,
  Box,
  Zap,
  Award,
  Link,
  FileSpreadsheet,
} from 'lucide-react';
import { sound } from '../utils/soundEffects';
import { loadSimulationHistory } from '../services/simulationHistoryService';
import { ConvergenceStatus, ExperimentalComparison, ReferenceQuantities, SimulationRecord } from '../types';
import { calculateRelativeError } from '../utils/engineeringCalculations';

interface ResultsPageProps {}

export const ResultsPage: React.FC<ResultsPageProps> = () => {
  const {
    simulations,
    currentProjectId,
    geometries,
    currentGeometryId,
  } = usePlatform();

  const [selectedSimulationId, setSelectedSimulationId] = useState<string | null>(null);

  // Real, OpenFOAM-sourced simulation records persisted by the runner (localStorage).
  // These carry the authoritative final result record: metrics, convergence record,
  // reference quantities, experimental comparison, and source-of-truth traceability.
  const realHistory = useMemo(() => {
    try {
      return loadSimulationHistory().filter((e) => e.source === 'native');
    } catch {
      return [];
    }
  }, []);

  const projectSimulations = useMemo(
    () =>
      simulations
        .filter((s) => s.projectId === currentProjectId)
        .map((s) => ({ ...s, _source: 'platform' as const })),
    [simulations, currentProjectId]
  );

  const allSimulations = useMemo(
    () =>
      realHistory.map((e) => ({
        ...e,
        simulationId: e.id,
        status: 'completed' as const,
        iterations: e.iterations,
        meshCells: e.meshCells,
        config: {
          geometryType: 'custom' as const,
          inletVelocity: e.inletVelocity,
          fluid: { viscosity: e.fluid.viscosity, density: e.fluid.density },
        },
        referenceQuantities: e.referenceQuantities || e.metrics,
        convergenceRecord: e.convergenceRecord,
        experimentalComparison: e.experimentalComparison,
        sourceOfTruth: e.sourceOfTruth,
        meshVerified: e.meshVerified,
        experimentallyValidated: e.experimentallyValidated,
        numericallyConverged: e.numericallyConverged,
        vtuFiles: e.vtuFiles,
        _source: 'native' as const,
      })),
    [realHistory]
  );

  const simulationsList = useMemo(() => [...projectSimulations, ...allSimulations], [
    projectSimulations,
    allSimulations,
  ]);

  const selected = selectedSimulationId ? simulationsList.find((s) => s.simulationId === selectedSimulationId) : null;
  const currentGeom = geometries.find((g) => g.id === currentGeometryId) || geometries[0];

  const formatResidual = (val: number | null) => (val === null ? '—' : val.toExponential(3));
  const formatPercent = (val: number | null) => (val === null ? '—' : `${val.toFixed(2)}%`);

  const convergenceStatusLabel = (status: ConvergenceStatus | null | undefined) => {
    switch (status) {
      case 'numerically_converged': return 'Numerically Converged';
      case 'solver_completed': return 'Solver Completed';
      case 'not_converged': return 'Not Converged';
      case 'mesh_verified': return 'Mesh Verified';
      case 'experimentally_validated': return 'Experimentally Validated';
      case 'validation_unavailable': return 'Validation Unavailable';
      case 'not_started': return 'Not Started';
      case 'running': return 'Running';
      default: return 'Unknown';
    }
  };

  const convergenceStatusColor = (status: ConvergenceStatus | null | undefined) => {
    switch (status) {
      case 'numerically_converged': return 'text-emerald-700 bg-emerald-50 border-emerald-200';
      case 'experimentally_validated': return 'text-blue-700 bg-blue-50 border-blue-200';
      case 'solver_completed': return 'text-amber-700 bg-amber-50 border-amber-200';
      case 'not_converged': return 'text-rose-700 bg-rose-50 border-rose-200';
      case 'mesh_verified': return 'text-emerald-700 bg-emerald-50 border-emerald-200';
      case 'validation_unavailable': return 'text-slate-700 bg-slate-50 border-slate-200';
      default: return 'text-slate-700 bg-slate-50 border-slate-200';
    }
  };

  if (!selected) {
    return (
      <div className="flex-1 overflow-y-auto bg-transparent p-8 text-slate-900">
        <div className="max-w-2xl mx-auto text-center py-20">
          <CfdLogo size="sm" showText={false} />
          <h2 className="text-3xl font-bold mt-6 mb-4">No Simulation Results</h2>
          <p className="text-slate-600 mb-8">
            Run a simulation from the Runner page to see results here.
          </p>
          <button
            onClick={() => { sound.playClick(); window.location.href = '/runner'; }}
            className="bg-[#0284C7] hover:bg-[#0369A1] text-white px-6 py-3 rounded-xl font-semibold shadow-xs transition-colors"
          >
            Go to Simulation Runner
          </button>
        </div>
      </div>
    );
  }

  const cD = selected.metrics.cD;
  const cL = selected.metrics.cL;
  const refQuantities = selected.metrics;
  const convergence = selected.convergenceRecord;
  const expComparison = selected.experimentalComparison;
  const sourceOfTruth = selected.sourceOfTruth;

  return (
    <div className="flex-1 overflow-y-auto bg-transparent p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#BAE6FD]/70">
          <div className="flex items-center gap-3">
            <CfdLogo size="sm" showText={false} />
            <div className="space-y-0.5">
              <h1 className="text-2xl font-black tracking-tight text-[#0F172A]">
                Engineering Results — {selected.simulationId.slice(0, 8)}
              </h1>
              <p className="text-xs text-slate-600">
                Project: {selected.projectName} · Solver: {selected.solver}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => { sound.playClick(); window.location.href = '/runner'; }}
              className="px-4 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <Wind className="w-4 h-4" /> New Simulation
            </button>
            <button
              onClick={() => { sound.playSave(); }}
              className="px-4 py-2 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" /> Export Excel
            </button>
          </div>
        </div>

        {/* Status Badges - Four Separate Conditions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Solver Status</div>
              <div className="text-sm font-bold text-slate-900">
                {selected.status === 'completed' ? 'Completed' : selected.status}
              </div>
            </div>
          </div>
          <div className={`p-3 rounded-xl flex items-center gap-3 ${convergenceStatusColor(selected.convergenceStatus)}`}>
            <div className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center shrink-0">
              {selected.convergenceStatus === 'numerically_converged' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : selected.convergenceStatus === 'solver_completed' ? (
                <Info className="w-5 h-5 text-amber-600" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              )}
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Convergence</div>
              <div className="text-sm font-bold text-slate-900">{convergenceStatusLabel(selected.convergenceStatus)}</div>
            </div>
          </div>
          <div className="p-3 rounded-xl border border-slate-200 bg-white flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-slate-600">
              <Box className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Mesh Verified</div>
              <div className="text-sm font-bold text-slate-900">
                {selected.meshVerified ? 'Yes' : 'No'}
              </div>
            </div>
          </div>
          <div className={`p-3 rounded-xl flex items-center gap-3 ${expComparison?.conditionsMatch ? 'text-blue-700 bg-blue-50 border-blue-200' : 'text-slate-700 bg-slate-50 border-slate-200'}`}>
            <div className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center shrink-0">
              {expComparison?.conditionsMatch ? (
                <Link className="w-5 h-5 text-blue-600" />
              ) : (
                <AlertCircle className="w-5 h-5 text-slate-600" />
              )}
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Experimental</div>
              <div className="text-sm font-bold text-slate-900">
                {expComparison?.conditionsMatch ? 'Compared' : 'No Match'}
              </div>
            </div>
          </div>
        </div>

        {/* Primary Engineering Results Panel */}
        <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-bold text-slate-900">Primary Engineering Results</h2>
            <span className="text-[10px] font-mono text-slate-500">
              Source: Native OpenFOAM v2606 output
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {/* Cd */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-[#F0FDF4]">
              <div className="text-[10px] text-[#15803D] uppercase font-bold tracking-wider mb-1">Drag Coefficient (Cd)</div>
              <div className="text-2xl font-mono font-bold text-[#065F46]">
                {cD !== null ? cD.toFixed(4) : 'Not available'}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Cd = Fdrag / (0.5 × ρ × V² × A)
              </div>
            </div>
            {/* Cl */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-[#F0FDF4]">
              <div className="text-[10px] text-[#15803D] uppercase font-bold tracking-wider mb-1">Lift Coefficient (Cl)</div>
              <div className="text-2xl font-mono font-bold text-[#065F46]">
                {cL !== null ? cL.toFixed(4) : 'Not available'}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Cl = Flift / (0.5 × ρ × V² × A)
              </div>
            </div>
            {/* Mesh Cells */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-white">
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Mesh Cells</div>
              <div className="text-2xl font-mono font-bold text-slate-900">
                {selected.meshCells?.toLocaleString()}
              </div>
            </div>
            {/* Iterations */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-white">
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Solver Iterations</div>
              <div className="text-2xl font-mono font-bold text-slate-900">
                {selected.iterations}
              </div>
            </div>
            {/* Drag Force */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-white">
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Drag Force</div>
              <div className="text-2xl font-mono font-bold text-slate-900">
                {selected.metrics.forces?.fx !== null ? selected.metrics.forces.fx.toFixed(2) + ' N' : 'Not available'}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Fdrag = Cd × 0.5 × ρ × V² × A
              </div>
            </div>
            {/* Lift Force */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-white">
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Lift Force</div>
              <div className="text-2xl font-mono font-bold text-slate-900">
                {selected.metrics.forces?.fy !== null ? selected.metrics.forces.fy.toFixed(2) + ' N' : 'Not available'}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                Flift = Cl × 0.5 × ρ × V² × A
              </div>
            </div>
            {/* Force Stability */}
            <div className="p-4 rounded-lg border border-[#E2E8F0] bg-white">
              <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-1">Force Stability</div>
              <div className="text-2xl font-mono font-bold text-slate-900">
                {selected.metrics.forceStability?.status ?? 'No data'}
              </div>
              <div className="text-[10px] text-slate-500 mt-1">
                {selected.metrics.forceStability?.variancePct !== null
                  ? `variance ≈ ${selected.metrics.forceStability.variancePct.toFixed(2)}%`
                  : 'Coefficient history unavailable'}
              </div>
            </div>
          </div>

          {/* Reference Quantities */}
          <div className="mt-6 p-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Reference Quantities (Cd/Cl Definition)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Density (ρ)</div>
                <div className="font-mono font-bold">{refQuantities.density ?? '—'} kg/m³</div>
              </div>
              <div>
                <div className="text-slate-500">Velocity (V)</div>
                <div className="font-mono font-bold">{refQuantities.referenceVelocity ?? '—'} m/s</div>
              </div>
              <div>
                <div className="text-slate-500">Reference Area (A)</div>
                <div className="font-mono font-bold">
                  {refQuantities.referenceArea !== null ? refQuantities.referenceArea.toFixed(4) + ' m²' : 'Not set'}
                </div>
                {refQuantities.referenceAreaMissing && (
                  <div className="text-[10px] text-rose-600 mt-1">⚠ Reference area not confirmed</div>
                )}
              </div>
              <div>
                <div className="text-slate-500">Reference Length</div>
                <div className="font-mono font-bold">
                  {refQuantities.referenceLength !== null ? refQuantities.referenceLength.toFixed(4) + ' m' : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Convergence Details */}
          <div className="mt-6 p-4 rounded-lg border border-[#E2E8F0] bg-white">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Numerical Convergence</h3>
            {convergence ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Continuity Residual</div>
                  <div className="font-mono font-bold">{formatResidual(convergence.maxContinuityResidual)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Momentum Residual</div>
                  <div className="font-mono font-bold">{formatResidual(convergence.maxMomentumResidual)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Energy Residual</div>
                  <div className="font-mono font-bold">{formatResidual(convergence.maxEnergyResidual)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Tolerance</div>
                  <div className="font-mono font-bold">{convergence.tolerance?.toExponential(0) ?? '1e-5'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Iterations</div>
                  <div className="font-mono font-bold">{convergence.iterationsCompleted}</div>
                </div>
                <div>
                  <div className="text-slate-500">Status</div>
                  <div className={`font-bold ${convergence.converged ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {convergence.converged ? 'Converged' : 'Not Converged'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Assessment</div>
                  <div className="text-[10px] font-medium leading-tight">
                    {convergence.reason || 'No assessment available.'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-slate-500 text-xs">No convergence data available.</div>
            )}
          </div>

          {/* Mesh Health */}
          <div className="mt-6 p-4 rounded-lg border border-[#E2E8F0] bg-white">
            <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Mesh Quality (checkMesh)</h3>
            {(() => {
              const meshHealth = (selected as any).meshHealth ?? (selected.metrics as any)?.meshHealth;
              if (!meshHealth) {
                return <div className="text-slate-500 text-xs">No mesh health data available.</div>;
              }
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500">Status</div>
                    <div className={`font-bold ${meshHealth.status === 'PASS' ? 'text-emerald-600' : meshHealth.status === 'WARNING' ? 'text-amber-600' : 'text-rose-600'}`}>
                      {meshHealth.status}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Total Cells</div>
                    <div className="font-mono font-bold">{meshHealth.totalCells?.toLocaleString() ?? '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Max Non-Orthogonality</div>
                    <div className="font-mono font-bold">{meshHealth.maxNonOrthogonality !== null ? meshHealth.maxNonOrthogonality.toFixed(2) + '°' : '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Max Skewness</div>
                    <div className="font-mono font-bold">{meshHealth.maxSkewness !== null ? meshHealth.maxSkewness.toFixed(2) : '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Summary</div>
                    <div className="text-[10px] font-medium leading-tight">{meshHealth.summary ?? '—'}</div>
                  </div>
                </div>
              );
            })()}
          </div>
        </section>

        {/* Experimental Validation */}
        {selected.experimentalComparison && (
          <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-slate-900">Experimental Validation</h2>
              <span className="text-[10px] font-mono text-slate-500">
                Comparison only when geometry type and test conditions match
              </span>
            </div>
            {(() => {
              const comp = selected.experimentalComparison as ExperimentalComparison;
              const validationColor = (status: string) => {
                switch (status) {
                  case 'validated': return 'text-emerald-700 bg-emerald-50 border-emerald-200';
                  case 'outside_tolerance': return 'text-rose-700 bg-rose-50 border-rose-200';
                  case 'numerical_only': return 'text-slate-700 bg-slate-50 border-slate-200';
                  default: return 'text-slate-700 bg-slate-50 border-slate-200';
                }
              };
              const validationLabel = (status: string) => {
                switch (status) {
                  case 'validated': return 'Validated within tolerance';
                  case 'outside_tolerance': return 'Outside validation tolerance';
                  case 'numerical_only': return 'Numerical verification only';
                  default: return 'Data unavailable';
                }
              };

              if (!comp.benchmark || !comp.conditionsMatch) {
                return (
                  <div className="p-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
                    <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider mb-2">
                      No matching experimental benchmark
                    </div>
                    <div className="text-xs text-slate-600">
                      {comp.benchmark
                        ? `Conditions do not match this benchmark. Result is numerical verification only.`
                        : `No experimental benchmark available for this geometry type and operating condition.`}
                    </div>
                    {comp.sourceCitation && (
                      <div className="text-[10px] text-slate-500 mt-2 font-mono">
                        Reference: {comp.sourceCitation}
                      </div>
                    )}
                  </div>
                );
              }

              const bench = comp.benchmark;
              const renderCoeff = (key: 'cD' | 'cL', label: string) => {
                const c = comp.comparison[key];
                if (!c) return null;
                return (
                  <div key={key} className="p-3 rounded-lg border border-[#E2E8F0] bg-white">
                    <div className="flex items-start justify-between mb-2">
                      <div className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">{label}</div>
                      <span className={`px-2 py-0.5 rounded text-[9px] font-bold ${validationColor(c.validationStatus ?? 'numerical_only')}`}>
                        {validationLabel(c.validationStatus ?? 'numerical_only')}
                      </span>
                    </div>
                    <div className="text-xs font-mono space-y-1">
                      <div className="flex justify-between">
                        <span>Benchmark:</span> <span className="font-bold">{bench.name}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Reference:</span> <span className="text-slate-600 font-mono truncate">{bench.reference}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Experimental:</span>
                        <span className="font-bold">{c.experimental !== null ? c.experimental.toFixed(4) : '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Simulated:</span>
                        <span className="font-bold">{c.simulated !== null ? c.simulated.toFixed(4) : '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Difference:</span>
                        <span className="font-bold">{c.difference !== null ? c.difference.toFixed(4) : '—'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Relative error:</span>
                        <span className={`font-bold ${c.relativeErrorPercent !== null && c.relativeErrorPercent <= 10 ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {c.relativeErrorPercent !== null ? `${c.relativeErrorPercent.toFixed(2)}%` : '—'}
                        </span>
                      </div>
                      {c.withinUncertainty !== null && (
                        <div className="flex justify-between">
                          <span>Within experimental uncertainty:</span>
                          <span className={`font-bold ${c.withinUncertainty ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {c.withinUncertainty ? 'Yes' : 'No'}
                          </span>
                        </div>
                      )}
                      {bench.applicabilityLimits.length > 0 && (
                        <div className="mt-2 text-[10px] text-slate-500">
                          <span className="font-bold">Applicability:</span> {bench.applicabilityLimits.join('; ')}.
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500 mt-2">
                        Validation applies only to the tested benchmark conditions, not to arbitrary geometries.
                      </div>
                    </div>
                  </div>
                );
              };

              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {renderCoeff('cD', 'Drag Coefficient (Cd)')}
                  {renderCoeff('cL', 'Lift Coefficient (Cl)')}
                </div>
              );
            })()}
          </section>
        )}

        {/* Source of Truth / Traceability */}
        {sourceOfTruth && (
          <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900">Result Traceability (Source of Truth)</h2>
              <span className="text-[10px] font-mono text-slate-500">Every value traces to an actual OpenFOAM file</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono">
              <div>
                <div className="text-slate-500">Case ID</div>
                <div className="text-slate-900">{sourceOfTruth.caseId}</div>
              </div>
              <div>
                <div className="text-slate-500">Solver</div>
                <div className="text-slate-900">{sourceOfTruth.solverName} ({sourceOfTruth.solverVersion})</div>
              </div>
              <div>
                <div className="text-slate-500">Solver Stage</div>
                <div className="text-slate-900">{sourceOfTruth.solverStage}</div>
              </div>
              <div>
                <div className="text-slate-500">Final Iteration</div>
                <div className="text-slate-900">{sourceOfTruth.finalSolutionTime ?? '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">Force Coefficients File</div>
                <div className="text-slate-900 truncate">{sourceOfTruth.sourceFiles.forceCoefficients ?? '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">Residuals Log</div>
                <div className="text-slate-900 truncate">{sourceOfTruth.sourceFiles.residualsLog}</div>
              </div>
              <div>
                <div className="text-slate-500">VTK Output</div>
                <div className="text-slate-900 truncate">{sourceOfTruth.sourceFiles.vtkOutput ?? '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">VTU Output</div>
                <div className="text-slate-900 truncate">{sourceOfTruth.sourceFiles.vtuOutput ?? '—'}</div>
              </div>
              <div>
                <div className="text-slate-500">Extraction Timestamp</div>
                <div className="text-slate-900">{new Date(sourceOfTruth.extractionTimestamp).toLocaleString()}</div>
              </div>
            </div>
          </section>
        )}

        {/* VTU File List for 3D Viewer */}
        {selected.vtuFiles && selected.vtuFiles.length > 0 && (
          <section className="bg-white rounded-xl border border-[#E2E8F0] p-6 shadow-xs">
            <h2 className="text-lg font-bold text-slate-900 mb-4">VTK Output Files (for 3D Visualization)</h2>
            <p className="text-xs text-slate-500 mb-4">
              OpenFOAM foamToVTK produces XML VTU/VTP files. These can be loaded in ParaView or the 3D viewer.
            </p>
            <ul className="divide-y divide-slate-100">
              {selected.vtuFiles.map((file, idx) => (
                <li key={idx} className="p-3 text-xs font-mono">
                  <span className="text-slate-500">{file}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
};

export default ResultsPage;
