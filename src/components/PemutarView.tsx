import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FastForward,
  FilePlus2,
  Film,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Repeat,
  Rewind,
  SkipBack,
  SkipForward,
  Sliders,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  PERMANENT_SUBTITLE_STANDARD,
  formatTimecodeMs,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import type { EpisodeSaveSyncState } from '../studio/episodeStorage';
import { EpisodeAudioPlayerController } from '../studio/audioStudioEngine';
import {
  SUBTITLE_CANVAS_HEIGHT,
  SUBTITLE_CANVAS_WIDTH,
  resolveActiveSubtitleCueAndChunk,
} from '../studio/subtitleEngine';
import { AudioStudioPanel } from './AudioStudioPanel';
import {
  EpisodeManagementPanel,
  type PendingEpisodeImport,
} from './EpisodeManagementPanel';
import { SubtitleSettingsPanel } from './SubtitleSettingsPanel';
import { TimelineTrackPanel } from './TimelineTrackPanel';

interface PemutarViewProps {
  activeEpisode: KiboverseEpisodeRecord | null;
  episodes: KiboverseEpisodeRecord[];
  saveState: EpisodeSaveSyncState;
  saveError: string | null;
  filePersistenceSupported: boolean | null;
  episodeBusy: boolean;
  episodeNotice: string | null;
  episodeError: string | null;
  pendingImport: PendingEpisodeImport | null;
  seekRequest?: { seq: number; sec: number } | null;
  registerStopAllAudio: (stopFn: () => void) => void;
  onUpdateActiveEpisode: (
    updater: (prev: KiboverseEpisodeRecord) => KiboverseEpisodeRecord
  ) => void;
  onOpenStoryboard: () => void;
  onSelectEpisode: (episodeId: string) => void;
  onRetrySave: () => void;
  onCreateEpisode: (mode: 'blank_episode' | 'empty_template') => void;
  onDuplicateEpisode: (includeMediaBinaries: boolean) => Promise<void> | void;
  onRenameEpisode: (nextTitle: string, nextSlug: string) => void;
  onResetEpisode: () => void;
  onDeleteEpisode: () => Promise<void> | void;
  onExportEpisodeJson: () => void;
  onSelectImportJsonFile: (file: File) => Promise<void> | void;
  onExportEpisodeZip: () => Promise<void> | void;
  onSelectImportZipFile: (file: File) => Promise<void> | void;
  onConfirmImport: (mode: 'create_new' | 'overwrite_existing') => Promise<void> | void;
  onCancelImport: () => void;
}

type AccordionKey = 'episodes' | 'timeline' | 'audio' | 'subtitle';
const PLAYBACK_SPEEDS = [0.75, 1, 1.25] as const;

