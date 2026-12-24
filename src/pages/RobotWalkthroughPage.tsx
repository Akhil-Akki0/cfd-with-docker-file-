import React, { useEffect, useRef, useCallback } from 'react';
import { usePlatform } from '../context/PlatformContext';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { sound } from '../utils/soundEffects';

const VIDEO_URL = '/videos/robot_clean.mp4';
const REVERSE_VIDEO_URL = '/videos/robot_reverse.mp4';
const PLAYBACK_RATE = 1.25;


// Authentic aerodynamics chapters from user repository
const CHAPTERS = [
  {
    id: 1,
    kicker: 'AI-Powered Fluid Dynamics',
    leadIn: 'Simulate the',
    wordLeft: 'FL',
    wordRight: 'OW',
    name: 'FLOW',
    description:
      'Fifty years of computational fluid physics distilled into real-time neural operators. Simulate boundary layers, turbulent kinetic energy, and pressure fields at supersonic speeds.',
    specs: [
      { label: 'Airspeed', value: 'Mach 0.84' },
      { label: 'Reynolds', value: '4.2 × 10⁶' },
      { label: 'Residual', value: '1.4 × 10⁻⁶' },
    ],
  },
  {
    id: 2,
    kicker: 'Digital Wind Tunnel',
    leadIn: 'Governing the',
    wordLeft: 'AE',
    wordRight: 'RO',
    name: 'AERO',
    description:
      'Industrial boundary layers computed instantaneously through Fourier Neural Operators. Eliminate multi-week wind tunnel prototyping with sub-second aerodynamic polar predictions.',
    specs: [
      { label: 'Lift to Drag', value: 'L/D 18.6' },
      { label: 'Pressure', value: '101.3 kPa' },
      { label: 'Grid Mesh', value: '4.8M Cells' },
    ],
  },
  {
    id: 3,
    kicker: 'Solver Engine',
    leadIn: 'Command the',
    wordLeft: 'WI',
    wordRight: 'ND',
    name: 'WIND',
    description:
      'Turbulence closure accelerated by tensor cores. Predict wake vortex detachment, buffet onset, and pressure drag with empirical aerodynamic validation across high angles of attack.',
    specs: [
      { label: 'Vortex Yaw', value: '14.2° Detached' },
      { label: 'Inference', value: '4.2 ms / Polar' },
      { label: 'Turbulence', value: 'k = 0.85 m²/s²' },
    ],
  },
  {
    id: 4,
    kicker: 'Aerodynamic Workflow',
    leadIn: 'Mastering',
    wordLeft: 'CO',
    wordRight: 'RE',
    name: 'CORE',
    description:
      'An end-to-end aerodynamic pipeline: automated surface mesh healing, boundary condition validation, residual convergence tracking, and instant solver export.',
    specs: [
      { label: 'Standard', value: 'Aero Spec Part-25' },
      { label: 'Solver', value: 'CFD simpleFoam' },
      { label: 'Pipeline', value: 'HDF5 / VTK' },
    ],
  },
];

