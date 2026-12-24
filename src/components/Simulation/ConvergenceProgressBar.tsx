import React from 'react';
import { motion } from 'motion/react';
import { Activity, CheckCircle2, Clock, Zap, AlertCircle } from 'lucide-react';

interface ConvergenceProgressBarProps {
  iteration: number;
  maxIterations: number;
  pipelineProgress: number;
  pipelineStage: 'idle' | 'meshing' | 'solving' | 'post-processing' | 'completed' | 'failed' | 'cancelled';
  isRunning: boolean;
  isConverged: boolean;
  isFailed?: boolean;
  terminationReason?: string | null;
  runtimeSeconds: number;
  continuityResidual: number | null;
  momentumResidual: number | null;
  energyResidual: number | null;
}

export const ConvergenceProgressBar: React.FC<ConvergenceProgressBarProps> = ({
  iteration = 0,
  maxIterations = 500,
  pipelineProgress = 0,
  pipelineStage = 'idle',
  isRunning = false,
  isConverged = false,
  isFailed = false,
  terminationReason = null,
  runtimeSeconds = 0,
  continuityResidual = null,
  momentumResidual = null,
  energyResidual = null,
}) => {
  // Defensive: ensure numeric values are never NaN/undefined to prevent blank screen
  const safePipelineProgress = Number.isFinite(pipelineProgress) ? pipelineProgress : 0;
  const safeMaxIterations = Number.isFinite(maxIterations) && maxIterations > 0 ? maxIterations : 500;
  const safeIteration = Number.isFinite(iteration) ? iteration : 0;
  const safeRuntimeSeconds = Number.isFinite(runtimeSeconds) ? runtimeSeconds : 0;

  // Pipeline progress (meshing → solving → post-processing) is separate from
  // iteration progress (actual OpenFOAM iteration count within the solving phase).
  // A failed simulation must never display 100% or CONVERGED.
  const pipelineRatio = isFailed
    ? Math.min(0.99, safePipelineProgress / 100)
    : Math.min(1, safePipelineProgress / 100);
  const pipelinePercent = isFailed
    ? Math.min(99, Math.round(pipelineRatio * 100))
    : Math.round(pipelineRatio * 100);

  // Iteration progress within the solving phase only — never equated to convergence.
  const iterationRatio = safeIteration / safeMaxIterations;
  const iterationPercent = Math.round(iterationRatio * 100);

  const itersPerSec = safeRuntimeSeconds > 0 ? safeIteration / safeRuntimeSeconds : 0;
  const remainingIters = Math.max(0, safeMaxIterations - safeIteration);
  const etaSeconds = itersPerSec > 0 ? remainingIters / itersPerSec : 0;

  const getPipelinePhase = () => {
    if (isFailed) return { label: 'Solver Execution Failed', sub: 'Non-convergence or boundary divergence detected', color: 'text-rose-600' };
    if (pipelineStage === 'completed' && isConverged) return { label: 'Pipeline Complete — Numerically Converged', sub: 'All residuals met tolerance; solution accepted', color: 'text-emerald-600' };
    if (pipelineStage === 'completed' && !isConverged) return { label: 'Pipeline Complete — Solver Not Converged', sub: terminationReason || 'Residuals did not meet tolerance. Results are preliminary.', color: 'text-amber-600' };
    if (pipelineStage === 'cancelled') return { label: 'Pipeline Cancelled by User', sub: 'Case files cleaned up; no results produced', color: 'text-slate-600' };
    if (pipelineStage === 'failed') return { label: 'Pipeline Failed', sub: 'OpenFOAM solver terminated with an error', color: 'text-rose-600' };
    if (pipelineStage === 'post-processing') return { label: 'Phase 5: Post-Processing (foamToVTK)', sub: 'Exporting VTK/field data and force coefficients', color: 'text-purple-600' };
    if (pipelineStage === 'solving') return { label: 'Phase 4: Solver Execution', sub: 'Iterating Navier-Stokes equations toward steady state', color: 'text-teal-600' };
    if (pipelineStage === 'meshing') return { label: 'Phase 3: Mesh Generation & Verification', sub: 'blockMesh → snappyHexMesh → checkMesh quality gate', color: 'text-sky-600' };
    if (pipelineProgress < 25) return { label: 'Phase 1: Case Setup', sub: 'Writing OpenFOAM case dictionaries & blockMesh', color: 'text-sky-600' };
    return { label: 'Phase 2: Surface Feature Extraction', sub: 'Preparing STL surface features for snappyHexMesh', color: 'text-teal-600' };
  };

  const currentPhase = getPipelinePhase();

  const isTelemetryAvailable = continuityResidual !== null || momentumResidual !== null || energyResidual !== null;
  const isContinuityGood = continuityResidual !== null && continuityResidual < 1e-3;
  const isMomentumGood = momentumResidual !== null && momentumResidual < 1e-3;
  const isEnergyGood = energyResidual !== null && energyResidual < 1e-3;

  const isPaused = !isRunning && !isConverged && !isFailed && iteration > 0;
  const isReady = !isRunning && !isConverged && !isFailed && iteration === 0;

  return (
    <div className="glass-surface bg-white/95 dark:bg-slate-900/90 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
      {/* Top Header with Pipeline Stage & ETA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className={`p-2 rounded-xl ${
            isFailed
              ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
              : isConverged
              ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
              : pipelineStage === 'solving' || pipelineStage === 'meshing' || pipelineStage === 'post-processing'
              ? 'bg-teal-50 text-teal-600 dark:bg-teal-950/50 dark:text-teal-400'
              : pipelineStage === 'completed'
              ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
          }`}>
            {isFailed ? (
              <AlertCircle className="w-4 h-4" />
            ) : isConverged ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Activity className="w-4 h-4" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                CFD Pipeline Stage
              </span>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase ${
                  isFailed
                    ? 'bg-rose-100 text-rose-700 border border-rose-300 dark:bg-rose-950 dark:text-rose-300'
                    : isConverged
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                    : pipelineStage === 'solving'
                    ? 'bg-teal-100 text-teal-800 border border-teal-300 dark:bg-teal-950 dark:text-teal-300 shadow-[0_0_6px_rgba(20,184,166,0.25)]'
                    : pipelineStage === 'meshing'
                    ? 'bg-sky-100 text-sky-800 border border-sky-300 dark:bg-sky-950 dark:text-sky-300'
                    : pipelineStage === 'post-processing'
                    ? 'bg-purple-100 text-purple-800 border border-purple-300 dark:bg-purple-950 dark:text-purple-300'
                    : pipelineStage === 'completed'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                    : pipelineStage === 'failed'
                    ? 'bg-rose-100 text-rose-700 border border-rose-300 dark:bg-rose-950 dark:text-rose-300'
                    : pipelineStage === 'cancelled'
                    ? 'bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300'
                    : 'bg-slate-100 text-slate-700 border border-slate-300 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {isFailed ? 'FAILED'
                  : isConverged ? 'NUMERICALLY CONVERGED'
                  : pipelineStage === 'meshing' ? 'MESHING'
                  : pipelineStage === 'solving' ? 'SOLVING'
                  : pipelineStage === 'post-processing' ? 'POST-PROCESSING'
                  : pipelineStage === 'completed' ? 'COMPLETED'
                  : pipelineStage === 'failed' ? 'FAILED'
                  : pipelineStage === 'cancelled' ? 'CANCELLED'
                  : 'READY'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1">
              <span className="font-semibold text-slate-900 dark:text-slate-200">{currentPhase.label}</span>
              <span className="hidden sm:inline text-slate-400">•</span>
              <span className="truncate max-w-[280px] sm:max-w-none">{currentPhase.sub}</span>
            </div>
          </div>
        </div>

        {/* Live Numbers */}
        <div className="flex items-center gap-3 sm:gap-4 text-xs font-mono self-start sm:self-auto shrink-0 mt-2 sm:mt-0">
          <div className="text-right">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Solve Rate</span>
            <span className="font-bold text-slate-900 dark:text-white flex items-center justify-end gap-1">
              <Zap className="w-3 h-3 text-teal-600 dark:text-teal-400" />
              {itersPerSec.toFixed(1)} it/s
            </span>
          </div>

          <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />

          <div className="text-right">
            <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Est. Time Remaining</span>
            <span className="font-bold text-slate-900 dark:text-white flex items-center justify-end gap-1">
              <Clock className="w-3 h-3 text-teal-600 dark:text-teal-400" />
              {(isConverged || pipelineStage === 'completed') ? '0.0s' : `${etaSeconds.toFixed(1)}s`}
            </span>
          </div>
        </div>
      </div>

      {/* Main Progress Track (Pipeline Progress — NOT iteration progress) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
              {pipelinePercent}%
            </span>
            <span className="text-slate-400">/</span>
            <span className="text-slate-600 dark:text-slate-400 tabular-nums">
              100% pipeline
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">Pipeline:</span>
            <span className={`font-extrabold text-sm tabular-nums ${isFailed ? 'text-rose-600' : isConverged ? 'text-emerald-600' : 'text-teal-600'}`}>
              {pipelinePercent}%
            </span>
          </div>
        </div>

        {/* Progress Track — represents pipeline stages, not solver iterations */}
        <div className="relative w-full h-3.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shadow-inner">
          <motion.div
            className={`h-full relative ${
              isFailed
                ? 'bg-rose-500'
                : isConverged
                ? 'bg-gradient-to-r from-teal-600 to-emerald-500'
                : pipelineStage === 'post-processing'
                ? 'bg-gradient-to-r from-purple-600 to-fuchsia-500'
                : 'bg-gradient-to-r from-teal-600 via-cyan-600 to-sky-500'
            }`}
            initial={{ width: 0 }}
            animate={{ width: `${pipelinePercent}%` }}
            transition={{ type: 'spring', damping: 25, stiffness: 120 }}
          >
            {isRunning && !isConverged && !isFailed && (
              <motion.div
                className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                animate={{ x: ['-100%', '200%'] }}
                transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}
              />
            )}
          </motion.div>

          <div className="absolute inset-0 flex justify-between px-1 pointer-events-none">
            <div className="w-px h-full bg-white/40" style={{ left: '25%' }} />
            <div className="w-px h-full bg-white/40" style={{ left: '50%' }} />
            <div className="w-px h-full bg-white/40" style={{ left: '75%' }} />
          </div>
        </div>

        <div className="flex justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 px-0.5">
          <span>0 (Init)</span>
          <span>Meshing</span>
          <span>Solving</span>
          <span>Post-Processing</span>
          <span>100% (Complete)</span>
        </div>
      </div>

      {/* Iteration Progress (within solving phase only — NOT convergence) */}
      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between text-xs font-mono">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-slate-900 dark:text-white tabular-nums">
              {iteration.toLocaleString()}
            </span>
            <span className="text-slate-400">/</span>
            <span className="text-slate-600 dark:text-slate-400 tabular-nums">
              {maxIterations.toLocaleString()} iterations
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">Iteration:</span>
            <span className="font-extrabold text-sm tabular-nums text-slate-600">
              {iterationPercent}%
            </span>
          </div>
        </div>

        {/* Iteration track — shown separately, never labeled as convergence */}
        <div className="relative w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shadow-inner">
          <motion.div
            className="h-full bg-slate-400 dark:bg-slate-600"
            initial={{ width: 0 }}
            animate={{ width: `${iterationPercent}%` }}
            transition={{ type: 'spring', damping: 25, stiffness: 120 }}
          />
        </div>
        <p className="text-[10px] text-slate-500 dark:text-slate-400">
          Iteration progress within the solving phase only. Reaching {maxIterations} iterations does NOT mean numerical convergence — that is determined by residual tolerance.
        </p>
      </div>

      {/* Residual Metric Cards */}
      <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-mono">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Continuity (p)</span>
            <span className={`w-2 h-2 rounded-full ${continuityResidual === null ? 'bg-slate-300' : isContinuityGood ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          </div>
          <span className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {continuityResidual === null ? '—' : continuityResidual.toExponential(2)}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Momentum (Ux)</span>
            <span className={`w-2 h-2 rounded-full ${momentumResidual === null ? 'bg-slate-300' : isMomentumGood ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          </div>
          <span className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {momentumResidual === null ? '—' : momentumResidual.toExponential(2)}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Turbulence (k-ω)</span>
            <span className={`w-2 h-2 rounded-full ${energyResidual === null ? 'bg-slate-300' : isEnergyGood ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          </div>
          <span className="font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {energyResidual === null ? '—' : energyResidual.toExponential(2)}
          </span>
        </div>
      </div>
    </div>
  );
};

export default ConvergenceProgressBar;
