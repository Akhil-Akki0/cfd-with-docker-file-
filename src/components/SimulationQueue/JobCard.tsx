import React from 'react';
import { SimulationJob, JobStatus } from '../../types';
import { sound } from '../../utils/soundEffects';
import {
  Pause,
  Play,
  RotateCcw,
  X,
  Trash2,
  ShieldAlert,
} from 'lucide-react';
import { OpenFoamErrorCard } from '../common/OpenFoamErrorCard';
import { translateOpenFoamError } from '../../utils/openfoamErrorTranslator';

interface JobCardProps {
  job: SimulationJob;
  isSelected: boolean;
  isRunning: boolean;
  activeJob: SimulationJob | undefined;
  onSelect: (jobId: string) => void;
  onPause: (jobId: string) => void;
  onResume: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onCancel: (jobId: string) => void;
  onDelete: (jobId: string) => void;
  showErrorCard: { jobId: string; expanded: boolean } | null;
  setShowErrorCard: (card: { jobId: string; expanded: boolean } | null) => void;
  handleFixAction: (actionId: string) => void;
}

export const JobCard: React.FC<JobCardProps> = ({
  job,
  isSelected,
  isRunning,
  activeJob,
  onSelect,
  onPause,
  onResume,
  onRetry,
  onCancel,
  onDelete,
  showErrorCard,
  setShowErrorCard,
  handleFixAction,
}) => {
  const errorCard = job.status === 'failed' ? (
    <div>
      <OpenFoamErrorCard
        error={translateOpenFoamError(job.logs.join('\n'), job.solver, 1)}
        onFixAction={handleFixAction}
        isExpanded={showErrorCard?.jobId === job.id && showErrorCard.expanded}
        onToggleExpand={() => setShowErrorCard(
          showErrorCard?.jobId === job.id
            ? { jobId: job.id, expanded: !showErrorCard.expanded }
            : { jobId: job.id, expanded: true }
        )}
      />
    </div>
  ) : null;

  return (
    <div
      key={job.id}
      onClick={() => onSelect(job.id)}
      className={`p-3 rounded-xl border transition-all cursor-pointer text-left ${
        isSelected
          ? 'border-[#0284C7] bg-[#E0F2FE]/40 dark:bg-blue-950/40 shadow-xs'
          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white/70 dark:bg-slate-900/50'
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <div className="flex items-center gap-1.5 truncate">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              job.status === 'running'
                ? 'bg-[#0284C7] shadow-[0_0_8px_#0284c7]'
                : job.status === 'completed'
                ? 'bg-[#10B981]'
                : job.status === 'failed'
                ? 'bg-[#EF4444]'
                : 'bg-[#F59E0B]'
            }`}
          />
          <span className="font-bold text-xs truncate">{job.name}</span>
        </div>

        <span
          className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full font-bold uppercase ${
            job.status === 'running'
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
              : job.status === 'completed'
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-300'
              : job.status === 'failed'
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-300'
              : 'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300'
          }`}
        >
          {job.status}
        </span>
      </div>

      {/* Info & Progress */}
      <div className="flex items-center justify-between text-[11px] text-[#64748B] mb-2 font-mono">
        <span>{job.solver} • α = {job.aoa}° • {job.velocity} m/s</span>
        <span>{job.progress}%</span>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden mb-2">
        <div
          className={`h-full transition-all duration-300 ${
            job.status === 'completed'
              ? 'bg-[#10B981]'
              : job.status === 'failed'
              ? 'bg-[#EF4444]'
              : 'bg-[#0284C7]'
          }`}
          style={{ width: `${job.progress}%` }}
        />
      </div>

      {/* Topology & Solver Fallback Badge */}
      {job.syntheticWakeActive && (
        <div className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-900 mb-2 font-mono">
          <ShieldAlert className="w-3 h-3 shrink-0" />
          <span>checkMesh Fallback: Synthetic Wake Active</span>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
        <div className="text-[10px] text-[#94A3B8] font-mono">
          {job.status === 'completed' && `CL: ${job.cL.toFixed(2)} | CD: ${job.cD.toFixed(4)}`}
          {job.status === 'running' && `Iter: ${job.iteration}/${job.maxIterations}`}
          {job.status === 'queued' && 'Pending queue worker'}
          {job.status === 'failed' && (job.errorMessage || 'Solver Diverged')}
        </div>

        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {job.status === 'running' ? (
            <button
              onClick={() => onPause(job.id)}
              title="Pause Job"
              className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          ) : job.status === 'paused' ? (
            <button
              onClick={() => onResume(job.id)}
              title="Resume Job"
              className="p-1 hover:bg-blue-100 rounded text-blue-600"
            >
              <Play className="w-3.5 h-3.5" />
            </button>
          ) : null}

          {(job.status === 'failed' || job.status === 'completed') && (
            <button
              onClick={() => onRetry(job.id)}
              title="Retry Job"
              className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          {job.status === 'running' && (
            <button
              onClick={() => onCancel(job.id)}
              title="Cancel Job"
              className="p-1 hover:bg-rose-100 dark:hover:bg-rose-950 rounded text-rose-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => onDelete(job.id)}
            title="Delete from Queue"
            className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-400 hover:text-rose-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Error Card for Failed Jobs */}
      {errorCard}
    </div>
  );
};

export default JobCard;