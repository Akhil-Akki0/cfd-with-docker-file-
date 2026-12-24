"use client";

import React, { useState } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { CfdLogo } from '../components/common/CfdLogo';
import { CheckCircle2, XCircle, Wind, Cpu, Database, Users, Shield, Globe, Brain, Zap, FileSpreadsheet, Download, ExternalLink, HelpCircle, Star, ArrowRight, ChevronDown } from 'lucide-react';
import { sound } from '../utils/soundEffects';

const PLANS = [
  {
    name: 'Free',
    price: '$0',
    period: '/month',
    description: 'Perfect for students, hobbyists, and evaluation',
    color: 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700',
    textColor: 'text-slate-900 dark:text-white',
    features: [
      { name: 'Browser-based CFD solver', included: true },
      { name: 'OpenFOAM v2606 (simpleFoam)', included: true },
      { name: '3D viewport & post-processing', included: true },
      { name: 'Convergence monitoring', included: true },
      { name: 'PDF/Excel export', included: true },
      { name: 'Shareable read-only links', included: true },
      { name: 'Simulation hours/month', value: '10 hrs', highlight: true },
      { name: 'Max cells per simulation', value: '200k', highlight: true },
      { name: 'Parallel cores', value: '2 cores', highlight: true },
      { name: 'AI Agents (Engineering AI)', included: false },
      { name: 'Physics AI Surrogates', included: false },
      { name: 'Design Advice & Morphing', included: false },
      { name: 'Multiphysics (CHT, EM, Structural)', included: false },
      { name: 'Priority support', included: false },
      { name: 'Private cloud / on-premise', included: false },
    ],
    cta: 'Start Free',
    ctaVariant: 'outline',
  },
  {
    name: 'Professional',
    price: '$149',
    period: '/month',
    description: 'For professional engineers and small teams',
    color: 'bg-sky-50 dark:bg-sky-950/30 border-sky-400 dark:border-sky-600 ring-2 ring-sky-400',
    textColor: 'text-slate-900 dark:text-white',
    popular: true,
    features: [
      { name: 'Browser-based CFD solver', included: true },
      { name: 'OpenFOAM v2606 (simpleFoam, rhoSimpleFoam, pimpleFoam)', included: true },
      { name: '3D viewport & post-processing', included: true },
      { name: 'Convergence monitoring + traffic light', included: true },
      { name: 'PDF/Excel export + custom templates', included: true },
      { name: 'Shareable read-only links', included: true },
      { name: 'Simulation hours/month', value: '200 hrs', highlight: true },
      { name: 'Max cells per simulation', value: '2M', highlight: true },
      { name: 'Parallel cores', value: '8 cores', highlight: true },
      { name: 'AI Agents (Engineering AI)', included: true },
      { name: 'Physics AI Surrogates', included: false },
      { name: 'Design Advice & Morphing', included: false },
      { name: 'Multiphysics (CHT, basic EM)', included: true },
      { name: 'Priority support (email, 24h)', included: true },
      { name: 'Private cloud / on-premise', included: false },
    ],
    cta: 'Get Started',
    ctaVariant: 'primary',
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    description: 'For large organizations with advanced needs',
    color: 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 dark:border-amber-600',
    textColor: 'text-slate-900 dark:text-white',
    features: [
      { name: 'All Professional features', included: true },
      { name: 'OpenFOAM full suite (all solvers)', included: true },
      { name: 'Advanced 3D viewport (VTK, streamlines, iso-surfaces)', included: true },
      { name: 'Convergence monitoring + custom alerts', included: true },
      { name: 'Unlimited PDF/Excel export + branding', included: true },
      { name: 'SSO/SAML + advanced permissions', included: true },
      { name: 'Simulation hours/month', value: 'Unlimited', highlight: true },
      { name: 'Max cells per simulation', value: 'Unlimited (50M+)', highlight: true },
      { name: 'Parallel cores', value: '64+ cores', highlight: true },
      { name: 'AI Agents (Engineering AI)', included: true },
      { name: 'Physics AI Surrogates', included: true },
      { name: 'Design Advice & Morphing', included: true },
      { name: 'Multiphysics (CHT, EM, Structural, Acoustics)', included: true },
      { name: 'Dedicated support (Slack, phone, 4h SLA)', included: true },
      { name: 'Private cloud / on-premise / air-gapped', included: true },
      { name: 'Custom solver integration', included: true },
      { name: 'Training & onboarding included', included: true },
    ],
    cta: 'Contact Sales',
    ctaVariant: 'secondary',
  },
];

