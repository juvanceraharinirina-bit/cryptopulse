import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Captions,
  Download,
  FileText,
  Film,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AppTab, CurrencyCode, GlobalMarketData, MarketCoin } from '../types/crypto';
import { renderPresentationFrame } from '../utils/presentationRenderer';
import {
  buildPresentationSrt,
  getActiveChapterAndCue,
  PRESENTATION_CHAPTERS,
  PRESENTATION_UI_COPY,
  PresentationLang,
  TOTAL_DURATION_SEC,
} from '../utils/presentationScript';

interface PresentationVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenTab: (tab: AppTab) => void;
  coins: MarketCoin[];
  globalData: GlobalMarketData | null;
  currency: CurrencyCode;
  solanaSlot: number | null;
  defaultLang?: PresentationLang;
}

function formatClock(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const PresentationVideoModal: React.FC<PresentationVideoModalProps> = ({
  isOpen,
  onClose,
  onOpenTab,
  coins,
  globalData,
  currency,
  solanaSlot,
  defaultLang = 'en',
}) => {
  const [lang, setLang] = useState<PresentationLang>(defaultLang);
  const [currentSec, setCurrentSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef<number | null>(null);
  const currentSecRef = useRef(0);
  const lastSpokenCueIdRef = useRef<string | null>(null);
  const lastChapterIdRef = useRef<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const copy = PRESENTATION_UI_COPY[lang];
  const { chapter: activeChapter, cue: activeCue } = useMemo(
    () => getActiveChapterAndCue(currentSec),
    [currentSec]
  );

  // Sync ref with state
  useEffect(() => {
    currentSecRef.current = currentSec;
  }, [currentSec]);

  // Reset when closed
  useEffect(() => {
    if (!isOpen) {
      setIsPlaying(false);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setIsRecording(false);
    }
  }, [isOpen]);

  // Subtle Web Audio transition chime (also piped into MediaStreamDestination if recording)
  const playTransitionTone = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.045, ctx.currentTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);

      osc.connect(gain);
      if (voiceEnabled) {
        gain.connect(ctx.destination);
      }
      if (mediaDestRef.current) {
        gain.connect(mediaDestRef.current);
      }
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Non-fatal audio restriction
    }
  }, [voiceEnabled]);

  // Speak cue via Web Speech API when voiceover is enabled
  useEffect(() => {
    if (!isOpen || !isPlaying || !voiceEnabled) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      lastSpokenCueIdRef.current = null;
      return;
    }

    if (lastSpokenCueIdRef.current === activeCue.id) return;
    lastSpokenCueIdRef.current = activeCue.id;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(
        `${activeCue.headline[lang]}. ${activeCue.caption[lang]}`
      );
      utterance.lang = lang === 'fr' ? 'fr-FR' : 'en-US';
      utterance.rate = playbackRate === 2 ? 1.35 : playbackRate === 1.5 ? 1.18 : 1.02;
      window.speechSynthesis.speak(utterance);
    }
  }, [isOpen, isPlaying, voiceEnabled, activeCue, lang, playbackRate]);

  // Chapter transition chime
  useEffect(() => {
    if (!isOpen || !isPlaying) {
      lastChapterIdRef.current = activeChapter.id;
      return;
    }
    if (lastChapterIdRef.current && lastChapterIdRef.current !== activeChapter.id) {
      playTransitionTone();
    }
    lastChapterIdRef.current = activeChapter.id;
  }, [isOpen, isPlaying, activeChapter.id, playTransitionTone]);

  // Render canvas frame whenever state updates
  const drawCurrentFrame = useCallback(
    (sec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderPresentationFrame(ctx, {
        timeSec: sec,
        lang,
        showCaptions,
        coins,
        globalData,
        currency,
        solanaSlot,
      });
    },
    [lang, showCaptions, coins, globalData, currency, solanaSlot]
  );

  useEffect(() => {
    if (!isOpen) return;
    drawCurrentFrame(currentSec);
  }, [isOpen, currentSec, drawCurrentFrame]);

  // Animation loop when playing
  useEffect(() => {
    if (!isOpen || !isPlaying) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTimeRef.current = null;
      return;
    }

    const tick = (now: number) => {
      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }
      const deltaSec = ((now - lastFrameTimeRef.current) / 1000) * (isRecording ? 1 : playbackRate);
      lastFrameTimeRef.current = now;

      const next = currentSecRef.current + deltaSec;
      if (next >= TOTAL_DURATION_SEC) {
        currentSecRef.current = TOTAL_DURATION_SEC;
        setCurrentSec(TOTAL_DURATION_SEC);
        drawCurrentFrame(TOTAL_DURATION_SEC);
        setIsPlaying(false);
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
        return;
      }

      currentSecRef.current = next;
      setCurrentSec(next);
      drawCurrentFrame(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastFrameTimeRef.current = null;
    };
  }, [isOpen, isPlaying, playbackRate, isRecording, drawCurrentFrame]);

  // Recording progress timer
  useEffect(() => {
    if (!isRecording) {
      setRecordingSec(0);
      return;
    }
    const timer = setInterval(() => {
      setRecordingSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard shortcuts (Space play/pause, Escape close)
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      } else if (e.code === 'Space' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  function handleSeek(sec: number): void {
    const clamped = Math.max(0, Math.min(TOTAL_DURATION_SEC, sec));
    currentSecRef.current = clamped;
    setCurrentSec(clamped);
    lastSpokenCueIdRef.current = null;
    drawCurrentFrame(clamped);
  }

  function handleTogglePlay(): void {
    if (currentSec >= TOTAL_DURATION_SEC - 0.1) {
      handleSeek(0);
    }
    setIsPlaying((p) => !p);
  }

  function handleRestart(): void {
    handleSeek(0);
    setIsPlaying(true);
  }

  function handleToggleFullscreen(): void {
    if (!stageContainerRef.current) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void stageContainerRef.current.requestFullscreen();
    }
  }

  function handleDownloadSrt(): void {
    const srt = buildPresentationSrt(lang);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cryptopulse-guide-3min-${lang}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleToggleRecord(): void {
    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      setIsPlaying(false);
      setIsRecording(false);
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setStatusNotice('WebM recording is not supported in this browser.');
      return;
    }

    try {
      const videoStream = canvas.captureStream(30);
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
        if (!mediaDestRef.current) {
          mediaDestRef.current = audioCtxRef.current.createMediaStreamDestination();
        }
        mediaDestRef.current.stream.getAudioTracks().forEach((t) => videoStream.addTrack(t));
      }

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const supportedMime =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(videoStream, {
        mimeType: supportedMime,
        videoBitsPerSecond: 3_500_000,
      });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        setIsRecording(false);
        const blob = new Blob(recordedChunksRef.current, { type: supportedMime });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `cryptopulse-presentation-3min-${lang}.webm`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          setStatusNotice(copy.downloadReady);
        }
      };

      recorderRef.current = recorder;
      setStatusNotice(null);
      setPlaybackRate(1);
      handleSeek(0);
      setIsRecording(true);
      setIsPlaying(true);
      recorder.start(500);
      playTransitionTone();
    } catch {
      setIsRecording(false);
      setStatusNotice('Unable to start WebM recording in this browser.');
    }
  }

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="presentation-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
    >
      <div className="w-full max-w-6xl max-h-[94vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0D1119] border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
        {/* Top Modal Bar */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-mono font-medium text-blue-600 dark:text-blue-400">
              {copy.badge}
            </div>
            <h2
              id="presentation-modal-title"
              className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white truncate"
            >
              {copy.modalTitle}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Language Switcher */}
            <div
              role="radiogroup"
              aria-label="Presentation language"
              className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#141A26] border border-slate-200 dark:border-slate-800"
            >
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'fr', label: 'Français' },
                ] as Array<{ code: PresentationLang; label: string }>
              ).map((item) => {
                const active = lang === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setLang(item.code);
                      lastSpokenCueIdRef.current = null;
                    }}
                    className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-[#1E2738] text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close presentation video"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Body: Video Canvas Stage + 6-Chapter Essential Navigator */}
        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: 16:9 HD Canvas Video Player */}
          <div className="lg:col-span-8 space-y-3.5">
            <div
              ref={stageContainerRef}
              className="relative rounded-xl overflow-hidden bg-[#070A10] border border-slate-200 dark:border-slate-800"
            >
              <canvas
                ref={canvasRef}
                width={1280}
                height={720}
                onClick={handleTogglePlay}
                className="w-full h-auto aspect-video block cursor-pointer"
              />

              {/* Center Play Overlay when paused at start */}
              {!isPlaying && (
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={copy.play}
                  className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/35 transition-colors group"
                >
                  <span className="w-16 h-16 rounded-2xl bg-blue-600 group-hover:bg-blue-500 text-white shadow-2xl flex items-center justify-center transition-transform group-hover:scale-105">
                    <Play className="w-7 h-7 ml-0.5" />
                  </span>
                </button>
              )}

              {/* Live Recording Status */}
              {isRecording && (
                <div className="absolute top-3 left-3 px-3 py-1.5 rounded-lg bg-rose-600/95 text-white text-xs font-mono tabular-nums flex items-center gap-2 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span>
                    {copy.recordingProgress} · {formatClock(recordingSec)} / 3:00
                  </span>
                </div>
              )}
            </div>

            {/* Interactive Timeline Scrub Bar with Chapter Segments */}
            <div className="space-y-2">
              <div className="grid grid-cols-6 gap-1">
                {PRESENTATION_CHAPTERS.map((ch) => {
                  const span = ch.endSec - ch.startSec;
                  const fillPct =
                    currentSec <= ch.startSec
                      ? 0
                      : currentSec >= ch.endSec
                        ? 100
                        : ((currentSec - ch.startSec) / span) * 100;
                  const isCurrent = activeChapter.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      title={`${ch.index}. ${ch.title[lang]} (${formatClock(ch.startSec)})`}
                      onClick={() => handleSeek(ch.startSec)}
                      className="group text-left space-y-1 focus-visible:outline-none"
                    >
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-[width] duration-100 ${
                            isCurrent ? 'bg-blue-500' : 'bg-blue-600/70 group-hover:bg-blue-500'
                          }`}
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                      <div
                        className={`text-[10px] font-mono tabular-nums truncate ${
                          isCurrent
                            ? 'text-blue-600 dark:text-blue-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-500'
                        }`}
                      >
                        {ch.index}. {formatClock(ch.startSec)}
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                type="range"
                min={0}
                max={TOTAL_DURATION_SEC}
                step={0.5}
                value={currentSec}
                aria-label="Presentation timeline position"
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer h-1.5"
              />
            </div>

            {/* Playback & Export Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="btn-primary h-9 px-4 text-xs rounded-xl"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{isPlaying ? copy.pause : copy.play}</span>
                </button>

                <button
                  type="button"
                  onClick={handleRestart}
                  className="btn-secondary h-9 px-3 text-xs rounded-xl"
                  title={copy.restart}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{copy.restart}</span>
                </button>

                <span className="px-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {formatClock(currentSec)} / 3:00
                </span>

                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() =>
                    setPlaybackRate((r) => (r === 1 ? 1.5 : r === 1.5 ? 2 : 1))
                  }
                  className="btn-secondary h-9 px-2.5 text-xs font-mono rounded-xl disabled:opacity-50"
                  title="Playback speed"
                >
                  {isRecording ? '1x' : `${playbackRate}x`}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  className={`h-9 px-3 text-xs rounded-xl inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                    voiceEnabled
                      ? 'bg-blue-600/15 border-blue-500/40 text-blue-600 dark:text-blue-400 font-semibold'
                      : 'btn-secondary'
                  }`}
                >
                  {voiceEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>{voiceEnabled ? copy.voiceOn : copy.voiceOff}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCaptions((c) => !c)}
                  className={`h-9 px-3 text-xs rounded-xl inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                    showCaptions
                      ? 'bg-blue-600/15 border-blue-500/40 text-blue-600 dark:text-blue-400 font-semibold'
                      : 'btn-secondary'
                  }`}
                >
                  <Captions className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {showCaptions ? copy.captionsOn : copy.captionsOff}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadSrt}
                  className="btn-secondary h-9 px-3 text-xs rounded-xl"
                  title={copy.exportSrt}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">.SRT</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleRecord}
                  className={`h-9 px-3.5 text-xs rounded-xl inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isRecording
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'btn-emerald'
                  }`}
                >
                  {isRecording ? (
                    <Download className="w-3.5 h-3.5" />
                  ) : (
                    <Film className="w-3.5 h-3.5" />
                  )}
                  <span>{isRecording ? copy.stopRecord : copy.recordVideo}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label="Toggle fullscreen"
                  className="btn-secondary h-9 w-9 p-0 rounded-xl"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {statusNotice && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                {statusNotice}
              </div>
            )}
          </div>

          {/* Right: 6 Essential Chapters Navigator */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                {copy.chaptersLabel}
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                3:00 Total
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {copy.importantOnlyNote}
            </p>

            <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
              {PRESENTATION_CHAPTERS.map((ch) => {
                const isActive = activeChapter.id === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      isActive
                        ? 'bg-blue-500/8 dark:bg-[#141D2E] border-blue-500/50'
                        : 'bg-slate-50 dark:bg-[#12161F] border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleSeek(ch.startSec);
                          setIsPlaying(true);
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          <span className={isActive ? 'text-blue-600 dark:text-blue-400 font-semibold' : ''}>
                            {ch.index}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {formatClock(ch.startSec)} – {formatClock(ch.endSec)}
                          </span>
                        </div>
                        <div className="mt-1 text-xs font-display font-bold text-slate-900 dark:text-white">
                          {ch.title[lang]}
                        </div>
                      </button>

                      {ch.targetTab && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenTab(ch.targetTab!);
                            onClose();
                          }}
                          className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                        >
                          <span>{copy.jumpToFeature}</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {ch.summary[lang]}
                    </p>
                    <div className="mt-2 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {ch.keyTakeaway[lang]}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
