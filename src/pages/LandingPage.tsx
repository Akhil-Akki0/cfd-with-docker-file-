"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { CfdLogo } from '../components/common/CfdLogo';
import { CloudShader } from '../components/ui/cloud-shader';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  PlayCircle,
  Settings2,
  Wind,
  Compass,
  BarChart3,
  Cpu,
  Layers,
  Activity,
  Gauge,
  Video,
  Sparkles,
  Zap,
  Shield,
  Globe,
  Users,
  TrendingUp,
  Award,
  Brain,
  Box,
  Target,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  Mail,
  Linkedin,
  Twitter,
  Github,
  Youtube,
} from 'lucide-react';
import { sound } from '../utils/soundEffects';

interface AirfoilPreset {
  id: string;
  name: string;
  type: string;
  baseCl: number;
  baseCd: number;
  stallAngle: number;
}

const AIRFOILS: AirfoilPreset[] = [
  {
    id: 'naca0012',
    name: 'NACA 0012 Airfoil',
    type: 'Symmetric Benchmark',
    baseCl: 0.11,
    baseCd: 0.008,
    stallAngle: 15,
  },
  {
    id: 'cylinder',
    name: 'Circular Cylinder',
    type: 'Bluff Body (Karman Vortex)',
    baseCl: 0.0,
    baseCd: 1.18,
    stallAngle: 90,
  },
  {
    id: 'sc20714',
    name: 'Supercritical SC(2)-0714',
    type: 'Supercritical Transonic',
    baseCl: 0.13,
    baseCd: 0.0095,
    stallAngle: 14,
  },
];

const CUSTOMER_LOGOS = [
  { name: 'Aptera', metric: '−29% drag, +20% range', color: '#00D4AA' },
  { name: 'WingTra', metric: '+20% aero efficiency', color: '#3B82F6' },
  { name: '7X Design', metric: '233% power, −28.5% drag', color: '#F59E0B' },
  { name: 'Rimac', metric: 'Battery cooling optimized', color: '#EF4444' },
  { name: 'Siemens Energy', metric: 'Additive manufacturing optimized', color: '#8B5CF6' },
  { name: 'Convion', metric: 'SOFC system optimized', color: '#06B6D4' },
];

const INDUSTRIES = [
  { name: 'Automotive', icon: '🚗', desc: 'Drag reduction, cooling, downforce', href: '/industry/automotive' },
  { name: 'Aerospace', icon: '✈️', desc: 'L/D optimization, stability, props', href: '/industry/aerospace' },
  { name: 'Drones/UAVs', icon: '🛸', desc: 'Efficiency, payload, propulsion', href: '/industry/drones' },
  { name: 'Sports', icon: '🏎️', desc: 'Cycling, skiing, motorsport aero', href: '/industry/sports' },
  { name: 'Buildings', icon: '🏢', desc: 'Wind comfort, HVAC, ventilation', href: '/industry/buildings' },
  { name: 'Hydrodynamics', icon: '🚤', desc: 'Hulls, foils, propulsion, pipes', href: '/industry/hydro' },
];

const VALIDATION_CASES = [
  { name: 'NACA 0012 Airfoil', type: 'Subsonic/Transonic', status: 'Validated', cdError: '2.1%', clError: '1.8%' },
  { name: 'Ahmed Body (25° Slant)', type: 'Automotive Bluff Body', status: 'Validated', cdError: '3.2%', clError: 'N/A' },
  { name: 'Sphere (Re=300k)', type: 'Fundamental', status: 'Validated', cdError: '1.5%', clError: 'N/A' },
  { name: 'Flat Plate TBL', type: 'Boundary Layer', status: 'Validated', cdError: '0.8%', clError: 'N/A' },
  { name: 'Cylinder (Re=100k)', type: 'Vortex Shedding', status: 'Validated', cdError: '2.4%', clError: 'N/A' },
  { name: 'ONERA M6 Wing', type: 'Transonic 3D', status: 'Validated', cdError: '4.1%', clError: '3.7%' },
];

