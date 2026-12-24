"use client";

import React, { useState } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { CfdLogo } from '../components/common/CfdLogo';
import { PlayCircle, BookOpen, Video, FileText, ChevronRight, Clock, Star, Download, ExternalLink, Tag, Filter, X, Search, ArrowRight, Wind, Box, Thermometer, Zap, Shield, Brain, Globe, Users, TrendingUp, Award, Target, GraduationCap, HelpCircle, Menu, X as XIcon, Calendar, User } from 'lucide-react';
import { sound } from '../utils/soundEffects';

const COURSES = [
  {
    id: 'cfd-fundamentals',
    title: 'CFD Fundamentals for Engineers',
    description: 'Master the basics of computational fluid dynamics. Governing equations, discretization, boundary conditions, and solver selection.',
    level: 'Beginner',
    duration: '8 hours',
    lessons: 24,
    instructor: 'Dr. Sarah Chen',
    thumbnail: '/assets/courses/cfd-fundamentals.jpg',
    tags: ['Navier-Stokes', 'FVM', 'Boundary Conditions', 'Solver Setup'],
    free: true,
    rating: 4.9,
    students: 12450,
  },
  {
    id: 'turbulence-modeling',
    title: 'Turbulence Modeling Masterclass',
    description: 'Deep dive into RANS, LES, DES, and hybrid models. k-ω SST, k-ε, Spalart-Allmaras, and transition modeling.',
    level: 'Intermediate',
    duration: '12 hours',
    lessons: 32,
    instructor: 'Prof. Marcus Weber',
    thumbnail: '/assets/courses/turbulence.jpg',
    tags: ['k-ω SST', 'k-ε', 'LES/DES', 'Transition', 'Wall Functions'],
    free: false,
    rating: 4.8,
    students: 8200,
  },
  {
    id: 'mesh-generation',
    title: 'Advanced Mesh Generation with snappyHexMesh',
    description: 'Production-quality meshing workflows. Boundary layers, feature refinement, wake boxes, and quality assurance.',
    level: 'Intermediate',
    duration: '6 hours',
    lessons: 18,
    instructor: 'Dr. Lisa Park',
    thumbnail: '/assets/courses/meshing.jpg',
    tags: ['snappyHexMesh', 'Boundary Layers', 'Wake Refinement', 'checkMesh', 'Quality Gates'],
    free: false,
    rating: 4.7,
    students: 6800,
  },
  {
    id: 'transonic-cfd',
    title: 'Transonic CFD: Shocks & Compressible Flow',
    description: 'Compressible flow solvers, shock-capturing schemes, and transonic airfoil/wing validation. rhoSimpleFoam deep dive.',
    level: 'Advanced',
    duration: '10 hours',
    lessons: 28,
    instructor: 'Dr. Robert Kim',
    thumbnail: '/assets/courses/transonic.jpg',
    tags: ['rhoSimpleFoam', 'Shock Capturing', 'Transonic', 'NACA 0012', 'ONERA M6'],
    free: false,
    rating: 4.9,
    students: 4100,
  },
  {
    id: 'cht-conjugate-heat',
    title: 'Conjugate Heat Transfer (CHT) Simulation',
    description: 'Multi-region CHT with chtMultiRegionSimpleFoam. Electronics cooling, heat exchangers, and thermal management.',
    level: 'Intermediate',
    duration: '8 hours',
    lessons: 22,
    instructor: 'Dr. Amanda Ross',
    thumbnail: '/assets/courses/cht.jpg',
    tags: ['chtMultiRegionSimpleFoam', 'Electronics Cooling', 'Heat Exchangers', 'Thermal Resistance'],
    free: false,
    rating: 4.8,
    students: 5300,
  },
  {
    id: 'automotive-aero',
    title: 'Automotive Aerodynamics: Drag, Downforce & Cooling',
    description: 'Full vehicle CFD workflow. Rotating wheels (MRF), ground effect, underbody optimization, and cooling system integration.',
    level: 'Advanced',
    duration: '14 hours',
    lessons: 36,
    instructor: 'Prof. David Mueller',
    thumbnail: '/assets/courses/auto-aero.jpg',
    tags: ['MRF', 'Ground Effect', 'Rotating Wheels', 'Downforce', 'Cooling'],
    free: false,
    rating: 4.9,
    students: 3800,
  },
];

