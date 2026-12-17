import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  ImagePlus,
  RotateCcw,
  Share2,
  Sparkles,
  Type,
} from 'lucide-react';
import {
  computeArrayBufferSha256,
  generateUniqueEntityId,
  getEpisodeMediaBinary,
  saveEpisodeMediaBinary,
} from '../studio/episodeStorage';
import {
  formatSocialCaptionForClipboard,
  generateSocialCaptionsForEpisode,
  stripLegacy2dReferences,
} from '../studio/socialCaptionGenerator';
import {
  formatTimecodeMs,
  INITIAL_COVER_DRAFT,
  type CoverDraftState,
  type CoverSlotConfig,
  type CoverTemplateMode,
  type KiboverseEpisodeRecord,
  type SocialCaptionsState,
  type SocialPlatformKey,
} from '../types/productionLayout';

interface SampulViewProps {
  activeEpisode: KiboverseEpisodeRecord | null;
  draft: CoverDraftState;
  socialCaptions: SocialCaptionsState;
  onChangeDraft: (next: CoverDraftState) => void;
  onChangeSocialCaptions: (next: SocialCaptionsState) => void;
}

const VALID_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function validateImageMagic(bytes: Uint8Array, fileName: string): Promise<string | null> {
  if (bytes.byteLength < 12) return 'File gambar kosong atau rusak.';
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isPng) return null;
  if (isJpg) return null;
  if (isWebp) return null;
  return `File "${fileName}" bukan gambar PNG, JPG, atau WEBP yang valid.`;
}

