import React from 'react';
import { Settings, Zap, HelpCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import { Tooltip } from './Tooltip';

export type UIModes = 'guided' | 'expert';

interface ModeToggleProps {
  mode: UIModes;
  onModeChange: (mode: UIModes) => void;
  className?: string;
}

export const ModeToggle: React.FC<ModeToggleProps> = ({ mode, onModeChange, className = '' }) => {
  return (
    <div className={`flex items-center gap-2 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200 dark:border-slate-700 rounded-xl px-2 py-1.5 ${className}`}>
      <Tooltip
        title="Guided Mode"
        content="Streamlined workflow with presets, auto-meshing, and 3-tier accuracy slider. Best for students and quick validation."
      >
        <button
          onClick={() => onModeChange('guided')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            mode === 'guided'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Guided</span>
        </button>
      </Tooltip>

      <Tooltip
        title="Expert Mode"
        content="Full OpenFOAM control: boundary conditions, turbulence models, discretization schemes, mesh refinement zones, MRF zones."
      >
        <button
          onClick={() => onModeChange('expert')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
            mode === 'expert'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Expert</span>
        </button>
      </Tooltip>
    </div>
  );
};

export default ModeToggle;