const TUTORIALS = [
  {
    id: 'first-simulation',
    title: 'Your First CFD Simulation in 15 Minutes',
    type: 'Video Tutorial',
    duration: '15 min',
    level: 'Beginner',
    description: 'From STL upload to results visualization. Complete walkthrough of the RIMZ workflow.',
    thumbnail: '/assets/tutorials/first-sim.jpg',
    free: true,
    tags: ['Getting Started', 'STL Upload', 'Meshing', 'Solver', 'Results'],
  },
  {
    id: 'mesh-quality',
    title: 'Mesh Quality Assurance: checkMesh Deep Dive',
    type: 'Video Tutorial',
    duration: '25 min',
    level: 'Intermediate',
    description: 'Understanding checkMesh output, fixing skewness/non-orthogonality, and automated quality gates.',
    thumbnail: '/assets/tutorials/mesh-quality.jpg',
    free: true,
    tags: ['checkMesh', 'Skewness', 'Non-Orthogonality', 'Quality Gates'],
  },
  {
    id: 'boundary-layers',
    title: 'y+ and Boundary Layer Meshing',
    type: 'Video Tutorial',
    duration: '30 min',
    level: 'Intermediate',
    description: 'Calculating first cell height, prism layer parameters, and verifying y+ in post-processing.',
    thumbnail: '/assets/tutorials/yplus.jpg',
    free: false,
    tags: ['y+', 'Prism Layers', 'First Cell Height', 'Wall Functions'],
  },
  {
    id: 'convergence',
    title: 'Convergence Monitoring & Force Coefficient Stability',
    type: 'Video Tutorial',
    duration: '20 min',
    level: 'Beginner',
    description: 'Reading residuals, force coefficient convergence traffic light, and knowing when to stop.',
    thumbnail: '/assets/tutorials/convergence.jpg',
    free: true,
    tags: ['Residuals', 'Force Coefficients', 'Convergence', 'Traffic Light'],
  },
  {
    id: 'post-processing',
    title: 'Advanced Post-Processing: Cut Planes, Streamlines & Iso-Surfaces',
    type: 'Video Tutorial',
    duration: '35 min',
    level: 'Intermediate',
    description: 'Cut planes, streamlines, Q-criterion iso-surfaces, and creating publication-ready visualizations.',
    thumbnail: '/assets/tutorials/post-processing.jpg',
    free: false,
    tags: ['Cut Planes', 'Streamlines', 'Iso-Surfaces', 'Q-Criterion', 'Visualization'],
  },
  {
    id: 'ab-comparison',
    title: 'A/B Design Comparison: Synced 3D Viewports',
    type: 'Video Tutorial',
    duration: '18 min',
    level: 'Intermediate',
    description: 'Side-by-side comparison with synchronized cameras, delta calculations, and design decision workflows.',
    thumbnail: '/assets/tutorials/ab-comparison.jpg',
    free: false,
    tags: ['A/B Comparison', 'Synced Cameras', 'Delta Analysis', 'Design Decisions'],
  },
];

