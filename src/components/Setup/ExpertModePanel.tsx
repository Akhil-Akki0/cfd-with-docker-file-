import React, { useState, useMemo, useCallback } from 'react';
import { usePlatform } from '../../context/PlatformContext';
import { METAL_MATERIAL_PRESETS, METAL_MATERIAL_OPTIONS, FLUID_MEDIUM_PRESETS, FLUID_MEDIUM_OPTIONS } from '../../data/metalMaterials';
import { Tooltip } from '../common/Tooltip';
import { sound } from '../../utils/soundEffects';
import { Wind, Gauge, Thermometer, Flame, Droplets, Sparkles, ShieldCheck, Info, HelpCircle, Wind as WindIcon, Car, Building, Cpu, Settings, Sliders, Layers, Cpu as CpuIcon, RotateCcw, ArrowUpRight, ArrowDownLeft, Minus, Plus, ChevronDown, ChevronUp } from 'lucide-react';

const TURBULENCE_MODELS = [
  { id: 'kOmegaSST', label: 'k-ω SST (Recommended)', desc: 'Best for adverse pressure gradients & separation', recommended: true },
  { id: 'kEpsilon', label: 'k-ε Realizable', desc: 'Good for free shear flows, jets, mixing', recommended: false },
  { id: 'spalartAllmaras', label: 'Spalart-Allmaras', desc: 'Aerospace external flows, 1-eqn model', recommended: false },
  { id: 'laminar', label: 'Laminar', desc: 'No turbulence modeling (Re < 2300)', recommended: false },
];

const SOLVERS = [
  { id: 'simpleFoam', label: 'simpleFoam (Incompressible Steady)', desc: 'SIMPLE algorithm, steady-state RANS', machLimit: 0.3 },
  { id: 'rhoSimpleFoam', label: 'rhoSimpleFoam (Compressible Steady)', desc: 'Density-based, steady compressible RANS', machLimit: 5.0 },
  { id: 'pimpleFoam', label: 'pimpleFoam (Transient)', desc: 'PIMPLE algorithm, transient RANS/LES', machLimit: 5.0 },
  { id: 'chtMultiRegionSimpleFoam', label: 'chtMultiRegionSimpleFoam (CHT)', desc: 'Conjugate heat transfer, solid+fluid', machLimit: 0.3 },
];

const DISCRETIZATION_SCHEMES = {
  div_phi_U: [
    { value: 'bounded Gauss upwind', label: 'Upwind (1st Order)', desc: 'Most stable, diffusive' },
    { value: 'bounded Gauss linearUpwind grad(U)', label: 'Linear Upwind (2nd Order)', desc: 'Balanced accuracy/stability' },
    { value: 'bounded Gauss linearUpwindV grad(U)', label: 'Linear Upwind V (2nd Order)', desc: 'Better for skewed meshes' },
    { value: 'bounded Gauss QUICK', label: 'QUICK (3rd Order)', desc: 'High accuracy, may oscillate' },
  ],
  div_phi_k: [
    { value: 'bounded Gauss upwind', label: 'Upwind', desc: 'Stable' },
    { value: 'bounded Gauss linearUpwind grad(k)', label: 'Linear Upwind', desc: 'More accurate' },
  ],
  div_phi_omega: [
    { value: 'bounded Gauss upwind', label: 'Upwind', desc: 'Stable' },
    { value: 'bounded Gauss linearUpwind grad(omega)', label: 'Linear Upwind', desc: 'More accurate' },
  ],
  laplacian: [
    { value: 'Gauss linear corrected', label: 'Linear Corrected', desc: 'Standard, non-orthogonal correction' },
    { value: 'Gauss linear uncorrected', label: 'Linear Uncorrected', desc: 'Faster, less accurate on skewed meshes' },
    { value: 'Gauss linear limited 0.5', label: 'Limited 0.5', desc: 'Bounded, prevents overshoot' },
  ],
  snGrad: [
    { value: 'corrected', label: 'Corrected', desc: 'Non-orthogonal correction (recommended)' },
    { value: 'uncorrected', label: 'Uncorrected', desc: 'Faster, for orthogonal meshes' },
    { value: 'limited 0.5', label: 'Limited 0.5', desc: 'Bounded correction' },
  ],
};