const SAMPLE_SIMULATIONS = [
  { name: 'F1 Car Aerodynamics', category: 'Automotive', image: '/assets/samples/f1-car.jpg', href: '/sample/f1-car' },
  { name: 'Drone Propeller', category: 'UAV', image: '/assets/samples/drone-prop.jpg', href: '/sample/drone-prop' },
  { name: 'HVAC Duct Flow', category: 'Buildings', image: '/assets/samples/hvac-duct.jpg', href: '/sample/hvac-duct' },
  { name: 'Cycling Helmet', category: 'Sports', image: '/assets/samples/cycling-helmet.jpg', href: '/sample/cycling-helmet' },
  { name: 'Ship Hull Resistance', category: 'Marine', image: '/assets/samples/ship-hull.jpg', href: '/sample/ship-hull' },
  { name: 'Heat Exchanger', category: 'Thermal', image: '/assets/samples/heat-exchanger.jpg', href: '/sample/heat-exchanger' },
];

const FEATURES = [
  { icon: Brain, title: 'Engineering AI Agents', desc: 'AI agents orchestrate full simulation workflows — setup, execution, analysis, and design optimization — with engineer-in-the-loop control.' },
  { icon: Zap, title: 'Physics AI Surrogates', desc: 'Instant prediction of physical behavior using AI models trained on high-fidelity simulation data. Real-time design exploration.' },
  { icon: Box, title: 'Multiphysics Cloud Solvers', desc: 'CFD, Structural, Thermal, Electromagnetics, and Multiphysics in one platform. OpenFOAM v2606, native GPU acceleration.' },
  { icon: Shield, title: 'Wind Tunnel Validated', desc: 'Independently benchmarked against wind tunnel measurements. Adaptive mesh refinement and automated convergence detection.' },
  { icon: Target, title: 'Design Advice & Morphing', desc: 'Automated improvement suggestions with color-coded surface visualizations. AI-driven shape morphing for optimal designs.' },
  { icon: Globe, title: 'Zero-Setup Browser Access', desc: 'Run simulations instantly in your browser. No license fees, no HPC setup, no installation. Support for non-watertight CAD.' },
  { icon: Users, title: 'Team Collaboration', desc: 'Shared projects, versioned workflows, expert review loops. Simulation as a team capability, not an isolated task.' },
  { icon: TrendingUp, title: 'Scale Without Limits', desc: 'Run hundreds of design variants in parallel on elastic cloud HPC. No queue times, no hardware constraints.' },
];

export const LandingPage: React.FC = () => {
  const { setPage, updateSimConfig, simConfig, lightTheme, themeMode, activeThemeConfig } = usePlatform();

  const [selectedAirfoil, setSelectedAirfoil] = useState<AirfoilPreset>(AIRFOILS[0]);
  const [aoa, setAoa] = useState<number>(4.0);
  const [velocity, setVelocity] = useState<number>(25.0);
  const [shaderSpeed, setShaderSpeed] = useState<number>(1.0);
  const [heroBgMode, setHeroBgMode] = useState<'video' | 'shader'>('video');
  const [activeFeature, setActiveFeature] = useState(0);
  const [activeIndustry, setActiveIndustry] = useState(0);
  const [scrollDirection, setScrollDirection] = useState(0);
  const [lastScrollY, setLastScrollY] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY;
      setScrollDirection(currentY > lastScrollY ? 1 : -1);
      setLastScrollY(currentY);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [lastScrollY]);

  const aeroResults = useMemo(() => {
    if (selectedAirfoil.id === 'cylinder') {
      const chord = 1.0;
      const nu = 1.5e-5;
      const re = Math.round((velocity * chord) / nu);
      return { cl: 0.0, cd: 1.18, ld: 0.0, reynolds: re, isStalled: false };
    }
    const rad = (aoa * Math.PI) / 180;
    const isStalled = Math.abs(aoa) > selectedAirfoil.stallAngle;
    let cl = 0, cd = selectedAirfoil.baseCd;
    if (!isStalled) {
      cl = selectedAirfoil.baseCl * aoa;
      cd = selectedAirfoil.baseCd + 0.045 * Math.pow(cl, 2);
    } else {
      const stallDrop = Math.sign(aoa) * (selectedAirfoil.baseCl * selectedAirfoil.stallAngle * 0.65);
      cl = stallDrop * Math.cos(rad);
      cd = selectedAirfoil.baseCd + 0.22 * Math.sin(Math.abs(rad));
    }
    const ld = cd > 0.0001 ? Math.max(0, cl / cd) : 0;
    const reynolds = Math.round((velocity * 1.0) / 1.5e-5);
    return { cl: Number(cl.toFixed(3)), cd: Number(cd.toFixed(4)), ld: Number(ld.toFixed(1)), reynolds, isStalled };
  }, [aoa, velocity, selectedAirfoil]);

  const goTo = (page: Parameters<typeof setPage>[0]) => {
    sound.playClick();
    setPage(page);
  };

  const handleLaunchSimulation = () => {
    sound.playStartSimulation();
    updateSimConfig({ ...simConfig, inletVelocity: velocity, inletAngle: aoa });
    setPage('runner');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-transparent text-slate-900 dark:text-slate-100 relative">
      <div className="flex-1">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-12 sm:gap-16 px-4 sm:px-8 py-6 sm:py-10">

          {/* HERO SECTION */}
          <section className="relative overflow-hidden rounded-3xl border border-white/60 dark:border-white/15 shadow-2xl glass-surface backdrop-blur-xl">
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
              <div className="absolute inset-0 bg-gradient-to-br from-sky-500/10 via-transparent to-blue-500/10 pointer-events-none" />
            </div>

            <div className="relative z-10 p-6 sm:p-10 lg:p-12 flex flex-col gap-8">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-semibold">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="uppercase tracking-[0.18em] font-mono font-bold" style={{ color: activeThemeConfig.accentColor }}>RIMZ CFD PLATFORM</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-700 dark:text-slate-200 font-semibold">OpenFOAM v2606 Engine</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-700 dark:text-slate-200 font-semibold">Navier-Stokes simpleFoam</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl px-3 py-1 text-[11px] bg-white/40 dark:bg-slate-900/50 border border-white/60 dark:border-white/15 text-slate-800 dark:text-slate-200 backdrop-blur-md shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
                  <span className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">Solver & Mesh Engine: Live</span>
                </div>
              </div>

              <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-10 lg:gap-12 items-start">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-xl px-3 py-1 bg-emerald-500/10 dark:bg-emerald-950/30 border border-emerald-400/30 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-bold mb-4">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span>NEW: Engineering AI Agents + Physics AI + Design Advice + Morphing</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.2] text-balance mb-4">
                    AI-Native Engineering Simulation in the Cloud.
                  </h1>
                  <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-700 dark:text-slate-300 max-w-2xl font-normal mb-8">
                    Run CFD, Structural, Thermal, Electromagnetics & Multiphysics in your browser. 
                    AI agents orchestrate workflows. Physics AI predicts instantly. Design Advice & Morphing optimize automatically.
                    Wind tunnel validated. Zero setup. Zero license fees.
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-3">
                    <button onClick={() => goTo('runner')} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white px-5 py-3 text-sm font-bold shadow-md transition-all hover:opacity-95 active:scale-95 cursor-pointer">
                      <Wind className="h-4 w-4" />
                      <span>Try Free — No Credit Card</span>
                    </button>
                    <button onClick={() => goTo('runner')} className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 px-5 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                      <span>Watch Demo</span>
                      <PlayCircle className="h-4 w-4 text-sky-500" />
                    </button>
                    <a href="/pricing" className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-700 dark:text-slate-300 px-5 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                      <span>View Pricing</span>
                      <ArrowRight className="h-4 w-4" />
                    </a>
                  </div>

                  <div className="mt-8 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 mb-8">
                    <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span>Zero setup — runs in browser</span></div>
                    <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span>Non-watertight CAD support</span></div>
                    <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span>Wind tunnel validated</span></div>
                    <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /><span>Free tier available</span></div>
                  </div>
                </div>

                {/* Interactive Wind Tunnel Preview */}
                <div className="glass-surface p-4 sm:p-5 rounded-3xl shadow-xl flex flex-col items-center justify-center gap-4 backdrop-blur-xl border border-white/60 dark:border-white/15 relative overflow-hidden min-h-[400px] sm:min-h-[450px]">
                  <div className="relative w-full max-w-md">
                    <iframe
                      src={`/assets/aistudio/CFD_Pixel_Loop_v2_d571251b.html?transparent=1&theme=${themeMode}`}
                      title="CFD Pixel Loop"
                      className="w-full h-[400px] sm:h-[450px] rounded-2xl border-0 overflow-hidden bg-transparent"
                      loading="eager"
                    />
                  </div>
                  <div className="w-full max-w-md grid grid-cols-2 gap-2.5">
                    <button onClick={() => { setSelectedAirfoil(AIRFOILS[0]); setAoa(4); setVelocity(25); }} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 py-2.5 px-4 text-xs font-bold transition-all shadow-md active:scale-98 cursor-pointer font-mono uppercase tracking-wider"><Wind className="h-3.5 w-3.5 text-sky-400" /><span>Airfoil</span></button>
                    <button onClick={() => { setSelectedAirfoil(AIRFOILS[1]); setAoa(0); setVelocity(30); }} className="glass-item inline-flex items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 py-2.5 px-4 text-xs font-bold transition-all shadow-xs active:scale-98 cursor-pointer font-mono uppercase tracking-wider"><Activity className="h-3.5 w-3.5 text-emerald-500" /><span>Cylinder</span></button>
                    <button onClick={() => { setSelectedAirfoil(AIRFOILS[2]); setAoa(2); setVelocity(250); }} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white py-2.5 px-4 text-xs font-bold transition-all shadow-md active:scale-98 cursor-pointer font-mono uppercase tracking-wider"><Zap className="h-3.5 h-3.5" /><span>Transonic</span></button>
                    <button onClick={() => handleLaunchSimulation()} className="glass-item inline-flex items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 py-2.5 px-4 text-xs font-bold transition-all shadow-xs active:scale-98 cursor-pointer font-mono uppercase tracking-wider"><PlayCircle className="h-3.5 w-3.5" /><span>Run CFD</span></button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* TRUST BAR - Customer Logos */}
          <section id="customers" className="py-8">
            <div className="text-center mb-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-2">Trusted by Industry Leaders & Innovators</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">Engineering teams worldwide use RIMZ for critical performance decisions</h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6">
              {CUSTOMER_LOGOS.map((customer, idx) => (
                <div key={customer.name} className="glass-surface p-4 sm:p-6 rounded-2xl border border-white/60 dark:border-white/15 shadow-xl flex flex-col items-center text-center transition-all hover:shadow-2xl hover:border-sky-400/50" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br flex items-center justify-center mb-3" style={{ background: `linear-gradient(135deg, ${customer.color}22, ${customer.color}44)` }}>
                    <span className="font-bold text-sm" style={{ color: customer.color }}>{customer.name[0]}</span>
                  </div>
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{customer.name}</p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1" style={{ color: customer.color }}>{customer.metric}</p>
                </div>
              ))}
            </div>
          </section>

          {/* LIVE WORKBENCH PREVIEW */}
          <section className="relative overflow-hidden rounded-3xl border border-white/60 dark:border-white/15 shadow-xl glass-surface backdrop-blur-xl">
            <div className="p-6 sm:p-10 lg:p-12">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-semibold mb-6">
                <div className="flex items-center gap-2">
                  <span className="uppercase tracking-[0.18em] font-mono font-bold" style={{ color: activeThemeConfig.accentColor }}>RIMZ WORKBENCH</span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-slate-700 dark:text-slate-200 font-semibold">Live Interactive Preview</span>
                </div>
                <div className="flex items-center gap-2 rounded-xl px-3 py-1 text-[11px] bg-white/40 dark:bg-slate-900/50 border border-white/60 dark:border-white/15 text-slate-800 dark:text-slate-200 backdrop-blur-md shadow-xs">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
                  <span className="font-mono text-[10px] font-semibold text-slate-700 dark:text-slate-300">Engine: Online</span>
                </div>
              </div>

              <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-8 lg:gap-12 items-center">
                <div>
                  <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.1]">
                    Interactive 3D Wind Tunnel & Post-Processing
                  </h2>
                  <p className="mt-4 text-base sm:text-lg leading-relaxed text-slate-700 dark:text-slate-300 max-w-xl">
                    Surface pressure & shear stress heatmaps · Interactive cut-planes · 3D streamlines & particle traces · 
                    Q-criterion iso-surfaces · Boundary patch highlighter · Synced A/B comparison · Real-time convergence traffic light
                  </p>

                  <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                    {[
                      { icon: Target, label: 'Cp / τw Heatmaps', desc: 'Jet, Viridis, Coolwarm LUTs' },
                      { icon: Box, label: 'Cut Planes', desc: 'Draggable X/Y/Z slices' },
                      { icon: Wind, label: 'Streamlines', desc: 'Animated particle traces' },
                      { icon: Activity, label: 'Iso-Surfaces', desc: 'Q-criterion / Vorticity' },
                    ].map(({ icon: Icon, label, desc }) => (
                      <div key={label} className="glass-item p-3 rounded-2xl flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-sky-500/10 flex items-center justify-center"><Icon className="h-4 w-4 text-sky-600" /></div>
                        <div><p className="font-bold text-xs">{label}</p><p className="text-[10px] text-slate-500">{desc}</p></div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-surface p-4 rounded-3xl shadow-xl border border-white/60 dark:border-white/15 relative overflow-hidden">
                  <iframe
                    src={`/assets/aistudio/CFD_Pixel_Loop_v2_d571251b.html?transparent=1&theme=${themeMode}`}
                    title="CFD Workbench Preview"
                    className="w-full h-[450px] rounded-2xl border-0 overflow-hidden bg-transparent"
                    loading="eager"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* FEATURES GRID */}
          <section id="features" className="py-8">
            <div className="text-center mb-12">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-2">Platform Capabilities</p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">One Unified Platform for Agentic Engineering</h2>
              <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">Engineering AI agents, Physics AI surrogates, multiphysics solvers, and automated design optimization — all in one cloud-native environment.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-8">
              {FEATURES.map(({ icon: Icon, title, desc }, idx) => (
                <div key={title} className="glass-surface p-4 sm:p-6 lg:p-8 rounded-2xl sm:rounded-3xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 hover:shadow-2xl transition-all" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br from-sky-500/20 to-blue-500/20 flex items-center justify-center mb-3 sm:mb-4"><Icon className="h-5 w-5 sm:h-6 sm:w-6 text-sky-600" /></div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white mb-2">{title}</h3>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* INDUSTRIES */}
          <section id="industries" className="py-8">
            <div className="text-center mb-12">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-2">Industry Solutions</p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Built for Real Engineering Challenges</h2>
              <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">From drag reduction to thermal management — specialized workflows for your industry.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {INDUSTRIES.map((industry, idx) => (
                <a key={industry.name} href={industry.href} className="glass-surface p-6 sm:p-8 rounded-3xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 hover:shadow-2xl hover:-translate-y-1 transition-all group" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500/20 to-blue-500/20 flex items-center justify-center text-2xl">{industry.icon}</div>
                    <h3 className="text-lg font-bold text-slate-950 dark:text-white group-hover:text-sky-600 transition-colors">{industry.name}</h3>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{industry.desc}</p>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400"><span>Explore</span><ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" /></div>
                </a>
              ))}
            </div>
          </section>

          {/* VALIDATION CASES */}
          <section id="validation" className="py-8 bg-slate-50/50 dark:bg-slate-900/50 rounded-3xl mx-4 sm:mx-8">
            <div className="p-8 sm:p-12">
              <div className="text-center mb-10">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-2">Wind Tunnel Validated Accuracy</p>
                <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Independently Benchmarked Against Experimental Data</h2>
                <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">Adaptive mesh refinement, automated convergence detection, and intelligent parameter definition ensure every simulation is tuned to your specific geometry and flow pattern.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700">
                      <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Validation Case</th>
                      <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Physics</th>
                      <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Status</th>
                      <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Cd Error</th>
                      <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Cl Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {VALIDATION_CASES.map((v, idx) => (
                      <tr key={v.name} className={`border-b border-slate-100 dark:border-slate-800 ${idx % 2 === 0 ? 'bg-white/50 dark:bg-slate-800/50' : ''}`}>
                        <td className="p-4 font-medium text-slate-900 dark:text-white">{v.name}</td>
                        <td className="p-4 text-slate-600 dark:text-slate-300">{v.type}</td>
                        <td className="p-4"><span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 dark:bg-emerald-950/30 border border-emerald-400/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold"><span className="w-2 h-2 rounded-full bg-emerald-500" />{v.status}</span></td>
                        <td className="p-4 font-mono font-bold text-slate-900 dark:text-white">{v.cdError}</td>
                        <td className="p-4 font-mono font-bold text-slate-900 dark:text-white">{v.clError}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-8 text-center">
                <a href="/validation" className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm transition-all shadow-md">
                  <span>View All Validation Cases</span>
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>
          </section>

          {/* SAMPLE SIMULATIONS */}
          <section id="samples" className="py-8">
            <div className="text-center mb-12">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-2">Sample Simulations</p>
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Explore Ready-to-Run Cases</h2>
              <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">Pre-configured geometries with validated setups. Load, modify, and run instantly.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {SAMPLE_SIMULATIONS.map((sample, idx) => (
                <div key={sample.name} className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden hover:shadow-2xl hover:border-sky-400/50 transition-all" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <div className="aspect-video bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 flex items-center justify-center">
                    <div className="text-center p-4">
                      <Box className="h-12 w-12 mx-auto mb-3 text-slate-400" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{sample.image}</p>
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/30">{sample.category}</span>
                    </div>
                    <h3 className="font-bold text-slate-950 dark:text-white mb-1">{sample.name}</h3>
                    <a href={sample.href} className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-600 dark:text-sky-400 mt-3 group"><span>Open Simulation</span><ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-1 transition-transform" /></a>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* CUSTOMER STORIES */}
          <section id="customers" className="py-8">
            <div className="text-center mb-12">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-2">Customer Stories</p>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.2]">Virtual Simulations. Real World Results.</h2>
              <p className="mt-4 text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">Performance improvements from engineering teams worldwide.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
              {[
                { company: 'Aptera', metric: '−29% drag, +20% range', desc: 'EV efficiency optimized through AI morphing', color: '#00D4AA' },
                { company: 'WingTra', metric: '+20% aero efficiency', desc: 'Rapid aerodynamic development for VTOL drones', color: '#3B82F6' },
                { company: '7X Design', metric: '233% power, −28.5% drag', desc: 'Lamborghini Huracan re-engineered for 447 km/h', color: '#F59E0B' },
                { company: 'Rimac', metric: 'Battery cooling optimized', desc: 'CHT module for battery module performance', color: '#EF4444' },
                { company: 'Siemens Energy', metric: 'AM optimized', desc: 'Implicit modeling for 3D printed parts', color: '#8B5CF6' },
                { company: 'Convion', metric: 'SOFC system optimized', desc: 'Fuel cell thermal-fluid optimization', color: '#06B6D4' },
              ].map((story, idx) => (
                <div key={story.company} className="glass-surface p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 hover:shadow-2xl transition-all flex flex-col" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-4">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-xl bg-gradient-to-br flex items-center justify-center" style={{ background: `linear-gradient(135deg, ${story.color}22, ${story.color}44)` }}>
                      <span className="font-bold text-xs sm:text-sm" style={{ color: story.color }}>{story.company[0]}</span>
                    </div>
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white leading-tight">{story.company}</h3>
                      <p className="text-[10px] sm:text-[11px] font-mono leading-tight" style={{ color: story.color }}>{story.metric}</p>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{story.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* CTA SECTION */}
          <section className="relative overflow-hidden rounded-3xl border border-white/60 dark:border-white/15 shadow-2xl glass-surface backdrop-blur-xl">
            <div className="absolute inset-0 bg-gradient-to-br from-sky-500/10 via-transparent to-blue-500/10" />
            <div className="relative p-8 sm:p-12 lg:p-16 text-center">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.1]">
                Ready to Move Faster?
              </h2>
              <p className="mt-4 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
                Start simulating in minutes, not weeks. Free tier available. No credit card required.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
                <button onClick={() => goTo('runner')} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white px-6 py-3 text-sm font-bold shadow-md transition-all hover:opacity-95 active:scale-95 cursor-pointer">
                  <Wind className="h-4 w-4" />
                  <span>Start Free Simulation</span>
                </button>
                <a href="/pricing" className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 px-6 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                  <span>View Pricing Plans</span>
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
              <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">By continuing, you agree to our <a href="/terms" className="underline hover:text-sky-600">Terms of Service</a> and <a href="/privacy" className="underline hover:text-sky-600">Privacy Policy</a>.</p>
            </div>
          </section>

          {/* FOOTER */}
          <footer className="border-t border-white/30 dark:border-white/10 pt-12 pb-8">
            <div className="mx-auto max-w-7xl px-4 sm:px-8">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
                <div className="md:col-span-2">
                  <CfdLogo size="sm" showText={true} />
                  <p className="mt-4 text-sm text-slate-600 dark:text-slate-400 max-w-xs">AI-Native Engineering Simulation Platform. OpenFOAM v2606 in the cloud. Zero setup. Wind tunnel validated.</p>
                  <div className="mt-6 flex gap-4">
                    <a href="https://twitter.com" className="text-slate-400 hover:text-sky-500 transition-colors"><Twitter className="h-5 w-5" /></a>
                    <a href="https://linkedin.com" className="text-slate-400 hover:text-sky-500 transition-colors"><Linkedin className="h-5 w-5" /></a>
                    <a href="https://github.com" className="text-slate-400 hover:text-sky-500 transition-colors"><Github className="h-5 w-5" /></a>
                    <a href="https://youtube.com" className="text-slate-400 hover:text-sky-500 transition-colors"><Youtube className="h-5 w-5" /></a>
                  </div>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-4">Product</h4>
                  <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    <li><a href="/features" className="hover:text-sky-600 transition-colors">Features</a></li>
                    <li><a href="/pricing" className="hover:text-sky-600 transition-colors">Pricing</a></li>
                    <li><a href="/validation" className="hover:text-sky-600 transition-colors">Validation Cases</a></li>
                    <li><a href="/samples" className="hover:text-sky-600 transition-colors">Sample Simulations</a></li>
                    <li><a href="/api" className="hover:text-sky-600 transition-colors">API & Integrations</a></li>
                  </ul>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-4">Industries</h4>
                  <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    <li><a href="/industry/automotive" className="hover:text-sky-600 transition-colors">Automotive</a></li>
                    <li><a href="/industry/aerospace" className="hover:text-sky-600 transition-colors">Aerospace</a></li>
                    <li><a href="/industry/drones" className="hover:text-sky-600 transition-colors">Drones & UAVs</a></li>
                    <li><a href="/industry/sports" className="hover:text-sky-600 transition-colors">Sports</a></li>
                    <li><a href="/industry/buildings" className="hover:text-sky-600 transition-colors">Buildings & HVAC</a></li>
                    <li><a href="/industry/hydro" className="hover:text-sky-600 transition-colors">Hydrodynamics</a></li>
                  </ul>
                </div>
                <div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white mb-4">Resources</h4>
                  <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                    <li><a href="/learn" className="hover:text-sky-600 transition-colors">Learn CFD</a></li>
                    <li><a href="/docs" className="hover:text-sky-600 transition-colors">Documentation</a></li>
                    <li><a href="/tutorials" className="hover:text-sky-600 transition-colors">Tutorials</a></li>
                    <li><a href="/webinars" className="hover:text-sky-600 transition-colors">Webinars</a></li>
                    <li><a href="/blog" className="hover:text-sky-600 transition-colors">Blog</a></li>
                    <li><a href="/forum" className="hover:text-sky-600 transition-colors">Community Forum</a></li>
                  </ul>
                </div>
              </div>
              <div className="border-t border-white/30 dark:border-white/10 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
                <p>© 2026 RIMZ CFD Platform. All rights reserved.</p>
                <div className="flex gap-6">
                  <a href="/privacy" className="hover:text-sky-600 transition-colors">Privacy Policy</a>
                  <a href="/terms" className="hover:text-sky-600 transition-colors">Terms of Service</a>
                  <a href="/security" className="hover:text-sky-600 transition-colors">Security</a>
                </div>
              </div>
            </div>
          </footer>

        </div>
      </div>
    </div>
  );
};

export default LandingPage;
