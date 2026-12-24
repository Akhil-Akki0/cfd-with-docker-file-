"use client";

import React from 'react';
import { usePlatform } from '../context/PlatformContext';
import { CfdLogo } from '../components/common/CfdLogo';
import { Wind, Box, Thermometer, Zap, Shield, Brain, Globe, Users, TrendingUp, Award, Target, ChevronRight, PlayCircle, Download, ExternalLink, ArrowRight, CheckCircle2, Star, Zap as ZapIcon, Wind as WindIcon, Cpu, Layers, Activity, Gauge, FileText, BarChart3 } from 'lucide-react';
import { sound } from '../utils/soundEffects';

const INDUSTRY_DATA: Record<string, any> = {
  automotive: {
    name: 'Automotive Engineering',
    icon: '🚗',
    tagline: 'Drag reduction, cooling optimization, downforce generation, and aeroacoustics for road vehicles.',
    heroGradient: 'from-emerald-500/10 to-teal-500/10',
    accentColor: 'emerald',
    challenges: [
      { title: 'Aerodynamic Drag Reduction', desc: 'Reduce Cd for fuel efficiency and EV range extension. Underbody optimization, wheel arch flow, and rear wake management.', icon: WindIcon },
      { title: 'Thermal Management & Cooling', desc: 'Battery pack cooling, e-motor thermal management, brake cooling, and radiator airflow optimization.', icon: Thermometer },
      { title: 'Downforce & Handling Balance', desc: 'Front/rear aero balance, diffuser optimization, active aero (DRS), and high-speed stability.', icon: ZapIcon },
      { title: 'Aeroacoustics & Wind Noise', desc: 'A-pillar vortex mitigation, mirror noise reduction, and cavity resonance suppression.', icon: Activity },
    ],
    solutions: [
      { name: 'Full Vehicle External Aero', solver: 'simpleFoam', physics: 'Steady RANS', validation: 'Wind tunnel correlated' },
      { name: 'Rotating Wheels (MRF)', solver: 'simpleFoam', physics: 'MRF + Sliding Mesh', validation: 'Rotating wheel rig' },
      { name: 'Battery Pack CHT', solver: 'chtMultiRegionSimpleFoam', physics: 'Conjugate Heat Transfer', validation: 'Thermal chamber test' },
      { name: 'Transient Crosswind', solver: 'pimpleFoam', physics: 'URANS', validation: 'Yaw angle sweep' },
      { name: 'Brake Cooling', solver: 'chtMultiRegionSimpleFoam', physics: 'CHT + Rotation', validation: 'Dyno test' },
    ],
    caseStudies: [
      { company: 'Aptera', result: '−29% drag, +20% range', metric: 'EV efficiency', color: '#00D4AA' },
      { company: 'Rimac', result: 'Battery cooling optimized', metric: 'CHT validation', color: '#EF4444' },
      { company: '7X Design', result: '233% power, −28.5% drag', metric: 'Hypercar aero', color: '#F59E0B' },
    ],
    validationCases: ['Ahmed Body (25°)', 'Drivaer Model', 'Generic SUV', 'Formula 1 Car'],
    samples: ['F1 Car Aerodynamics', 'Ahmed Body (25° Slant)', 'Brake Cooling Duct'],
  },
  aerospace: {
    name: 'Aerospace & Defense',
    icon: '✈️',
    tagline: 'Lift-to-drag optimization, transonic shock capture, stability derivatives, and propulsion integration.',
    heroGradient: 'from-sky-500/10 to-blue-500/10',
    accentColor: 'sky',
    challenges: [
      { title: 'Transonic Wing Design', desc: 'Shock location control, buffet onset, and drag divergence. ONERA M6, CRM, and custom wing validation.', icon: WindIcon },
      { title: 'Propulsion-Airframe Integration', desc: 'Inlet distortion, nozzle plume effects, and engine-face flow quality.', icon: ZapIcon },
      { title: 'Stability & Control Derivatives', desc: 'Pitch/roll/yaw damping, control surface effectiveness, and high-angle-of-attack departure.', icon: Box },
      { title: 'High-Speed Vehicle Design', desc: 'Hypersonic boundary layer transition, ablation, and thermal protection systems.', icon: Thermometer },
    ],
    solutions: [
      { name: 'Transonic Wing/Body', solver: 'rhoSimpleFoam', physics: 'Compressible RANS', validation: 'ONERA M6, NASA CRM' },
      { name: 'Store Separation', solver: 'pimpleFoam', physics: 'Transient + 6DOF', validation: 'Wind tunnel captive trajectory' },
      { name: 'Inlet/Nozzle Flow', solver: 'rhoSimpleFoam', physics: 'Compressible + Shock', validation: 'Supersonic wind tunnel' },
      { name: 'High-Lift Configurations', solver: 'simpleFoam', physics: 'RANS + Transition', validation: 'High-lift wind tunnel' },
    ],
    caseStudies: [
      { company: 'WingTra', result: '+20% aero efficiency', metric: 'VTOL drone', color: '#3B82F6' },
      { company: 'GE Renewable', result: 'Turbine blade optimized', metric: 'Turbomachinery', color: '#8B5CF6' },
      { company: 'NASA', result: 'CRM validation benchmark', metric: 'Transonic wing', color: '#06B6D4' },
    ],
    validationCases: ['ONERA M6 Wing', 'NACA 0012', 'NASA CRM', 'DLR-F6'],
    samples: ['NACA 0012 (Transonic)', 'ONERA M6 Wing', 'Drone Propeller'],
  },
  drones: {
    name: 'Drones & UAVs',
    icon: '🛸',
    tagline: 'Hover efficiency, forward flight transition, propeller-wing interaction, and payload aerodynamics.',
    heroGradient: 'from-violet-500/10 to-purple-500/10',
    accentColor: 'violet',
    challenges: [
      { title: 'Propeller/Rotor Optimization', desc: 'Blade element momentum theory (BEMT) correlation, noise reduction, and efficiency across flight regimes.', icon: ZapIcon },
      { title: 'VTOL Transition Aerodynamics', desc: 'Hover to forward flight transition, download in hover, and wing-propeller interaction.', icon: WindIcon },
      { title: 'Payload & Sensor Aerodynamics', desc: 'Gimbal housing drag, antenna integration, and external store effects.', icon: Box },
      { title: 'Swarm & Formation Flight', desc: 'Wake interaction, collision avoidance, and collective efficiency.', icon: Users },
    ],
    solutions: [
      { name: 'Propeller Hover/Forward', solver: 'pimpleFoam', physics: 'MRF + Transient', validation: 'Thrust stand + PIV' },
      { name: 'VTOL Full Vehicle', solver: 'pimpleFoam', physics: '6DOF + MRF', validation: 'Flight test data' },
      { name: 'Fixed-Wing UAV Cruise', solver: 'simpleFoam', physics: 'RANS', validation: 'Wind tunnel + flight' },
      { name: 'Coaxial Rotor Interaction', solver: 'pimpleFoam', physics: 'Transient + Overset', validation: 'Rotor test stand' },
    ],
    caseStudies: [
      { company: 'WingTra', result: '+20% aero efficiency', metric: 'VTOL fixed-wing', color: '#3B82F6' },
      { company: 'Aptera', result: '−29% drag, +20% range', metric: 'Solar EV drone', color: '#00D4AA' },
    ],
    validationCases: ['NACA 0012', 'APC Propeller', 'DJI Mavic Rotor', 'VTOL Transition'],
    samples: ['Drone Propeller / UAV Rotor', 'NACA 0012 (Transonic)', 'VTOL Transition'],
  },
  sports: {
    name: 'Sports Engineering',
    icon: '🏎️',
    tagline: 'Cycling, skiing, motorsport, and athlete aerodynamics. Marginal gains for podium performance.',
    heroGradient: 'from-amber-500/10 to-orange-500/10',
    accentColor: 'amber',
    challenges: [
      { title: 'Cycling Aerodynamics', desc: 'Rider position optimization, helmet ventilation vs drag, wheelset aero, and skinsuit texture.', icon: WindIcon },
      { title: 'Motorsport Downforce/Drag', desc: 'F1, GT, LMP aero maps. Ride height sensitivity, yaw sensitivity, and DRS optimization.', icon: ZapIcon },
      { title: 'Winter Sports', desc: 'Ski jumper flight, bobsled aerodynamics, speed skating suit texture.', icon: Thermometer },
      { title: 'Ball Sports', desc: 'Soccer ball knuckleball, golf ball dimple optimization, tennis ball aerodynamics.', icon: Activity },
    ],
    solutions: [
      { name: 'Cyclist + Bike CFD', solver: 'simpleFoam', physics: 'RANS + Roughness', validation: 'Wind tunnel + track' },
      { name: 'F1 Car Full Aero', solver: 'simpleFoam', physics: 'RANS + MRF', validation: 'Wind tunnel + CFD' },
      { name: 'Ski Jumper Flight', solver: 'pimpleFoam', physics: 'Transient + 6DOF', validation: 'Jump hill data' },
      { name: 'Golf Ball Dimples', solver: 'simpleFoam', physics: 'RANS + Roughness', validation: 'Launch monitor' },
    ],
    caseStudies: [
      { company: 'Cycling Team', result: '−8% drag at 50 km/h', metric: 'TT position', color: '#F59E0B' },
      { company: '7X Design', result: '233% power, −28.5% drag', metric: 'Lamborghini Huracan', color: '#F59E0B' },
    ],
    validationCases: ['Cyclist Model', 'F1 2022 Car', 'Ski Jumper', 'Golf Ball'],
    samples: ['Cycling Helmet Aerodynamics', 'F1 Car Aerodynamics'],
  },
  buildings: {
    name: 'Buildings & HVAC',
    icon: '🏢',
    tagline: 'Pedestrian wind comfort, natural ventilation, HVAC optimization, and urban microclimate.',
    heroGradient: 'from-blue-500/10 to-indigo-500/10',
    accentColor: 'blue',
    challenges: [
      { title: 'Pedestrian Wind Comfort', desc: 'Lawson/GVA criteria, corner acceleration, and downwash mitigation for tall buildings.', icon: WindIcon },
      { title: 'Natural Ventilation Design', desc: 'Cross-ventilation, stack effect, atrium design, and operable window optimization.', icon: Globe },
      { title: 'HVAC System Optimization', desc: 'Duct pressure drop, diffuser placement, thermal comfort (PMV/PPD), and energy efficiency.', icon: Thermometer },
      { title: 'Urban Microclimate', desc: 'City-block scale wind flow, pollution dispersion, and heat island mitigation.', icon: Users },
    ],
    solutions: [
      { name: 'Building External Wind', solver: 'simpleFoam', physics: 'RANS + ABL Inlet', validation: 'Wind tunnel + full-scale' },
      { name: 'Indoor Airflow/Comfort', solver: 'chtMultiRegionSimpleFoam', physics: 'CHT + Radiation', validation: 'Thermal manikin' },
      { name: 'Data Center Cooling', solver: 'chtMultiRegionSimpleFoam', physics: 'CHT + Porous Media', validation: 'CFD + sensor data' },
      { name: 'Urban Canopy Flow', solver: 'simpleFoam', physics: 'RANS + LES', validation: 'Wind tunnel + LIDAR' },
    ],
    caseStudies: [
      { company: 'Adrian Smith + Gordon Gill', result: 'Tower wind comfort passed', metric: 'Supertall building', color: '#3B82F6' },
    ],
    validationCases: ['CAARC Building', 'Silsoe Cube', 'High-Rise Tower'],
    samples: ['HVAC Duct Flow with Heat Transfer', 'Building Wind Load'],
  },
  hydro: {
    name: 'Marine & Hydrodynamics',
    icon: '🚤',
    tagline: 'Ship resistance, propulsion, seakeeping, and offshore structures. ITTC validated workflows.',
    heroGradient: 'from-cyan-500/10 to-teal-500/10',
    accentColor: 'cyan',
    challenges: [
      { title: 'Ship Resistance & Propulsion', desc: 'Calm water resistance, self-propulsion, and open water propeller characteristics. ITTC 1978/2011 procedures.', icon: WindIcon },
      { title: 'Seakeeping & Maneuvering', desc: 'Wave loads, motions in waves, and maneuvering derivatives (K,T indices).', icon: Activity },
      { title: 'Hydrofoils & High-Speed Craft', desc: 'Cavitation inception, foil optimization, and ventilation prediction.', icon: ZapIcon },
      { title: 'Offshore & Subsea', desc: 'Riser VIV, platform wave loads, and pipeline stability.', icon: Box },
    ],
    solutions: [
      { name: 'Calm Water Resistance', solver: 'interFoam', physics: 'Multiphase RANS', validation: 'Towing tank (ITTC)' },
      { name: 'Self-Propulsion Test', solver: 'interFoam', physics: 'MRF + Multiphase', validation: 'Towing tank + dynamometer' },
      { name: 'Seakeeping (Regular Waves)', solver: 'interFoam', physics: 'Multiphase + 6DOF', validation: 'Seakeeping basin' },
      { name: 'Hydrofoil Cavitation', solver: 'interFoam', physics: 'Cavitation Model', validation: 'Cavitation tunnel' },
    ],
    caseStudies: [
      { company: 'Shipyard', result: '−5% resistance, +3% propulsive efficiency', metric: 'Container ship', color: '#06B6D4' },
    ],
    validationCases: ['KCS Container Ship', 'DTMB 5415', 'ONRT Hydrofoil'],
    samples: ['Ship Hull Resistance (KCS)'],
  },
};

