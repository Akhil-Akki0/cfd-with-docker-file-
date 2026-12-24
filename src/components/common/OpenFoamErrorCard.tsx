import React from 'react';
import {
  AlertCircle,
  Wrench,
  Zap,
  FileCode,
  ArrowUpRight,
  RefreshCw,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from 'lucide-react';
import { Tooltip } from './Tooltip';

interface FixAction {
  label: string;
  action: string;
  description: string;
}

interface OpenFoamErrorCardProps {
  error: {
    code: string;
    title: string;
    message: string;
    remediation: string;
    detailExcerpt?: string;
    fixActions?: FixAction[];
  };
  onFixAction: (actionId: string) => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
}

const ERROR_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  FLOATING_POINT_EXCEPTION: AlertCircle,
  COURANT_LIMIT_EXCEEDED: Zap,
  CONTINUITY_DIVERGENCE: AlertCircle,
  CHECK_MESH_FAILED: FileCode,
  MESH_GENERATION_FAILED: FileCode,
  FOAM_FATAL_ERROR: AlertCircle,
  OPENFOAM_UNAVAILABLE: HelpCircle,
  EXECUTION_TIMEOUT: AlertCircle,
  MPI_EXECUTION_FAILED: HelpCircle,
  SIMULATION_ABORTED: AlertCircle,
  SOLVER_EXECUTION_FAILED: AlertCircle,
};

const ERROR_COLORS: Record<string, string> = {
  FLOATING_POINT_EXCEPTION: 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200',
  COURANT_LIMIT_EXCEEDED: 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200',
  CONTINUITY_DIVERGENCE: 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200',
  CHECK_MESH_FAILED: 'border-sky-500 bg-sky-50 dark:bg-sky-950/30 text-sky-800 dark:text-sky-200',
  MESH_GENERATION_FAILED: 'border-sky-500 bg-sky-50 dark:bg-sky-950/30 text-sky-800 dark:text-sky-200',
  FOAM_FATAL_ERROR: 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200',
  OPENFOAM_UNAVAILABLE: 'border-violet-500 bg-violet-50 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200',
  EXECUTION_TIMEOUT: 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200',
  MPI_EXECUTION_FAILED: 'border-violet-500 bg-violet-50 dark:bg-violet-950/30 text-violet-800 dark:text-violet-200',
  SIMULATION_ABORTED: 'border-slate-500 bg-slate-50 dark:bg-slate-950/30 text-slate-800 dark:text-slate-200',
  SOLVER_EXECUTION_FAILED: 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200',
};

const ACTION_COLORS: Record<string, string> = {
  auto_stabilize_upwind: 'bg-rose-600 hover:bg-rose-500 text-white',
  auto_lower_cfl: 'bg-amber-600 hover:bg-amber-500 text-white',
  increase_surface_refinement: 'bg-sky-600 hover:bg-sky-500 text-white',
  enable_feature_refinement: 'bg-sky-600 hover:bg-sky-500 text-white',
  auto_regenerate_boundary_files: 'bg-violet-600 hover:bg-violet-500 text-white',
};

export const OpenFoamErrorCard: React.FC<OpenFoamErrorCardProps> = ({
  error,
  onFixAction,
  isExpanded = false,
  onToggleExpand,
}) => {
  const IconComponent = ERROR_ICONS[error.code] || AlertCircle;
  const baseColor = ERROR_COLORS[error.code] || ERROR_COLORS.SOLVER_EXECUTION_FAILED;

  return (
    <div
      className={`rounded-xl border-2 transition-all duration-300 overflow-hidden ${baseColor} ${
        isExpanded ? 'shadow-lg' : 'shadow-md'
      }`}
      data-testid={`error-card-${error.code}`}
    >
      {/* Header */}
      <div className="p-4 flex items-start gap-3 cursor-pointer" onClick={onToggleExpand}>
        <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 bg-current/10">
          <IconComponent className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-sm text-current">{error.title}</h3>
          <p className="text-[11px] opacity-80 mt-0.5 font-mono">{error.code}</p>
        </div>
        {onToggleExpand && (
          <button
            className="p-1.5 rounded hover:bg-white/20 dark:hover:bg-black/20 transition-colors shrink-0"
            onClick={(e) => { e.stopPropagation(); onToggleExpand(); }}
            aria-label={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Expanded Content */}
      <div className={`border-t border-current/20 transition-all duration-300 ${isExpanded ? 'block' : 'hidden'}`}>
        <div className="p-4 space-y-3">
          {/* Main Message */}
          <div className="bg-white/10 dark:bg-black/10 rounded-lg p-3 border border-current/20">
            <p className="text-xs leading-relaxed">{error.message}</p>
          </div>

          {/* Remediation */}
          <div className="bg-green-500/10 dark:bg-green-900/20 border border-green-500/20 rounded-lg p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-green-500 shrink-0" />
              <span className="font-semibold text-xs text-green-600 dark:text-green-400">Recommended Action</span>
            </div>
            <p className="text-[11px] text-green-700 dark:text-green-300">{error.remediation}</p>
          </div>

          {/* Detail Excerpt */}
          {error.detailExcerpt && (
            <details className="group">
              <summary className="cursor-pointer flex items-center justify-between text-[10px] font-mono text-current/70">
                <span>Developer Diagnostic Details</span>
                <svg className="w-3.5 h-3.5 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </summary>
              <div className="mt-2 p-2 bg-black/20 dark:bg-white/10 rounded font-mono text-[9px] text-current/60 border border-current/10 overflow-x-auto whitespace-pre-wrap">
                {error.detailExcerpt}
              </div>
            </details>
          )}

          {/* 1-Click Fix Actions */}
          {error.fixActions && error.fixActions.length > 0 && (
            <div className="pt-2 border-t border-current/20">
              <div className="flex items-center gap-2 mb-2">
                <Wrench className="w-3.5 h-3.5 text-current/70" />
                <span className="font-semibold text-xs text-current/80">1-Click Automated Fixes</span>
              </div>
              <div className="space-y-2">
                {error.fixActions.map((action, idx) => (
                  <Tooltip
                    key={action.action}
                    title={action.description}
                    content={action.description}
                    position="top"
                  >
                    <button
                      onClick={() => onFixAction(action.action)}
                      className={`w-full px-3 py-2 rounded-lg font-semibold text-xs transition-all cursor-pointer flex items-center justify-center gap-2 ${ACTION_COLORS[action.action] || 'bg-sky-600 hover:bg-sky-500 text-white'}`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{action.label}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
                    </button>
                  </Tooltip>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OpenFoamErrorCard;