export const RobotWalkthroughPage: React.FC = () => {
  const { setPage } = usePlatform();
  const forwardRef = useRef<HTMLVideoElement | null>(null);
  const reverseRef = useRef<HTMLVideoElement | null>(null);
  const chaptersRef = useRef<Map<number, HTMLElement>>(new Map());

  const renderProgress = useCallback((progress: number, settled = false) => {
    const chapterPosition = progress * (CHAPTERS.length - 1);
    chaptersRef.current.forEach((el, index) => {
      const offset = index - chapterPosition;
      const distance = Math.abs(offset);
      el.style.opacity = settled
        ? String(index === Math.round(chapterPosition) ? 1 : 0)
        : String(Math.min(1, Math.max(0, (0.5 - distance) / 0.18)));
      el.style.setProperty('--chapter-offset', `${Math.max(-1, Math.min(1, offset)) * 12}px`);
      el.setAttribute('aria-hidden', String(distance >= 0.5));
    });
    const button = document.getElementById('continue-btn');
    const hint = document.getElementById('scroll-hint');
    const credits = document.getElementById('bottom-credits');
    if (button) {
      const show = progress >= 0.9;
      button.style.opacity = show ? '1' : '0';
      button.style.pointerEvents = show ? 'auto' : 'none';
      button.querySelector('button')?.setAttribute('tabindex', show ? '0' : '-1');
    }
    if (hint) hint.style.opacity = progress < 0.9 ? '0.9' : '0';
    if (credits) credits.style.opacity = progress >= 0.9 ? '1' : '0';
  }, []);

  useEffect(() => {
    const forward = forwardRef.current;
    const reverse = reverseRef.current;
    if (!forward || !reverse) return;
    const videos = [forward, reverse];
    videos.forEach(video => { video.pause(); video.playbackRate = PLAYBACK_RATE; });
    let active = forward;
    let requested = 0;
    let pending = 0;
    let generation = 0;
    let target = 0;
    let frame: number | null = null;
    let disposed = false;
    const span = () => Math.max(0, (Number.isFinite(forward.duration) ? forward.duration : 0) - 1 / 24);
    const position = () => Math.max(0, Math.min(span(), active === forward ? active.currentTime : span() - active.currentTime));
    const paint = () => {
      const pos = position();
      renderProgress(span() ? pos / span() : 0);
      if (requested && !pending && ((requested > 0 && pos >= target) || (requested < 0 && pos <= target))) {
        stop();
      }
      if (!disposed && requested) frame = requestAnimationFrame(paint);
      else frame = null;
    };
    const ensurePaint = () => {
      if (frame === null) frame = requestAnimationFrame(paint);
    };
    const stop = () => {
      requested = 0;
      generation++;
      pending = 0;
      videos.forEach(video => video.pause());
      renderProgress(span() ? position() / span() : 0, true);
      ensurePaint();
    };
    const start = (direction: number) => {
      if (disposed || !span()) return;
      const pos = position();
      if ((direction > 0 && pos >= span() - 0.025) || (direction < 0 && pos <= 0.025)) return;
      const next = direction > 0 ? forward : reverse;
      if (pending === direction) return;
      const token = ++generation;
      if (next === active) {
        pending = 0;
        next.playbackRate = PLAYBACK_RATE;
        if (next.paused) void next.play().catch(() => {});
        ensurePaint();
        return;
      }
      active.pause();
      if (next.readyState < 1) return;
      pending = direction;
      const time = direction > 0 ? pos : span() - pos;
      const finish = () => {
        if (disposed || token !== generation || requested !== direction) return;
        pending = 0;
        active.style.visibility = 'hidden';
        active = next;
        active.style.visibility = 'visible';
        active.playbackRate = PLAYBACK_RATE;
        void active.play().catch(() => {});
        ensurePaint();
      };
      if (Math.abs(next.currentTime - time) < 0.001 && !next.seeking) {
        finish();
      } else {
        next.addEventListener('seeked', finish, { once: true });
        next.currentTime = time;
      }
    };
    // Each gesture advances the timeline. Playback consumes that distance at
    // A fixed playback rate, with a bounded lead so a fast wheel cannot skip the walk.
    const input = (direction: number, distance = 100) => {
      if (!direction || !span()) return;
      const pos = position();
      if ((direction > 0 && pos >= span() - 0.025) || (direction < 0 && pos <= 0.025)) return;
      const step = Math.max(0.75, Math.min(2, Math.abs(distance) / 160));
      const base = requested === direction ? target : pos;
      target = Math.max(0, Math.min(span(), base + direction * step));
      target = direction > 0 ? Math.min(target, pos + 2) : Math.max(target, pos - 2);
      if (target === pos) return;
      requested = direction;
      start(direction);
      ensurePaint();
    };
    const wheel = (event: WheelEvent) => {
      if (!event.deltaY || event.ctrlKey) return;
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      input(Math.sign(event.deltaY), event.deltaY * units);
    };
    let touchY: number | null = null;
    const touchStart = (event: TouchEvent) => { touchY = event.touches[0]?.clientY ?? null; };
    const touchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (y === undefined || touchY === null) return;
      const delta = touchY - y;
      touchY = y;
      if (delta) { event.preventDefault(); input(Math.sign(delta), delta); }
    };
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable]')) return;
      const direction = ['ArrowDown', 'PageDown'].includes(event.key) ? 1 :
        ['ArrowUp', 'PageUp'].includes(event.key) ? -1 : 0;
      if (direction) { event.preventDefault(); input(direction); }
    };
    const metadata = () => { if (requested) start(requested); };
    const ended = () => { stop(); renderProgress(active === forward ? 1 : 0); };
    window.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('keydown', key);
    videos.forEach(video => {
      video.addEventListener('loadedmetadata', metadata);
      video.addEventListener('ended', ended);
    });
    renderProgress(0);
    return () => {
      disposed = true;
      generation++;
      if (frame !== null) cancelAnimationFrame(frame);
      window.removeEventListener('wheel', wheel);
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchmove', touchMove);
      window.removeEventListener('keydown', key);
      videos.forEach(video => {
        video.pause();
        video.removeEventListener('loadedmetadata', metadata);
        video.removeEventListener('ended', ended);
      });
    };
  }, [renderProgress]);

  return (
    <div
      className="relative w-full h-[100dvh] text-white select-none overflow-hidden font-sans bg-black"
      style={{ touchAction: 'none' }}
    >
      <style>{`
        .walkthrough-video {
          position: fixed; inset: 0; width: 100%; height: 100dvh;
          object-fit: cover; object-position: 57% center;
        }
        .walkthrough-shade {
          position: fixed; inset: 0; pointer-events: none;
          background: linear-gradient(90deg, rgba(15, 23, 35, .68), rgba(15, 23, 35, .24) 34%, transparent 55%);
        }
        .walkthrough-copy {
          position: absolute; left: 4%; bottom: 13%;
          width: min(34%, 470px);
          transform: translateY(var(--chapter-offset, 0px));
          text-shadow: 0 2px 12px rgba(0, 0, 0, .85);
        }
        .walkthrough-lead {
          position: absolute; top: 8%; left: 4%;
          transform: translateY(var(--chapter-offset, 0px));
          text-shadow: 0 2px 12px rgba(0, 0, 0, .85);
        }
        .walkthrough-mobile-lead { display: none; }
        .walkthrough-title {
          position: absolute; inset: 0;
          transform: translateY(var(--chapter-offset, 0px));
        }
        .walkthrough-title span {
          position: absolute; top: 50%; transform: translateY(-50%);
          font-size: min(15.5vw, 29vh, 280px);
          line-height: 1; font-weight: 900; letter-spacing: -.04em;
          text-shadow: 0 4px 35px rgba(0, 0, 0, .9);
        }
        .walkthrough-title-left { right: 52.5%; }
        .walkthrough-title-right { left: 67.5%; }
        .walkthrough-chapter { transition: opacity 160ms linear; }
        @media (max-width: 700px) {
          .walkthrough-video { height: 59dvh; }
          .walkthrough-shade {
            background: linear-gradient(0deg, #243342 0%, #243342 32%, rgba(36, 51, 66, .8) 42%, transparent 60%);
          }
          .walkthrough-copy {
            left: 6%; top: 60dvh; bottom: auto; width: 88%;
            transform: none;
          }
          .walkthrough-lead { display: none; }
          .walkthrough-mobile-lead { display: flex; flex-direction: column; gap: 2px; }
          .walkthrough-title { height: 59dvh; }
          .walkthrough-title span { font-size: min(15vw, 10dvh); }
          .walkthrough-title-left { right: 64%; }
          .walkthrough-title-right { left: 72%; }
        }
      `}</style>
      <video
        ref={forwardRef}
        src={VIDEO_URL}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        className="walkthrough-video pointer-events-none z-0"
      />
      <video
        ref={reverseRef}
        src={REVERSE_VIDEO_URL}
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        aria-hidden="true"
        className="walkthrough-video pointer-events-none z-0"
        style={{ visibility: 'hidden' }}
      />
      <div className="walkthrough-shade z-1" />

      <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden" aria-label="Aerodynamics Chapters">
        {CHAPTERS.map((ch, idx) => (
          <div
            key={ch.id}
            ref={(el) => {
              if (el) chaptersRef.current.set(idx, el);
              else chaptersRef.current.delete(idx);
            }}
            className="walkthrough-chapter absolute inset-0 pointer-events-none"
            style={{ opacity: idx === 0 ? 1 : 0 }}
            aria-hidden={idx !== 0}
          >
            <div className="walkthrough-lead flex flex-col items-start gap-1">
              <p className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.22em] text-white/80">{ch.kicker}</p>
              <p className="font-serif italic text-2xl sm:text-5xl md:text-6xl leading-tight tracking-wide">{ch.leadIn}</p>
            </div>
            <h1 className="walkthrough-title" aria-label={ch.name}>
              <span className="walkthrough-title-left" aria-hidden="true">{ch.wordLeft}</span>
              <span className="walkthrough-title-right" aria-hidden="true">{ch.wordRight}</span>
            </h1>
            <section className="walkthrough-copy flex flex-col gap-2 sm:gap-3">
              <div className="walkthrough-mobile-lead">
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-white/80">{ch.kicker}</p>
                <p className="font-serif italic text-2xl leading-tight">{ch.leadIn}</p>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed text-white/90">{ch.description}</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] sm:text-[11px] font-mono">
                {ch.specs.map((spec) => (
                  <div key={spec.label} className="flex gap-1">
                    <span className="text-white/65">{spec.label}:</span>
                    <span className="text-white">{spec.value}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ))}
      </div>

      {/* QUICK SKIP TO LIMITS OR WORKBENCH */}
      <div className="fixed top-5 right-6 sm:right-10 z-30 flex items-center gap-2">
        <button
          onClick={() => {
            sound.playClick();
            setPage('limits');
          }}
          type="button"
          className="px-3.5 py-1.5 rounded-full text-xs font-mono font-medium text-white/80 hover:text-white bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 cursor-pointer flex items-center gap-1.5 shadow-lg active:scale-95"
        >
          <span>Open Limits</span>
          <ArrowRight className="w-3 h-3 text-sky-400" />
        </button>
      </div>

      {/* DIRECT OPEN LIMITS BUTTON (Appears towards the bottom of scroll) */}
      <div
        id="continue-btn"
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 opacity-0 translate-y-4 pointer-events-none"
        style={{ transition: 'none' }}
      >
        <button
          onClick={() => {
            sound.playClick();
            setPage('limits');
          }}
          type="button"
          className="bg-white hover:bg-slate-100 text-slate-950 font-bold px-6 py-3 rounded-full text-xs uppercase tracking-widest shadow-2xl flex items-center gap-2.5 backdrop-blur-md cursor-pointer border border-white/80"
        >
          <span>Continue to Limits</span>
          <ArrowRight className="w-3.5 h-3.5 text-sky-600" />
        </button>
      </div>

      {/* SCROLL HELPER HINT IN CENTER BOTTOM */}
      <div
        id="scroll-hint"
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1 whitespace-nowrap opacity-90 translate-y-0"
        style={{ transition: 'none' }}
      >
        <span className="text-[10px] font-mono tracking-widest uppercase text-white/60 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] flex items-center gap-1.5">
          <span>Scroll down to walk · up to reverse</span>
          <ArrowDown className="w-3 h-3 text-sky-400" />
        </span>
      </div>

      {/* BOTTOM CREDITS (Clean and minimal as in user's original repo) */}
      <div
        id="bottom-credits"
        className="fixed bottom-6 right-6 sm:right-12 z-20 hidden md:flex flex-col items-end gap-1 opacity-0"
        style={{ transition: 'none' }}
      >
        <div className="flex flex-col gap-0.5 text-right text-xs font-mono drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
          <div>
            <span className="text-white/50">Website Admin: </span>
            <span className="text-white font-bold tracking-wide">RIM</span>
          </div>
          <div>
            <span className="text-white/50">Website Developer: </span>
            <span className="text-white font-bold tracking-wide">AKHIL</span>
          </div>
          <div>
            <span className="text-white/50">Contact Email: </span>
            <a
              href="mailto:akkeduc01@gmail.com"
              className="text-white/90 hover:text-white underline cursor-pointer"
            >
              akkeduc01@gmail.com
            </a>
          </div>
        </div>
      </div>

    </div>
  );
};
