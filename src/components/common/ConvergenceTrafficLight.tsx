import React from 'react';
import { Circle, CheckCircle2, AlertTriangle, Loader2, Info, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Tooltip } from './Tooltip';

type ConvergenceStatus = 'initializing' | 'stabilizing' | 'converged' | 'unknown';

interface ConvergenceData {
  status: ConvergenceStatus;
  variancePct: number | null;
  cD: number | null;
  cL: number | null;
  sampleCount: number;
}

interface ConvergenceTrafficLightProps {
  data: ConvergenceData | null;
  compact?: boolean;
  showDetails?: boolean;
}

const STATUS_CONFIG = {
  initializing: {
    label: 'Initializing / Unstable',
    color: 'bg-red-500',
    borderColor: 'border-red-500',
    textColor: 'text-red-600 dark:text-red-400',
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
    description: 'Force variance > 2.0% — solver is still settling or diverging',
  },
  stabilizing: {
    label: 'Stabilizing',
    color: 'bg-amber-500',
    borderColor: 'border-amber-500',
    textColor: 'text-amber-600 dark:text-amber-400',
    icon: <Loader2 className="w-3.5 h-3.5 animate-spin" />,
    description: 'Force variance 0.1%–2.0% — solution is converging',
  },
  converged: {
    label: 'Converged — 95%+ Reliable',
    color: 'bg-emerald-500',
    borderColor: 'border-emerald-500',
    textColor: 'text-emerald-600 dark:text-emerald-400',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    description: 'Force variance < 0.1% — solution has converged reliably',
  },
  unknown: {
    label: 'Waiting for Data',
    color: 'bg-slate-400',
    borderColor: 'border-slate-400',
    textColor: 'text-slate-600 dark:text-slate-400',
    icon: <Circle className="w-3.5 h-3.5" />,
    description: 'Insufficient force coefficient history to assess convergence',
  },
};

export const ConvergenceTrafficLight: React.FC<ConvergenceTrafficLightProps> = ({
  data,
  compact = false,
  showDetails = true,
}) => {
  if (!data) {
    return (
      <Tooltip title="Convergence Status" content="Waiting for force coefficient data from solver...">
        <div className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50 ${compact ? 'text-xs' : 'text-sm'}`}>
          <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
          <span className="font-medium text-slate-600 dark:text-slate-400">Waiting for data...</span>
        </div>
      </Tooltip>
    );
  }

  const config = STATUS_CONFIG[data.status];
  const varianceText = data.variancePct !== null ? `${data.variancePct.toFixed(3)}%` : '—';
  const cDText = data.cD !== null ? data.cD.toFixed(5) : '—';
  const cLText = data.cL !== null ? data.cL.toFixed(5) : '—';

  if (compact) {
    return (
      <Tooltip title={config.label} content={config.description}>
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg border font-mono text-xs">
          <span className={`w-2 h-2 rounded-full ${config.color} animate-pulse`} />
          <span className="font-semibold text-slate-700 dark:text-slate-300">{config.label}</span>
          <span className="text-slate-500 dark:text-slate-400">|</span>
          <span className="font-bold {config.textColor}">σ={varianceText}</span>
        </div>
      </Tooltip>
    );
  }

  return (
    <Tooltip title={config.label} content={config.description}>
      <div className={`rounded-xl border-2 p-4 ${config.borderColor} ${config.color}/10 bg-white dark:bg-slate-900`}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center ${config.color}/20`}>
              {config.icon}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm {config.textColor}">{config.label}</h3>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/50 dark:bg-black/30 border border-current/20">
                  {data.status.toUpperCase()}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{config.description}</p>
            </div>
          </div>

          {showDetails && (
            <div className="flex items-center gap-4 shrink-0">
              <div className="flex flex-col items-end gap-1">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Variance</div>
                <div className="font-bold text-lg font-mono {config.textColor}">{varianceText}</div>
              </div>
              <div className="w-px h-8 bg-slate-200 dark:bg-slate-700" />
              <div className="flex flex-col items-end gap-1">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Cd (Drag)</div>
                <div className="font-bold text-sm font-mono text-slate-700 dark:text-slate-300">{cDText}</div>
              </div>
              <div className="w-px h-8 bg-slate-200 dark:bg-slate-700" />
              <div className="flex flex-col items-end gap-1">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Cl (Lift)</div>
                <div className="font-bold text-sm font-mono text-blue-600 dark:text-blue-400">{cLText}</div>
              </div>
              <div className="w-px h-8 bg-slate-200 dark:bg-slate-700" />
              <div className="flex flex-col items-end gap-1">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Samples</div>
                <div className="font-bold text-sm font-mono text-slate-700 dark:text-slate-300">{data.sampleCount}</div>
              </div>
            </div>
          )}
        </div>

        {showDetails && data.variancePct !== null && (
          <div className="mt-3 pt-3 border-t border-current/20">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-slate-500 dark:text-slate-400">
                Force coefficient rolling variance (last {data.sampleCount} iterations)
              </span>
              <div className="flex items-center gap-2">
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                  data.variancePct < 0.1 ? 'bg-emerald-100 text-emerald-700' :
                  data.variancePct < 2.0 ? 'bg-amber-100 text-amber-700' :
                  'bg-rose-100 text-rose-700'
                }`}>
                  {data.variancePct < 0.1 ? 'CONVERGED' : data.variancePct < 2.0 ? 'STABILIZING' : 'UNSTABLE'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </Tooltip>
  );
};

export default ConvergenceTrafficLight;