export const IndustryLandingPage: React.FC<{ industry: string }> = ({ industry }) => {
  const { lightTheme } = usePlatform();
  const data = INDUSTRY_DATA[industry] || INDUSTRY_DATA.automotive;
  const accentColors = {
    emerald: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-400/30',
    sky: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-400/30',
    violet: 'text-violet-600 dark:text-violet-400 bg-violet-500/10 border-violet-400/30',
    amber: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-400/30',
    blue: 'text-blue-600 dark:text-blue-400 bg-blue-500/10 border-blue-400/30',
    cyan: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-400/30',
  };
  const accent = accentColors[data.accentColor as keyof typeof accentColors] || accentColors.emerald;

  const goTo = (page: string) => {
    sound.playClick();
    window.location.href = `/${page}`;
  };

  return (
    <div className="flex-1 overflow-y-auto bg-transparent text-slate-900 dark:text-slate-100 relative">
      <nav className="fixed top-0 left-0 right-0 z-50 glass-surface border-b border-white/30 dark:border-white/10 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <CfdLogo size="sm" showText={true} />
          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-700 dark:text-slate-300">
            <a href="/" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Platform</a>
            <a href="/features" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Features</a>
            <a href="/validation" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Validation</a>
            <a href="/samples" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Samples</a>
            <a href="/pricing" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Pricing</a>
            <a href="/learn" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Learn</a>
          </div>
          <div className="flex items-center gap-3">
            <a href="/login" className="glass-item px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 rounded-xl transition-colors">Log in</a>
            <a href="/runner" className="bg-gradient-to-r from-sky-600 to-blue-600 text-white px-5 py-2 rounded-xl text-sm font-bold shadow-md hover:opacity-95 transition-all">Start Free</a>
          </div>
        </div>
      </nav>

      <div className="flex-1 overflow-y-auto pt-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 py-12 sm:py-20 space-y-16">

          {/* HERO */}
          <section className={`relative overflow-hidden rounded-3xl border border-white/60 dark:border-white/15 shadow-2xl glass-surface backdrop-blur-xl ${data.heroGradient}`}>
            <div className="relative p-8 sm:p-12 lg:p-16">
              <div className="max-w-4xl">
                <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full ${accent} text-xs font-bold uppercase tracking-wider`}>
                  {data.icon} {data.name}
                </span>
                <h1 className="mt-4 text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.05]">
                  {data.tagline}
                </h1>
                <p className="mt-6 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-2xl">
                  Specialized CFD workflows for {data.name.toLowerCase()}. Wind tunnel validated solvers, automated meshing, and AI-powered design optimization.
                </p>
                <div className="mt-10 flex flex-col sm:flex-row items-center gap-4">
                  <a href="/runner" className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white px-6 py-3 text-sm font-bold shadow-md transition-all hover:opacity-95 active:scale-95 cursor-pointer">
                    <PlayCircle className="h-4 w-4" />
                    <span>Run Sample Simulation</span>
                  </a>
                  <a href="/samples" className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 px-6 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                    <span>Browse All Samples</span>
                    <ArrowRight className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* CHALLENGES */}
          <section>
            <div className="text-center mb-12">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Key Engineering Challenges</h2>
              <p className="mt-2 text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">Tailored physics solvers for your industry's toughest aerodynamic and thermal problems.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {data.challenges.map((challenge, idx) => (
                <div key={idx} className="glass-surface p-6 rounded-3xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 transition-all">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500/20 to-blue-500/20 flex items-center justify-center mb-4"><challenge.icon className="h-6 w-6 text-sky-600" /></div>
                  <h3 className="text-lg font-bold text-slate-950 dark:text-white mb-2">{challenge.title}</h3>
                  <p className="text-slate-600 dark:text-slate-300">{challenge.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* SOLUTIONS */}
          <section>
            <div className="text-center mb-12">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Simulation Solutions</h2>
              <p className="mt-2 text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">Pre-configured solver setups with validated physics models for your application.</p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[700px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
                    <th className="text-left p-4 font-bold text-slate-900 dark:text-white">Solution</th>
                    <th className="text-left p-4 font-bold text-slate-900 dark:text-white">Solver</th>
                    <th className="text-left p-4 font-bold text-slate-900 dark:text-white">Physics</th>
                    <th className="text-left p-4 font-bold text-slate-900 dark:text-white">Validation</th>
                  </tr>
                </thead>
                <tbody>
                  {data.solutions.map((sol, idx) => (
                    <tr key={idx} className={`border-b border-slate-100 dark:border-slate-800 ${idx % 2 === 0 ? 'bg-white/50 dark:bg-slate-800/50' : ''}`}>
                      <td className="p-4 font-medium text-slate-950 dark:text-white">{sol.name}</td>
                      <td className="p-4 font-mono text-slate-700 dark:text-slate-300">{sol.solver}</td>
                      <td className="p-4 text-slate-600 dark:text-slate-300">{sol.physics}</td>
                      <td className="p-4 text-slate-600 dark:text-slate-300">{sol.validation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* CASE STUDIES */}
          <section>
            <div className="text-center mb-12">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Customer Results</h2>
              <p className="mt-2 text-slate-600 dark:text-slate-400 max-w-2xl mx-auto">Real performance improvements from engineering teams in your industry.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {data.caseStudies.map((story, idx) => (
                <div key={idx} className="glass-surface p-6 rounded-3xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 transition-all">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${story.color}22, ${story.color}44)` }}>
                      <span className="font-bold text-sm" style={{ color: story.color }}>{story.company[0]}</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-950 dark:text-white">{story.company}</h3>
                      <p className="text-[11px] font-mono" style={{ color: story.color }}>{story.metric}</p>
                    </div>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 text-sm">{story.result}</p>
                </div>
              ))}
            </div>
          </section>

          {/* VALIDATION CASES */}
          <section>
            <div className="text-center mb-12">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Validation Cases for {data.name}</h2>
            </div>
            <div className="flex flex-wrap gap-3 justify-center">
              {data.validationCases.map((vcase, idx) => (
                <span key={idx} className="px-4 py-2 rounded-2xl glass-item text-sm font-semibold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-400/30">
                  {vcase}
                </span>
              ))}
            </div>
          </section>

          {/* SAMPLE SIMULATIONS */}
          <section>
            <div className="text-center mb-12">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Ready-to-Run Samples</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {data.samples.map((sample, idx) => (
                <div key={idx} className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden hover:shadow-2xl hover:border-sky-400/50 transition-all">
                  <div className="aspect-video bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center">
                      <Box className="h-12 w-12 text-slate-400" />
                  </div>
                  <div className="p-5">
                    <h3 className="font-bold text-slate-950 dark:text-white mb-2">{sample}</h3>
                    <button className="w-full py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold transition-all shadow-md cursor-pointer">
                      Run Simulation
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* CTA */}
          <section className="relative overflow-hidden rounded-3xl border border-white/60 dark:border-white/15 shadow-2xl glass-surface backdrop-blur-xl">
            <div className="absolute inset-0 bg-gradient-to-br from-sky-500/10 via-transparent to-blue-500/10" />
            <div className="relative p-8 sm:p-12 lg:p-16 text-center">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.1]">
                Start Your {data.name} Simulation Today
              </h2>
              <p className="mt-4 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
                Free tier available. Pre-configured cases. Wind tunnel validated accuracy.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
                <a href="/runner" className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white px-6 py-3 text-sm font-bold shadow-md transition-all hover:opacity-95 active:scale-95 cursor-pointer">
                  <PlayCircle className="h-4 w-4" />
                  <span>Run Free Simulation</span>
                </a>
                <a href="/samples" className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 px-6 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                  <span>Browse All Samples</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </section>

        </div>
      </div>
    </div>
  );
};

export default IndustryLandingPage;