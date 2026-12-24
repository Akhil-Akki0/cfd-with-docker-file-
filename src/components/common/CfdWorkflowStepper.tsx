import React from 'react';
import { usePlatform } from '../../context/PlatformContext';
import { ArrowRight, Upload, Settings, PlayCircle, BarChart3, CheckCircle2, AlertTriangle } from 'lucide-react';
import { sound } from '../../utils/soundEffects';

type WorkflowStep = {
  id: 'geometry' | 'setup' | 'runner' | 'results';
  step: number;
  label: string;
  subLabel: string;
  page: string;
  icon: React.FC<{ className?: string }>;
};

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    id: 'geometry',
    step: 1,
    label: 'Upload Geometry',
    subLabel: 'STL / CAD file',
    page: 'geometry',
    icon: Upload,
  },
  {
    id: 'setup',
    step: 2,
    label: 'Configure Setup',
    subLabel: 'Mesh, solver, boundary conditions',
    page: 'setup',
    icon: Settings,
  },
  {
    id: 'runner',
    step: 3,
    label: 'Run Simulation',
    subLabel: 'OpenFOAM solver execution',
    page: 'runner',
    icon: PlayCircle,
  },
  {
    id: 'results',
    step: 4,
    label: 'Results & Validation',
    subLabel: 'Cd, Cl, mesh health, reports',
    page: 'results',
    icon: BarChart3,
  },
];

interface CfdWorkflowStepperProps {
  className?: string;
}

export const CfdWorkflowStepper: React.FC<CfdWorkflowStepperProps> = ({ className }) => {
  const { page, setPage, geometries, currentGeometryId, simConfig } = usePlatform();

  const currentGeometry = geometries.find((g) => g.id === currentGeometryId) || geometries[0];
  const hasGeometry = Boolean(currentGeometry?.stlBase64 || currentGeometry?.serverCaseId);

  const currentStepIndex = WORKFLOW_STEPS.findIndex((s) => s.page === page);
  const currentStep = currentStepIndex >= 0 ? WORKFLOW_STEPS[currentStepIndex] : WORKFLOW_STEPS[0];

  const completedSteps = WORKFLOW_STEPS.filter((s, idx) => idx < currentStepIndex);

  const isStepCompleted = (stepId: WorkflowStep['id']) => {
    if (stepId === 'geometry') return hasGeometry;
    if (stepId === 'setup') return hasGeometry && Boolean(simConfig.inletVelocity > 0);
    if (stepId === 'runner') return false;
    if (stepId === 'results') return false;
    return false;
  };

  const handleStepClick = (stepPage: string, stepId: WorkflowStep['id']) => {
    if (stepPage === page) return;
    if (!isStepCompleted(stepId) && stepId !== 'geometry') {
      sound.playWarning();
      return;
    }
    setPage(stepPage as any);
  };

  return (
    <div
      className={`w-full border rounded-xl shadow-xs p-1 flex gap-1 ${
        className || ''
      }`}
    >
      {WORKFLOW_STEPS.map((step, idx) => {
        const isCurrent = step.page === page;
        const isCompleted = idx < currentStepIndex;
        const isDone = isStepCompleted(step.id);
        const canClick = isCompleted || isCurrent || step.id === 'geometry';

        return (
          <button
            key={step.id}
            type="button"
            onClick={() => handleStepClick(step.page, step.id)}
            disabled={!canClick && !isCurrent}
            className={`flex-1 flex flex-col items-center justify-center gap-2 min-w-0 transition-all duration-200 ${
              isCurrent
                ? 'bg-[#0284C7] text-white shadow-sm'
                : isCompleted || isDone
                ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                : 'bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0]'
            } rounded-lg p-2 sm:p-3 text-xs sm:text-sm`}
          >
            <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mb-0.5 ${
              isCurrent
                ? 'bg-white text-[#0284C7] shadow-xs'
                : isCompleted || isDone
                ? 'bg-[#10B981] text-white'
                : 'bg-[#E2E8F0] text-[#94A3B8]'
            }`}>
              {isCurrent ? (
                <step.icon className="w-3 h-3" />
              ) : isCompleted || isDone ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <span className="font-bold">{step.step}</span>
              )}
            </div>
            <span className={`font-bold leading-tight text-[10px] sm:text-xs text-center ${isCurrent ? 'font-black' : 'font-semibold'}`}>
              {step.label}
            </span>
            <span className={`text-[9px] sm:text-[10px] text-center leading-none ${isCurrent ? 'text-white/90' : isCompleted || isDone ? 'text-[#065F46]' : 'text-[#94A3B8]'}`}>
              {step.subLabel}
            </span>
            {idx < WORKFLOW_STEPS.length - 1 && (
              <div className={`w-1 h-1 mx-1 ${isCurrent || isCompleted ? 'bg-[#0284C7]' : 'bg-[#E2E8F0]'}`} />
            )}
            {!canClick && !isCurrent && (
              <div className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#EF4444] border-2 border-white pointer-events-none" />
            )}
          </button>
        );
      })}
    </div>
  );
};

export const MissingPrerequisiteBanner: React.FC<{
  message: string;
  missingStep: 'geometry' | 'setup';
  onGoTo: () => void;
  className?: string;
}> = ({ message, missingStep, onGoTo, className }) => {
  const { setPage } = usePlatform();
  const stepLabel = missingStep === 'geometry' ? 'Geometry Upload' : 'Simulation Setup';
  const stepPage = missingStep === 'geometry' ? 'geometry' : 'setup';

  const handleGoTo = () => {
    sound.playClick();
    setPage(stepPage as any);
    onGoTo();
  };

  return (
    <div
      className={`bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#991B1B] ${
        className || ''
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
        <div className="space-y-0.5 flex-1 min-w-0">
          <div className="font-bold text-[#7F1D1D]">
            Missing required step — {stepLabel}
          </div>
          <div className="text-[11px] leading-relaxed">{message}</div>
        </div>
      </div>
      <button
        type="button"
        onClick={handleGoTo}
        className="px-3 py-1.5 bg-[#EF4444] hover:bg-[#DC2626] text-white rounded-lg text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0 sm:shrink-0"
      >
        <ArrowRight className="w-3.5 h-3.5" />
        <span>Go to {stepLabel}</span>
      </button>
    </div>
  );
};

export default CfdWorkflowStepper;
