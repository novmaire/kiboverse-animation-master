import {
  DEFAULT_AUDIO_MIXER_STATE,
  type AudioAssetRole,
  type BgmTrackItem,
  type EpisodeAudioAssetMeta,
  type EpisodeAudioStudioState,
  type KiboverseEpisodeRecord,
  type MultiVoiceSpeakerTrack,
  type SfxCueItem,
} from '../types/productionLayout';
import {
  computeArrayBufferSha256,
  generateUniqueEntityId,
  getEpisodeMediaBinary,
  saveEpisodeMediaBinary,
} from './episodeStorage';

const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.webm'];

function looksLikeSupportedAudioBytes(bytes: Uint8Array, fileName: string): boolean {
  if (bytes.byteLength < 16) return false;
  const textSample = new TextDecoder().decode(bytes.subarray(0, 48)).trimStart().toLowerCase();
  if (
    textSample.startsWith('<!doctype') ||
    textSample.startsWith('<html') ||
    textSample.startsWith('{') ||
    textSample.startsWith('pk')
  ) {
    return false;
  }
  const lower = fileName.toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

async function decodeRealAudioMetadata(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<{
  durationSec: number;
  sampleRate: number | null;
  waveformPeaks: number[] | null;
}> {
  const Ctx =
    typeof window !== 'undefined'
      ? (window.AudioContext ||
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;

  if (Ctx) {
    let ctx: AudioContext | null = null;
    try {
      ctx = new Ctx();
      const decoded = await ctx.decodeAudioData(buffer.slice(0));
      const channel = decoded.getChannelData(0);
      const bars = 64;
      const step = Math.max(1, Math.floor(channel.length / bars));
      const peaks: number[] = [];
      for (let i = 0; i < bars; i += 1) {
        const start = i * step;
        const end = Math.min(channel.length, start + step);
        let maxAbs = 0;
        for (let j = start; j < end; j += 1) {
          const a = Math.abs(channel[j]);
          if (a > maxAbs) maxAbs = a;
        }
        peaks.push(Number(Math.min(1, maxAbs).toFixed(3)));
      }
      return {
        durationSec: Number((decoded.duration || 0).toFixed(3)),
        sampleRate: decoded.sampleRate || null,
        waveformPeaks: peaks,
      };
    } catch {
      // Fallback below to <audio> element metadata duration without generating fake waveform peaks
    } finally {
      if (ctx) {
        await ctx.close().catch(() => {});
      }
    }
  }

  if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
    const blob = new Blob([buffer], { type: mimeType || 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    try {
      const durationSec = await new Promise<number>((resolve) => {
        const audio = document.createElement('audio');
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
          const d = Number.isFinite(audio.duration) ? audio.duration : 0;
          resolve(Number(Math.max(0, d).toFixed(3)));
        };
        audio.onerror = () => resolve(0);
        audio.src = url;
      });
      return { durationSec, sampleRate: null, waveformPeaks: null };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return { durationSec: 0, sampleRate: null, waveformPeaks: null };
}

export async function ingestLocalAudioFile(
  file: File,
  role: AudioAssetRole,
  episodeId: string,
  catalogId?: string | null
): Promise<
  | { ok: true; meta: EpisodeAudioAssetMeta }
  | { ok: false; error: string }
> {
  if (!file) {
    return { ok: false, error: 'Tidak ada file audio yang dipilih.' };
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    return { ok: false, error: `File "${file.name}" kosong.` };
  }
  if (!looksLikeSupportedAudioBytes(bytes, file.name)) {
    return {
      ok: false,
      error: `Format "${file.name}" tidak didukung. Gunakan file audio lokal MP3, WAV, M4A, OGG, AAC, atau FLAC.`,
    };
  }

  const mimeType =
    file.type && file.type.startsWith('audio/')
      ? file.type
      : file.name.toLowerCase().endsWith('.wav')
      ? 'audio/wav'
      : file.name.toLowerCase().endsWith('.m4a')
      ? 'audio/mp4'
      : file.name.toLowerCase().endsWith('.ogg')
      ? 'audio/ogg'
      : 'audio/mpeg';

  const [sha256, decodedMeta] = await Promise.all([
    computeArrayBufferSha256(buffer.slice(0)),
    decodeRealAudioMetadata(buffer, mimeType),
  ]);

  const mediaId = generateUniqueEntityId('media');
  await saveEpisodeMediaBinary({
    mediaId,
    episodeId,
    role,
    fileName: file.name,
    mimeType,
    buffer: buffer.slice(0),
    byteLength: buffer.byteLength,
    sha256,
    createdAt: Date.now(),
  });

  return {
    ok: true,
    meta: {
      mediaId,
      role,
      fileName: file.name,
      mimeType,
      byteLength: buffer.byteLength,
      sha256,
      durationSec: decodedMeta.durationSec,
      sampleRate: decodedMeta.sampleRate,
      waveformPeaks: decodedMeta.waveformPeaks,
      catalogId: catalogId ?? null,
      missingMedia: false,
      missingReason: null,
      createdAt: Date.now(),
    },
  };
}

export function createDefaultMultiVoiceSpeakers(): MultiVoiceSpeakerTrack[] {
  return [
    {
      speakerId: 'narrator',
      label: 'Narator (Dunia Aneh · Laki-laki)',
      roleType: 'narrator',
      voiceGender: 'male',
      order: 1,
      gapSec: 0.2,
      volume: 1.0,
      muted: false,
      mediaId: null,
      fadeInSec: 0,
      fadeOutSec: 0,
      startOffsetSec: 0,
    },
    {
      speakerId: 'cast_kibo',
      label: 'Kibo',
      roleType: 'kibo',
      voiceGender: 'male',
      order: 2,
      gapSec: 0.15,
      volume: 1.0,
      muted: false,
      mediaId: null,
      fadeInSec: 0,
      fadeOutSec: 0,
      startOffsetSec: 0,
    },
    {
      speakerId: 'cast_lumi',
      label: 'Lumi',
      roleType: 'lumi',
      voiceGender: 'female',
      order: 3,
      gapSec: 0.15,
      volume: 1.0,
      muted: false,
      mediaId: null,
      fadeInSec: 0,
      fadeOutSec: 0,
      startOffsetSec: 0,
    },
  ];
}

export function ensureDefaultMultiVoiceSpeakers(
  existing: MultiVoiceSpeakerTrack[]
): MultiVoiceSpeakerTrack[] {
  if (existing.length > 0) return existing;
  return createDefaultMultiVoiceSpeakers();
}

export function computeEffectiveMixerGain(
  studio: EpisodeAudioStudioState,
  channel: 'vo_narrator' | 'vo_dialogue' | 'bgm' | 'sfx'
): number {
  const m = studio.mixer ?? DEFAULT_AUDIO_MIXER_STATE;
  if (m.masterMuted || m.masterVolume <= 0) return 0;

  let busGain = 1;
  if (channel === 'vo_narrator') {
    if (m.voMuted || m.narratorMuted) return 0;
    busGain = m.voVolume * m.narratorVolume;
  } else if (channel === 'vo_dialogue') {
    if (m.voMuted || m.characterDialogueMuted) return 0;
    busGain = m.voVolume * m.characterDialogueVolume;
  } else if (channel === 'bgm') {
    if (m.bgmMuted) return 0;
    busGain = m.bgmVolume;
  } else {
    if (m.sfxMuted) return 0;
    busGain = m.sfxVolume;
  }
  return Math.max(0, Math.min(1, m.masterVolume * busGain));
}

export function isMediaAssetReferencedInAudioStudio(
  studio: EpisodeAudioStudioState,
  mediaId: string
): boolean {
  if (studio.singleVo.mediaId === mediaId) return true;
  if (studio.speakers.some((sp) => sp.mediaId === mediaId)) return true;
  if (Object.values(studio.cueVoMap).some((mid) => mid === mediaId)) return true;
  if (studio.bgmTracks.some((tr) => tr.mediaId === mediaId)) return true;
  if (studio.sfxCues.some((c) => c.mediaId === mediaId)) return true;
  return false;
}

/**
 * Deletes an SFX cue while intentionally preserving the underlying audio asset
 * whenever another cue (or even library asset slot) still references it.
 */
export function removeSfxCueKeepSharedAsset(
  studio: EpisodeAudioStudioState,
  cueId: string,
  options?: { pruneUnreferencedAsset?: boolean }
): { nextStudio: EpisodeAudioStudioState; removedMediaId: string | null } {
  const target = studio.sfxCues.find((c) => c.id === cueId);
  const nextCues = studio.sfxCues.filter((c) => c.id !== cueId);
  const nextStudio: EpisodeAudioStudioState = {
    ...studio,
    sfxCues: nextCues,
  };

  if (
    options?.pruneUnreferencedAsset &&
    target?.mediaId &&
    !isMediaAssetReferencedInAudioStudio(nextStudio, target.mediaId)
  ) {
    const nextMediaAssets = { ...nextStudio.mediaAssets };
    delete nextMediaAssets[target.mediaId];
    return {
      nextStudio: { ...nextStudio, mediaAssets: nextMediaAssets },
      removedMediaId: target.mediaId,
    };
  }

  return { nextStudio, removedMediaId: null };
}

export function computeEnvelopeMultiplier(
  elapsedInTrackSec: number,
  trackDurationSec: number,
  fadeInSec: number,
  fadeOutSec: number
): number {
  let factor = 1;
  if (fadeInSec > 0 && elapsedInTrackSec < fadeInSec) {
    factor = Math.min(factor, Math.max(0, elapsedInTrackSec / fadeInSec));
  }
  if (fadeOutSec > 0 && trackDurationSec > 0) {
    const remaining = trackDurationSec - elapsedInTrackSec;
    if (remaining < fadeOutSec) {
      factor = Math.min(factor, Math.max(0, remaining / fadeOutSec));
    }
  }
  return Math.max(0, Math.min(1, factor));
}

/**
 * Browser audio audition & timeline playback controller.
 * Releases all HTMLAudio instances and ObjectURLs cleanly when stopping or switching episodes.
 * Strictly preserves original VO tempo & pitch (playbackRate = 1) during audition.
 */
export class EpisodeAudioPlayerController {
  private urlCache = new Map<string, string>();
  private loadingPromises = new Map<string, Promise<string | null>>();
  private auditionAudio: HTMLAudioElement | null = null;
  private auditionMediaId: string | null = null;
  private activeTimelinePlayers = new Map<string, HTMLAudioElement>();
  private triggeredSfxKeys = new Set<string>();
  private onAuditionEndedCallback: (() => void) | null = null;

  public setOnAuditionEnded(cb: (() => void) | null): void {
    this.onAuditionEndedCallback = cb;
  }

  public getActiveAuditionMediaId(): string | null {
    return this.auditionMediaId;
  }

  private async resolveObjectUrl(mediaId: string): Promise<string | null> {
    if (typeof URL === 'undefined' || typeof Blob === 'undefined') return null;
    const cached = this.urlCache.get(mediaId);
    if (cached) return cached;

    const inflight = this.loadingPromises.get(mediaId);
    if (inflight) return inflight;

    const p = (async () => {
      const bin = await getEpisodeMediaBinary(mediaId);
      if (!bin || !bin.buffer || bin.buffer.byteLength === 0) return null;
      const url = URL.createObjectURL(new Blob([bin.buffer], { type: bin.mimeType || 'audio/mpeg' }));
      this.urlCache.set(mediaId, url);
      return url;
    })().finally(() => {
      this.loadingPromises.delete(mediaId);
    });

    this.loadingPromises.set(mediaId, p);
    return p;
  }

  public async auditionMedia(
    mediaId: string,
    volume = 0.85,
    onError?: (msg: string) => void
  ): Promise<boolean> {
    if (typeof Audio === 'undefined') return false;
    if (this.auditionMediaId === mediaId && this.auditionAudio && !this.auditionAudio.paused) {
      this.stopAudition();
      return false;
    }
    this.stopAudition();
    const url = await this.resolveObjectUrl(mediaId);
    if (!url) {
      onError?.('File audio tidak ditemukan di IndexedDB atau gagal dimuat.');
      return false;
    }
    const audio = new Audio(url);
    audio.volume = Math.max(0, Math.min(1, volume));
    audio.playbackRate = 1; // Keep original VO/BGM/SFX pitch & tempo intact
    this.auditionAudio = audio;
    this.auditionMediaId = mediaId;
    audio.onended = () => {
      if (this.auditionAudio === audio) {
        this.auditionAudio = null;
        this.auditionMediaId = null;
        this.onAuditionEndedCallback?.();
      }
    };
    audio.onerror = () => {
      if (this.auditionAudio === audio) {
        this.auditionAudio = null;
        this.auditionMediaId = null;
        onError?.('Gagal memutar file audio (codec tidak didukung browser ini).');
      }
    };
    try {
      await audio.play();
      return true;
    } catch {
      this.stopAudition();
      onError?.('Browser memblokir autoplay; klik tombol Preview sekali lagi.');
      return false;
    }
  }

  public stopAudition(): void {
    if (this.auditionAudio) {
      try {
        this.auditionAudio.pause();
        this.auditionAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.auditionAudio = null;
    }
    this.auditionMediaId = null;
  }

  public resetTimelinePlayback(): void {
    for (const audio of this.activeTimelinePlayers.values()) {
      try {
        audio.pause();
      } catch {
        // ignore
      }
    }
    this.activeTimelinePlayers.clear();
    this.triggeredSfxKeys.clear();
  }

  public syncTimeline(
    episode: KiboverseEpisodeRecord | null,
    playheadSec: number,
    isPlaying: boolean
  ): void {
    if (!isPlaying || !episode || typeof Audio === 'undefined') {
      this.resetTimelinePlayback();
      return;
    }

    const studio = episode.audioStudio;
    const wanted = new Map<
      string,
      { mediaId: string; seekSec: number; gain: number; loop: boolean }
    >();

    // 1. Single VO
    if (studio.voMode === 'single' && studio.singleVo.mediaId && !studio.singleVo.muted) {
      const meta = studio.mediaAssets[studio.singleVo.mediaId];
      const dur = meta?.durationSec || 0;
      const offset = studio.singleVo.startOffsetSec || 0;
      if (playheadSec >= offset && (dur <= 0 || playheadSec <= offset + dur)) {
        const gain =
          computeEffectiveMixerGain(studio, 'vo_narrator') *
          studio.singleVo.volume *
          computeEnvelopeMultiplier(
            playheadSec - offset,
            dur,
            studio.singleVo.fadeInSec,
            studio.singleVo.fadeOutSec
          );
        wanted.set('single_vo', {
          mediaId: studio.singleVo.mediaId,
          seekSec: Math.max(0, playheadSec - offset),
          gain,
          loop: false,
        });
      }
    }

    // 2. Multi-Voice Cast (per-cue VO takes precedence, else speaker track)
    if (studio.voMode === 'multi_voice') {
      const activeCue = episode.cues.find(
        (c) => playheadSec >= c.startSec && playheadSec <= c.endSec
      );
      if (activeCue) {
        const mappedMediaId = studio.cueVoMap[activeCue.id] ?? activeCue.voAssetId;
        const speaker = studio.speakers.find((sp) => sp.speakerId === activeCue.speakerId);
        const mediaId = mappedMediaId || speaker?.mediaId || null;
        if (mediaId && !speaker?.muted) {
          const channel = activeCue.kind === 'narration' ? 'vo_narrator' : 'vo_dialogue';
          const spVol = speaker ? speaker.volume : 1;
          const gain =
            computeEffectiveMixerGain(studio, channel) *
            spVol *
            computeEnvelopeMultiplier(
              playheadSec - activeCue.startSec,
              activeCue.endSec - activeCue.startSec,
              speaker?.fadeInSec ?? 0,
              speaker?.fadeOutSec ?? 0
            );
          wanted.set(`cue_vo_${activeCue.id}`, {
            mediaId,
            seekSec: Math.max(0, playheadSec - activeCue.startSec),
            gain,
            loop: false,
          });
        }
      }
    }

    // 3. BGM Tracks
    for (const track of studio.bgmTracks) {
      if (!track.mediaId || track.muted) continue;
      const elapsed = playheadSec - (track.startSec || 0);
      if (elapsed < 0) continue;
      const trackDur = track.durationSec || episode.durationSec || 0;
      if (!track.loop && trackDur > 0 && elapsed > trackDur) continue;
      const env = computeEnvelopeMultiplier(
        elapsed,
        track.loop ? Math.max(episode.durationSec, trackDur) : trackDur,
        track.fadeInSec,
        track.fadeOutSec
      );
      const gain = computeEffectiveMixerGain(studio, 'bgm') * track.volume * env;
      const metaDur = studio.mediaAssets[track.mediaId]?.durationSec || trackDur || 60;
      const seekSec = track.loop && metaDur > 0 ? (elapsed + (track.offsetSec || 0)) % metaDur : elapsed + (track.offsetSec || 0);
      wanted.set(`bgm_${track.id}`, {
        mediaId: track.mediaId,
        seekSec: Math.max(0, seekSec),
        gain,
        loop: track.loop,
      });
    }

    // Stop tracks no longer active at playhead
    for (const [key, audio] of this.activeTimelinePlayers.entries()) {
      if (!wanted.has(key)) {
        try {
          audio.pause();
        } catch {
          // ignore
        }
        this.activeTimelinePlayers.delete(key);
      }
    }

    // Start or update active tracks
    for (const [key, spec] of wanted.entries()) {
      const existing = this.activeTimelinePlayers.get(key);
      if (existing) {
        existing.volume = Math.max(0, Math.min(1, spec.gain));
        if (Math.abs(existing.currentTime - spec.seekSec) > 0.45) {
          existing.currentTime = spec.seekSec;
        }
        if (existing.paused) {
          void existing.play().catch(() => {});
        }
      } else {
        void this.resolveObjectUrl(spec.mediaId).then((url) => {
          if (!url || this.activeTimelinePlayers.has(key)) return;
          const a = new Audio(url);
          a.loop = spec.loop;
          a.volume = Math.max(0, Math.min(1, spec.gain));
          a.playbackRate = 1;
          a.currentTime = spec.seekSec;
          this.activeTimelinePlayers.set(key, a);
          void a.play().catch(() => {});
        });
      }
    }

    // 4. SFX Cues (one-shot trigger when crossing cue.startSec)
    for (const cue of studio.sfxCues) {
      if (!cue.mediaId || cue.muted) continue;
      const diff = playheadSec - cue.startSec;
      const trigKey = `${cue.id}_${cue.startSec}`;
      if (diff >= 0 && diff <= 0.25 && !this.triggeredSfxKeys.has(trigKey)) {
        this.triggeredSfxKeys.add(trigKey);
        const sfxGain = Math.min(1, computeEffectiveMixerGain(studio, 'sfx') * cue.gain);
        if (sfxGain <= 0) continue;
        void this.resolveObjectUrl(cue.mediaId).then((url) => {
          if (!url) return;
          const a = new Audio(url);
          a.volume = Math.max(0, Math.min(1, sfxGain));
          a.playbackRate = 1;
          void a.play().catch(() => {});
        });
      } else if (diff < -0.1) {
        this.triggeredSfxKeys.delete(trigKey);
      }
    }
  }

  public stopAndReleaseAll(): void {
    this.stopAudition();
    this.resetTimelinePlayback();
    for (const url of this.urlCache.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    this.urlCache.clear();
  }
}

export function buildBgmTrackFromCatalog(
  genreId: string,
  title: string,
  sceneId?: string | null,
  durationSec = 15
): BgmTrackItem {
  return {
    id: generateUniqueEntityId('bgm'),
    title,
    genreId,
    mediaId: null,
    sceneId: sceneId ?? null,
    loop: true,
    volume: 0.2,
    muted: false,
    startSec: 0,
    offsetSec: 0,
    durationSec: Math.max(1, durationSec),
    fadeInSec: 0.5,
    fadeOutSec: 0.5,
    missingMedia: true,
  };
}

export function buildSfxCueFromPlayhead(
  label: string,
  mediaId: string | null,
  playheadSec: number,
  durationSec = 1.5,
  catalogId?: string | null
): SfxCueItem {
  return {
    id: generateUniqueEntityId('sfx'),
    catalogId: catalogId ?? null,
    label,
    mediaId,
    startSec: Number(Math.max(0, playheadSec).toFixed(3)),
    durationSec: Math.max(0.2, Number(durationSec.toFixed(3))),
    gain: 1,
    muted: false,
    missingMedia: !mediaId,
  };
}