export function SampulView({
  activeEpisode,
  draft,
  socialCaptions,
  onChangeDraft,
  onChangeSocialCaptions,
}: SampulViewProps) {
  const [platformTab, setPlatformTab] = useState<SocialPlatformKey>('facebook');
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [missingMediaIds, setMissingMediaIds] = useState<Record<string, boolean>>({});
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [copiedPlatform, setCopiedPlatform] = useState<SocialPlatformKey | null>(null);

  const trackedMediaIds = useMemo(() => {
    const ids = new Set<string>();
    if (draft.singleSlot.mediaId) ids.add(draft.singleSlot.mediaId);
    for (const sl of draft.collageSlots) {
      if (sl.mediaId) ids.add(sl.mediaId);
    }
    return Array.from(ids);
  }, [draft.singleSlot.mediaId, draft.collageSlots]);

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];

    void (async () => {
      const nextMap: Record<string, string> = {};
      const nextMissing: Record<string, boolean> = {};
      for (const mid of trackedMediaIds) {
        const bin = await getEpisodeMediaBinary(mid);
        if (cancelled) {
          for (const u of createdUrls) URL.revokeObjectURL(u);
          return;
        }
        if (bin && bin.buffer && bin.buffer.byteLength > 0) {
          const url = URL.createObjectURL(
            new Blob([bin.buffer], { type: bin.mimeType || 'image/png' })
          );
          createdUrls.push(url);
          nextMap[mid] = url;
        } else {
          nextMissing[mid] = true;
        }
      }
      if (!cancelled) {
        setImageUrls(nextMap);
        setMissingMediaIds(nextMissing);
      }
    })();

    return () => {
      cancelled = true;
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [activeEpisode?.episodeId, trackedMediaIds]);

  const displayTitle = stripLegacy2dReferences(draft.title.trim()) || 'Judul Cerita';
  const displaySubtitle =
    stripLegacy2dReferences(draft.goldSubtitle.trim()) || 'Subjudul Episode';
  const displayTagline = stripLegacy2dReferences(draft.tagline.trim());

  const titleFontFamily =
    draft.titleFont === 'Plus Jakarta Sans'
      ? '"Plus Jakarta Sans", sans-serif'
      : '"Fraunces", serif';
  const titleFontPx = Math.round((76 * Math.max(50, Math.min(200, draft.titleSizePercent))) / 100);
  const subtitleFontPx = Math.round(
    (40 * Math.max(50, Math.min(200, draft.subtitleSizePercent))) / 100
  );
  const textX = Math.round((1080 * Math.max(10, Math.min(90, draft.textPosXPercent))) / 100);
  const textY = Math.round((1920 * Math.max(15, Math.min(85, draft.textPosYPercent))) / 100);

  const episodeShots = useMemo(
    () =>
      (activeEpisode?.scenes ?? []).flatMap((sc) =>
        sc.shots.map((sh) => ({
          id: sh.id,
          label: `${sc.order}.${sh.order ?? 1} ${sh.title}`,
          startSec: sh.startSec ?? 0,
        }))
      ),
    [activeEpisode?.scenes]
  );

  const maxEpisodeDuration = Math.max(0, activeEpisode?.durationSec ?? 0);

  const handleUploadSlotImage = async (
    slotTarget: 'single' | 0 | 1 | 2,
    file: File
  ) => {
    setStatusError(null);
    setStatusNotice(null);
    if (!activeEpisode) {
      setStatusError('Pilih atau buat episode aktif terlebih dahulu sebelum mengunggah gambar sampul.');
      return;
    }
    const lower = file.name.toLowerCase();
    if (
      file.type &&
      !VALID_IMAGE_TYPES.has(file.type) &&
      !/\.(png|jpe?g|webp)$/i.test(lower)
    ) {
      setStatusError('Format gambar tidak didukung. Gunakan PNG, JPG, atau WEBP.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const magicErr = await validateImageMagic(bytes, file.name);
      if (magicErr) {
        setStatusError(magicErr);
        return;
      }
      const mimeType =
        file.type && VALID_IMAGE_TYPES.has(file.type)
          ? file.type
          : lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';

      const sha256 = await computeArrayBufferSha256(buffer.slice(0));
      const mediaId = generateUniqueEntityId('cover');
      await saveEpisodeMediaBinary({
        mediaId,
        episodeId: activeEpisode.episodeId,
        role: 'cover_image',
        fileName: file.name,
        mimeType,
        buffer: buffer.slice(0),
        byteLength: buffer.byteLength,
        sha256,
        createdAt: Date.now(),
      });

      const updatedSlot: CoverSlotConfig = {
        sourceType: 'upload_image',
        timecodeSec: 0,
        mediaId,
        fileName: file.name,
        missingMedia: false,
      };

      if (slotTarget === 'single') {
        onChangeDraft({ ...draft, singleSlot: updatedSlot });
      } else {
        const nextCollage: [CoverSlotConfig, CoverSlotConfig, CoverSlotConfig] = [
          draft.collageSlots[0],
          draft.collageSlots[1],
          draft.collageSlots[2],
        ];
        nextCollage[slotTarget] = updatedSlot;
        onChangeDraft({ ...draft, collageSlots: nextCollage });
      }

      setStatusNotice(`Gambar sampul "${file.name}" disimpan ke episode aktif.`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal menyimpan gambar sampul.');
    }
  };

  const updateSlotConfig = (
    slotTarget: 'single' | 0 | 1 | 2,
    patch: Partial<CoverSlotConfig>
  ) => {
    if (slotTarget === 'single') {
      onChangeDraft({ ...draft, singleSlot: { ...draft.singleSlot, ...patch } });
    } else {
      const nextCollage: [CoverSlotConfig, CoverSlotConfig, CoverSlotConfig] = [
        draft.collageSlots[0],
        draft.collageSlots[1],
        draft.collageSlots[2],
      ];
      nextCollage[slotTarget] = { ...nextCollage[slotTarget], ...patch };
      onChangeDraft({ ...draft, collageSlots: nextCollage });
    }
  };

  const activeCaption = socialCaptions[platformTab];
  const clipboardPreviewText = formatSocialCaptionForClipboard(activeCaption);

  const handleCopyCaption = async () => {
    if (!clipboardPreviewText) {
      setStatusError('Caption masih kosong.');
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clipboardPreviewText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = clipboardPreviewText;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedPlatform(platformTab);
      setStatusError(null);
      setStatusNotice(`Caption ${platformTab.toUpperCase()} disalin ke clipboard.`);
      window.setTimeout(() => setCopiedPlatform(null), 2000);
    } catch {
      setStatusError('Clipboard diblokir browser; salin teks secara manual dari kolom preview.');
    }
  };

  const renderSlotEditorRow = (
    label: string,
    slotTarget: 'single' | 0 | 1 | 2,
    slot: CoverSlotConfig
  ) => {
    const hasMissing = Boolean(slot.mediaId && (slot.missingMedia || missingMediaIds[slot.mediaId]));

    return (
      <div
        key={String(slotTarget)}
        className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-2 text-xs"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold text-[#F8F7F4]">{label}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                updateSlotConfig(slotTarget, { sourceType: 'episode_frame', missingMedia: false })
              }
              className={`min-h-[30px] px-2 rounded border text-[11px] font-medium cursor-pointer ${
                slot.sourceType === 'episode_frame'
                  ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                  : 'bg-[#131318] text-[#F4F3EF] border-[#26262E]'
              }`}
            >
              Frame Timecode
            </button>
            <label className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#131318] hover:border-[#E5B454] text-[11px] font-medium text-[#E5B454] inline-flex items-center gap-1 cursor-pointer">
              <ImagePlus className="w-3 h-3" />
              <span>Upload Gambar</span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadSlotImage(slotTarget, f);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {slot.sourceType === 'episode_frame' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#8C8B86] mb-0.5">
                Timecode Frame (detik · maks {maxEpisodeDuration.toFixed(1)}s)
              </label>
              <input
                type="number"
                min={0}
                step={0.1}
                value={slot.timecodeSec}
                onChange={(e) =>
                  updateSlotConfig(slotTarget, {
                    timecodeSec: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#8C8B86] mb-0.5">Pilih Shot Episode</label>
              <select
                value=""
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updateSlotConfig(slotTarget, { sourceType: 'episode_frame', timecodeSec: sec });
                  }
                }}
                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
              >
                <option value="">{episodeShots.length > 0 ? 'Pilih timecode shot...' : 'Belum ada shot'}</option>
                {episodeShots.map((s) => (
                  <option key={s.id} value={s.startSec}>
                    {formatTimecodeMs(s.startSec)} — {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {slot.sourceType === 'upload_image' && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className={hasMissing ? 'text-[#F87171]' : 'text-[#4ADE80]'}>
              {hasMissing
                ? `Gambar "${slot.fileName || slot.mediaId}" hilang — unggah ulang atau Restore ZIP.`
                : `Gambar aktif: ${slot.fileName || slot.mediaId}`}
            </span>
            <button
              type="button"
              onClick={() =>
                updateSlotConfig(slotTarget, {
                  sourceType: 'none',
                  mediaId: null,
                  fileName: null,
                  missingMedia: false,
                })
              }
              className="text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
            >
              Lepas
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderSvgCoverBackground = () => {
    if (draft.templateMode === 'collage_3') {
      const bandHeight = 1920 / 3;
      return draft.collageSlots.map((slot, idx) => {
        const y = idx * bandHeight;
        const url = slot.mediaId ? imageUrls[slot.mediaId] : null;
        return (
          <g key={idx}>
            <rect x={0} y={y} width={1080} height={bandHeight - 4} fill="#131318" />
            {url ? (
              <image
                href={url}
                x={0}
                y={y}
                width={1080}
                height={bandHeight - 4}
                preserveAspectRatio="xMidYMid slice"
              />
            ) : (
              <text
                x={540}
                y={y + bandHeight / 2}
                textAnchor="middle"
                fill="#8C8B86"
                fontFamily='"JetBrains Mono", monospace'
                fontSize={26}
              >
                {slot.sourceType === 'episode_frame'
                  ? `ADEGAN ${idx + 1} · TC ${formatTimecodeMs(slot.timecodeSec)} (Frame 3D P3)`
                  : `KOLASE ADEGAN ${idx + 1}`}
              </text>
            )}
            <line x1={0} y1={y + bandHeight - 2} x2={1080} y2={y + bandHeight - 2} stroke="#26262E" strokeWidth={4} />
          </g>
        );
      });
    }

    const singleUrl = draft.singleSlot.mediaId ? imageUrls[draft.singleSlot.mediaId] : null;
    if (singleUrl) {
      return (
        <image
          href={singleUrl}
          x={0}
          y={0}
          width={1080}
          height={1920}
          preserveAspectRatio="xMidYMid slice"
        />
      );
    }

    if (draft.singleSlot.sourceType === 'episode_frame') {
      return (
        <text
          x={540}
          y={460}
          textAnchor="middle"
          fill="#8C8B86"
          fontFamily='"JetBrains Mono", monospace'
          fontSize={28}
        >
          {`FRAME EPISODE · TC ${formatTimecodeMs(draft.singleSlot.timecodeSec)} (Capture 3D P3)`}
        </text>
      );
    }

    return null;
  };

  return (
    <section
      aria-label="Sampul Episode"
      className="flex-1 min-h-0 bg-[#0E0E13] overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="w-full max-w-xl mx-auto space-y-4 pb-8">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7F4]">
            Sampul &amp; Caption Episode
          </h1>
          <span className="font-mono text-[11px] text-[#E5B454]">
            P1.6 · Editor Sampul 9:16 &amp; Caption | Ekspor PNG P3
          </span>
        </div>

        {statusError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F87171]/45 bg-red-500/15 px-3.5 py-2.5 text-xs text-[#F87171] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusError}</span>
          </div>
        )}
        {statusNotice && (
          <div
            role="status"
            className="rounded-xl border border-[#4ADE80]/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-[#4ADE80] flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* 9:16 (1080 x 1920) SVG Cover Preview — White Serif Title + Gold Subjudul + @kiboverse Watermark */}
        <div className="w-full flex justify-center">
          <div className="w-full max-w-[410px] aspect-[9/16] rounded-xl border border-[#26262E] bg-[#0B0B0D] overflow-hidden shadow-xl">
            <svg
              viewBox="0 0 1080 1920"
              className="w-full h-full block"
              role="img"
              aria-label={`Preview Sampul 9:16 ${displayTitle}`}
            >
              <defs>
                <linearGradient id="kiboverse-cover-scrim" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0B0B0D" stopOpacity="0.45" />
                  <stop offset="48%" stopColor="#0B0B0D" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#0B0B0D" stopOpacity="0.72" />
                </linearGradient>
              </defs>

              <rect x={0} y={0} width={1080} height={1920} fill="#0B0B0D" />
              {renderSvgCoverBackground()}
              <rect x={0} y={0} width={1080} height={1920} fill="url(#kiboverse-cover-scrim)" />

              {/* Watermark @kiboverse white in top-right */}
              {draft.showWatermark && (
                <text
                  x={1016}
                  y={96}
                  textAnchor="end"
                  fill="#F8F7F4"
                  fontFamily='"JetBrains Mono", monospace'
                  fontSize={32}
                  fontWeight={600}
                >
                  @kiboverse
                </text>
              )}

              {/* Cover Identity Typography (white serif title + gold #F6C453 subtitle) */}
              <g>
                <text
                  x={textX}
                  y={textY}
                  textAnchor="middle"
                  fill={draft.titleColor || '#F8F7F4'}
                  fontFamily={titleFontFamily}
                  fontWeight={700}
                  fontSize={titleFontPx}
                  stroke="#0B0B0D"
                  strokeWidth={8}
                  paintOrder="stroke fill"
                >
                  {displayTitle}
                </text>
                <text
                  x={textX}
                  y={textY + subtitleFontPx + 28}
                  textAnchor="middle"
                  fill={draft.subtitleColor || '#F6C453'}
                  fontFamily='"Plus Jakarta Sans", sans-serif'
                  fontWeight={700}
                  fontSize={subtitleFontPx}
                  stroke="#0B0B0D"
                  strokeWidth={6}
                  paintOrder="stroke fill"
                >
                  {displaySubtitle}
                </text>
                {displayTagline && (
                  <text
                    x={textX}
                    y={textY + subtitleFontPx + 84}
                    textAnchor="middle"
                    fill="#F4F3EF"
                    fontFamily='"Plus Jakarta Sans", sans-serif'
                    fontWeight={500}
                    fontSize={28}
                  >
                    {displayTagline}
                  </text>
                )}
              </g>

              <text
                x={540}
                y={1844}
                textAnchor="middle"
                fill="#8C8B86"
                fontFamily='"Plus Jakarta Sans", sans-serif'
                fontSize={24}
              >
                Preview Sampul 1080 × 1920
              </text>
            </svg>
          </div>
        </div>

        {/* Cover Editor Controls */}
        <div className="space-y-3">
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8F7F4]">Identitas Sampul Episode</span>
              <button
                type="button"
                onClick={() => {
                  onChangeDraft({ ...INITIAL_COVER_DRAFT });
                  setStatusNotice('Sampul direset ke preset default episode aktif.');
                }}
                className="min-h-[34px] px-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[11px] font-medium text-[#F4F3EF] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-[#E5B454]" />
                Reset Sampul
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label htmlFor="sampul-title-input" className="block text-xs font-semibold text-[#F8F7F4] mb-1">
                  Judul Sampul (Putih Serif)
                </label>
                <input
                  id="sampul-title-input"
                  type="text"
                  value={draft.title}
                  onChange={(e) => onChangeDraft({ ...draft, title: e.target.value })}
                  placeholder="Judul Cerita"
                  maxLength={80}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-sm text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>

              <div>
                <label htmlFor="sampul-subtitle-input" className="block text-xs font-semibold text-[#F8F7F4] mb-1">
                  Subjudul Emas <span className="font-mono text-[11px] text-[#F6C453]">(#F6C453)</span>
                </label>
                <input
                  id="sampul-subtitle-input"
                  type="text"
                  value={draft.goldSubtitle}
                  onChange={(e) => onChangeDraft({ ...draft, goldSubtitle: e.target.value })}
                  placeholder="Subjudul Episode"
                  maxLength={80}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-sm text-[#F6C453] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>

              <div>
                <label htmlFor="sampul-tagline-input" className="block text-xs text-[#8C8B86] mb-1">
                  Tagline Opsional
                </label>
                <input
                  id="sampul-tagline-input"
                  type="text"
                  value={draft.tagline}
                  onChange={(e) => onChangeDraft({ ...draft, tagline: e.target.value })}
                  placeholder="mis. Episode 01 · Dunia Aneh"
                  maxLength={80}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-xs text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>
            </div>
          </div>

          {/* Template Mode + Frame/Image Slots */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8F7F4]">Template &amp; Sumber Gambar / Frame</span>
              <span className="font-mono text-[11px] text-[#E5B454]">1080 × 1920</span>
            </div>

            <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2">
              {(['single', 'collage_3'] as CoverTemplateMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={draft.templateMode === mode}
                  onClick={() => onChangeDraft({ ...draft, templateMode: mode })}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    draft.templateMode === mode
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]'
                  }`}
                >
                  {mode === 'single' ? 'Single Frame / Gambar' : 'Kolase 3 Adegan'}
                </button>
              ))}
            </div>

            {draft.templateMode === 'single' ? (
              renderSlotEditorRow('Slot Utama (Single)', 'single', draft.singleSlot)
            ) : (
              <div className="space-y-2">
                {renderSlotEditorRow('Kolase · Adegan 1', 0, draft.collageSlots[0])}
                {renderSlotEditorRow('Kolase · Adegan 2', 1, draft.collageSlots[1])}
                {renderSlotEditorRow('Kolase · Adegan 3', 2, draft.collageSlots[2])}
              </div>
            )}
          </div>

          {/* Typography, Position, Colors, Watermark Controls */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#F8F7F4]">
              <Type className="w-4 h-4 text-[#E5B454]" />
              <span>Pengaturan Teks &amp; Watermark Sampul</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Font Judul</label>
                <select
                  value={draft.titleFont}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draft,
                      titleFont:
                        e.target.value === 'Plus Jakarta Sans' ? 'Plus Jakarta Sans' : 'Fraunces',
                    })
                  }
                  className="w-full min-h-[38px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                >
                  <option value="Fraunces">Fraunces (Serif Standar)</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Warna Judul</label>
                <input
                  type="color"
                  value={draft.titleColor}
                  onChange={(e) => onChangeDraft({ ...draft, titleColor: e.target.value.toUpperCase() })}
                  className="w-full h-[38px] rounded border border-[#26262E] bg-[#0E0E13] cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Warna Subjudul Emas</label>
                <input
                  type="color"
                  value={draft.subtitleColor}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, subtitleColor: e.target.value.toUpperCase() })
                  }
                  className="w-full h-[38px] rounded border border-[#26262E] bg-[#0E0E13] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Ukuran Judul ({draft.titleSizePercent}%)</span>
                <input
                  type="range"
                  min={50}
                  max={180}
                  value={draft.titleSizePercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, titleSizePercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Subjudul ({draft.subtitleSizePercent}%)</span>
                <input
                  type="range"
                  min={50}
                  max={180}
                  value={draft.subtitleSizePercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, subtitleSizePercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Posisi X ({draft.textPosXPercent}%)</span>
                <input
                  type="range"
                  min={15}
                  max={85}
                  value={draft.textPosXPercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, textPosXPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Posisi Y ({draft.textPosYPercent}%)</span>
                <input
                  type="range"
                  min={20}
                  max={80}
                  value={draft.textPosYPercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, textPosYPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-[#F8F7F4]">Watermark @kiboverse</div>
                <div className="text-[11px] text-[#8C8B86]">Identitas putih pojok kanan atas sampul</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.showWatermark}
                onClick={() => onChangeDraft({ ...draft, showWatermark: !draft.showWatermark })}
                className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  draft.showWatermark
                    ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                    : 'bg-[#0E0E13] text-[#8C8B86] border-[#26262E]'
                }`}
              >
                {draft.showWatermark ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </div>

          {/* Honest P3 Disabled Export Cover Button */}
          <button
            type="button"
            disabled
            title="Capture frame 3D & render PNG 1080 × 1920 final tersedia pada Tahap P3"
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-[#E5B454]/35 bg-[#131318] flex items-center justify-between gap-2 text-left disabled:opacity-65 cursor-not-allowed"
          >
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#E5B454] truncate">
              <Download className="w-4 h-4 shrink-0" />
              <span className="truncate">Export Sampul PNG Final — Tersedia Tahap P3</span>
            </span>
            <span className="font-mono text-[11px] text-[#E5B454] shrink-0">Tahap P3</span>
          </button>

          {/* Caption Media Sosial Panel (P1.6) */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-[#E5B454]" />
                <span className="font-semibold text-[#F8F7F4]">Caption Media Sosial</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const generated = generateSocialCaptionsForEpisode(activeEpisode);
                  onChangeSocialCaptions(generated);
                  setStatusNotice('Draft caption disusun dari data episode aktif.');
                }}
                className="min-h-[36px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Susun Draft Caption
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'facebook', label: 'Facebook Reels' },
                  { id: 'instagram', label: 'Instagram Reels' },
                  { id: 'tiktok', label: 'TikTok' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={platformTab === tab.id}
                  onClick={() => setPlatformTab(tab.id)}
                  className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    platformTab === tab.id
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Hook</label>
                <input
                  type="text"
                  value={activeCaption.hook}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, hook: e.target.value },
                    })
                  }
                  placeholder="Kalimat pembuka..."
                  className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Isi Caption</label>
                <textarea
                  rows={2}
                  value={activeCaption.body}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, body: e.target.value },
                    })
                  }
                  placeholder="Ringkasan cerita..."
                  className="w-full px-2.5 py-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] resize-y"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Pertanyaan Opsional</label>
                <input
                  type="text"
                  value={activeCaption.question}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, question: e.target.value },
                    })
                  }
                  placeholder="Pertanyaan interaktif untuk komentar..."
                  className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-[#8C8B86]">Hashtag (tanpa animasi 2D)</label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSocialCaptions({
                        ...socialCaptions,
                        [platformTab]: {
                          ...activeCaption,
                          includeHashtags: !activeCaption.includeHashtags,
                        },
                      })
                    }
                    className={`min-h-[28px] px-2 rounded border text-[11px] font-medium cursor-pointer ${
                      activeCaption.includeHashtags
                        ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                        : 'bg-[#0E0E13] text-[#8C8B86] border-[#26262E]'
                    }`}
                  >
                    {activeCaption.includeHashtags ? 'Hashtag Aktif' : 'Hashtag Mati'}
                  </button>
                </div>
                <input
                  type="text"
                  value={activeCaption.hashtags}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, hashtags: e.target.value },
                    })
                  }
                  placeholder="#kiboverse #duniaaneh #cerita3d"
                  className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[11px] text-[#E5B454]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] text-[#8C8B86]">Preview / Edit Bebas</label>
                  {activeCaption.fullTextOverride !== null &&
                    activeCaption.fullTextOverride !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSocialCaptions({
                            ...socialCaptions,
                            [platformTab]: { ...activeCaption, fullTextOverride: null },
                          })
                        }
                        className="text-[11px] text-[#E5B454] hover:underline cursor-pointer"
                      >
                        Ikuti Field Terstruktur
                      </button>
                    )}
                </div>
                <textarea
                  rows={4}
                  value={clipboardPreviewText}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, fullTextOverride: e.target.value },
                    })
                  }
                  placeholder="Hasil gabungan caption siap salin..."
                  className="w-full px-2.5 py-2 rounded border border-[#26262E] bg-[#0E0E13] text-xs text-[#F4F3EF] resize-y"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleCopyCaption()}
                className="w-full min-h-[42px] px-3 rounded-lg border border-[#E5B454]/60 bg-[#0E0E13] hover:bg-[#E5B454] text-[#E5B454] hover:text-[#0B0B0D] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copiedPlatform === platformTab ? (
                  <ClipboardCheck className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>
                  {copiedPlatform === platformTab
                    ? 'Caption Disalin!'
                    : `Salin Caption ${platformTab.toUpperCase()}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
