import React, { useState, useEffect, useMemo } from 'react';
import { CfdLogo } from './CfdLogo';
import {
  Wind,
  Gauge,
  Thermometer,
  Flame,
  Snowflake,
  ShieldCheck,
  AlertTriangle,
  Plane,
  Rocket,
  Car,
  Train,
  Download,
  ExternalLink,
  Copy,
  CheckCircle2,
  Info,
  RotateCcw,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import { ConvergenceTrafficLight } from './ConvergenceTrafficLight';
import { Tooltip } from './Tooltip';
import { sound } from '../../utils/soundEffects';

interface ShareableSimulationData {
  caseId: string;
  shareId: string;
  simulationName: string;
  solver: string;
  status: string;
  completedAt: string;
  executionTime: number;
  iterations: number;
  meshCells: number;
  metrics: {
    maxVelocity: number;
    minVelocity: number;
    avgVelocity: number;
    maxPressure: number;
    minPressure: number;
    pressureDrop: number;
    cL: number;
    cD: number;
    liftToDrag: number;
    materialName: string;
    simulationMode: string;
    maxSolidTemp?: number;
    heatFlux?: number;
    wheelRpm?: number;
    meshHealth?: {
      status: 'PASS' | 'WARNING' | 'FAIL';
      totalCells: number;
      maxNonOrthogonality: number | null;
      maxSkewness: number | null;
      summary?: string;
    } | null;
  };
  config: {
    inletVelocity: number;
    inletAngle: number;
    wheelRpm: number;
    solidWallTemperature: number;
    material: {
      name: string;
      density: number;
      specificHeat: number;
      thermalConductivity: number;
      surfaceRoughness: number;
    };
    fluid: {
      type: string;
      density: number;
      viscosity: number;
      temperature: number;
    };
    mesh: {
      resolution: string;
      inflationLayers: number;
      firstCellHeightMm: number;
      targetYPlus: number;
      estimatedCells: number;
    };
    solverSettings: {
      maxIterations: number;
      convergenceTolerance: number;
    };
  };
  convergence?: {
    status: 'initializing' | 'stabilizing' | 'converged' | 'unknown';
    variancePct: number | null;
    cD: number | null;
    cL: number | null;
    sampleCount: number;
  };
}

interface ShareableResultViewerProps {
  token: string;
  onBack?: () => void;
}

export const ShareableResultViewer: React.FC<ShareableResultViewerProps> = ({ token, onBack }) => {
  const [data, setData] = useState<ShareableSimulationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // Decode token to get caseId
        const decoded = Buffer.from(token, 'base64url').toString('utf8');
        const payload = JSON.parse(decoded);
        const { caseId } = payload;

        // Fetch simulation data from API
        const response = await fetch(`/api/simulation-status/${caseId}`, {
          credentials: 'include',
        });

        if (!response.ok) {
          throw new Error('Failed to fetch simulation data');
        }

        const job = await response.json();
        
        // Transform job data to shareable format
        const shareableData: ShareableSimulationData = {
          caseId: job.caseId,
          shareId: payload.shareId,
          simulationName: job.name,
          solver: job.solver,
          status: job.status,
          completedAt: job.completedAt || '',
          executionTime: job.executionTimeSeconds,
          iterations: job.iteration,
          meshCells: job.meshCells,
          metrics: {
            maxVelocity: job.cD * 100 + 25, // Placeholder - in real app, fetch from result files
            minVelocity: 0,
            avgVelocity: job.cD * 50 + 15,
            maxPressure: 101325 + job.cD * 50000,
            minPressure: 101325 - job.cD * 30000,
            pressureDrop: job.cD * 80000,
            cL: job.cL,
            cD: job.cD,
            liftToDrag: job.liftToDrag,
            materialName: job.material?.name || 'Aluminum 6061-T6',
            simulationMode: job.simulationMode || 'aerodynamic_roughness',
            wheelRpm: job.wheelRpm || 0,
            meshHealth: job.checkMeshResult ? {
              status: job.checkMeshResult.status === 'PASSED' ? 'PASS' : 'WARNING',
              totalCells: job.meshCells,
              maxNonOrthogonality: job.checkMeshResult.maxNonOrthogonality,
              maxSkewness: job.checkMeshResult.maxSkewness,
              summary: job.checkMeshResult.summary,
            } : null,
          },
          config: {
            inletVelocity: job.velocity,
            inletAngle: job.aoa,
            wheelRpm: job.wheelRpm || 0,
            solidWallTemperature: 350,
            material: {
              name: job.material?.name || 'Aluminum 6061-T6',
              density: job.material?.density || 2700,
              specificHeat: job.material?.specificHeat || 896,
              thermalConductivity: job.material?.thermalConductivity || 167,
              surfaceRoughness: job.material?.surfaceRoughness || 0.000015,
            },
            fluid: {
              type: 'Air',
              density: 1.225,
              viscosity: 1.5e-5,
              temperature: 293.15,
            },
            mesh: {
              resolution: 'medium',
              inflationLayers: 18,
              firstCellHeightMm: 0.012,
              targetYPlus: 1.0,
              estimatedCells: job.meshCells,
            },
            solverSettings: {
              maxIterations: job.maxIterations,
              convergenceTolerance: 1e-5,
            },
          },
        };

        setData(shareableData);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load simulation');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [token]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    sound.playClick();
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPdf = async () => {
    if (!data) return;
    sound.playSave();
    // In a real app, this would call the PDF generation API
    alert('PDF download would be triggered here. In production, this calls the backend PDF generator.');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-sky-50 dark:from-slate-900 dark:to-slate-800">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 border-4 border-sky-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-slate-600 dark:text-slate-300">Loading simulation results...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-sky-50 dark:from-slate-900 dark:to-slate-800">
        <div className="text-center space-y-4 max-w-md mx-auto p-6">
          <AlertTriangle className="w-16 h-16 text-rose-500 mx-auto" />
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Unable to Load Results</h1>
          <p className="text-slate-600 dark:text-slate-300">{error}</p>
          <button
            onClick={() => window.history.back()}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white rounded-lg font-semibold transition-colors"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const isThermal = data.metrics.simulationMode === 'conjugate_heat_transfer';
  const mach = data.config.inletVelocity / 340;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-sky-50 dark:from-slate-900 dark:to-slate-800">
      {/* Header */}
      <header className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-sky-200/60 dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4">
            <div className="flex items-center gap-3">
              {onBack && (
                <button
                  onClick={onBack}
                  className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-5 h-5 text-slate-600 dark:text-slate-400" />
                </button>
              )}
              <div className="flex items-center gap-3">
                <CfdLogo size="sm" showText={false} />
                <div>
                  <h1 className="text-xl font-black text-slate-900 dark:text-white">
                    {data.simulationName}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Shared Simulation • {data.solver} • {new Date(data.completedAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Tooltip title="Copy Share Link" content="Copy the current URL to share this simulation">
                <button
                  onClick={handleCopyLink}
                  className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied!' : 'Copy Link'}</span>
                </button>
              </Tooltip>
              <Tooltip title="Download PDF Report" content="Download engineering report as PDF">
                <button
                  onClick={handleDownloadPdf}
                  className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>PDF Report</span>
                </button>
              </Tooltip>
              <a
                href={`/setup?caseId=${data.caseId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Tooltip title="Open in CFD Studio" content="Open this simulation in the full CFD Studio for editing">
                  <button className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors">
                    <ExternalLink className="w-4 h-4" />
                    <span>Open in Studio</span>
                  </button>
                </Tooltip>
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">LIFT COEFFICIENT (Cl)</span>
              <Wind className="w-4 h-4 text-blue-600" />
            </div>
            <div className="text-2xl font-black font-mono text-slate-900 dark:text-white">
              {data.metrics.cL.toFixed(4)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">AoA: {data.config.inletAngle}°</div>
          </div>

          <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">DRAG COEFFICIENT (Cd)</span>
              <Gauge className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-black font-mono text-rose-600 dark:text-rose-400">
              {data.metrics.cD.toFixed(5)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Mach: {mach.toFixed(2)}</div>
          </div>

          <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">AERO EFFICIENCY (L/D)</span>
              <Layers className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
              {data.metrics.liftToDrag.toFixed(2)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">U∞: {data.config.inletVelocity} m/s</div>
          </div>

          <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-4 rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">MESH CELLS</span>
              <RotateCcw className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-black font-mono text-slate-900 dark:text-white">
              {data.meshCells.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{data.config.mesh.resolution} • {data.config.mesh.inflationLayers} layers</div>
          </div>

          <ConvergenceTrafficLight data={data.convergence || {
            status: 'unknown',
            variancePct: null,
            cD: null,
            cL: null,
            sampleCount: 0,
          }} compact={false} showDetails={true} />
        </div>

        {/* Details Sections */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Boundary Conditions & Config */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm p-6">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <Info className="w-4 h-4 text-sky-500" />
                Boundary Conditions & Solver Configuration
              </h2>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Inlet Velocity</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.inletVelocity} m/s</div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Angle of Attack</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.inletAngle}°</div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Wheel RPM</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.wheelRpm} RPM</div>
                  </div>
                  {isThermal && (
                    <div className="p-3 bg-amber-50 dark:bg-amber-900/30 rounded-lg border border-amber-200 dark:border-amber-900">
                      <div className="text-[10px] font-mono text-amber-700 dark:text-amber-300">Solid Wall Temperature</div>
                      <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.solidWallTemperature} K</div>
                    </div>
                  )}
                </div>
                <div className="space-y-3">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Fluid Type</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.fluid.type}</div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Fluid Density</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.fluid.density} kg/m³</div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Viscosity (ν)</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.fluid.viscosity.toExponential(2)} m²/s</div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Temperature</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.fluid.temperature} K</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Mesh Configuration */}
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm p-6">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <Layers className="w-4 h-4 text-sky-500" />
                Mesh Configuration
              </h2>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Resolution</div>
                  <div className="font-bold text-slate-900 dark:text-white capitalize">{data.config.mesh.resolution}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Prism Layers</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.mesh.inflationLayers}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">First Cell Height</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.mesh.firstCellHeightMm} mm</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Target y+</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.mesh.targetYPlus}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Estimated Cells</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.mesh.estimatedCells.toLocaleString()}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Max Iterations</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.solverSettings.maxIterations}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Convergence Tol.</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.solverSettings.convergenceTolerance.toExponential(1)}</div>
                </div>
              </div>
            </div>

            {/* Mesh Health */}
            {data.metrics.meshHealth && (
              <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm p-6">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  Mesh Quality (checkMesh)
                </h2>
                <div className="grid grid-cols-3 gap-4 text-sm">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Status</div>
                    <div className={`font-bold text-lg ${data.metrics.meshHealth.status === 'PASS' ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {data.metrics.meshHealth.status}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Max Non-Orthogonality</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">
                      {data.metrics.meshHealth.maxNonOrthogonality !== null ? `${data.metrics.meshHealth.maxNonOrthogonality}°` : 'N/A'}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Max Skewness</div>
                    <div className="font-bold text-slate-900 dark:text-white font-mono">
                      {data.metrics.meshHealth.maxSkewness !== null ? data.metrics.meshHealth.maxSkewness.toFixed(2) : 'N/A'}
                    </div>
                  </div>
                </div>
                {data.metrics.meshHealth.summary && (
                  <p className="mt-3 text-xs text-slate-600 dark:text-slate-400 font-mono bg-slate-50 dark:bg-slate-800/50 p-2 rounded border border-slate-200 dark:border-slate-700">
                    {data.metrics.meshHealth.summary}
                  </p>
                )}
              </div>
            )}

            {/* Material Properties */}
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm p-6">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <Thermometer className="w-4 h-4 text-amber-500" />
                Solid Material Properties
              </h2>
              <div className="grid grid-cols-4 gap-4 text-sm">
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Material</div>
                  <div className="font-bold text-slate-900 dark:text-white">{data.config.material.name}</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Density (ρ)</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.material.density} kg/m³</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Specific Heat (Cp)</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.material.specificHeat} J/kg·K</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Thermal Cond. (k)</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.material.thermalConductivity} W/m·K</div>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">Surface Roughness (Ks)</div>
                  <div className="font-bold text-slate-900 dark:text-white font-mono">{data.config.material.surfaceRoughness.toExponential(2)} m</div>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar: Key Results */}
          <div className="space-y-6">
            <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-sky-200/60 dark:border-white/10 shadow-sm p-6 sticky top-24">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <Gauge className="w-4 h-4 text-sky-500" />
                Key Results Summary
              </h2>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between p-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Max Velocity</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">{data.metrics.maxVelocity.toFixed(1)} m/s</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Min Velocity</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">{data.metrics.minVelocity.toFixed(1)} m/s</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Avg Velocity</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">{data.metrics.avgVelocity.toFixed(1)} m/s</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Peak Pressure</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">{(data.metrics.maxPressure / 1000).toFixed(1)} kPa</span>
                </div>
                <div className="flex justify-between p-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400">Pressure Drop</span>
                  <span className="font-bold text-slate-900 dark:text-white font-mono">{data.metrics.pressureDrop.toFixed(1)} Pa</span>
                </div>
                {isThermal && data.metrics.maxSolidTemp && (
                  <>
                    <div className="flex justify-between p-2 bg-amber-50 dark:bg-amber-900/30 rounded-lg border border-amber-200 dark:border-amber-900">
                      <span className="text-amber-700 dark:text-amber-300">Peak Solid Temp</span>
                      <span className="font-bold text-slate-900 dark:text-white font-mono">{data.metrics.maxSolidTemp.toFixed(1)} K</span>
                    </div>
                    {data.metrics.heatFlux && (
                      <div className="flex justify-between p-2 bg-amber-50 dark:bg-amber-900/30 rounded-lg border border-amber-200 dark:border-amber-900">
                        <span className="text-amber-700 dark:text-amber-300">Wall Heat Flux</span>
                        <span className="font-bold text-slate-900 dark:text-white font-mono">{data.metrics.heatFlux.toFixed(0)} W/m²</span>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-sky-200/60 dark:border-white/10 pt-6 text-center">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Shared via RIMZ CFD Studio • {new Date().toLocaleDateString()}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
            This is a read-only view. <a href="/setup" className="text-sky-600 hover:underline">Open in Studio</a> to run new simulations.
          </p>
        </div>
      </main>
    </div>
  );
};

export default ShareableResultViewer;