export function PemutarView({
  activeEpisode,
  episodes,
  saveState,
  saveError,
  filePersistenceSupported,
  episodeBusy,
  episodeNotice,
  episodeError,
  pendingImport,
  seekRequest,
  registerStopAllAudio,
  onUpdateActiveEpisode,
  onOpenStoryboard,
  onSelectEpisode,
  onRetrySave,
  onCreateEpisode,
  onDuplicateEpisode,
  onRenameEpisode,
  onResetEpisode,
  onDeleteEpisode,
  onExportEpisodeJson,
  onSelectImportJsonFile,
  onExportEpisodeZip,
  onSelectImportZipFile,
  onConfirmImport,
  onCancelImport,
}: PemutarViewProps) {
  const [episodeMenuOpen, setEpisodeMenuOpen] = useState(false);
  const [openAccordions, setOpenAccordions] = useState<Record<AccordionKey, boolean>>({
    episodes: false,
    timeline: false,
    audio: false,
    subtitle: false,
  });

  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);
  const [fullscreenMode, setFullscreenMode] = useState<'none' | 'native' | 'fallback'>('none');

  // Unified P1.5 Player Clock & Audio Controller
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<(typeof PLAYBACK_SPEEDS)[number]>(1);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [auditioningMediaId, setAuditioningMediaId] = useState<string | null>(null);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const audioControllerRef = useRef<EpisodeAudioPlayerController | null>(null);
  if (!audioControllerRef.current) {
    audioControllerRef.current = new EpisodeAudioPlayerController();
  }

  const totalDurationSec = activeEpisode ? Math.max(0, activeEpisode.durationSec) : 0;
  const activeEpisodeId = activeEpisode?.episodeId ?? null;

  const stopAllAudioAndPlayback = useCallback(() => {
    setIsPlaying(false);
    setAuditioningMediaId(null);
    audioControllerRef.current?.stopAndReleaseAll();
  }, []);

  useEffect(() => {
    registerStopAllAudio(stopAllAudioAndPlayback);
    return () => {
      audioControllerRef.current?.stopAndReleaseAll();
    };
  }, [registerStopAllAudio, stopAllAudioAndPlayback]);

  useEffect(() => {
    audioControllerRef.current?.setOnAuditionEnded(() => {
      setAuditioningMediaId(null);
    });
  }, []);

  // Reset playhead and release audio cleanly when switching episodes
  useEffect(() => {
    setIsPlaying(false);
    setPlayheadSec(0);
    setAuditioningMediaId(null);
    audioControllerRef.current?.stopAndReleaseAll();
  }, [activeEpisodeId]);

  // External seek request from Storyboard shot selection
  useEffect(() => {
    if (!seekRequest) return;
    setIsPlaying(false);
    audioControllerRef.current?.resetTimelinePlayback();
    setPlayheadSec(Math.max(0, Math.min(totalDurationSec || seekRequest.sec, seekRequest.sec)));
  }, [seekRequest, totalDurationSec]);

  // Single authoritative requestAnimationFrame clock
  useEffect(() => {
    if (!isPlaying || !activeEpisode || totalDurationSec <= 0) {
      audioControllerRef.current?.resetTimelinePlayback();
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();

    const stepClock = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      setPlayheadSec((prev) => {
        const next = prev + dt * playbackSpeed;
        if (next >= totalDurationSec) {
          if (loopEnabled) {
            audioControllerRef.current?.resetTimelinePlayback();
            return 0;
          }
          setIsPlaying(false);
          audioControllerRef.current?.resetTimelinePlayback();
          return totalDurationSec;
        }
        return next;
      });

      rafId = window.requestAnimationFrame(stepClock);
    };

    rafId = window.requestAnimationFrame(stepClock);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, activeEpisode, totalDurationSec, playbackSpeed, loopEnabled]);

  // Sync audio playback with active playhead tick
  useEffect(() => {
    audioControllerRef.current?.syncTimeline(activeEpisode, playheadSec, isPlaying);
  }, [activeEpisode, playheadSec, isPlaying]);

  const flattenedShots = useMemo(() => {
    if (!activeEpisode) return [];
    const out: Array<{
      id: string;
      sceneTitle: string;
      title: string;
      framing?: string;
      action?: string;
      castNames: string[];
      startSec: number;
      endSec: number;
      durationSec: number;
      index: number;
    }> = [];
    const castNameMap = new Map(activeEpisode.cast.map((c) => [c.castId, c.name]));
    let counter = 1;
    for (const sc of activeEpisode.scenes) {
      for (const sh of sc.shots) {
        const startSec = sh.startSec ?? 0;
        const durationSec = Math.max(0.1, sh.durationSec);
        const endSec = sh.endSec ?? Number((startSec + durationSec).toFixed(3));
        out.push({
          id: sh.id,
          sceneTitle: sc.title,
          title: sh.title,
          framing: sh.framing,
          action: sh.action,
          castNames: (sh.castRefs ?? []).map((id) => castNameMap.get(id) ?? id),
          startSec,
          endSec,
          durationSec,
          index: counter++,
        });
      }
    }
    return out;
  }, [activeEpisode]);

  const sceneCount = activeEpisode ? activeEpisode.scenes.length : 0;
  const shotCount = flattenedShots.length;
  const hasPlayableTimeline = Boolean(activeEpisode && totalDurationSec > 0);

  const activeShot = useMemo(() => {
    if (flattenedShots.length === 0) return null;
    return (
      flattenedShots.find((s) => playheadSec >= s.startSec && playheadSec <= s.endSec) ??
      flattenedShots[0]
    );
  }, [flattenedShots, playheadSec]);

  const subtitleStyle = activeEpisode?.subtitleConfig ?? PERMANENT_SUBTITLE_STANDARD;
  const activeSubtitle = useMemo(() => {
    if (!activeEpisode) return null;
    return resolveActiveSubtitleCueAndChunk(activeEpisode.cues, playheadSec, subtitleStyle);
  }, [activeEpisode, playheadSec, subtitleStyle]);

  const toggleAccordion = (key: AccordionKey) => {
    setOpenAccordions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  useEffect(() => {
    if (pendingImport || episodeError) {
      setOpenAccordions((prev) => ({ ...prev, episodes: true }));
    }
  }, [pendingImport, episodeError]);

  const handleSeek = useCallback(
    (nextSec: number) => {
      const clamped = Math.max(0, Math.min(totalDurationSec, nextSec));
      setPlayheadSec(clamped);
      audioControllerRef.current?.resetTimelinePlayback();
    },
    [totalDurationSec]
  );

  const handleJumpPrevShot = () => {
    if (flattenedShots.length === 0) {
      handleSeek(0);
      return;
    }
    const prev = [...flattenedShots].reverse().find((s) => s.startSec < playheadSec - 0.15);
    handleSeek(prev ? prev.startSec : flattenedShots[0].startSec);
  };

  const handleJumpNextShot = () => {
    if (flattenedShots.length === 0) {
      handleSeek(totalDurationSec);
      return;
    }
    const next = flattenedShots.find((s) => s.startSec > playheadSec + 0.05);
    handleSeek(next ? next.startSec : flattenedShots[flattenedShots.length - 1].startSec);
  };

  const cyclePlaybackSpeed = () => {
    const idx = PLAYBACK_SPEEDS.indexOf(playbackSpeed);
    setPlaybackSpeed(PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length]);
  };

  const exitFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore native exit failures
      }
    }
    setFullscreenMode('none');
  }, []);

  const enterFullscreen = async () => {
    const el = fullscreenContainerRef.current;
    if (!el) {
      setFullscreenMode('fallback');
      return;
    }
    const requestFn =
      el.requestFullscreen ??
      (el as HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
        .webkitRequestFullscreen;
    if (typeof requestFn === 'function') {
      try {
        await Promise.resolve(requestFn.call(el));
        if (document.fullscreenElement === el) {
          setFullscreenMode('native');
          return;
        }
      } catch {
        // Fallback for iOS Safari / restricted iframes
      }
    }
    setFullscreenMode('fallback');
  };

  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setFullscreenMode((prev) => (prev === 'native' ? 'none' : prev));
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  useEffect(() => {
    if (fullscreenMode !== 'fallback') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setFullscreenMode('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenMode]);

  const transportReason = !activeEpisode
    ? 'Belum ada episode aktif — buat Episode Baru atau Template Kosong'
    : totalDurationSec <= 0
    ? 'Belum ada durasi adegan, cue, atau audio untuk diputar'
    : isPlaying
    ? `Memutar timeline (${playbackSpeed}× pratinjau)`
    : 'Siap diputar — kontrol transport, timeline, audio, dan subtitle aktif';

  const mixer = activeEpisode?.audioStudio.mixer;

  const renderPreviewCanvas = (isFullscreen: boolean) => {
    const subX = (subtitleStyle.positionXPercent / 100) * SUBTITLE_CANVAS_WIDTH;
    const subY = (subtitleStyle.positionYPercent / 100) * SUBTITLE_CANVAS_HEIGHT;
    const subText = activeSubtitle?.displayText ?? '';
    const subFontPx = activeSubtitle?.fittedFontPx ?? 58.8;
    const fillHex = subtitleStyle.goldAccentEnabled ? '#F6C453' : subtitleStyle.textColor;

    return (
      <div
        className={
          isFullscreen
            ? 'h-full w-full max-w-full flex items-center justify-center overflow-hidden'
            : 'relative w-full max-w-[410px] aspect-[9/16] mx-auto rounded-xl border border-[#26262E] bg-[#0B0B0D] overflow-hidden select-none'
        }
      >
        <div
          className={
            isFullscreen
              ? 'relative w-[min(100%,calc((100dvh-5.5rem)*9/16))] max-w-full max-h-[calc(100dvh-5.5rem)] aspect-[9/16] rounded-xl border border-[#26262E] bg-[#0B0B0D] overflow-hidden select-none'
              : 'relative w-full h-full'
          }
        >
          {/* Base Stage Info (Honest P1.5 Data Preview — 3D World Render enters P2) */}
          <div className="absolute inset-0 flex flex-col items-center justify-between p-5 text-center">
            <div className="w-full flex items-center justify-between text-[11px] font-mono text-[#8C8B86]">
              <span>1080 × 1920</span>
              <span>30 FPS · 9:16</span>
            </div>

            <div className="flex flex-col items-center justify-center space-y-2 max-w-full px-2">
              <Film className="w-7 h-7 text-[#8C8B86]" aria-hidden="true" />
              {!activeEpisode ? (
                <p className="text-sm font-medium text-[#F4F3EF]">Belum ada episode</p>
              ) : !activeShot && activeEpisode.cues.length === 0 ? (
                <>
                  <p className="text-sm font-semibold text-[#E5B454] truncate max-w-full">
                    {activeEpisode.title}
                  </p>
                  <p className="text-xs text-[#F4F3EF]">Belum ada storyboard</p>
                  <p className="text-[11px] text-[#8C8B86]">
                    Tambahkan adegan/shot atau cue pada tab Storyboard.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[11px] font-mono text-[#E5B454] uppercase tracking-wider">
                    {activeShot
                      ? `Shot ${activeShot.index}/${shotCount} · ${activeShot.sceneTitle}`
                      : activeEpisode.title}
                  </p>
                  <p className="text-sm font-semibold text-[#F8F7F4] leading-snug max-w-full">
                    {activeShot ? activeShot.title : activeEpisode.title}
                  </p>
                  {activeShot?.framing && (
                    <p className="text-[11px] font-mono text-[#8C8B86]">{activeShot.framing}</p>
                  )}
                  {activeShot?.action && (
                    <p className="text-xs text-[#F4F3EF] max-w-xs leading-relaxed">
                      {activeShot.action}
                    </p>
                  )}
                  {activeShot && activeShot.castNames.length > 0 && (
                    <p className="text-[11px] text-[#8C8B86]">
                      Pemeran: {activeShot.castNames.join(', ')}
                    </p>
                  )}
                  <p className="text-[10px] font-mono text-[#8C8B86] pt-1">
                    Pratinjau Data Produksi P1.5 · Render Scene 3D di Tahap P2
                  </p>
                </>
              )}
            </div>

            <div className="h-16" aria-hidden="true" />
          </div>

          {/* Exact 1080 × 1920 Vector Subtitle Layer (Outer Stroke Behind Crisp Fill) */}
          {subText && (
            <svg
              viewBox={`0 0 ${SUBTITLE_CANVAS_WIDTH} ${SUBTITLE_CANVAS_HEIGHT}`}
              className="absolute inset-0 w-full h-full pointer-events-none"
              aria-label={`Subtitle aktif: ${subText}`}
            >
              {subtitleStyle.shadowEnabled && (
                <defs>
                  <filter id="kiboverse-subtitle-shadow" x="-20%" y="-20%" width="140%" height="140%">
                    <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000000" floodOpacity="0.75" />
                  </filter>
                </defs>
              )}

              {subtitleStyle.backgroundOpacity > 0 && (
                <rect
                  x={subX - Math.min(480, Math.max(140, subText.length * subFontPx * 0.42))}
                  y={subY - subFontPx * 0.72}
                  width={Math.min(960, Math.max(280, subText.length * subFontPx * 0.84))}
                  height={subFontPx * 1.44}
                  rx={16}
                  fill={subtitleStyle.backgroundColor === 'transparent' ? '#0B0B0D' : subtitleStyle.backgroundColor}
                  fillOpacity={subtitleStyle.backgroundOpacity}
                />
              )}

              {/* Layer 1 (Back): Outer stroke drawn at 2x strokeWidth so outward extension equals outlineWidthPx */}
              {subtitleStyle.outlineWidthPx > 0 && (
                <text
                  x={subX}
                  y={subY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily={`"${subtitleStyle.fontFamily}", sans-serif`}
                  fontWeight={subtitleStyle.fontWeight}
                  fontStyle={subtitleStyle.fontStyle}
                  fontSize={subFontPx}
                  letterSpacing={subtitleStyle.letterSpacingPx}
                  fill="none"
                  stroke={subtitleStyle.outlineColor}
                  strokeWidth={subtitleStyle.outlineWidthPx * 2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  filter={subtitleStyle.shadowEnabled ? 'url(#kiboverse-subtitle-shadow)' : undefined}
                >
                  {subText}
                </text>
              )}

              {/* Layer 2 (Front): Crisp intact text fill drawn ON TOP of stroke */}
              <text
                x={subX}
                y={subY}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily={`"${subtitleStyle.fontFamily}", sans-serif`}
                fontWeight={subtitleStyle.fontWeight}
                fontStyle={subtitleStyle.fontStyle}
                fontSize={subFontPx}
                letterSpacing={subtitleStyle.letterSpacingPx}
                fill={fillHex}
                stroke="none"
              >
                {subText}
              </text>
            </svg>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Pemutar Episode"
      className="flex-1 min-h-0 bg-[#0E0E13] overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="w-full max-w-xl mx-auto space-y-3">
        {/* 1. Episode Aktif Dropdown */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            aria-expanded={episodeMenuOpen}
            onClick={() => setEpisodeMenuOpen((v) => !v)}
            className="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#1A1A22] transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold tracking-wider text-[#F4F3EF] uppercase">
                EPISODE AKTIF
              </div>
              <div className="text-xs text-[#8C8B86] truncate">
                {activeEpisode
                  ? `${activeEpisode.title} (${sceneCount} adegan · ${shotCount} shot)`
                  : 'Belum ada episode'}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] text-[#4ADE80]">
                {episodes.length} episode
              </span>
              {episodeMenuOpen ? (
                <ChevronUp className="w-4 h-4 text-[#8C8B86]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#8C8B86]" />
              )}
            </div>
          </button>

          {episodeMenuOpen && (
            <div className="px-3.5 py-3 border-t border-[#26262E] bg-[#0E0E13] space-y-2 text-xs">
              {episodes.length === 0 ? (
                <div className="space-y-2.5">
                  <p className="text-[#8C8B86]">
                    Belum ada episode di proyek ini. Buat episode kosong atau mulai dari Template Kosong.
                  </p>
                  <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onCreateEpisode('blank_episode');
                        setEpisodeMenuOpen(false);
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-lg bg-[#E5B454] text-[#0B0B0D] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FilePlus2 className="w-4 h-4 shrink-0" />
                      <span>Episode Baru</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onCreateEpisode('empty_template');
                        setEpisodeMenuOpen(false);
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LayoutTemplate className="w-4 h-4 text-[#E5B454] shrink-0" />
                      <span>Template Kosong</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-60 overflow-y-auto">
                  {episodes.map((ep) => {
                    const isActive = activeEpisode?.episodeId === ep.episodeId;
                    const epShots = ep.scenes.reduce((s, sc) => s + sc.shots.length, 0);
                    return (
                      <button
                        key={ep.episodeId}
                        type="button"
                        onClick={() => {
                          onSelectEpisode(ep.episodeId);
                          setEpisodeMenuOpen(false);
                        }}
                        className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isActive
                            ? 'border-[#E5B454] bg-[#E5B454]/10 text-[#F8F7F4]'
                            : 'border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454]/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{ep.title}</div>
                          <div className="font-mono text-[10px] text-[#8C8B86] truncate">
                            {ep.scenes.length} adegan · {epShots} shot ·{' '}
                            {formatTimecodeMs(ep.durationSec)}
                          </div>
                        </div>
                        {isActive && <Check className="w-4 h-4 text-[#E5B454] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Preview 9:16 Stage */}
        <div
          ref={fullscreenContainerRef}
          className={
            fullscreenMode === 'native'
              ? 'fixed inset-0 z-50 bg-[#0B0B0D] flex flex-col p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]'
              : 'w-full flex flex-col items-center'
          }
        >
          {fullscreenMode === 'native' && (
            <div className="w-full flex items-center justify-between gap-2 pb-2 shrink-0">
              <span className="text-xs font-mono text-[#E5B454]">
                Layar Penuh Native · 9:16
              </span>
              <button
                type="button"
                onClick={() => void exitFullscreen()}
                className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#131318] text-xs font-semibold text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
                <span>Keluar</span>
              </button>
            </div>
          )}
          <div className={fullscreenMode === 'native' ? 'flex-1 min-h-0 w-full' : 'w-full'}>
            {renderPreviewCanvas(fullscreenMode === 'native')}
          </div>
        </div>

        {/* 3. Transport Bar (Strictly below preview) */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] p-2 sm:p-2.5 space-y-2">
          <div
            role="group"
            aria-label="Kontrol Transport Pemutar"
            className="grid grid-cols-5 gap-1.5"
          >
            <button
              type="button"
              disabled={!hasPlayableTimeline}
              onClick={handleJumpPrevShot}
              title="Shot sebelumnya"
              aria-label="Shot sebelumnya"
              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!hasPlayableTimeline}
              onClick={() => handleSeek(playheadSec - 2)}
              title="Mundur 2 detik"
              aria-label="Mundur 2 detik"
              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            >
              <Rewind className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!hasPlayableTimeline}
              onClick={() => {
                if (playheadSec >= totalDurationSec) setPlayheadSec(0);
                audioControllerRef.current?.stopAudition();
                setAuditioningMediaId(null);
                setIsPlaying((p) => !p);
              }}
              title={isPlaying ? 'Jeda playback' : 'Putar timeline episode'}
              aria-label={isPlaying ? 'Jeda' : 'Putar'}
              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#E5B454] bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-45 disabled:bg-[#E5B454]/15 disabled:text-[#E5B454] inline-flex items-center justify-center gap-1 text-xs font-bold tracking-wide cursor-pointer disabled:cursor-not-allowed"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span className="hidden min-[360px]:inline">
                {isPlaying ? 'PAUSE' : 'PLAY'}
              </span>
            </button>
            <button
              type="button"
              disabled={!hasPlayableTimeline}
              onClick={() => handleSeek(playheadSec + 2)}
              title="Maju 2 detik"
              aria-label="Maju 2 detik"
              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            >
              <FastForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!hasPlayableTimeline}
              onClick={handleJumpNextShot}
              title="Shot berikutnya"
              aria-label="Shot berikutnya"
              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-40 inline-flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-[#8C8B86] text-center">{transportReason}</p>
        </div>

        {/* 4. Scrubber & Timecode */}
        <div className="px-1 space-y-1.5">
          <input
            type="range"
            min={0}
            max={totalDurationSec || 1}
            step={0.05}
            value={Math.min(playheadSec, totalDurationSec || 0)}
            disabled={!hasPlayableTimeline}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Scrubber timeline pemutar"
            className="w-full h-2 rounded-lg bg-[#131318] border border-[#26262E] accent-[#E5B454] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          />
          <div className="flex items-center justify-between font-mono tabular-nums text-xs text-[#8C8B86]">
            <span className="text-[#F4F3EF]">{formatTimecodeMs(playheadSec)}</span>
            <span>{formatTimecodeMs(totalDurationSec)}</span>
          </div>
        </div>

        {/* 5. Speed / Loop / Fullscreen Row */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] p-2 flex items-center justify-between gap-2 flex-wrap min-[360px]:flex-nowrap">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={cyclePlaybackSpeed}
              title="Ubah kecepatan pratinjau (0.75× / 1× / 1.25×) — tidak mengubah durasi ekspor"
              className="min-h-[44px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-xs font-mono tabular-nums text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{playbackSpeed}×</span>
            </button>
            <button
              type="button"
              aria-pressed={loopEnabled}
              onClick={() => setLoopEnabled((l) => !l)}
              className={`min-h-[44px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                loopEnabled
                  ? 'border-[#E5B454] bg-[#E5B454]/15 text-[#E5B454]'
                  : 'border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>Loop</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (fullscreenMode === 'none') {
                void enterFullscreen();
              } else {
                void exitFullscreen();
              }
            }}
            className="min-h-[44px] px-3.5 rounded-lg border border-[#26262E] bg-[#0E0E13] text-xs font-semibold text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#E5B454]" />
            <span>Fullscreen</span>
          </button>
        </div>

        {/* 6. Info & Quick Summary Strip (Cue, Subtitle, Master/VO/BGM/SFX Toggles) */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-[#8C8B86]">
                Durasi{' '}
                <span className="font-mono tabular-nums font-semibold text-[#F4F3EF]">
                  {totalDurationSec.toFixed(1)}s
                </span>
              </span>
              <span className="text-[#8C8B86]">
                Adegan{' '}
                <span className="font-mono tabular-nums font-semibold text-[#F4F3EF]">
                  {sceneCount}
                </span>
              </span>
              <span className="text-[#8C8B86]">
                Shot{' '}
                <span className="font-mono tabular-nums font-semibold text-[#F4F3EF]">
                  {activeShot ? `${activeShot.index}/${shotCount}` : shotCount}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenStoryboard}
              className="text-[11px] font-semibold text-[#E5B454] hover:text-[#F2BA59] cursor-pointer"
            >
              Buka Storyboard →
            </button>
          </div>

          {activeEpisode && (
            <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] px-3 py-2 space-y-1">
              <div className="text-[11px] text-[#8C8B86] truncate">
                Cue Aktif:{' '}
                <span className="text-[#F4F3EF]">
                  {activeSubtitle?.cue
                    ? `[${activeSubtitle.cue.speakerName}] ${activeSubtitle.cue.text}`
                    : 'Tidak ada cue pada posisi waktu ini'}
                </span>
              </div>
              <div className="text-[11px] text-[#8C8B86]">
                Subtitle Layar:{' '}
                <span className="font-mono text-[#FFFFFF]">
                  {activeSubtitle?.displayText || '—'}
                </span>
              </div>
            </div>
          )}

          {activeEpisode && mixer && (
            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateActiveEpisode((prev) => ({
                      ...prev,
                      audioStudio: {
                        ...prev.audioStudio,
                        mixer: {
                          ...prev.audioStudio.mixer,
                          masterMuted: !prev.audioStudio.mixer.masterMuted,
                        },
                      },
                    }))
                  }
                  aria-label="Master Mute"
                  className={`min-h-[34px] px-2 rounded border inline-flex items-center gap-1 cursor-pointer ${
                    mixer.masterMuted
                      ? 'border-[#F87171] text-[#F87171]'
                      : 'border-[#26262E] text-[#F4F3EF]'
                  }`}
                >
                  {mixer.masterMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#E5B454]" />
                  )}
                  <span className="font-mono text-[10px]">
                    {Math.round(mixer.masterVolume * 100)}%
                  </span>
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={mixer.masterVolume}
                  onChange={(e) =>
                    onUpdateActiveEpisode((prev) => ({
                      ...prev,
                      audioStudio: {
                        ...prev.audioStudio,
                        mixer: {
                          ...prev.audioStudio.mixer,
                          masterVolume: Number(e.target.value),
                        },
                      },
                    }))
                  }
                  aria-label="Master Volume"
                  className="w-20 accent-[#E5B454]"
                />
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateActiveEpisode((prev) => ({
                      ...prev,
                      audioStudio: {
                        ...prev.audioStudio,
                        mixer: {
                          ...prev.audioStudio.mixer,
                          voMuted: !prev.audioStudio.mixer.voMuted,
                        },
                      },
                    }))
                  }
                  className={`min-h-[32px] px-2 rounded border font-mono text-[10px] cursor-pointer ${
                    mixer.voMuted
                      ? 'border-[#F87171]/60 text-[#F87171]'
                      : 'border-[#26262E] text-[#4ADE80]'
                  }`}
                >
                  VO
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateActiveEpisode((prev) => ({
                      ...prev,
                      audioStudio: {
                        ...prev.audioStudio,
                        mixer: {
                          ...prev.audioStudio.mixer,
                          bgmMuted: !prev.audioStudio.mixer.bgmMuted,
                        },
                      },
                    }))
                  }
                  className={`min-h-[32px] px-2 rounded border font-mono text-[10px] cursor-pointer ${
                    mixer.bgmMuted
                      ? 'border-[#F87171]/60 text-[#F87171]'
                      : 'border-[#26262E] text-[#4ADE80]'
                  }`}
                >
                  BGM
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateActiveEpisode((prev) => ({
                      ...prev,
                      audioStudio: {
                        ...prev.audioStudio,
                        mixer: {
                          ...prev.audioStudio.mixer,
                          sfxMuted: !prev.audioStudio.mixer.sfxMuted,
                        },
                      },
                    }))
                  }
                  className={`min-h-[32px] px-2 rounded border font-mono text-[10px] cursor-pointer ${
                    mixer.sfxMuted
                      ? 'border-[#F87171]/60 text-[#F87171]'
                      : 'border-[#26262E] text-[#4ADE80]'
                  }`}
                >
                  SFX
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateActiveEpisode((prev) => ({
                      ...prev,
                      subtitleConfig: {
                        ...prev.subtitleConfig,
                        showNarration: !(
                          prev.subtitleConfig.showNarration || prev.subtitleConfig.showDialogue
                        ),
                        showDialogue: !(
                          prev.subtitleConfig.showNarration || prev.subtitleConfig.showDialogue
                        ),
                      },
                    }))
                  }
                  className={`min-h-[32px] px-2 rounded border font-mono text-[10px] cursor-pointer ${
                    subtitleStyle.showNarration || subtitleStyle.showDialogue
                      ? 'border-[#26262E] text-[#FFFFFF]'
                      : 'border-[#F87171]/60 text-[#F87171]'
                  }`}
                >
                  Sub
                </button>
              </div>
            </div>
          )}

          {audioNotice && (
            <p className="text-[11px] text-[#F2BA59]">{audioNotice}</p>
          )}
        </div>

        {/* 7. Collapsible Production Accordions */}
        <div className="space-y-2.5 pb-4">
          {/* Manajemen Episode (P1.4 ACTIVE) */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordions.episodes}
              onClick={() => toggleAccordion('episodes')}
              className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#1A1A22] transition-colors cursor-pointer"
            >
              <span className="text-xs sm:text-sm font-semibold text-[#F8F7F4] truncate">
                Manajemen Episode
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] text-[#4ADE80]">P1.4 Aktif</span>
                {openAccordions.episodes ? (
                  <ChevronUp className="w-4 h-4 text-[#8C8B86]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#8C8B86]" />
                )}
              </span>
            </button>
            {openAccordions.episodes && (
              <EpisodeManagementPanel
                activeEpisode={activeEpisode}
                episodes={episodes}
                saveState={saveState}
                saveError={saveError}
                filePersistenceSupported={filePersistenceSupported}
                busy={episodeBusy}
                notice={episodeNotice}
                error={episodeError}
                pendingImport={pendingImport}
                onRetrySave={onRetrySave}
                onCreateEpisode={onCreateEpisode}
                onDuplicateEpisode={onDuplicateEpisode}
                onRenameEpisode={onRenameEpisode}
                onResetEpisode={onResetEpisode}
                onDeleteEpisode={onDeleteEpisode}
                onExportEpisodeJson={onExportEpisodeJson}
                onSelectImportJsonFile={onSelectImportJsonFile}
                onExportEpisodeZip={onExportEpisodeZip}
                onSelectImportZipFile={onSelectImportZipFile}
                onConfirmImport={onConfirmImport}
                onCancelImport={onCancelImport}
              />
            )}
          </div>

          {/* Timeline Produksi (P1.5 ACTIVE) */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordions.timeline}
              onClick={() => toggleAccordion('timeline')}
              className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#1A1A22] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0 text-xs sm:text-sm font-semibold text-[#F8F7F4]">
                <Sliders className="w-4 h-4 text-[#E5B454] shrink-0" />
                <span className="truncate">Timeline Produksi</span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] text-[#4ADE80]">P1.5 Aktif</span>
                {openAccordions.timeline ? (
                  <ChevronUp className="w-4 h-4 text-[#8C8B86]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#8C8B86]" />
                )}
              </span>
            </button>
            {openAccordions.timeline && (
              <TimelineTrackPanel
                episode={activeEpisode}
                playheadSec={playheadSec}
                onSeek={handleSeek}
                onUpdateEpisode={onUpdateActiveEpisode}
                onOpenStoryboard={onOpenStoryboard}
              />
            )}
          </div>

          {/* Audio Studio - VO, BGM, SFX (P1.5 ACTIVE) */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordions.audio}
              onClick={() => toggleAccordion('audio')}
              className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#1A1A22] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0 text-xs sm:text-sm font-semibold text-[#F8F7F4]">
                <Volume2 className="w-4 h-4 text-[#E5B454] shrink-0" />
                <span className="truncate">Audio Studio — VO, BGM, SFX</span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] text-[#4ADE80]">P1.5 Aktif</span>
                {openAccordions.audio ? (
                  <ChevronUp className="w-4 h-4 text-[#8C8B86]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#8C8B86]" />
                )}
              </span>
            </button>
            {openAccordions.audio && (
              <AudioStudioPanel
                episode={activeEpisode}
                playheadSec={playheadSec}
                auditioningMediaId={auditioningMediaId}
                onAuditionMedia={(mediaId, vol) => {
                  setIsPlaying(false);
                  setAudioNotice(null);
                  setAuditioningMediaId(mediaId);
                  void audioControllerRef.current?.auditionMedia(mediaId, vol ?? 0.85, (msg) => {
                    setAudioNotice(msg);
                    setAuditioningMediaId(null);
                  });
                }}
                onStopAudition={() => {
                  audioControllerRef.current?.stopAudition();
                  setAuditioningMediaId(null);
                }}
                onUpdateEpisode={onUpdateActiveEpisode}
              />
            )}
          </div>

          {/* Pengaturan Subtitle (P1.5 ACTIVE) */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordions.subtitle}
              onClick={() => toggleAccordion('subtitle')}
              className="w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#1A1A22] transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 min-w-0 text-xs sm:text-sm font-semibold text-[#F8F7F4]">
                <Subtitles className="w-4 h-4 text-[#E5B454] shrink-0" />
                <span className="truncate">Pengaturan Subtitle</span>
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="font-mono text-[11px] text-[#4ADE80]">P1.5 Aktif</span>
                {openAccordions.subtitle ? (
                  <ChevronUp className="w-4 h-4 text-[#8C8B86]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#8C8B86]" />
                )}
              </span>
            </button>
            {openAccordions.subtitle && (
              <SubtitleSettingsPanel
                subtitleConfig={subtitleStyle}
                episodeTitle={activeEpisode?.title}
                onChange={(nextSub) =>
                  onUpdateActiveEpisode((prev) => ({ ...prev, subtitleConfig: nextSub }))
                }
                onResetDefault={() =>
                  onUpdateActiveEpisode((prev) => ({
                    ...prev,
                    subtitleConfig: { ...PERMANENT_SUBTITLE_STANDARD },
                  }))
                }
              />
            )}
          </div>
        </div>
      </div>

      {/* Honest In-App Fullscreen Fallback Overlay */}
      {fullscreenMode === 'fallback' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Layar penuh dalam aplikasi Pemutar 9:16"
          className="fixed inset-0 z-50 bg-[#0B0B0D] flex flex-col p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="w-full flex items-center justify-between gap-2 pb-2 shrink-0">
            <span className="text-xs font-mono text-[#E5B454] truncate">
              Tampilan Penuh Dalam Aplikasi (Fallback) · 9:16
            </span>
            <button
              type="button"
              onClick={() => void exitFullscreen()}
              className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#131318] text-xs font-semibold text-[#F4F3EF] hover:border-[#E5B454] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Keluar</span>
            </button>
          </div>
          <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
            {renderPreviewCanvas(true)}
          </div>
        </div>
      )}
    </section>
  );
}
