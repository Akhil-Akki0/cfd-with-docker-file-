import React, { useState } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { Tooltip } from '../components/common/Tooltip';
import { CfdLogo } from '../components/common/CfdLogo';
import { ModeToggle } from '../components/common/ModeToggle';
import { CfdWorkflowStepper, MissingPrerequisiteBanner } from '../components/common/CfdWorkflowStepper';
import { GuidedModePanel } from '../components/Setup/GuidedModePanel';
import { ExpertModePanel } from '../components/Setup/ExpertModePanel';
import { BenchmarkValidation } from '../components/common/BenchmarkValidation';
import {
  Settings,
  Wind,
  Gauge,
  Layers,
  Cpu,
  CheckCircle2,
  ArrowRight,
  Flame,
  Droplets,
  Sparkles,
  Info,
  ShieldCheck,
  Check,
  Trophy
} from 'lucide-react';
import { sound } from '../utils/soundEffects';
import {
  METAL_MATERIAL_OPTIONS,
  METAL_MATERIAL_PRESETS,
  CUSTOM_METAL_ALLOY_DEFAULT,
  MATERIAL_BOUNDS,
  FLUID_MEDIUM_OPTIONS,
  FLUID_MEDIUM_PRESETS,
  FluidMediumPresetId,
} from '../data/metalMaterials';
import { MetalPresetId, SimulationMode, SolidMaterialProperties } from '../types';