const ADDONS = [
  { name: 'Physics AI Surrogates', price: '+$99/mo', desc: 'Instant AI predictions trained on your simulation data' },
  { name: 'Design Advice & Morphing', price: '+$149/mo', desc: 'Automated improvement suggestions + AI shape optimization' },
  { name: 'Extra Simulation Hours', price: '$0.50/hr', desc: 'Pay-as-you-go beyond plan limits' },
  { name: 'Extra Parallel Cores', price: '$0.10/core-hr', desc: 'Scale beyond plan limits' },
  { name: 'Dedicated HPC Cluster', price: 'Custom', desc: 'Reserved compute with guaranteed availability' },
  { name: 'On-Premise Deployment', price: 'Custom', desc: 'Air-gapped, private cloud, or bare metal' },
];

export const PricingPage: React.FC = () => {
  const { lightTheme } = usePlatform();
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');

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
            <a href="/pricing" className="text-sky-600 dark:text-sky-400 font-semibold">Pricing</a>
            <a href="/features" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Features</a>
            <a href="/validation" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Validation</a>
            <a href="/samples" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Samples</a>
            <a href="/learn" className="hover:text-sky-600 dark:hover:text-sky-400 transition-colors">Learn</a>
          </div>
          <div className="flex items-center gap-3">
            <a href="/login" className="glass-item px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 rounded-xl transition-colors">Log in</a>
            <a href="/runner" className="bg-gradient-to-r from-sky-600 to-blue-600 text-white px-5 py-2 rounded-xl text-sm font-bold shadow-md hover:opacity-95 transition-all">Start Free</a>
          </div>
        </div>
      </nav>

      <div className="flex-1 overflow-y-auto pt-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 py-12 sm:py-20 space-y-20">

          {/* HERO */}
          <section className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400 mb-4">Simple, Transparent Pricing</p>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.05]">
              Pay for what you use.{' '}
              <span className="bg-gradient-to-r from-sky-600 to-blue-600 bg-clip-text text-transparent">Scale without limits.</span>
            </h1>
            <p className="mt-6 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-3xl mx-auto">
              No license fees. No HPC contracts. Pay monthly or save 20% yearly. 
              Free tier forever for students and evaluation.
            </p>
            <div className="mt-8 flex items-center justify-center gap-4">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={billingCycle === 'yearly'}
                  onChange={(e) => setBillingCycle(e.target.checked ? 'yearly' : 'monthly')}
                  className="w-5 h-5 rounded border-sky-400 text-sky-600 focus:ring-sky-500"
                />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Billed yearly <span className="text-emerald-600 dark:text-emerald-400 font-bold ml-2">Save 20%</span>
                </span>
              </label>
            </div>
          </section>

          {/* PLANS COMPARISON */}
          <section>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
              {PLANS.map((plan, idx) => (
                <div
                  key={plan.name}
                  className={`relative rounded-3xl border shadow-xl p-6 sm:p-8 flex flex-col ${plan.color} ${plan.popular ? 'ring-2 ring-sky-400 scale-105 z-10' : ''}`}
                  style={{ animationDelay: `${idx * 0.1}s` }}
                >
                  {plan.popular && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-sky-600 to-blue-600 text-white text-xs font-bold shadow-md">
                        <Star className="h-3 w-3" />
                        Most Popular
                      </span>
                    </div>
                  )}

                  <div className="mb-6">
                    <h3 className="text-lg font-bold text-slate-950 dark:text-white mb-2">{plan.name}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">{plan.description}</p>
                    <div className="flex items-baseline gap-1">
                      <span className="text-4xl font-extrabold text-slate-950 dark:text-white">{plan.price}</span>
                      {plan.period && <span className="text-slate-500 dark:text-slate-400">{plan.period}</span>}
                    </div>
                  </div>

                  <button
                    onClick={() => plan.name === 'Free' ? goTo('runner') : plan.name === 'Professional' ? goTo('runner') : alert('Contact sales@rimz.io for Enterprise pricing')}
                    className={`w-full py-3 px-4 rounded-2xl text-sm font-bold transition-all ${plan.ctaVariant === 'primary' ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white hover:opacity-95 shadow-md' : plan.ctaVariant === 'secondary' ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-md' : 'bg-white/40 dark:bg-slate-800/50 hover:bg-white/70 dark:hover:bg-slate-700/50 text-slate-900 dark:text-white border border-white/60 dark:border-white/10'}`}
                  >
                    {plan.cta}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* FEATURE COMPARISON TABLE */}
          <section>
            <div className="text-center mb-10">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Feature Comparison</h2>
              <p className="mt-2 text-slate-600 dark:text-slate-400">Everything you need to run production CFD simulations.</p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
              <table className="w-full min-w-[800px]">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700">
                    <th className="text-left p-4 font-bold text-slate-900 dark:text-white w-64">Feature</th>
                    {PLANS.map((plan) => (
                      <th key={plan.name} className="text-center p-4 font-bold text-slate-900 dark:text-white">
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-lg font-extrabold">{plan.name}</span>
                          {plan.popular && <Star className="h-4 w-4 text-amber-500" />}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PLANS[0].features.map((feature, rowIdx) => (
                    <tr key={feature.name} className={`border-b border-slate-100 dark:border-slate-800 ${rowIdx % 2 === 0 ? 'bg-white/50 dark:bg-slate-800/50' : ''}`}>
                      <td className="p-4 font-medium text-slate-900 dark:text-white">{feature.name}{feature.highlight && <span className="ml-2 text-xs font-normal text-slate-500">max</span>}</td>
                      {PLANS.map((plan) => {
                        const f = (plan.features as any[]).find((f: any) => f.name === feature.name);
                        const included = f ? (typeof f.included === 'boolean' ? f.included : true) : false;
                        const value = f && typeof f.included !== 'boolean' ? f.included : null;
                        return (
                          <td key={plan.name} className="p-4 text-center">
                            {value ? (
                              <span className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-300 text-xs font-mono font-bold">{value}</span>
                            ) : included ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 mx-auto" />
                            ) : (
                              <XCircle className="h-5 w-5 text-slate-300 dark:text-slate-600 mx-auto" />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ADDONS */}
          <section>
            <div className="text-center mb-10">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Add-ons & Extensions</h2>
              <p className="mt-2 text-slate-600 dark:text-slate-400">Extend your plan with specialized capabilities.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {ADDONS.map((addon, idx) => (
                <div key={addon.name} className="glass-surface p-6 rounded-3xl border border-white/60 dark:border-white/15 shadow-xl hover:border-sky-400/50 transition-all" style={{ animationDelay: `${idx * 0.1}s` }}>
                  <div className="flex items-baseline justify-between gap-2 mb-3">
                    <h3 className="font-bold text-slate-950 dark:text-white">{addon.name}</h3>
                    <span className="text-lg font-extrabold text-slate-950 dark:text-white font-mono">{addon.price}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-sm">{addon.desc}</p>
                </div>
              ))}
            </div>
          </section>

          {/* FAQ */}
          <section>
            <div className="text-center mb-10">
              <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">Frequently Asked Questions</h2>
            </div>
            <div className="max-w-3xl mx-auto space-y-4">
              {[
                { q: 'What is included in the Free tier?', a: 'The Free tier includes 10 simulation hours/month, up to 200k cells, 2 parallel cores, full 3D viewport, PDF/Excel export, and shareable links. Perfect for learning and evaluation.' },
                { q: 'Can I switch plans anytime?', a: 'Yes, you can upgrade or downgrade at any time. Changes take effect immediately, and billing is prorated.' },
                { q: 'What counts as a simulation hour?', a: 'Wall-clock time from when the solver starts until it completes or is stopped. Meshing time is not counted.' },
                { q: 'Do you offer academic discounts?', a: 'Yes! Students, educators, and researchers get 50% off Professional plans. Contact sales with your .edu email.' },
                { q: 'Is my data secure?', a: 'Yes. SOC 2 Type II certified. Data encrypted at rest (AES-256) and in transit (TLS 1.3). Private cloud and on-premise options for Enterprise.' },
                { q: 'Can I run my own solver?', a: 'Enterprise plans support custom solver integration. You can bring your own OpenFOAM modifications or third-party solvers.' },
              ].map((faq, idx) => (
                <details key={idx} className="glass-surface p-5 rounded-2xl border border-white/60 dark:border-white/15 group">
                  <summary className="flex items-center justify-between cursor-pointer font-semibold text-slate-900 dark:text-white list-none">
                    {faq.q}
                    <ChevronDown className="h-5 w-5 text-slate-400 group-open:rotate-180 transition-transform" />
                  </summary>
                  <p className="mt-4 text-slate-600 dark:text-slate-300 leading-relaxed">{faq.a}</p>
                </details>
              ))}
            </div>
          </section>

          {/* CTA */}
          <section className="relative overflow-hidden rounded-3xl border border-white/60 dark:border-white/15 shadow-2xl glass-surface backdrop-blur-xl">
            <div className="absolute inset-0 bg-gradient-to-br from-sky-500/10 via-transparent to-blue-500/10" />
            <div className="relative p-8 sm:p-12 lg:p-16 text-center">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.1]">
                Ready to Start Simulating?
              </h2>
              <p className="mt-4 text-lg sm:text-xl text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
                Join thousands of engineers using RIMZ for critical performance decisions. Free tier available — no credit card required.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
                <a href="/runner" className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 text-white px-6 py-3 text-sm font-bold shadow-md transition-all hover:opacity-95 active:scale-95 cursor-pointer">
                  <Wind className="h-4 w-4" />
                  <span>Start Free Simulation</span>
                </a>
                <a href="/contact" className="glass-item inline-flex min-h-[46px] items-center justify-center gap-2 rounded-2xl text-slate-900 dark:text-slate-100 px-6 py-3 text-sm font-bold shadow-xs transition-colors cursor-pointer">
                  <span>Contact Sales</span>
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

export default PricingPage;