const WEBINARS = [
  {
    id: 'agentic-workflows',
    title: 'Agentic Design Bootcamp: From CAD to Validated Design with AI Agents',
    date: 'Nov 30, 2024',
    duration: '90 min',
    speaker: 'Taylor Keen, Peter Selmeczy',
    description: 'Watch AI agents autonomously run design optimization loops — from geometry modification to validated results.',
    thumbnail: '/assets/webinars/agentic-bootcamp.jpg',
    free: true,
    tags: ['Engineering AI', 'Agentic Workflows', 'Design Optimization', 'Automation'],
  },
  {
    id: 'winter-2026',
    title: 'What\'s New in SimScale — Winter 2026 Release',
    date: 'Dec 17, 2026',
    duration: '60 min',
    speaker: 'Taylor Keen',
    description: 'PAMICS SPH on cloud GPUs, CF-Mesh+ hex mesher, cyclic plasticity in Marc, and enhanced Engineering AI agent.',
    thumbnail: '/assets/webinars/winter-2026.jpg',
    free: true,
    tags: ['Release Notes', 'New Features', 'GPU SPH', 'Hex Mesher', 'Physics AI'],
  },
  {
    id: 'mbse-simulation',
    title: 'MBSE and Simulation: How Faster Feedback Accelerates Product Development',
    date: 'Dec 10, 2026',
    duration: '75 min',
    speaker: 'Michael Jastram',
    description: 'Connecting system models (MBSE) with high-fidelity simulation for faster product development cycles.',
    thumbnail: '/assets/webinars/mbse.jpg',
    free: true,
    tags: ['MBSE', 'Systems Engineering', 'Digital Twin', 'Simulation Integration'],
  },
  {
    id: 'validation-cfd',
    title: 'CFD Validation Best Practices: From Wind Tunnel to Virtual Wind Tunnel',
    date: 'Nov 15, 2026',
    duration: '80 min',
    speaker: 'Dr. Kanchan Garg',
    description: 'Mesh independence, uncertainty quantification, and validation case studies (NACA 0012, Ahmed Body, ONERA M6).',
    thumbnail: '/assets/webinars/validation.jpg',
    free: true,
    tags: ['Validation', 'Uncertainty', 'Mesh Independence', 'Wind Tunnel Correlation'],
  },
];

const DOCUMENTATION = [
  { title: 'Getting Started Guide', desc: 'Account setup, first simulation, and workflow overview', icon: PlayCircle, href: '/docs/getting-started' },
  { title: 'Geometry Preparation', desc: 'STL/STEP/IGES preparation, watertightness, and unit scaling', icon: Box, href: '/docs/geometry' },
  { title: 'Meshing Guide', desc: 'snappyHexMesh settings, boundary layers, refinement regions, checkMesh', icon: Box, href: '/docs/meshing' },
  { title: 'Boundary Conditions', desc: 'Inlet/outlet/wall types, turbulence specs, MRF zones, CHT interfaces', icon: Wind, href: '/docs/boundary-conditions' },
  { title: 'Solver Settings', desc: 'simpleFoam, pimpleFoam, rhoSimpleFoam, chtMultiRegionSimpleFoam', icon: Zap, href: '/docs/solvers' },
  { title: 'Turbulence Models', desc: 'k-ω SST, k-ε, Spalart-Allmaras, LES/DES, transition models', icon: Wind, href: '/docs/turbulence' },
  { title: 'Post-Processing', desc: 'Cut planes, streamlines, iso-surfaces, force coefficients, convergence', icon: Target, href: '/docs/post-processing' },
  { title: 'Validation Cases', desc: 'NACA 0012, Ahmed Body, Sphere, Cylinder, ONERA M6, Flat Plate', icon: Shield, href: '/validation' },
  { title: 'API Reference', desc: 'REST API, authentication, job submission, result retrieval, webhooks', icon: Globe, href: '/docs/api' },
  { title: 'Python Client', desc: 'pip install rimz-cfd, job submission, monitoring, result download', icon: FileText, href: '/docs/python-client' },
  { title: 'Troubleshooting', desc: 'Divergence, mesh errors, convergence issues, performance tuning', icon: HelpCircle, href: '/docs/troubleshooting' },
  { title: 'Best Practices', desc: 'Mesh quality, convergence criteria, force monitoring, reporting', icon: Award, href: '/docs/best-practices' },
];