const RELAXATION_PRESETS = {
  stable: { p: 0.3, p_rgh: 0.3, U: 0.5, k: 0.5, omega: 0.5, h: 0.5 },
  balanced: { p: 0.3, p_rgh: 0.3, U: 0.7, k: 0.7, omega: 0.7, h: 0.7 },
  aggressive: { p: 0.2, p_rgh: 0.2, U: 0.9, k: 0.9, omega: 0.9, h: 0.9 },
};

export const ExpertModePanel: React.FC = () => {
  const { simConfig, updateSimConfig } = usePlatform();
  const [activeSection, setActiveSection] = useState<string>('boundary');
  const [showAdvancedMesh, setShowAdvancedMesh] = useState(false);
  const [showAdvancedSolver, setShowAdvancedSolver] = useState(false);
  const [showDiscretization, setShowDiscretization] = useState(false);

  const handleBoundaryChange = useCallback((patch: string, field: string, value: string) => {
    const newConfig = { ...simConfig };
    // Update boundary condition - would need PlatformContext support
    sound.playClick();
  }, [simConfig]);

  const sections = [
    { id: 'boundary', label: 'Boundary Conditions', icon: <Wind className="w-4 h-4" />, desc: 'Inlet/outlet/wall definitions, velocity profiles, MRF zones' },
    { id: 'turbulence', label: 'Turbulence & Solver', icon: <Settings className="w-4 h-4" />, desc: 'RAS/LES models, solver selection, compressibility' },
    { id: 'mesh', label: 'Mesh & Refinement', icon: <Layers className="w-4 h-4" />, desc: 'y+, prism layers, feature refinement, wake boxes, region refinements' },
    { id: 'discretization', label: 'Discretization & Relaxation', icon: <Sliders className="w-4 h-4" />, desc: 'fvSchemes, fvSolution, relaxation factors, convergence control' },
  ];

  return (
    <div className="space-y-4">
      {/* Section Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-700 pb-2">
        {sections.map((section) => (
          <button
            key={section.id}
            onClick={() => setActiveSection(section.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeSection === section.id
                ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-500 text-sky-700 dark:text-sky-300 shadow-sm'
                : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-300'
            }`}
            title={section.desc}
          >
            {section.icon}
            <span>{section.label}</span>
          </button>
        ))}
      </div>

      {/* Boundary Conditions Section */}
      {activeSection === 'boundary' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Boundary Condition Matrix</h4>
            <Tooltip title="Boundary Conditions" content="Define all boundary patches. Each patch requires a type and value. For MRF zones, enable rotation in the Turbulence & Solver tab.">
              <HelpCircle className="w-4 h-4 text-slate-400 hover:text-slate-600" />
            </Tooltip>
          </div>

          {/* Inlet */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <label className="font-semibold text-sm flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                  <ArrowDownLeft className="w-4 h-4 text-blue-600" />
                </div>
                <span>Inlet (Velocity Inlet)</span>
              </label>
              <span className="text-[10px] font-mono text-sky-600 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 rounded">PATCH: inlet</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Type</label>
                <select
                  value="fixedValue"
                  onChange={(e) => handleBoundaryChange('inlet', 'type', e.target.value)}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono text-slate-900 dark:text-white"
                >
                  <option value="fixedValue">fixedValue (Uniform)</option>
                  <option value="codedFixedValue">codedFixedValue (Profile)</option>
                  <option value="flowRateInletVelocity">flowRateInletVelocity</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Ux (m/s)</label>
                <input
                  type="number"
                  value={simConfig.inletVelocity}
                  onChange={(e) => updateSimConfig({ inletVelocity: parseFloat(e.target.value) || 0 })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono text-slate-900 dark:text-white"
                  step="0.1"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Uy (m/s)</label>
                <input type="number" value={0} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.1" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Uz (m/s)</label>
                <input type="number" value={0} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.1" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Turbulence Intensity</label>
                <input type="number" value={0.05} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.01" min="0" max="1" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Turbulent Length Scale (m)</label>
                <input type="number" value={0.07} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.01" />
              </div>
            </div>
          </div>

          {/* Outlet */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <label className="font-semibold text-sm flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
                  <ArrowUpRight className="w-4 h-4 text-red-600" />
                </div>
                <span>Outlet (Pressure Outlet)</span>
              </label>
              <span className="text-[10px] font-mono text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-2 py-0.5 rounded">PATCH: outlet</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Type</label>
                <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono">
                  <option value="fixedValue">fixedValue (Gauge Pressure)</option>
                  <option value="inletOutlet">inletOutlet</option>
                  <option value="pressureInletOutletVelocity">pressureInletOutletVelocity</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Gauge Pressure (Pa)</label>
                <input type="number" value={simConfig.outletPressure} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="10" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Backflow Turbulence Intensity</label>
                <input type="number" value={0.05} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.01" min="0" max="1" />
              </div>
            </div>
          </div>

          {/* Walls */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <label className="font-semibold text-sm flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
                  <Layers className="w-4 h-4 text-slate-600" />
                </div>
                <span>Walls (No-Slip / Slip / Moving)</span>
              </label>
              <span className="text-[10px] font-mono text-slate-500 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 rounded">PATCH: walls, geometry</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Wall Type</label>
                <select
                  value={simConfig.wallCondition}
                  onChange={(e) => updateSimConfig({ wallCondition: e.target.value as any })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                >
                  <option value="no_slip">noSlip</option>
                  <option value="slip">slip</option>
                  <option value="moving">movingWallVelocity</option>
                  <option value="rotating">rotatingWallVelocity (MRF)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Surface Roughness Ks (m)</label>
                <input
                  type="text"
                  value={simConfig.material.surfaceRoughness.toExponential(2)}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val)) updateSimConfig({ material: { ...simConfig.material, surfaceRoughness: val } });
                  }}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Roughness Constant Cs</label>
                <input type="number" value={0.5} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.01" min="0" max="1" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Wall Temp (K) - CHT</label>
                <input type="number" value={simConfig.solidWallTemperature} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="1" />
              </div>
            </div>
          </div>

          {/* MRF / Rotating Zones */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <label className="font-semibold text-sm flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4 text-purple-600" />
                </div>
                <span>MRF / Moving Reference Frame Zones</span>
              </label>
              <span className="text-[10px] font-mono text-purple-600 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded">cellZone: rotatingZone</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Enable MRF</label>
                <select
                  value={simConfig.wheelRpm > 0 ? 'true' : 'false'}
                  onChange={(e) => updateSimConfig({ wheelRpm: e.target.value === 'true' ? simConfig.wheelRpm || 1000 : 0 })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                >
                  <option value="false">Disabled</option>
                  <option value="true">Enabled</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">RPM</label>
                <input
                  type="number"
                  value={simConfig.wheelRpm}
                  onChange={(e) => updateSimConfig({ wheelRpm: parseInt(e.target.value) || 0 })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  step="100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Origin (x, y, z)</label>
                <input type="text" value="0 0 0" className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Axis (x, y, z)</label>
                <input type="text" value="0 0 1" className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Turbulence & Solver Section */}
      {activeSection === 'turbulence' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Turbulence Model & Solver Selection</h4>
            <Tooltip title="Smart Solver Routing" content="The backend automatically selects the appropriate solver based on Mach number and simulation mode. You can override here.">
              <HelpCircle className="w-4 h-4 text-slate-400 hover:text-slate-600" />
            </Tooltip>
          </div>

          {/* Turbulence Model */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <Settings className="w-4 h-4 text-sky-500" />
              Turbulence Model (RAS)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TURBULENCE_MODELS.map((model) => (
                <button
                  key={model.id}
                  onClick={() => sound.playClick()}
                  className={`p-3 rounded-xl border transition-all cursor-pointer relative ${
                    simConfig.solver.includes(model.id) ? 'ring-2 ring-sky-500 bg-sky-50 dark:bg-sky-950/40' : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-sky-300'
                  }`}
                  disabled
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-xs">{model.label}</span>
                    {model.recommended && <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{model.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Solver Selection */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <CpuIcon className="w-4 h-4 text-amber-500" />
              Solver Application
            </label>
            <div className="space-y-2">
              {SOLVERS.map((solver) => (
                <button
                  key={solver.id}
                  className={`w-full p-3 rounded-xl border transition-all cursor-pointer text-left ${
                    simConfig.solver === solver.id
                      ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-500 text-sky-700'
                      : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-300'
                  }`}
                  disabled
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-xs">{solver.label}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{solver.desc}</div>
                    </div>
                    <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${solver.machLimit < 0.5 ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'}`}>
                      Mach ≤ {solver.machLimit}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Compressibility & Fluid */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <Droplets className="w-4 h-4 text-emerald-500" />
              Fluid Properties & Compressibility
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Fluid Type</label>
                <select
                  value={simConfig.fluid.presetId}
                  onChange={(e) => updateSimConfig({ fluid: { ...simConfig.fluid, presetId: e.target.value as any } })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                >
                  {FLUID_MEDIUM_OPTIONS.map(opt => <option key={opt.presetId} value={opt.presetId}>{opt.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Density (kg/m³)</label>
                <input
                  type="number"
                  value={simConfig.fluid.density}
                  onChange={(e) => updateSimConfig({ fluid: { ...simConfig.fluid, density: parseFloat(e.target.value) || 1.225 } })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  step="0.01"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Viscosity ν (m²/s)</label>
                <input
                  type="text"
                  value={simConfig.fluid.viscosity.toExponential(2)}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val)) updateSimConfig({ fluid: { ...simConfig.fluid, viscosity: val } });
                  }}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Temperature (K)</label>
                <input
                  type="number"
                  value={simConfig.fluid.temperature}
                  onChange={(e) => updateSimConfig({ fluid: { ...simConfig.fluid, temperature: parseFloat(e.target.value) || 293.15 } })}
                  className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  step="1"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mesh & Refinement Section */}
      {activeSection === 'mesh' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Mesh Generation & Refinement Controls</h4>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowAdvancedMesh(!showAdvancedMesh)}
                className={`px-2 py-1 text-[10px] font-semibold rounded-lg ${showAdvancedMesh ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}
              >
                {showAdvancedMesh ? <ChevronUp className="w-3.5 h-3.5 inline" /> : <ChevronDown className="w-3.5 h-3.5 inline" />}
                Advanced Mesh Controls
              </button>
            </div>
          </div>

          {/* y+ Calculator */}
          <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl p-4">
            <label className="block text-xs font-semibold text-sky-700 dark:text-sky-300 mb-3 flex items-center gap-2">
              <Gauge className="w-4 h-4" />
              Adaptive y+ Boundary Layer Calculator
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Reynolds Number</label>
                <div className="font-bold text-slate-900 dark:text-white font-mono">
                  {(simConfig.fluid.density * simConfig.inletVelocity * (simConfig.mesh.resolution === 'fine' ? 1 : 0.5)) / simConfig.fluid.viscosity > 1e6 ? '> 1e6' : '~ 5e5'}
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Target y+</label>
                <input
                  type="number"
                  value={simConfig.mesh.targetYPlus}
                  onChange={(e) => updateSimConfig({ mesh: { ...simConfig.mesh, targetYPlus: parseFloat(e.target.value) || 1 } })}
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  step="0.1"
                  min="0.1"
                  max="100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">1st Layer Height (mm)</label>
                <div className="font-bold text-slate-900 dark:text-white font-mono">
                  {(
                    (simConfig.mesh.targetYPlus * simConfig.fluid.viscosity) /
                    (simConfig.fluid.density * simConfig.inletVelocity * Math.sqrt(0.0592 / Math.pow((simConfig.fluid.density * simConfig.inletVelocity * 1) / simConfig.fluid.viscosity, 0.2) / 2)) *
                    1000
                  ).toFixed(3)}
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Prism Layers</label>
                <input
                  type="number"
                  value={simConfig.mesh.inflationLayers}
                  onChange={(e) => updateSimConfig({ mesh: { ...simConfig.mesh, inflationLayers: parseInt(e.target.value) || 5 } })}
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  min="1"
                  max="20"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Growth Rate</label>
                <input
                  type="number"
                  value={simConfig.mesh.growthRate}
                  onChange={(e) => updateSimConfig({ mesh: { ...simConfig.mesh, growthRate: parseFloat(e.target.value) || 1.2 } })}
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  step="0.05"
                  min="1.05"
                  max="1.5"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Max Layers</label>
                <input
                  type="number"
                  value={12}
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  min="5"
                  max="20"
                />
              </div>
            </div>
          </div>

          {/* Base Mesh Resolution */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-500" />
              Base Mesh Resolution
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'coarse', label: 'Coarse', cells: '~52K', blockCells: '(40 30 30)' },
                { id: 'medium', label: 'Medium', cells: '~185K', blockCells: '(80 50 50)' },
                { id: 'fine', label: 'Fine', cells: '~420K', blockCells: '(120 80 80)' },
                { id: 'ultra_fine', label: 'Ultra Fine', cells: '~890K', blockCells: '(160 100 100)' },
              ].map((res) => (
                <button
                  key={res.id}
                  onClick={() => updateSimConfig({ mesh: { ...simConfig.mesh, resolution: res.id as any } })}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    simConfig.mesh.resolution === res.id
                      ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-500 text-sky-700'
                      : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 hover:border-sky-300'
                  }`}
                >
                  <div className="font-bold text-xs">{res.label}</div>
                  <div className="text-[10px] font-mono opacity-70">{res.cells}</div>
                  <div className="text-[9px] text-slate-500 dark:text-slate-400 mt-1">blockCells: {res.blockCells}</div>
                </button>
              ))}
            </div>
          </div>

          {showAdvancedMesh && (
            <>
              {/* Feature Edge Refinement */}
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  Feature Edge Refinement (surfaceFeatureExtract)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Included Angle (°)</label>
                    <input type="number" value={150} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="60" max="180" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Refinement Level</label>
                    <input type="number" value={3} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="0" max="5" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Max Surface Angle</label>
                    <input type="number" value={150} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="60" max="180" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Resolve Feature Angle</label>
                    <input type="number" value={150} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="60" max="180" />
                  </div>
                </div>
              </div>

              {/* Wake Refinement Box */}
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4">
                <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-3 flex items-center gap-2">
                  <Wind className="w-4 h-4" />
                  Wake Refinement Region (Downstream Box)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-sm">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Enable</label>
                    <select className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono">
                      <option value="true">Enabled</option>
                      <option value="false">Disabled</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Mode</label>
                    <select className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono">
                      <option value="inside">Inside</option>
                      <option value="outside">Outside</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Levels (min max)</label>
                    <input type="text" value="1 1" className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Cells Limit</label>
                    <input type="number" value={5000} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Location (x y z) - relative to geometry center</label>
                    <input type="text" value="1.5 0 0" className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Box Dimensions (x y z) - chord lengths</label>
                    <input type="text" value="3 2 2" className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
                  </div>
                </div>
              </div>

              {/* Additional Refinement Boxes */}
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-sky-500" />
                  Additional Refinement Regions
                </label>
                <div className="space-y-2">
                  {[
                    { name: 'Boundary Layer Box', location: '0 0 0', dims: '1.5 1 1', levels: '2 3' },
                    { name: 'Leading Edge Box', location: '-0.5 0 0', dims: '0.5 0.5 0.5', levels: '3 4' },
                  ].map((box, idx) => (
                    <div key={idx} className="p-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg border border-slate-200 dark:border-slate-600 flex items-center gap-2 text-sm">
                      <input type="checkbox" defaultChecked className="w-4 h-4 accent-sky-500" />
                      <span className="font-semibold text-xs w-32">{box.name}</span>
                      <span className="text-[10px] font-mono text-slate-500">Loc: {box.location}</span>
                      <span className="text-[10px] font-mono text-slate-500">Dims: {box.dims}</span>
                      <span className="text-[10px] font-mono text-slate-500">Levels: {box.levels}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* checkMesh Quality Gate */}
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-4">
            <label className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300 mb-3 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              checkMesh Quality Gate (Auto-Retry Enabled)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Max Non-Orthogonality (°)</label>
                <input type="number" value={70} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Max Skewness</label>
                <input type="number" value={4} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.1" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Max Retries</label>
                <input type="number" value={2} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="0" max="5" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Refinement Increment</label>
                <input type="number" value={1} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="0" max="3" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discretization & Relaxation Section */}
      {activeSection === 'discretization' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Numerical Schemes & Solver Controls</h4>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowDiscretization(!showDiscretization)}
                className={`px-2 py-1 text-[10px] font-semibold rounded-lg ${showDiscretization ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}
              >
                {showDiscretization ? <ChevronUp className="w-3.5 h-3.5 inline" /> : <ChevronDown className="w-3.5 h-3.5 inline" />}
                Advanced Schemes
              </button>
              <button
                onClick={() => setShowAdvancedSolver(!showAdvancedSolver)}
                className={`px-2 py-1 text-[10px] font-semibold rounded-lg ${showAdvancedSolver ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}
              >
                {showAdvancedSolver ? <ChevronUp className="w-3.5 h-3.5 inline" /> : <ChevronDown className="w-3.5 h-3.5 inline" />}
                Solver Controls
              </button>
            </div>
          </div>

          {/* fvSchemes - divSchemes */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-500" />
              fvSchemes — Convection Discretization (divSchemes)
            </label>
            <div className="space-y-2">
              {Object.entries(DISCRETIZATION_SCHEMES).map(([key, options]) => (
                <div key={key} className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div className="sm:col-span-1">
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-mono">{key}</label>
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono"
                      disabled
                    >
                      {options.map(opt => <option key={opt.value} value={opt.value}>{opt.label} — {opt.desc}</option>)}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* fvSchemes - laplacian & snGrad */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-500" />
              fvSchemes — Diffusion & Gradient Schemes
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              {['laplacian', 'snGrad'].map((key) => (
                <div key={key} className="sm:col-span-2">
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-mono">{key}Schemes</label>
                  <select
                    className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono"
                    disabled
                  >
                    {DISCRETIZATION_SCHEMES[key as keyof typeof DISCRETIZATION_SCHEMES].map(opt => <option key={opt.value} value={opt.value}>{opt.label} — {opt.desc}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>

          {showDiscretization && (
            <>
              {/* Gradient Schemes */}
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-sky-500" />
                  fvSchemes — Gradient Schemes (gradSchemes)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">default</label>
                    <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                      <option value="Gauss linear">Gauss linear</option>
                      <option value="leastSquares">leastSquares</option>
                      <option value="cellLimited Gauss linear 1">cellLimited Gauss linear 1</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">grad(p)</label>
                    <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                      <option value="Gauss linear">Gauss linear</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">grad(U)</label>
                    <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                      <option value="cellLimited Gauss linear 1">cellLimited Gauss linear 1</option>
                      <option value="Gauss linear">Gauss linear</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">interpolation</label>
                    <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                      <option value="linear">linear</option>
                      <option value="midPoint">midPoint</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* wallDist */}
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-sky-500" />
                  wallDist Method
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Method</label>
                    <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                      <option value="meshWave">meshWave (Recommended)</option>
                      <option value="wallDist">wallDist</option>
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* fvSolution - Solvers */}
          <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
              <CpuIcon className="w-4 h-4 text-amber-500" />
              fvSolution — Linear Solvers
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">p / p_rgh Solver</label>
                <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                  <option value="GAMG">GAMG (Geometric Agglomerated)</option>
                  <option value="PCG">PCG</option>
                  <option value="PBiCGStab">PBiCGStab</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">U / k / ω / h Solver</label>
                <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                  <option value="smoothSolver">smoothSolver (Gauss-Seidel)</option>
                  <option value="PBiCGStab">PBiCGStab</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Tolerance</label>
                <input type="text" value="1e-06" className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">relTol</label>
                <input type="text" value="0.01" className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" />
              </div>
            </div>
          </div>

          {showAdvancedSolver && (
            <>
              {/* SIMPLE Controls */}
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3 flex items-center gap-2">
                  <CpuIcon className="w-4 h-4 text-amber-500" />
                  fvSolution — SIMPLE Algorithm Controls
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">nNonOrthogonalCorrectors</label>
                    <input type="number" value={2} className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" min="0" max="5" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Consistent</label>
                    <select className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" disabled>
                      <option value="yes">yes</option>
                      <option value="no">no</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Residual Control p</label>
                    <input type="text" value="1e-4" className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Residual Control U</label>
                    <input type="text" value="1e-4" className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono" />
                  </div>
                </div>
              </div>

              {/* Relaxation Factors */}
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-xl p-4">
                <label className="block text-xs font-semibold text-amber-700 dark:text-amber-300 mb-3 flex items-center gap-2">
                  <Minus className="w-4 h-4" />
                  <Plus className="w-4 h-4" />
                  fvSolution — Relaxation Factors
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-sm mb-3">
                  {Object.entries(RELAXATION_PRESETS).map(([preset, factors]) => (
                    <button
                      key={preset}
                      onClick={() => sound.playClick()}
                      className={`p-2 rounded-lg border text-[10px] font-mono text-center ${
                        preset === 'balanced' ? 'bg-amber-100 border-amber-400 text-amber-800' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold capitalize">{preset}</div>
                      <div className="text-[9px] opacity-70 mt-1">
                        p:{factors.p} U:{factors.U} k:{factors.k} ω:{factors.omega}
                      </div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-sm">
                  {Object.entries({ p: 0.3, p_rgh: 0.3, U: 0.7, k: 0.7, omega: 0.7, h: 0.7 }).map(([field, defaultVal]) => (
                    <div key={field}>
                      <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-mono">{field}</label>
                      <input
                        type="number"
                        value={defaultVal}
                        className="w-full px-2 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[10px] font-mono"
                        step="0.05"
                        min="0.01"
                        max="1"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Convergence Criteria */}
          <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl p-4">
            <label className="block text-xs font-semibold text-emerald-700 dark:text-emerald-300 mb-3 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              Convergence Criteria & Monitoring
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Max Iterations</label>
                <input
                  type="number"
                  value={simConfig.solverSettings.maxIterations}
                  onChange={(e) => updateSimConfig({ solverSettings: { ...simConfig.solverSettings, maxIterations: parseInt(e.target.value) || 500 } })}
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                  min="100"
                  max="10000"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Residual Tolerance</label>
                <input
                  type="text"
                  value={simConfig.solverSettings.convergenceTolerance.toExponential(1)}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val)) updateSimConfig({ solverSettings: { ...simConfig.solverSettings, convergenceTolerance: val } });
                  }}
                  className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Force Coeff Convergence (%)</label>
                <input type="number" value={0.1} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" step="0.01" min="0.01" max="5" />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 dark:text-slate-400 mb-1">Convergence Window (iters)</label>
                <input type="number" value={100} className="w-full px-2 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg text-[11px] font-mono" min="10" max="500" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExpertModePanel;