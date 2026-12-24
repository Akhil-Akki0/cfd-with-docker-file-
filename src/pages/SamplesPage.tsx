"use client";

import React, { useState } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { CfdLogo } from '../components/common/CfdLogo';
import { Wind, Box, Thermometer, Zap, Download, PlayCircle, ExternalLink, Tag, ChevronRight, Filter, X, Grid, List, Search, Star, AlertCircle, Info, CheckCircle2, ArrowRight } from 'lucide-react';
import { sound } from '../utils/soundEffects';

const SAMPLES = [
  {
    id: 'f1-car',
    name: 'Formula 1 Car Aerodynamics',
    category: 'Automotive',
    subcategory: 'External Aerodynamics',
    description: 'Full F1 car geometry with rotating wheels, front/rear wings, and DRS. Validate drag, downforce, and balance.',
    difficulty: 'Advanced',
    estimatedTime: '45 min',
    meshCells: '4.2M',
    solver: 'simpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['Rotating Wheels', 'MRF', 'Ground Effect', 'Drag/Downforce'],
    validationStatus: 'Validated',
    cdRef: 0.85,
    clRef: -3.2,
    thumbnail: '/assets/samples/f1-car.jpg',
  },
  {
    id: 'drone-prop',
    name: 'Drone Propeller / UAV Rotor',
    category: 'Aerospace / UAV',
    subcategory: 'Rotating Machinery',
    description: 'Quadcopter propeller in hover and forward flight. MRF rotating zone with blade element momentum theory comparison.',
    difficulty: 'Intermediate',
    estimatedTime: '25 min',
    meshCells: '1.8M',
    solver: 'pimpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['MRF', 'Transient', 'Hover', 'Forward Flight', 'BEMT'],
    validationStatus: 'Validated',
    thrustRef: 2.45,
    torqueRef: 0.087,
    thumbnail: '/assets/samples/drone-prop.jpg',
  },
  {
    id: 'hvac-duct',
    name: 'HVAC Duct Flow with Heat Transfer',
    category: 'Buildings / HVAC',
    subcategory: 'Internal Flow + CHT',
    description: 'Rectangular duct with heated walls. Conjugate heat transfer (CHT) validation. Temperature distribution and pressure drop.',
    difficulty: 'Beginner',
    estimatedTime: '15 min',
    meshCells: '850k',
    solver: 'chtMultiRegionSimpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['CHT', 'Internal Flow', 'Heat Transfer', 'Pressure Drop'],
    validationStatus: 'Validated',
    pressureDropRef: 42.3,
    tempRiseRef: 12.8,
    thumbnail: '/assets/samples/hvac-duct.jpg',
  },
  {
    id: 'cycling-helmet',
    name: 'Cycling Helmet Aerodynamics',
    category: 'Sports Engineering',
    subcategory: 'External Aerodynamics',
    description: 'Cycling helmet at 15 m/s with head form. Drag optimization with ventilation trade-offs. Wind tunnel validated.',
    difficulty: 'Intermediate',
    estimatedTime: '20 min',
    meshCells: '1.2M',
    solver: 'simpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['External Aero', 'Ventilation', 'Drag Optimization', 'Wind Tunnel Validated'],
    validationStatus: 'Validated',
    cdRef: 0.28,
    thumbnail: '/assets/samples/cycling-helmet.jpg',
  },
  {
    id: 'ship-hull',
    name: 'Ship Hull Resistance (KCS)',
    category: 'Marine / Hydrodynamics',
    subcategory: 'Multiphase / Free Surface',
    description: 'KCS container ship at Fn=0.26. Resistance, wave pattern, and sinkage/trim. ITTC benchmark case.',
    difficulty: 'Advanced',
    estimatedTime: '60 min',
    meshCells: '6.5M',
    solver: 'interFoam',
    turbulence: 'kOmegaSST',
    tags: ['Multiphase', 'Free Surface', 'ITTC', 'Resistance', 'Wave Pattern'],
    validationStatus: 'Validated',
    ctRef: 4.85e-3,
    thumbnail: '/assets/samples/ship-hull.jpg',
  },
  {
    id: 'heat-exchanger',
    name: 'Compact Heat Exchanger (Plate-Fin)',
    category: 'Thermal / Energy',
    subcategory: 'CHT + Porous Media',
    description: 'Plate-fin heat exchanger with air-to-air flow. Porous media model for fins. Effectiveness and pressure drop validation.',
    difficulty: 'Intermediate',
    estimatedTime: '30 min',
    meshCells: '2.1M',
    solver: 'chtMultiRegionSimpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['CHT', 'Porous Media', 'Effectiveness', 'Pressure Drop'],
    validationStatus: 'Validated',
    effectivenessRef: 0.82,
    pressureDropRef: 185,
    thumbnail: '/assets/samples/heat-exchanger.jpg',
  },
  {
    id: 'naca0012',
    name: 'NACA 0012 Airfoil (Transonic)',
    category: 'Aerospace / Validation',
    subcategory: 'Compressible External Flow',
    description: 'NACA 0012 at Mach 0.8, AoA 1.25°. Shock capture and pressure distribution. NASA Langley validation.',
    difficulty: 'Beginner',
    estimatedTime: '10 min',
    meshCells: '650k',
    solver: 'rhoSimpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['Transonic', 'Shock Capture', 'NASA Validation', 'Pressure Distribution'],
    validationStatus: 'Validated',
    cdRef: 0.0218,
    clRef: 0.352,
    thumbnail: '/assets/samples/naca0012.jpg',
  },
  {
    id: 'cylinder-2d',
    name: '2D Circular Cylinder (Re=100k)',
    category: 'Fundamental / Validation',
    subcategory: 'Vortex Shedding',
    description: '2D cylinder at Re=100,000. Strouhal number, mean Cd, and vortex shedding. Norberg (2003) benchmark.',
    difficulty: 'Beginner',
    estimatedTime: '8 min',
    meshCells: '450k',
    solver: 'pimpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['Transient', 'Vortex Shedding', 'Strouhal', '2D'],
    validationStatus: 'Validated',
    cdRef: 1.18,
    stRef: 0.21,
    thumbnail: '/assets/samples/cylinder-2d.jpg',
  },
  {
    id: 'ahmed-body',
    name: 'Ahmed Body (25° Slant)',
    category: 'Automotive / Validation',
    subcategory: 'Bluff Body Aerodynamics',
    description: 'Ahmed body at Re=4.3M, 25° slant. Wake structure, base pressure, and drag. Ahmed et al. (1984) benchmark.',
    difficulty: 'Intermediate',
    estimatedTime: '25 min',
    meshCells: '2.8M',
    solver: 'simpleFoam',
    turbulence: 'kOmegaSST',
    tags: ['Bluff Body', 'Automotive', 'Wake', 'Base Pressure'],
    validationStatus: 'Validated',
    cdRef: 0.285,
    thumbnail: '/assets/samples/ahmed-body.jpg',
  },
];

const CATEGORIES = ['All', 'Automotive', 'Aerospace / UAV', 'Buildings / HVAC', 'Sports Engineering', 'Marine / Hydrodynamics', 'Thermal / Energy', 'Aerospace / Validation', 'Fundamental / Validation'];
const DIFFICULTIES = ['All', 'Beginner', 'Intermediate', 'Advanced'];
const STATUSES = ['All', 'Validated', 'Experimental'];

export const SamplesPage: React.FC = () => {
  const { lightTheme } = usePlatform();
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedSample, setSelectedSample] = useState<string | null>(null);

  const filteredSamples = SAMPLES.filter(sample => {
    const matchesCategory = selectedCategory === 'All' || sample.category === selectedCategory;
    const matchesDifficulty = selectedDifficulty === 'All' || sample.difficulty === selectedDifficulty;
    const matchesStatus = selectedStatus === 'All' || sample.validationStatus === selectedStatus;
    const matchesSearch = sample.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      sample.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      sample.tags.some(t => t.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCategory && matchesDifficulty && matchesStatus && matchesSearch;
  });

  const selected = selectedSample ? SAMPLES.find(s => s.id === selectedSample) : null;

  const goTo = (page: string) => {
    sound.playClick();
    window.location.href = `/${page}`;
  };

  const clearFilters = () => {
    setSelectedCategory('All');
    setSelectedDifficulty('All');
    setSelectedStatus('All');
    setSearchTerm('');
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
            <a href="/samples" className="text-sky-600 dark:text-sky-400 font-semibold">Samples</a>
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
        <div className="mx-auto max-w-7xl px-4 sm:px-8 py-12 sm:py-20 space-y-12">

          {/* HERO */}
          <section className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-4">Sample Simulations Library</p>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.05]">
              Pre-Configured, Ready-to-Run Cases
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-3xl mx-auto">
              {SAMPLES.length} validated geometries with pre-meshed cases, solver configurations, and reference data. 
              Load, modify, and run in minutes — no setup required.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <button onClick={() => goTo('runner')} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white px-5 py-3 text-sm font-bold shadow-md transition-all hover:opacity-95 active:scale-95 cursor-pointer">
                <PlayCircle className="h-4 w-4" />
                <span>Run a Sample Now</span>
              </button>
              <button onClick={clearFilters} className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-700 dark:text-slate-300 px-5 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                <X className="h-4 w-4" />
                <span>Clear All Filters</span>
              </button>
            </div>
          </section>

          {/* FILTERS */}
          <section>
            <div className="glass-surface p-4 sm:p-6 rounded-3xl border border-white/60 dark:border-white/15 shadow-xl">
              <div className="flex flex-col sm:flex-row gap-4">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by name, tag, description..."
                    className="w-full pl-10 pr-4 py-2.5 bg-white/40 dark:bg-slate-800/50 border border-white/60 dark:border-white/15 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="px-3 py-2.5 bg-white/40 dark:bg-slate-800/50 border border-white/60 dark:border-white/15 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select
                    value={selectedDifficulty}
                    onChange={(e) => setSelectedDifficulty(e.target.value)}
                    className="px-3 py-2.5 bg-white/40 dark:bg-slate-800/50 border border-white/60 dark:border-white/15 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
                  >
                    {DIFFICULTIES.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <select
                    value={selectedStatus}
                    onChange={(e) => setSelectedStatus(e.target.value)}
                    className="px-3 py-2.5 bg-white/40 dark:bg-slate-800/50 border border-white/60 dark:border-white/15 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
                  >
                    {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <button onClick={clearFilters} className="px-3 py-2.5 glass-item text-sm font-semibold rounded-xl transition-colors">
                    <X className="h-4 w-4 mr-1.5" />
                    Clear
                  </button>
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  <button onClick={() => setViewMode('grid')} className={`p-2.5 rounded-xl transition-colors ${viewMode === 'grid' ? 'bg-sky-600 text-white' : 'glass-item'}`}><Grid className="h-5 w-5" /></button>
                  <button onClick={() => setViewMode('list')} className={`p-2.5 rounded-xl transition-colors ${viewMode === 'list' ? 'bg-sky-600 text-white' : 'glass-item'}`}><List className="h-5 w-5" /></button>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
                <span className="font-medium">Showing {filteredSamples.length} of {SAMPLES.length} samples</span>
                {selectedCategory !== 'All' && <Tag className="px-2 py-0.5 bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 rounded-full">{selectedCategory}</Tag>}
                {selectedDifficulty !== 'All' && <Tag className="px-2 py-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 rounded-full">{selectedDifficulty}</Tag>}
                {selectedStatus !== 'All' && <Tag className="px-2 py-0.5 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 rounded-full">{selectedStatus}</Tag>}
              </div>
            </div>
          </section>

          {/* SAMPLES GRID/LIST */}
          <section>
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredSamples.map((sample) => (
                  <div key={sample.id} className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden hover:shadow-2xl hover:border-sky-400/50 transition-all group">
                    <div className="relative aspect-video bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 overflow-hidden">
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="text-center p-4">
                           <Box className="h-12 w-12 mx-auto mb-3 text-slate-400 group-hover:text-sky-400 transition-colors" />
                          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{sample.thumbnail}</p>
                        </div>
                      </div>
                      <div className="absolute top-3 right-3">
                        <span className={`px-2 py-1 rounded-full text-xs font-bold ${sample.validationStatus === 'Validated' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'}`}>
                          <CheckCircle2 className="h-3 w-3 mr-1" />
                          {sample.validationStatus}
                        </span>
                      </div>
                      <div className="absolute bottom-3 left-3 right-3">
                        <span className={`px-2 py-1 rounded-full text-xs font-bold ${sample.difficulty === 'Beginner' ? 'bg-emerald-100 text-emerald-700' : sample.difficulty === 'Intermediate' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'} dark:bg-emerald-900/30 dark:text-emerald-300`}>
                          {sample.difficulty}
                        </span>
                      </div>
                    </div>
                    <div className="p-5">
                      <div className="flex items-center gap-2 mb-3">
                        <Tag className="px-2 py-0.5 bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 rounded-full text-[10px] font-bold">{sample.category}</Tag>
                        <Tag className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-bold">{sample.subcategory}</Tag>
                      </div>
                      <h3 className="font-bold text-slate-950 dark:text-white mb-2 group-hover:text-sky-600 transition-colors">{sample.name}</h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mb-4 line-clamp-2">{sample.description}</p>
                      <div className="flex flex-wrap gap-1.5 mb-4">
                        {sample.tags.slice(0, 4).map(tag => (
                          <Tag key={tag} className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-medium">{tag}</Tag>
                        ))}
                        {sample.tags.length > 4 && <Tag className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-medium">+{sample.tags.length - 4} more</Tag>}
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-center mb-4 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl">
                        <div><div className="text-lg font-extrabold font-mono text-slate-950 dark:text-white">{sample.meshCells}</div><div className="text-[10px] text-slate-500 dark:text-slate-400">Cells</div></div>
                        <div><div className="text-lg font-extrabold font-mono text-slate-950 dark:text-white">{sample.estimatedTime}</div><div className="text-[10px] text-slate-500 dark:text-slate-400">Est. Time</div></div>
                        <div><div className="text-lg font-extrabold font-mono text-slate-950 dark:text-white">{sample.solver}</div><div className="text-[10px] text-slate-500 dark:text-slate-400">Solver</div></div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => { sound.playClick(); setSelectedSample(sample.id); }} className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold transition-all shadow-md cursor-pointer">
                          <PlayCircle className="h-4 w-4" />
                          <span>Run</span>
                        </button>
                        <button className="px-3 py-2 rounded-2xl glass-item text-sm font-bold transition-all cursor-pointer">
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-white/30 dark:border-white/10">
                        <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Sample</th>
                        <th className="text-left p-4 font-bold text-slate-700 dark:text-slate-300">Category</th>
                        <th className="text-center p-4 font-bold text-slate-700 dark:text-slate-300">Difficulty</th>
                        <th className="text-center p-4 font-bold text-slate-700 dark:text-slate-300">Cells / Time</th>
                        <th className="text-center p-4 font-bold text-slate-700 dark:text-slate-300">Solver</th>
                        <th className="text-center p-4 font-bold text-slate-700 dark:text-slate-300">Validation</th>
                        <th className="text-right p-4 font-bold text-slate-700 dark:text-slate-300">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSamples.map((sample) => (
                        <tr key={sample.id} className="border-b border-white/20 dark:border-white/10 hover:bg-white/30 dark:hover:bg-slate-800/50">
                          <td className="p-4">
                            <div>
                              <div className="font-bold text-slate-950 dark:text-white">{sample.name}</div>
                              <div className="text-sm text-slate-600 dark:text-slate-400 line-clamp-1">{sample.description}</div>
                            </div>
                          </td>
                          <td className="p-4">
                            <Tag className="px-2 py-0.5 bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 rounded-full text-[10px] font-bold">{sample.category}</Tag>
                          </td>
                          <td className="p-4 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${sample.difficulty === 'Beginner' ? 'bg-emerald-100 text-emerald-700' : sample.difficulty === 'Intermediate' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>
                              {sample.difficulty}
                            </span>
                          </td>
                          <td className="p-4 text-center text-sm font-mono text-slate-700 dark:text-slate-300">
                            <div>{sample.meshCells} cells</div>
                            <div className="text-[10px] text-slate-500">{sample.estimatedTime}</div>
                          </td>
                          <td className="p-4 text-center text-sm font-mono text-slate-700 dark:text-slate-300">{sample.solver}</td>
                          <td className="p-4 text-center">
                            <span className={`px-2 py-1 rounded-full text-xs font-bold ${sample.validationStatus === 'Validated' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/30' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30'}`}>
                              {sample.validationStatus}
                            </span>
                          </td>
                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button onClick={() => { sound.playClick(); setSelectedSample(sample.id); }} className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold transition-all shadow-md cursor-pointer flex items-center gap-1.5"><PlayCircle className="h-3.5 w-3.5" /><span>Run</span></button>
                              <button className="p-1.5 rounded-xl glass-item transition-all cursor-pointer"><Download className="h-4 w-4" /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          }</section>

          {/* DETAIL MODAL */}
          {selectedSample && selected && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedSample(null)}>
              <div className="bg-white dark:bg-slate-900 rounded-3xl border border-white/60 dark:border-white/15 shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="p-6 sm:p-8 border-b border-white/40 dark:border-white/10 flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <Tag className="px-2 py-0.5 bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 rounded-full text-[10px] font-bold">{selected.category}</Tag>
                      <Tag className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-bold">{selected.subcategory}</Tag>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-950 dark:text-white">{selected.name}</h2>
                  </div>
                  <button onClick={() => setSelectedSample(null)} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-xl transition-colors"><X className="h-5 w-5" /></button>
                </div>
                <div className="p-6 sm:p-8 space-y-6">
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{selected.description}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: 'Difficulty', value: selected.difficulty },
                      { label: 'Est. Time', value: selected.estimatedTime },
                      { label: 'Mesh Cells', value: selected.meshCells },
                      { label: 'Solver', value: selected.solver },
                      { label: 'Turbulence', value: selected.turbulence },
                      { label: 'Validation', value: selected.validationStatus },
                    ].map(item => (
                      <div key={item.label} className="glass-item p-3 rounded-2xl">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">{item.label}</div>
                        <div className="font-bold text-slate-950 dark:text-white">{item.value}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.tags.map(tag => (
                      <Tag key={tag} className="px-2 py-1 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-medium">{tag}</Tag>
                    ))}
                  </div>
                  <div className="pt-4 border-t border-white/40 dark:border-white/10 flex flex-wrap gap-3">
                    <button onClick={() => { sound.playClick(); setSelectedSample(null); goTo('runner'); }} className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-bold transition-all shadow-md cursor-pointer">
                      <PlayCircle className="h-4 w-4" />
                      <span>Run This Simulation</span>
                    </button>
                    <button className="px-4 py-3 rounded-2xl glass-item text-sm font-bold transition-all cursor-pointer flex items-center gap-2">
                      <Download className="h-4 w-4" />
                      <span>Download Case</span>
                    </button>
                    <button onClick={() => setSelectedSample(null)} className="px-4 py-3 rounded-2xl glass-item text-sm font-bold transition-all cursor-pointer">Close</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SamplesPage;