export const LearnPage: React.FC = () => {
  const { lightTheme } = usePlatform();
  const [activeTab, setActiveTab] = useState<'courses' | 'tutorials' | 'webinars' | 'docs'>('courses');
  const [searchTerm, setSearchTerm] = useState('');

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
            <a href="/learn" className="text-sky-600 dark:text-sky-400 font-semibold">Learn</a>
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
          <section className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-4">Learn CFD & Simulation</p>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.05]">
              Master CFD Simulation{' '}
              <span className="bg-gradient-to-r from-sky-600 to-blue-600 bg-clip-text text-transparent">from Basics to Expert</span>
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-3xl mx-auto">
              Structured courses, hands-on tutorials, expert webinars, and comprehensive documentation. 
              Learn from industry experts and apply directly in the RIMZ workbench.
            </p>
            <div className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
              <div className="glass-surface p-6 rounded-2xl border border-white/60 dark:border-white/15">
                <div className="text-3xl font-extrabold text-sky-600 dark:text-sky-400">{COURSES.length}+</div>
                <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">Structured Courses</div>
              </div>
              <div className="glass-surface p-6 rounded-2xl border border-white/60 dark:border-white/15">
                <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">{TUTORIALS.length}+</div>
                <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">Video Tutorials</div>
              </div>
              <div className="glass-surface p-6 rounded-2xl border border-white/60 dark:border-white/15">
                <div className="text-3xl font-extrabold text-amber-600 dark:text-amber-400">{WEBINARS.length}+</div>
                <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">Expert Webinars</div>
              </div>
              <div className="glass-surface p-6 rounded-2xl border border-white/60 dark:border-white/15">
                <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">{DOCUMENTATION.length}+</div>
                <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">Doc Pages</div>
              </div>
            </div>
          </section>

          {/* TABS */}
          <section>
            <div className="flex flex-wrap items-center justify-center gap-2 bg-slate-100 dark:bg-slate-800/50 rounded-2xl p-1 max-w-3xl mx-auto mb-8">
              {[
                { id: 'courses', label: 'Courses', count: COURSES.length, icon: GraduationCap },
                { id: 'tutorials', label: 'Tutorials', count: TUTORIALS.length, icon: Video },
                { id: 'webinars', label: 'Webinars', count: WEBINARS.length, icon: Users },
                { id: 'docs', label: 'Documentation', count: DOCUMENTATION.length, icon: BookOpen },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => { sound.playClick(); setActiveTab(tab.id as any); }}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === tab.id ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`}
                >
                  <tab.icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300">{tab.count}</span>
                </button>
              ))}
            </div>
          </section>

          {/* CONTENT */}
          <section>
            {activeTab === 'courses' && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-3xl font-extrabold text-slate-950 dark:text-white">Structured Courses</h2>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">Comprehensive learning paths with certificates. Learn at your own pace.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {COURSES.map((course) => (
                    <div key={course.id} className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden hover:shadow-2xl hover:border-sky-400/50 transition-all">
                      <div className="aspect-video bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 relative overflow-hidden">
                        <div className="absolute inset-0 flex items-center justify-center">
                          <GraduationCap className="h-16 w-16 text-slate-400" />
                        </div>
                        <div className="absolute top-3 left-3 right-3 flex justify-between">
                          <span className={`px-2 py-1 rounded-full text-xs font-bold ${course.level === 'Beginner' ? 'bg-emerald-100 text-emerald-700' : course.level === 'Intermediate' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>
                            {course.level}
                          </span>
                          {course.free && <span className="px-2 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">Free</span>}
                        </div>
                      </div>
                      <div className="p-6">
                        <div className="flex items-center gap-2 mb-3">
                          {course.tags.slice(0, 3).map(tag => (
                            <Tag key={tag} className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-medium">{tag}</Tag>
                          ))}
                        </div>
                        <h3 className="font-bold text-slate-950 dark:text-white mb-2">{course.title}</h3>
                          <p className="text-sm text-slate-600 dark:text-slate-400 mb-4 line-clamp-2">{course.description}</p>
                        <div className="flex items-center gap-4 text-sm text-slate-600 dark:text-slate-400 mb-4">
                          <div className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /><span>{course.duration}</span></div>
                          <div className="flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5" /><span>{course.lessons} lessons</span></div>
                        </div>
                        <div className="flex items-center justify-between pt-4 border-t border-white/40 dark:border-white/10">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-500 to-blue-500 flex items-center justify-center text-white text-sm font-bold">{course.instructor.split(' ').map(n => n[0]).join('')}</div>
                            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{course.instructor}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Star className="h-4 w-4 text-amber-500 fill-current" />
                            <span className="font-bold">{course.rating}</span>
                            <span className="text-slate-500">({course.students.toLocaleString()})</span>
                          </div>
                        </div>
                        <button className="w-full mt-4 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold transition-all shadow-md cursor-pointer">
                          {course.free ? 'Start Free Course' : 'Enroll Now'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'tutorials' && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-3xl font-extrabold text-slate-950 dark:text-white">Video Tutorials</h2>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">Step-by-step walkthroughs. Watch, learn, and apply directly in the workbench.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {TUTORIALS.map((tutorial) => (
                    <div key={tutorial.id} className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden hover:shadow-2xl hover:border-sky-400/50 transition-all">
                      <div className="aspect-video bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 relative overflow-hidden">
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Video className="h-16 w-16 text-slate-400" />
                        </div>
                        <div className="absolute bottom-3 left-3 right-3 flex justify-between">
                          <span className={`px-2 py-1 rounded-full text-xs font-bold ${tutorial.level === 'Beginner' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {tutorial.level}
                          </span>
                          {tutorial.free && <span className="px-2 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">Free</span>}
                        </div>
                      </div>
                      <div className="p-5">
                        <h3 className="font-bold text-slate-950 dark:text-white mb-2">{tutorial.title}</h3>
                          <p className="text-sm text-slate-600 dark:text-slate-400 mb-3 line-clamp-2">{tutorial.description}</p>
                        <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400 mb-3">
                          <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /><span>{tutorial.duration}</span></span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mb-3">
                          {tutorial.tags.slice(0, 3).map(tag => (
                            <Tag key={tag} className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-medium">{tag}</Tag>
                          ))}
                        </div>
                        <button className="w-full py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold transition-all shadow-md cursor-pointer">
                          Watch Tutorial
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'webinars' && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-3xl font-extrabold text-slate-950 dark:text-white">Expert Webinars</h2>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">Live and recorded sessions with industry experts. Deep dives on advanced topics.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {WEBINARS.map((webinar) => (
                    <div key={webinar.id} className="glass-surface rounded-3xl border border-white/60 dark:border-white/15 shadow-xl overflow-hidden hover:shadow-2xl hover:border-sky-400/50 transition-all">
                      <div className="aspect-video bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-700 relative overflow-hidden">
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Users className="h-16 w-16 text-slate-400" />
                        </div>
                        <div className="absolute top-3 left-3 right-3 flex justify-between">
                          {webinar.free && <span className="px-2 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700">Free</span>}
                        </div>
                      </div>
                      <div className="p-6">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="px-2 py-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 rounded-full text-[10px] font-bold">Live / On-Demand</span>
                        </div>
                        <h3 className="font-bold text-slate-950 dark:text-white mb-2">{webinar.title}</h3>
                          <p className="text-sm text-slate-600 dark:text-slate-400 mb-3 line-clamp-2">{webinar.description}</p>
                        <div className="flex items-center gap-4 text-sm text-slate-600 dark:text-slate-400 mb-4">
                          <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /><span>{webinar.duration}</span></span>
                          <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5" /><span>{webinar.date}</span></span>
                        </div>
                        <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400 mb-4">
                          <User className="h-3.5 w-3.5" />
                          <span className="font-medium">{webinar.speaker}</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5 mb-4">
                          {webinar.tags.slice(0, 3).map(tag => (
                            <Tag key={tag} className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300 rounded-full text-[10px] font-medium">{tag}</Tag>
                          ))}
                        </div>
                        <button className="w-full py-2.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold transition-all shadow-md cursor-pointer">
                          Watch Webinar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'docs' && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                  <div>
                    <h2 className="text-3xl font-extrabold text-slate-950 dark:text-white">Documentation</h2>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">Comprehensive reference for every feature. Searchable, versioned, and always up to date.</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {DOCUMENTATION.map((doc) => (
                    <a key={doc.title} href={doc.href} className="glass-surface p-5 rounded-2xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 hover:shadow-2xl hover:-translate-y-1 transition-all group flex items-center gap-4">
                      <div className="w-10 h-10 rounded-xl bg-sky-500/15 flex items-center justify-center"><doc.icon className="h-5 w-5 text-sky-600 group-hover:scale-110 transition-transform" /></div>
                      <div>
                        <h3 className="font-bold text-slate-950 dark:text-white group-hover:text-sky-600 transition-colors">{doc.title}</h3>
                        <p className="text-sm text-slate-600 dark:text-slate-400">{doc.desc}</p>
                      </div>
                      <ArrowRight className="h-5 w-5 text-slate-400 group-hover:text-sky-600 transition-colors shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>

        </div>
      </div>
    </div>
  );
};

export default LearnPage;