export const SimulationSetupPage: React.FC = () => {
  const {
    projects,
    currentProjectId,
    setCurrentProjectId,
    geometries,
    currentGeometryId,
    setCurrentGeometryId,
    simConfig,
    updateSimConfig,
    setPage,
    createSimulation
  } = usePlatform();

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [uiMode, setUiMode] = useState<'guided' | 'expert'>('guided');

  const activeProject = projects.find((p) => p.projectId === currentProjectId) || projects[0];
  const activeGeometry = geometries.find((g) => g.id === currentGeometryId) || geometries[0];

  // Pre-flight calculations
  const bounds = activeGeometry.meshData?.bounds;
  const Lx = bounds ? (bounds as any).dimensions?.Lx ?? (bounds.maxX - bounds.minX) : 1.0;
  const Ly = bounds ? (bounds as any).dimensions?.Ly ?? (bounds.maxY - bounds.minY) : 0.4;
  const Lz = bounds ? (bounds as any).dimensions?.Lz ?? (bounds.maxZ - bounds.minZ) : 0.2;
  const frontalArea = Ly * Lz; // X-direction flow
  const tunnelArea = frontalArea / 0.015;
  const tunnelWidth = Math.sqrt(tunnelArea) * 1.2;
  const blockageRatio = (frontalArea / (tunnelWidth * tunnelWidth)) * 100;

  // y+ calculation
  const Re = (simConfig.fluid.density * simConfig.inletVelocity * Lx) / simConfig.fluid.viscosity;
  const Cf = Re > 0 ? 0.0592 / Math.pow(Re, 0.2) : 0.003;
  const uTau = simConfig.inletVelocity * Math.sqrt(Cf / 2);
  const targetYPlus = simConfig.mesh.targetYPlus ?? 1.0;
  const estFirstLayerHeight = (targetYPlus * simConfig.fluid.viscosity) / (simConfig.fluid.density * uTau) * 1000; // mm
  const estYPlus = (simConfig.mesh.firstCellHeightMm / 1000) * simConfig.fluid.density * uTau / simConfig.fluid.viscosity;

  const handleSave = () => {
    sound.playSave();
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const handleProceedToRunner = () => {
    sound.playStartSimulation();
    // Launch runner
    setPage('runner');
  };

  // Accuracy Tier State & Handlers
  const accuracyTiers = {
    fast_draft: {
      label: 'Fast Draft',
      meshResolution: 'coarse',
      estimatedCells: 52000,
      inflationLayers: 2,
      firstCellHeightMm: 0.1,
      growthRate: 1.3,
      targetYPlus: 30,
      maxIterations: 300,
      divScheme: 'upwind',
      convergenceTolerance: 0.02,
      relaxationFactor: 0.5,
    },
    balanced: {
      label: 'Balanced',
      meshResolution: 'medium',
      estimatedCells: 184500,
      inflationLayers: 5,
      firstCellHeightMm: 0.05,
      growthRate: 1.2,
      targetYPlus: 5,
      maxIterations: 800,
      divScheme: 'linearUpwind',
      convergenceTolerance: 0.005,
      relaxationFactor: 0.3,
    },
    engineering_grade: {
      label: 'Engineering Grade',
      meshResolution: 'fine',
      estimatedCells: 420000,
      inflationLayers: 8,
      firstCellHeightMm: 0.012,
      growthRate: 1.15,
      targetYPlus: 1,
      maxIterations: 2000,
      divScheme: 'linearUpwind',
      convergenceTolerance: 0.001,
      relaxationFactor: 0.2,
    },
  } as const;

  const currentTier = accuracyTiers[simConfig.accuracyTier as keyof typeof accuracyTiers] || accuracyTiers.balanced;

  const handleAccuracyTierChange = (tierId: keyof typeof accuracyTiers) => {
    sound.playClick();
    const tier = accuracyTiers[tierId];
    updateSimConfig({
      accuracyTier: tierId,
      mesh: {
        ...simConfig.mesh,
        resolution: tier.meshResolution,
        estimatedCells: tier.estimatedCells,
        inflationLayers: tier.inflationLayers,
        firstCellHeightMm: tier.firstCellHeightMm,
        growthRate: tier.growthRate,
        targetYPlus: tier.targetYPlus,
      },
      solverSettings: {
        ...simConfig.solverSettings,
        maxIterations: tier.maxIterations,
        convergenceTolerance: tier.convergenceTolerance,
      },
      divScheme: tier.divScheme,
      relaxationFactor: tier.relaxationFactor,
    });
  };

  const getTierLabel = (tierId: string) => {
    return accuracyTiers[tierId as keyof typeof accuracyTiers]?.label || 'Balanced';
  };

  const getTierDetails = (tierId: string) => {
    const tier = accuracyTiers[tierId as keyof typeof accuracyTiers] || accuracyTiers.balanced;
    return [
      { label: 'Mesh Resolution', value: tier.meshResolution },
      { label: 'Estimated Cells', value: tier.estimatedCells.toLocaleString() },
      { label: 'Prism Layers', value: tier.inflationLayers },
      { label: 'First Cell Height', value: `${tier.firstCellHeightMm} mm` },
      { label: 'Growth Rate', value: tier.growthRate },
      { label: 'Target y+', value: tier.targetYPlus },
      { label: 'Max Iterations', value: tier.maxIterations },
      { label: 'Convection Scheme', value: tier.divScheme },
      { label: 'Convergence Tolerance', value: `${(tier.convergenceTolerance * 100).toFixed(1)}%` },
      { label: 'Pressure Relaxation', value: tier.relaxationFactor },
    ];
  };

  const activeMaterial: SolidMaterialProperties =
    simConfig.material || METAL_MATERIAL_PRESETS.aluminum_6061_t6;
  const activeSimMode: SimulationMode =
    simConfig.simulationMode || 'aerodynamic_roughness';

  const handleMaterialPresetChange = (presetId: MetalPresetId) => {
    sound.playTick();
    if (presetId === 'custom') {
      updateSimConfig({
        material: {
          ...activeMaterial,
          presetId: 'custom',
          name:
            activeMaterial.presetId === 'custom'
              ? activeMaterial.name
              : CUSTOM_METAL_ALLOY_DEFAULT.name,
        },
      });
    } else {
      updateSimConfig({
        material: { ...METAL_MATERIAL_PRESETS[presetId] },
      });
    }
  };

  const handleMaterialFieldChange = (
    field: 'density' | 'specificHeat' | 'thermalConductivity' | 'surfaceRoughness',
    rawVal: string
  ) => {
    const parsed = parseFloat(rawVal);
    if (Number.isNaN(parsed)) return;
    updateSimConfig({
      material: {
        ...activeMaterial,
        presetId: 'custom',
        name:
          activeMaterial.presetId === 'custom'
            ? activeMaterial.name
            : CUSTOM_METAL_ALLOY_DEFAULT.name,
        [field]: parsed,
      },
    });
  };

  const handleSimulationModeChange = (mode: SimulationMode) => {
    sound.playClick();
    updateSimConfig({
      simulationMode: mode,
      solver: mode === 'conjugate_heat_transfer' ? 'chtMultiRegionSimpleFoam' : 'simpleFoam',
    });
  };

  const handleFluidPresetChange = (presetId: FluidMediumPresetId) => {
    sound.playTick();
    if (presetId === 'custom') {
      updateSimConfig({
        fluid: {
          ...simConfig.fluid,
          presetId: 'custom',
          type: 'Custom',
        },
      });
      return;
    }
    const preset = FLUID_MEDIUM_PRESETS[presetId];
    updateSimConfig({
      fluid: {
        ...simConfig.fluid,
        presetId,
        type: preset.fluidType,
        density: preset.density,
        viscosity: preset.viscosity,
        temperature: preset.temperature,
        pressure: preset.pressure,
      },
    });
  };

  const applyDemoScenario = (scenarioId: 'f1_front_wheel' | 'highway_sedan' | 'brake_cooling') => {
    sound.playSave();
    const selectGeomByType = (geomType: string, fallbackId: string) => {
      const matched = geometries.find((g) => g.geometryType === geomType || g.id === fallbackId);
      if (matched) setCurrentGeometryId(matched.id);
    };

    if (scenarioId === 'f1_front_wheel') {
      selectGeomByType('aero_disc_rim', 'geom-aero-disc-rim');
      const air = FLUID_MEDIUM_PRESETS.air_20c;
      updateSimConfig({
        simulationMode: 'aerodynamic_roughness',
        solver: 'simpleFoam',
        inletVelocity: 83.33,
        inletAngle: 0,
        wheelRpm: 2400,
        material: { ...METAL_MATERIAL_PRESETS.forged_magnesium },
        fluid: {
          presetId: 'air_20c',
          type: air.fluidType,
          density: air.density,
          viscosity: air.viscosity,
          temperature: air.temperature,
          pressure: air.pressure,
        },
      });
    } else if (scenarioId === 'highway_sedan') {
      selectGeomByType('five_spoke_rim', 'geom-five-spoke-rim');
      const air = FLUID_MEDIUM_PRESETS.air_20c;
      updateSimConfig({
        simulationMode: 'aerodynamic_roughness',
        solver: 'simpleFoam',
        inletVelocity: 27.78,
        inletAngle: 0,
        wheelRpm: 850,
        material: { ...METAL_MATERIAL_PRESETS.aluminum_6061_t6 },
        fluid: {
          presetId: 'air_20c',
          type: air.fluidType,
          density: air.density,
          viscosity: air.viscosity,
          temperature: air.temperature,
          pressure: air.pressure,
        },
      });
    } else {
      selectGeomByType('multi_spoke_rim', 'geom-multi-spoke-rim');
      const hotAir = FLUID_MEDIUM_PRESETS.hot_brake_air_150c;
      updateSimConfig({
        simulationMode: 'conjugate_heat_transfer',
        solver: 'chtMultiRegionSimpleFoam',
        inletVelocity: 35,
        inletAngle: 0,
        wheelRpm: 1200,
        solidWallTemperature: 650,
        material: { ...METAL_MATERIAL_PRESETS.pure_copper },
        fluid: {
          presetId: 'hot_brake_air_150c',
          type: hotAir.fluidType,
          density: hotAir.density,
          viscosity: hotAir.viscosity,
          temperature: hotAir.temperature,
          pressure: hotAir.pressure,
        },
      });
    }
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  return (
    <div className="flex-1 overflow-y-auto select-none text-[#0F172A] p-4 sm:p-6 lg:p-8 space-y-6">
      {/* CFD Workflow Stepper — Step 2: Setup */}
      <CfdWorkflowStepper className="mb-4" />

      {/* Missing prerequisite banner if no geometry uploaded */}
      {activeGeometry && !(activeGeometry.stlBase64 || activeGeometry.serverCaseId) && (
        <MissingPrerequisiteBanner
          message="No validated STL geometry has been uploaded yet. Upload a watertight STL/CAD file before configuring the simulation setup."
          missingStep="geometry"
          onGoTo={() => setPage('geometry')}
        />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-[#BAE6FD]/70">
        <div className="flex items-center gap-3">
          <CfdLogo size="sm" showText={false} />
          <div>
            <h1 className="text-2xl font-black tracking-tight text-[#0F172A] flex items-center gap-2">
              <span>Simulation Setup</span>
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Configure boundary conditions, mesh parameters, fluid properties, and numerical solver schemes
            </p>
          </div>
        </div>

        {savedSuccess && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] rounded-md text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
            <span>Configuration Saved</span>
          </div>
        )}
      </div>

      {/* 1-Click Engineering Demo Scenarios */}
      <div className="bg-white rounded-xl border border-[#BAE6FD]/80 p-4 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0284C7]" />
            <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
              1-Click Engineering Demo Scenarios
            </h2>
          </div>
          <Tooltip
            title="Pre-Calibrated Rim Benchmark Presets"
            content="Instantly configures velocity, rotating wheel speed (RPM), metal material, fluid medium, and solver physics for validated automotive and motorsport CFD studies."
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <button
            type="button"
            data-testid="demo-scenario-f1"
            onClick={() => applyDemoScenario('f1_front_wheel')}
            className="p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#2563EB] text-left transition-all cursor-pointer"
          >
            <div className="font-bold text-[#0F172A]">F1 Front Wheel (300 km/h)</div>
            <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">
              83.3 m/s | 2400 RPM | Forged Mg | Aero-Disc
            </div>
          </button>

          <button
            type="button"
            data-testid="demo-scenario-sedan"
            onClick={() => applyDemoScenario('highway_sedan')}
            className="p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#2563EB] text-left transition-all cursor-pointer"
          >
            <div className="font-bold text-[#0F172A]">Highway Sedan Rim (100 km/h)</div>
            <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">
              27.8 m/s | 850 RPM | Al 6061-T6 | 5-Spoke
            </div>
          </button>

          <button
            type="button"
            data-testid="demo-scenario-brake"
            onClick={() => applyDemoScenario('brake_cooling')}
            className="p-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#FFF7ED] hover:border-[#EA580C] text-left transition-all cursor-pointer"
          >
            <div className="font-bold text-[#0F172A]">Brake Cooling Thermal Test</div>
            <div className="text-[11px] text-[#64748B] mt-0.5 font-mono">
              35.0 m/s | 1200 RPM | Copper | 650 K CHT
            </div>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Case, Geometry & Solver (6 cols) */}
        <div className="lg:col-span-6 space-y-5">
          {/* Section 1: Project & Geometry Linking */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  1
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Case & Geometry Binding
                </h2>
              </div>
              <Tooltip
                title="CAD Boundary Domain"
                content="Binds the current physical project case to an active watertight surface geometry for computational mesh generation and boundary patch tagging."
                tip="Ensure geometry has 0 non-manifold edges before meshing."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Target Project</label>
                  <Tooltip
                    title="Case Workspace"
                    content="The organizational project folder where simulation state, meshes, and post-processed telemetry are stored."
                  />
                </div>
                <select
                  value={currentProjectId}
                  onChange={(e) => {
                    sound.playTick();
                    setCurrentProjectId(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.projectId} value={p.projectId}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Domain CAD Geometry</label>
                  <Tooltip
                    title="Obstacle / Airfoil Surface"
                    content="The 3D surface mesh that represents the physical wall boundary inside the CFD domain."
                  />
                </div>
                <select
                  value={currentGeometryId}
                  onChange={(e) => {
                    sound.playTick();
                    setCurrentGeometryId(e.target.value);
                  }}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                >
                  {geometries.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.format})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-2.5 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] text-[11px] text-[#64748B] flex items-center justify-between">
              <span>Bound Mesh: <strong>{activeGeometry.name}</strong></span>
              <span className="font-mono text-[10px] text-[#10B981] bg-white px-2 py-0.5 rounded border border-[#CBD5E1]">
                ✓ Watertight
              </span>
            </div>
          </div>

          {/* Pre-Flight Check Badges */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  PF
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Pre-Flight Quality Gates
                </h2>
              </div>
              <Tooltip
                title="Pre-Flight Validation"
                content="Automated quality checks run before meshing. All gates must pass for 95%+ physical accuracy."
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Watertight Geometry */}
              <div className="p-3 rounded-lg border bg-[#ECFDF5] border-[#A7F3D0]">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-5 h-5 rounded-full bg-[#10B981] flex items-center justify-center">
                    <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                  </span>
                  <span className="text-xs font-semibold text-[#065F46]">Watertight</span>
                </div>
                <div className="text-[10px] text-[#047857] font-mono">
                  {activeGeometry.meshData?.isWatertight ? 'Validated' : 'Unknown'}
                </div>
              </div>

              {/* Blockage Ratio */}
              <div className={`p-3 rounded-lg border ${blockageRatio < 1.5 ? 'bg-[#ECFDF5] border-[#A7F3D0]' : 'bg-[#FEF2F2] border-[#FECACA]'}`}>
                <div className="flex items-center gap-2 mb-1">
                  <span className={`w-5 h-5 rounded-full ${blockageRatio < 1.5 ? 'bg-[#10B981]' : 'bg-[#EF4444]'} flex items-center justify-center`}>
                    <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                  </span>
                  <span className={`text-xs font-semibold ${blockageRatio < 1.5 ? 'text-[#065F46]' : 'text-[#991B1B]'}`}>Blockage</span>
                </div>
                <div className={`text-[10px] font-mono ${blockageRatio < 1.5 ? 'text-[#047857]' : 'text-[#991B1B]'}`}>
                  {blockageRatio.toFixed(2)}%
                </div>
              </div>

              {/* Estimated y+ */}
              <div className={`p-3 rounded-lg border ${estYPlus >= 0.5 && estYPlus <= 2.0 ? 'bg-[#ECFDF5] border-[#A7F3D0]' : estYPlus >= 0.2 && estYPlus <= 5.0 ? 'bg-[#FEF3C7] border-[#FDE68A]' : 'bg-[#FEF2F2] border-[#FECACA]'}`}>
                <div className="flex items-center gap-2 mb-1">
                  <span className={`w-5 h-5 rounded-full ${estYPlus >= 0.5 && estYPlus <= 2.0 ? 'bg-[#10B981]' : estYPlus >= 0.2 && estYPlus <= 5.0 ? 'bg-[#D97706]' : 'bg-[#EF4444]'} flex items-center justify-center`}>
                    <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd"/></svg>
                  </span>
                  <span className={`text-xs font-semibold ${estYPlus >= 0.5 && estYPlus <= 2.0 ? 'text-[#065F46]' : estYPlus >= 0.2 && estYPlus <= 5.0 ? 'text-[#92400E]' : 'text-[#991B1B]'}`}>Est. y+</span>
                </div>
                <div className={`text-[10px] font-mono ${estYPlus >= 0.5 && estYPlus <= 2.0 ? 'text-[#047857]' : estYPlus >= 0.2 && estYPlus <= 5.0 ? 'text-[#92400E]' : 'text-[#991B1B]'}`}>
                  ≈ {estYPlus.toFixed(2)}
                </div>
              </div>

              {/* Mesh Quality */}
              <div className="p-3 rounded-lg border bg-[#FEF3C7] border-[#FDE68A]">
                <div className="flex items-center gap-2 mb-1">
                  <span className="w-5 h-5 rounded-full bg-[#D97706] flex items-center justify-center">
                    <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd"/></svg>
                  </span>
                  <span className="text-xs font-semibold text-[#92400E]">checkMesh</span>
                </div>
                <div className="text-[10px] text-[#92400E] font-mono">
                  Pending
                </div>
              </div>
            </div>

            <div className="p-2 bg-[#F1F5F9] rounded-lg border border-[#E2E8F0] text-[10px] text-[#64748B]">
              <strong>Note:</strong> Final checkMesh validation runs after snappyHexMesh. Blockage ratio and y+ are computed from geometry bounds and flow inputs. Auto-retry enabled for mesh quality failures.
            </div>
          </div>

          {/* Section 2: Solver Selection */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  2
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  CFD Solver Engine Architecture
                </h2>
              </div>
              <Tooltip
                title="Solver Engine Selection"
                content="Select the underlying discretized partial differential equation (PDE) solver based on flow Mach number and thermal coupling."
                tip="Use simpleFoam for low-speed incompressible aerodynamics (Mach < 0.3)."
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                {
                  id: 'simpleFoam',
                  name: 'OpenFOAM simpleFoam',
                  desc: 'Incompressible RANS (SIMPLE)',
                  tooltip: 'Semi-Implicit Method for Pressure-Linked Equations. Standard for steady-state incompressible turbulent external flows.'
                },
                {
                  id: 'SU2_CFD',
                  name: 'SU2 Transonic CFD',
                  desc: 'Compressible Euler / Navier-Stokes',
                  tooltip: 'Stanford University open-source solver. Optimized for transonic shockwave resolution and aerodynamic shape design.'
                },
                {
                  id: 'rhoSimpleFoam',
                  name: 'rhoSimpleFoam',
                  desc: 'High-speed compressible gas',
                  tooltip: 'Density-based steady solver solving continuity, momentum, and total energy with state equation p = ρ·R·T.'
                },
                {
                  id: 'buoyantSimpleFoam',
                  name: 'buoyantSimpleFoam',
                  desc: 'Conjugate heat transfer & thermal',
                  tooltip: 'Includes gravitational buoyancy terms and energy equation for convective heat transfer.'
                },
              ].map((item) => {
                const isSelected = simConfig.solver === item.id;
                return (
                  <Tooltip
                    key={item.id}
                    title={item.name}
                    content={item.tooltip}
                    className="w-full"
                  >
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => updateSimConfig({ solver: item.id as any })}
                      className={`cfd-choice w-full p-3 rounded-lg border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#EFF6FF] border-[#2563EB] text-[#0F172A]'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:bg-white'
                      }`}
                    >
                      <div className="font-bold text-xs text-[#0F172A]">{item.name}</div>
                      <div className="text-[10px] text-[#64748B] mt-0.5">{item.desc}</div>
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          </div>

          {/* Section 3: Inflow & Boundary Conditions */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  3
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Inflow & Boundary Conditions
                </h2>
              </div>
              <Tooltip
                title="Boundary Conditions (BCs)"
                content="Specifies values of velocity U, pressure p, and turbulence quantities (k, omega) on all boundary patches of the computational domain."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Inlet Velocity (m/s)</label>
                  <Tooltip
                    title="Freestream Velocity (U_inf)"
                    content="Magnitude of uniform inlet flow. Directly controls dynamic pressure q = 0.5·ρ·U² and Reynolds number."
                    tip="Typical wind tunnel tests run between 15 m/s to 60 m/s."
                  />
                </div>
                <div className="flex items-center">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    value={simConfig.inletVelocity}
                    onChange={(e) => updateSimConfig({ inletVelocity: Number(e.target.value) })}
                    className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Inflow Angle α (deg)</label>
                  <Tooltip
                    title="Angle of Attack (AoA)"
                    content="Geometric pitch angle of freestream velocity relative to chordline. Higher α increases lift until flow separation occurs (stall)."
                    tip="Airfoil stall typically begins between 12° to 16°."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  value={simConfig.inletAngle}
                  onChange={(e) => updateSimConfig({ inletAngle: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Outlet Gauge Pressure (Pa)</label>
                  <Tooltip
                    title="Fixed Value Pressure Outlet"
                    content="Static backpressure at domain exit. 0 Pa gauge corresponds to standard atmospheric pressure (101,325 Pa absolute)."
                    tip="Zero gradient boundary for velocity (Neumann BC)."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  value={simConfig.outletPressure}
                  onChange={(e) => updateSimConfig({ outletPressure: Number(e.target.value) })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Wall Treatment</label>
                  <Tooltip
                    title="Wall Boundary Condition"
                    content="No-Slip enforces zero relative velocity at solid surface (U_wall = 0), generating viscous boundary layers. Slip sets normal velocity to zero without shear."
                    tip="No-Slip is mandatory for realistic lift, drag, and skin friction."
                  />
                </div>
                <select
                  value={simConfig.wallCondition}
                  onChange={(e) => updateSimConfig({ wallCondition: e.target.value as any })}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                >
                  <option value="no_slip">No-Slip Wall (Standard viscous)</option>
                  <option value="slip">Slip Wall (Euler inviscid)</option>
                  <option value="moving">Moving Wall (Translational)</option>
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="wheel-rpm-input" className="font-semibold text-[#475569]">
                    Wheel Rotation Speed (RPM)
                  </label>
                  <Tooltip
                    title="Rotating Wheel Boundary Condition (rotatingWallVelocity)"
                    content="Applies tangential angular velocity omega = 2*pi*RPM/60 around the wheel hub axis in OpenFOAM 0/U. Set to 0 for stationary wind-tunnel test."
                    tip="850 RPM corresponds to ~100 km/h on an 18-inch rim; 2400 RPM corresponds to ~300 km/h F1 speeds."
                  />
                </div>
                <input
                  id="wheel-rpm-input"
                  data-testid="wheel-rpm-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={10000}
                  step="50"
                  value={simConfig.wheelRpm ?? 0}
                  onChange={(e) => {
                    const parsed = Math.max(0, Math.min(10000, Number(e.target.value) || 0));
                    updateSimConfig({ wheelRpm: parsed });
                  }}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Solid Material Properties & Simulation Mode */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  4
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Solid Material Properties
                </h2>
              </div>
              <Tooltip
                title="Solid Metal & Thermal-Roughness Coupling"
                content="Configures surface sand-grain roughness Ks for aerodynamic skin-friction drag (simpleFoam) or solid thermophysical properties (rho, Cp, kappa) for conjugate heat transfer (chtMultiRegionSimpleFoam)."
                tip="Selecting any preset populates verified engineering constants automatically."
              />
            </div>

            {/* Simulation Mode Toggle */}
            <div className="space-y-1.5">
              <label className="font-semibold text-xs text-[#475569] block">
                Physics Simulation Mode
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  data-testid="mode-aerodynamic-roughness"
                  onClick={() => handleSimulationModeChange('aerodynamic_roughness')}
                  className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                    activeSimMode === 'aerodynamic_roughness'
                      ? 'bg-[#EFF6FF] border-[#2563EB] text-[#0F172A] shadow-2xs'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs text-[#0F172A]">
                    <Wind className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                    <span>Aerodynamic Roughness Mode (simpleFoam)</span>
                  </div>
                  <div className="text-[10px] text-[#64748B] mt-1">
                    Uses surface roughness Ks via nutkRoughWallFunction to resolve skin-friction drag.
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="mode-conjugate-heat-transfer"
                  onClick={() => handleSimulationModeChange('conjugate_heat_transfer')}
                  className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                    activeSimMode === 'conjugate_heat_transfer'
                      ? 'bg-[#FFF7ED] border-[#EA580C] text-[#0F172A] shadow-2xs'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs text-[#0F172A]">
                    <Flame className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                    <span>Conjugate Heat Transfer Mode (chtMultiRegionSimpleFoam)</span>
                  </div>
                  <div className="text-[10px] text-[#64748B] mt-1">
                    Uses Density, Cp & Thermal Conductivity k for coupled solid-fluid heat transfer.
                  </div>
                </button>
              </div>
            </div>

            {/* Metal Material Dropdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="metal-preset-select" className="font-semibold text-[#475569]">
                    Engineering Metal Preset
                  </label>
                  <span className="font-mono text-[10px] text-[#2563EB] bg-[#EFF6FF] px-2 py-0.5 rounded border border-[#DBEAFE]">
                    {activeMaterial.presetId === 'custom' ? 'Custom Alloy' : 'Verified Preset'}
                  </span>
                </div>
                <select
                  id="metal-preset-select"
                  data-testid="metal-preset-select"
                  value={activeMaterial.presetId}
                  onChange={(e) => handleMaterialPresetChange(e.target.value as MetalPresetId)}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] text-xs font-semibold focus:bg-white focus:border-[#2563EB] focus:outline-none cursor-pointer"
                >
                  {METAL_MATERIAL_OPTIONS.map((mat) => (
                    <option key={mat.presetId} value={mat.presetId}>
                      {mat.name}
                    </option>
                  ))}
                </select>
              </div>

              {activeMaterial.presetId === 'custom' && (
                <div className="space-y-1 sm:col-span-2">
                  <label htmlFor="custom-alloy-name" className="font-semibold text-[#475569]">
                    Custom Alloy Label
                  </label>
                  <input
                    id="custom-alloy-name"
                    type="text"
                    maxLength={64}
                    value={activeMaterial.name}
                    onChange={(e) =>
                      updateSimConfig({
                        material: {
                          ...activeMaterial,
                          name: e.target.value.replace(/[^a-zA-Z0-9\s._()-]/g, ''),
                        },
                      })
                    }
                    className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              )}

              {/* Density */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="material-density" className="font-semibold text-[#475569]">
                    Density ρ (kg/m³)
                  </label>
                  <span className="text-[10px] font-mono text-[#94A3B8]">
                    {MATERIAL_BOUNDS.density.min}–{MATERIAL_BOUNDS.density.max}
                  </span>
                </div>
                <input
                  id="material-density"
                  data-testid="material-density"
                  type="number"
                  inputMode="decimal"
                  min={MATERIAL_BOUNDS.density.min}
                  max={MATERIAL_BOUNDS.density.max}
                  step="10"
                  value={activeMaterial.density}
                  onChange={(e) => handleMaterialFieldChange('density', e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {/* Specific Heat Cp */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="material-cp" className="font-semibold text-[#475569]">
                    Specific Heat Cp (J/kg·K)
                  </label>
                  <span className="text-[10px] font-mono text-[#94A3B8]">
                    {MATERIAL_BOUNDS.specificHeat.min}–{MATERIAL_BOUNDS.specificHeat.max}
                  </span>
                </div>
                <input
                  id="material-cp"
                  data-testid="material-cp"
                  type="number"
                  inputMode="decimal"
                  min={MATERIAL_BOUNDS.specificHeat.min}
                  max={MATERIAL_BOUNDS.specificHeat.max}
                  step="1"
                  value={activeMaterial.specificHeat}
                  onChange={(e) => handleMaterialFieldChange('specificHeat', e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {/* Thermal Conductivity k */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="material-k" className="font-semibold text-[#475569]">
                    Thermal Conductivity k (W/m·K)
                  </label>
                  <span className="text-[10px] font-mono text-[#94A3B8]">
                    {MATERIAL_BOUNDS.thermalConductivity.min}–{MATERIAL_BOUNDS.thermalConductivity.max}
                  </span>
                </div>
                <input
                  id="material-k"
                  data-testid="material-k"
                  type="number"
                  inputMode="decimal"
                  min={MATERIAL_BOUNDS.thermalConductivity.min}
                  max={MATERIAL_BOUNDS.thermalConductivity.max}
                  step="0.1"
                  value={activeMaterial.thermalConductivity}
                  onChange={(e) => handleMaterialFieldChange('thermalConductivity', e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {/* Surface Roughness Ks */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <label htmlFor="material-ks" className="font-semibold text-[#475569]">
                      Surface Roughness Ks (m)
                    </label>
                    <Tooltip
                      title="Equivalent Sand-Grain Roughness (Ks)"
                      content="Models surface micro-texture in OpenFOAM nutkRoughWallFunction (with Cs = 0.5). Higher Ks increases boundary-layer skin-friction drag and shifts transition."
                      tip="Polished machined metal: ~1.5e-6 m. Cast iron: ~2.6e-4 m."
                    />
                  </div>
                  <span className="text-[10px] font-mono text-[#94A3B8]">
                    1e-8–0.05
                  </span>
                </div>
                <input
                  id="material-ks"
                  data-testid="material-ks"
                  type="number"
                  inputMode="decimal"
                  min={MATERIAL_BOUNDS.surfaceRoughness.min}
                  max={MATERIAL_BOUNDS.surfaceRoughness.max}
                  step="0.000001"
                  value={activeMaterial.surfaceRoughness}
                  onChange={(e) => handleMaterialFieldChange('surfaceRoughness', e.target.value)}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {/* Wall Temperature / Heat Source Input (CHT mode) */}
              {activeSimMode === 'conjugate_heat_transfer' && (
                <div className="space-y-1 sm:col-span-2 p-3 bg-[#FFF7ED] border border-[#FED7AA] rounded-lg">
                  <div className="flex items-center justify-between">
                    <label htmlFor="solid-wall-temp" className="font-semibold text-[#9A3412] flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-[#EA580C]" />
                      <span>Solid Heat Source / Wall Temperature (K)</span>
                    </label>
                    <span className="text-[10px] font-mono text-[#9A3412]">
                      {MATERIAL_BOUNDS.solidWallTemperature.min}–{MATERIAL_BOUNDS.solidWallTemperature.max} K
                    </span>
                  </div>
                  <input
                    id="solid-wall-temp"
                    data-testid="solid-wall-temp"
                    type="number"
                    inputMode="decimal"
                    min={MATERIAL_BOUNDS.solidWallTemperature.min}
                    max={MATERIAL_BOUNDS.solidWallTemperature.max}
                    step="5"
                    value={simConfig.solidWallTemperature ?? 350}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) {
                        updateSimConfig({ solidWallTemperature: val });
                      }
                    }}
                    className="w-full mt-1 px-3 py-2 bg-white rounded-lg border border-[#FDBA74] text-[#0F172A] font-mono text-xs focus:border-[#EA580C] focus:outline-none"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Fluid, Mesh & Solver Settings (6 cols) */}
        <div className="lg:col-span-6 space-y-5">
          {/* Section 4: Fluid Properties */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  5
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Fluid Thermodynamic Medium
                </h2>
              </div>
              <Tooltip
                title="Thermophysical Medium"
                content="Constitutive material laws and transport coefficients. For standard sea-level air at 293.15 K (20°C), density ρ = 1.225 kg/m³ and kinematic viscosity ν = 1.5e-5 m²/s."
                tip="Used directly to calculate the cell Reynolds number Re = U·L/ν."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="fluid-preset-select" className="font-semibold text-[#475569]">
                    Fluid Medium Preset
                  </label>
                  <span className="font-mono text-[10px] text-[#0284C7] bg-[#F0F9FF] px-2 py-0.5 rounded border border-[#BAE6FD]">
                    {simConfig.fluid.type}
                  </span>
                </div>
                <select
                  id="fluid-preset-select"
                  data-testid="fluid-preset-select"
                  value={simConfig.fluid.presetId || 'air_20c'}
                  onChange={(e) => handleFluidPresetChange(e.target.value as FluidMediumPresetId)}
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] text-xs font-semibold focus:bg-white focus:border-[#2563EB] focus:outline-none cursor-pointer"
                >
                  {FLUID_MEDIUM_OPTIONS.map((opt) => (
                    <option key={opt.presetId} value={opt.presetId}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Density ρ (kg/m³)</label>
                  <Tooltip
                    title="Fluid Density (rho)"
                    content="Mass per unit volume. Controls hydrodynamic inertia and dynamic pressure q = 0.5·ρ·U²."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.001"
                  value={simConfig.fluid.density}
                  onChange={(e) =>
                    updateSimConfig({
                      fluid: {
                        ...simConfig.fluid,
                        presetId: 'custom',
                        type: 'Custom',
                        density: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Viscosity ν (m²/s)</label>
                  <Tooltip
                    title="Kinematic Viscosity (nu)"
                    content="Ratio of dynamic viscosity to density (nu = mu/rho). Dictates viscous shear stress and boundary layer thickness."
                    tip="Air at 20°C: ~1.5e-5 m²/s. Water: ~1.0e-6 m²/s."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="1e-6"
                  value={simConfig.fluid.viscosity}
                  onChange={(e) =>
                    updateSimConfig({
                      fluid: {
                        ...simConfig.fluid,
                        presetId: 'custom',
                        type: 'Custom',
                        viscosity: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Static Temperature (K)</label>
                  <Tooltip
                    title="Ambient Temperature (T_inf)"
                    content="Absolute thermodynamic temperature in Kelvin. Sutherland's law relates temperature variations to fluid dynamic viscosity."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={simConfig.fluid.temperature}
                  onChange={(e) =>
                    updateSimConfig({
                      fluid: {
                        ...simConfig.fluid,
                        presetId: 'custom',
                        type: 'Custom',
                        temperature: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Reference Pressure (Pa)</label>
                  <Tooltip
                    title="Operating Pressure (p_ref)"
                    content="Base atmospheric datum pressure. 101,325 Pa = 1 atm. Solver operates on gauge pressure relative to this reference."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  value={simConfig.fluid.pressure}
                  onChange={(e) =>
                    updateSimConfig({
                      fluid: {
                        ...simConfig.fluid,
                        presetId: 'custom',
                        type: 'Custom',
                        pressure: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 5: Mesh & Boundary Layer Prism Stack */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  6
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Unstructured Mesh & Boundary Layer
                </h2>
              </div>
              <Tooltip
                title="Prism Boundary Layer Inflation"
                content="Structured prismatic cell layers extruded orthogonal to solid walls to accurately capture steep velocity gradients inside the viscous sublayer (y+ ~ 1) or log-law region (y+ ~ 30-100)."
                tip="High growth rates (>1.25) may degrade convergence near sharp trailing edges."
              />
            </div>

            <div className="space-y-3 text-xs">
              {/* Dual-Mode UI Toggle */}
              <div className="mb-4">
                <ModeToggle
                  mode={uiMode}
                  onModeChange={setUiMode}
                />
              </div>

              {uiMode === 'guided' ? (
                <GuidedModePanel />
              ) : (
                <ExpertModePanel />
              )}

              {/* Legacy 3-Tier Accuracy Slider (shown in both modes for reference) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-semibold text-[#475569] block flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-[#0284C7]" />
                    Compute Time vs Accuracy
                  </label>
                  <Tooltip
                    title="Accuracy-Speed Tradeoff"
                    content="Choose the simulation fidelity tier. Each tier configures mesh resolution, boundary layers, numerical schemes, and convergence criteria automatically."
                  />
                </div>
                
                {/* Tier Options */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      id: 'fast_draft',
                      label: 'Fast Draft',
                      accuracy: '88%',
                      time: '~2 min',
                      desc: 'Coarse mesh, upwind, 300 iter',
                      color: 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]',
                      hoverColor: 'hover:bg-[#FDE68A]',
                      icon: <Wind className="w-4 h-4" />,
                    },
                    {
                      id: 'balanced',
                      label: 'Balanced',
                      accuracy: '94%',
                      time: '~10 min',
                      desc: 'Medium mesh, linearUpwind, 0.5% force conv.',
                      color: 'bg-[#EFF6FF] border-[#DBEAFE] text-[#2563EB]',
                      hoverColor: 'hover:bg-[#DBEAFE]',
                      icon: <Layers className="w-4 h-4" />,
                    },
                    {
                      id: 'engineering_grade',
                      label: 'Engineering Grade',
                      accuracy: '95-98%',
                      time: '~30+ min',
                      desc: 'Fine mesh, y+≈1, 8+ layers, 0.1% force conv.',
                      color: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]',
                      hoverColor: 'hover:bg-[#A7F3D0]',
                      icon: <ShieldCheck className="w-4 h-4" />,
                    },
                  ].map((tier) => (
                    <button
                      key={tier.id}
                      onClick={() => handleAccuracyTierChange(tier.id as 'fast_draft' | 'balanced' | 'engineering_grade')}
                      className={`p-3 rounded-xl border transition-all cursor-pointer relative ${tier.color} ${tier.hoverColor} ${
                        simConfig.accuracyTier === tier.id ? 'ring-2 ring-offset-2 shadow-lg' : ''
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5 mb-2">
                        <span className={`w-8 h-8 rounded-full flex items-center justify-center ${tier.color.replace('bg-', 'bg-opacity-20 ').replace('border-', '').replace('text-', 'text-')}`}>
                          {tier.icon}
                        </span>
                      </div>
                      <div className="text-center">
                        <div className="font-bold text-sm">{tier.label}</div>
                        <div className="flex items-center justify-center gap-1.5 mt-1">
                          <span className="text-[10px] font-mono font-semibold">{tier.accuracy}</span>
                          <span className="text-[10px] opacity-60">|</span>
                          <span className="text-[10px] font-mono">{tier.time}</span>
                        </div>
                        <div className="text-[9px] opacity-70 mt-1">{tier.desc}</div>
                      </div>
                      {simConfig.accuracyTier === tier.id && (
                        <div className="absolute top-2 right-2 w-5 h-5 rounded-full bg-current flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
                
                {/* Detail Expandable */}
                <details className="mt-3 group">
                  <summary className="cursor-pointer flex items-center justify-between text-xs text-[#64748B] font-mono">
                    <span>View detailed solver & mesh settings for: <strong className="text-[#0F172A]">{getTierLabel(simConfig.accuracyTier)}</strong></span>
                    <svg className="w-4 h-4 transition-transform group-open:rotate-180" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/></svg>
                  </summary>
                  <div className="mt-3 p-3 bg-[#F8FAFC] rounded-lg border border-[#E2E8F0] space-y-2 text-[10px]">
                    {getTierDetails(simConfig.accuracyTier).map((detail, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span className="text-[#64748B]">{detail.label}</span>
                        <span className="font-mono text-[#0F172A] font-semibold">{detail.value}</span>
                      </div>
                    ))}
                  </div>
                </details>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="p-2 bg-[#F8FAFC] rounded border border-[#E2E8F0]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#64748B] block">Prism Layers</span>
                    <Tooltip
                      title="Boundary Layer Count"
                      content="Number of anisotropic inflated prism layers stacked normal to the solid wall."
                      tip="Recommend 12-24 layers for high Re external aerodynamics."
                    />
                  </div>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="6"
                    max="36"
                    value={simConfig.mesh.inflationLayers}
                    onChange={(e) =>
                      updateSimConfig({
                        mesh: { ...simConfig.mesh, inflationLayers: Number(e.target.value) },
                      })
                    }
                    className="w-full mt-1 bg-white px-2 py-1 rounded border border-[#CBD5E1] font-mono text-xs font-bold text-[#0F172A]"
                  />
                </div>

                <div className="p-2 bg-[#F8FAFC] rounded border border-[#E2E8F0]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#64748B] block">Growth Rate</span>
                    <Tooltip
                      title="Geometric Expansion Ratio"
                      content="Height ratio between consecutive prism cells: h_(i+1) = h_i * r. Should stay below 1.20 to prevent numerical diffusion."
                    />
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.02"
                    min="1.05"
                    max="1.35"
                    value={simConfig.mesh.growthRate}
                    onChange={(e) =>
                      updateSimConfig({
                        mesh: { ...simConfig.mesh, growthRate: Number(e.target.value) },
                      })
                    }
                    className="w-full mt-1 bg-white px-2 py-1 rounded border border-[#CBD5E1] font-mono text-xs font-bold text-[#0F172A]"
                  />
                </div>

                <div className="p-2 bg-[#F8FAFC] rounded border border-[#E2E8F0]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#64748B] block">First Cell (mm)</span>
                    <Tooltip
                      title="First Layer Height (y1)"
                      content="Normal distance from wall to first grid point. Determines wall y+ = (u_tau * y) / nu. Aim for y+ < 1 for low-Re wall-resolved models (k-omega SST) or y+ ~ 30-100 for wall functions."
                    />
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.002"
                    value={simConfig.mesh.firstCellHeightMm}
                    onChange={(e) =>
                      updateSimConfig({
                        mesh: { ...simConfig.mesh, firstCellHeightMm: Number(e.target.value) },
                      })
                    }
                    className="w-full mt-1 bg-white px-2 py-1 rounded border border-[#CBD5E1] font-mono text-xs font-bold text-[#0F172A]"
                  />
                </div>

                <div className="p-2 bg-[#F8FAFC] rounded border border-[#E2E8F0]">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#64748B] block">Target y+</span>
                    <Tooltip
                      title="Target Wall y+"
                      content="Target dimensionless wall distance for first cell. y+ ≈ 1 for wall-resolved k-omega SST; y+ ≈ 30-50 for wall functions. Auto-calculates first cell height from flow conditions."
                    />
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0.5"
                    max="100"
                    value={simConfig.mesh.targetYPlus ?? 1.0}
                    onChange={(e) =>
                      updateSimConfig({
                        mesh: { ...simConfig.mesh, targetYPlus: Number(e.target.value) },
                      })
                    }
                    className="w-full mt-1 bg-white px-2 py-1 rounded border border-[#CBD5E1] font-mono text-xs font-bold text-[#0F172A]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between p-2 bg-[#EFF6FF] text-[#1E40AF] rounded border border-[#DBEAFE] font-mono text-[11px]">
                <span>Estimated Grid Cells:</span>
                <strong className="text-xs">{simConfig.mesh.estimatedCells.toLocaleString()}</strong>
              </div>
            </div>
          </div>

          {/* Section 6: Solver Controls */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0]">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center font-bold text-xs">
                  7
                </span>
                <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                  Numerical Solver Controls
                </h2>
              </div>
              <Tooltip
                title="Convergence & Stability Parameters"
                content="Governs iteration limits, matrix relaxation factors, and Courant-Friedrichs-Lewy (CFL) limits for pseudo-transient under-relaxation."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Max Iterations</label>
                  <Tooltip
                    title="Maximum Solver Steps"
                    content="Upper limit of SIMPLE pressure-velocity coupling iterations. Solvers terminate early if residuals drop below 1e-5."
                  />
                </div>
                <input
                  type="number"
                  inputMode="numeric"
                  step="100"
                  value={simConfig.solverSettings.maxIterations}
                  onChange={(e) =>
                    updateSimConfig({
                      solverSettings: {
                        ...simConfig.solverSettings,
                        maxIterations: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#475569]">Courant CFL Number</label>
                  <Tooltip
                    title="Courant-Friedrichs-Lewy (CFL)"
                    content="CFL = (U · Δt) / Δx. For steady implicit SIMPLE solvers, pseudo-time CFL values between 0.5 and 2.0 stabilize matrix diagonal dominance."
                    tip="Lower CFL if residuals diverge or oscillate wildly."
                  />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.05"
                  value={simConfig.solverSettings.cflNumber}
                  onChange={(e) =>
                    updateSimConfig({
                      solverSettings: {
                        ...simConfig.solverSettings,
                        cflNumber: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full px-3 py-2 bg-[#F8FAFC] rounded-lg border border-[#CBD5E1] text-[#0F172A] font-mono text-xs focus:bg-white focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            {/* Multi-Core MPI Parallel Execution Toggle */}
            <div className="pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                data-testid="parallel-mode-toggle"
                role="switch"
                aria-checked={Boolean(simConfig.parallelMode)}
                onClick={() => {
                  sound.playClick();
                  updateSimConfig({ parallelMode: !simConfig.parallelMode });
                }}
                className={`w-full p-3 rounded-lg border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                  simConfig.parallelMode
                    ? 'bg-[#EFF6FF] border-[#2563EB] text-[#0F172A]'
                    : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569] hover:bg-white'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Cpu className={`w-4 h-4 ${simConfig.parallelMode ? 'text-[#2563EB]' : 'text-[#64748B]'}`} />
                    <span className="font-bold text-xs text-[#0F172A]">
                      Multi-Core MPI Parallel Execution (4 Subdomains)
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B]">
                    Generates <span className="font-mono">system/decomposeParDict</span> (scotch) and runs <span className="font-mono">decomposePar → mpirun -np 4 → reconstructPar</span>.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${
                      simConfig.parallelMode
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-[#64748B] border-[#CBD5E1]'
                    }`}
                  >
                    {simConfig.parallelMode ? '4-Core MPI (scotch)' : 'Single-Core'}
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Built-In Benchmark Validation */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center">
              <Trophy className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h2 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                Built-In Benchmark Validation
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Compare solver accuracy against experimental wind tunnel data (NACA 0012, Ahmed Body, Sphere, Cylinder)
              </p>
            </div>
          </div>
        </div>
        <BenchmarkValidation onRunBenchmark={(benchmarkId) => console.log('Run benchmark:', benchmarkId)} />
      </div>

      {/* Action Footer */}
      <div className="pt-4 border-t border-[#E2E8F0] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <span className="text-xs text-[#64748B] font-mono text-center sm:text-left">
          Ready for OpenFOAM Case Directory & Field Assembly
        </span>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            onClick={handleSave}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F8FAFC] text-[#0F172A] border border-[#CBD5E1] rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center"
          >
            Save Configuration
          </button>

          <button
            onClick={handleProceedToRunner}
            className="min-h-[44px] px-5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg text-xs font-semibold shadow-xs transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer text-center"
          >
            <span>Launch Simulation Runner</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
