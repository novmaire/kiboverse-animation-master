import { useEffect, useRef } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FolderArchive,
  GitBranch,
  HardDrive,
  Info,
  Upload,
  X,
} from 'lucide-react';
import {
  formatTimecodeMs,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  restoreFocusTo?: HTMLElement | null;
  filePersistenceSupported: boolean | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  characterCount: number;
  modularItemCount: number;
  episodeCount?: number;
  modularBusy: boolean;
  modularNotice: string | null;
  modularError: string | null;
  profileImporting: boolean;
  profileTransferNotice: string | null;
  profileTransferError: string | null;
  onExportBackupZip: () => void;
  onImportRestoreZip: (file: File) => void;
  onExportCharacterJson: () => void;
  onImportCharacterConfig: (file: File) => void;
}

export function SettingsDialog({
  open,
  onClose,
  restoreFocusTo,
  filePersistenceSupported,
  saveStatus,
  saveError,
  characterCount,
  modularItemCount,
  episodeCount = 0,
  modularBusy,
  modularNotice,
  modularError,
  profileImporting,
  profileTransferNotice,
  profileTransferError,
  onExportBackupZip,
  onImportRestoreZip,
  onExportCharacterJson,
  onImportCharacterConfig,
}: SettingsDialogProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (restoreFocusTo && typeof restoreFocusTo.focus === 'function') {
        restoreFocusTo.focus();
      }
    };
  }, [open, onClose, restoreFocusTo]);

  if (!open) return null;

  const sourceStatusText =
    filePersistenceSupported === true
      ? 'Aktif — Baca & tulis source proyek tersedia'
      : filePersistenceSupported === false
      ? 'Read-Only Source — Penyimpanan lokal IndexedDB aktif'
      : 'Memeriksa kapabilitas penyimpanan...';

  const autoSaveText =
    saveStatus === 'saving'
      ? 'Menyimpan perubahan...'
      : saveStatus === 'saved'
      ? 'Tersimpan otomatis'
      : saveStatus === 'error'
      ? `Gagal menyimpan${saveError ? `: ${saveError}` : ''}`
      : 'Siap (Auto Save aktif)';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#26262E] flex items-center justify-between gap-3 shrink-0 bg-[#0B0B0D]">
          <div className="min-w-0">
            <h2
              id="settings-dialog-title"
              className="font-display text-base sm:text-lg font-semibold text-[#F8F7F4] truncate"
            >
              Pengaturan Produksi
            </h2>
            <p className="text-xs text-[#8C8B86] truncate">
              Kiboverse · @kiboverse · Tahap P1.6
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup panel pengaturan"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {/* App Identity & Target Spec */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#E5B454] tracking-wide">
              Identitas &amp; Spesifikasi Produksi
            </h3>
            <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] divide-y divide-[#26262E] text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Nama Aplikasi</span>
                <span className="font-display font-semibold text-[#F8F7F4]">Kiboverse</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Publik &amp; Watermark</span>
                <span className="font-mono text-[#F4F3EF]">@kiboverse</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Versi Tahap</span>
                <span className="font-mono text-[#E5B454]">
                  P1.6 · Storyboard, Sampul &amp; Caption
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Resolusi Default</span>
                <span className="font-mono tabular-nums text-[#F4F3EF]">1080 × 1920 · 30 FPS</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Subtitle Video (Standar)</span>
                <span className="font-mono text-[11px] text-[#FFFFFF] text-right">
                  Poppins 800 · UPPERCASE · 70% · X50/Y75 · #FFFFFF · Stroke 4px
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#8C8B86] leading-relaxed">
              Ukuran dan konfigurasi renderer 3D P0 tetap dipertahankan tanpa perubahan.
            </p>
          </section>

          {/* Actual Storage & Persistence Status */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <HardDrive className="w-3.5 h-3.5 text-[#E5B454]" />
              <h3 className="text-xs font-semibold text-[#F8F7F4]">
                Status Penyimpanan Lokal &amp; Source
              </h3>
            </div>
            <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] divide-y divide-[#26262E] text-xs">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Penyimpanan Source</span>
                <span className="text-[#F4F3EF] text-right">{sourceStatusText}</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Status Auto Save</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    saveStatus === 'error'
                      ? 'text-[#F87171]'
                      : saveStatus === 'saved'
                      ? 'text-[#4ADE80]'
                      : 'text-[#F4F3EF]'
                  }`}
                >
                  {saveStatus === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#4ADE80]" />
                  )}
                  <span>{autoSaveText}</span>
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Data Tersimpan</span>
                <span className="font-mono tabular-nums text-[#F4F3EF]">
                  {episodeCount} episode · {characterCount} karakter · {modularItemCount} item library
                </span>
              </div>
            </div>
          </section>

          {/* P0 Backup, Restore, JSON Config */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <FolderArchive className="w-3.5 h-3.5 text-[#E5B454]" />
              <h3 className="text-xs font-semibold text-[#F8F7F4]">
                Backup ZIP, Restore &amp; Konfigurasi JSON (P0)
              </h3>
            </div>

            {(modularError || profileTransferError) && (
              <div
                role="alert"
                className="px-3 py-2 rounded-lg border border-[#F87171]/45 bg-red-500/15 text-xs text-[#F87171] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modularError || profileTransferError}</span>
              </div>
            )}
            {(modularNotice || profileTransferNotice) && (
              <div
                role="status"
                className="px-3 py-2 rounded-lg border border-[#4ADE80]/40 bg-emerald-500/15 text-xs text-[#4ADE80] flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{modularNotice || profileTransferNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={modularBusy}
                onClick={onExportBackupZip}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{modularBusy ? 'Memproses...' : 'Backup Proyek (.zip)'}</span>
              </button>

              <label className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] transition-colors cursor-pointer">
                <Upload className="w-4 h-4 shrink-0 text-[#E5B454]" />
                <span>Restore Proyek (.zip)</span>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  disabled={modularBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportRestoreZip(file);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>

              <button
                type="button"
                onClick={onExportCharacterJson}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] transition-colors cursor-pointer"
              >
                <FileJson className="w-4 h-4 shrink-0 text-[#E5B454]" />
                <span>Export Konfigurasi JSON</span>
              </button>

              <label className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] transition-colors cursor-pointer">
                <Upload className="w-4 h-4 shrink-0 text-[#E5B454]" />
                <span>{profileImporting ? 'Mengimpor...' : 'Import (.json / .zip)'}</span>
                <input
                  type="file"
                  accept=".zip,.json,application/zip,application/json"
                  disabled={profileImporting}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportCharacterConfig(file);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            <p className="text-[11px] text-[#8C8B86]">
              Membuka atau menutup panel ini tidak mengubah karakter maupun episode aktif.
            </p>
          </section>

          {/* Upcoming P2/P3 & GitHub Sync Status */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="w-3.5 h-3.5 text-[#8C8B86]" />
                <h3 className="text-xs font-semibold text-[#F8F7F4]">
                  Tahap Lanjutan (P2/P3) &amp; GitHub
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#E5B454]">Tahap P2/P3</span>
            </div>
            <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] px-3.5 py-2.5 text-xs text-[#8C8B86] leading-relaxed">
              Manajemen Episode (P1.4), Timeline &amp; Audio Studio (P1.5), serta Editor Storyboard, Sampul 9:16 &amp; Caption (P1.6) telah aktif secara lokal dan source. Animasi dunia 3D/kamera otomatis dijadwalkan pada <span className="text-[#F4F3EF] font-medium">Tahap P2</span>, sedangkan lip-sync, mixing audio terpadu, render MP4/PNG final, dan backup GitHub opsional berada pada <span className="text-[#F4F3EF] font-medium">Tahap P3</span>.
            </div>
          </section>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[#26262E] bg-[#0B0B0D] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

interface ExportMp4DialogProps {
  open: boolean;
  onClose: () => void;
  restoreFocusTo?: HTMLElement | null;
  activeEpisode: KiboverseEpisodeRecord | null;
  onOpenSettings: () => void;
}

export function ExportMp4Dialog({
  open,
  onClose,
  restoreFocusTo,
  activeEpisode,
  onOpenSettings,
}: ExportMp4DialogProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (restoreFocusTo && typeof restoreFocusTo.focus === 'function') {
        restoreFocusTo.focus();
      }
    };
  }, [open, onClose, restoreFocusTo]);

  if (!open) return null;

  const totalShots = activeEpisode
    ? activeEpisode.scenes.reduce((acc, sc) => acc + sc.shots.length, 0)
    : 0;
  const shotsNeedingFix = activeEpisode
    ? activeEpisode.scenes.reduce(
        (acc, sc) => acc + sc.shots.filter((sh) => sh.referencesNeedFix).length,
        0
      )
    : 0;

  const audioAssets = activeEpisode?.audioStudio.mediaAssets ?? {};
  const singleVoReady =
    Boolean(activeEpisode?.audioStudio.singleVo.mediaId) &&
    !audioAssets[activeEpisode!.audioStudio.singleVo.mediaId!]?.missingMedia;

  const voReadyCount = activeEpisode
    ? (singleVoReady ? 1 : 0) +
      activeEpisode.audioStudio.speakers.filter(
        (sp) => Boolean(sp.mediaId) && !audioAssets[sp.mediaId!]?.missingMedia
      ).length
    : 0;
  const bgmReadyCount = activeEpisode
    ? activeEpisode.audioStudio.bgmTracks.filter(
        (bg) =>
          Boolean(bg.mediaId) &&
          !bg.missingMedia &&
          !audioAssets[bg.mediaId!]?.missingMedia
      ).length
    : 0;
  const sfxCueCount = activeEpisode ? activeEpisode.audioStudio.sfxCues.length : 0;

  const missingAudioCount = activeEpisode
    ? (activeEpisode.audioStudio.singleVo.mediaId &&
      audioAssets[activeEpisode.audioStudio.singleVo.mediaId]?.missingMedia
        ? 1
        : 0) +
      activeEpisode.audioStudio.speakers.filter(
        (sp) => sp.mediaId && audioAssets[sp.mediaId]?.missingMedia
      ).length +
      activeEpisode.audioStudio.bgmTracks.filter((bg) => bg.missingMedia).length +
      activeEpisode.audioStudio.sfxCues.filter((sf) => sf.missingMedia).length +
      Object.values(audioAssets).filter((a) => a.missingMedia).length
    : 0;

  const missingCoverMedia = activeEpisode
    ? activeEpisode.coverConfig.singleSlot.missingMedia ||
      activeEpisode.coverConfig.collageSlots.some((sl) => sl.missingMedia)
    : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-mp4-dialog-title"
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-4 h-4 text-[#E5B454] shrink-0" />
            <h2
              id="export-mp4-dialog-title"
              className="font-display text-base font-semibold text-[#F8F7F4] truncate"
            >
              Kesiapan Export MP4 — Tahap P3
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog status Export MP4"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 text-xs leading-relaxed">
          <div className="rounded-lg border border-[#E5B454]/40 bg-[#E5B454]/10 px-3.5 py-2.5 text-[#F4F3EF]">
            Encoding, sinkronisasi audio terpadu, dan download{' '}
            <span className="font-mono text-[#E5B454]">MP4 (1080 × 1920 / 30 FPS)</span> dijadwalkan untuk{' '}
            <span className="font-semibold text-[#E5B454]">Tahap P3</span> (bukan P1). Tidak ada file video palsu yang dihasilkan pada tahap ini.
          </div>

          {!activeEpisode ? (
            <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] px-3.5 py-3 text-[#8C8B86]">
              Belum ada episode aktif yang dipilih. Buat atau pilih episode di tab Pemutar untuk melihat ringkasan kesiapan ekspor P3.
            </div>
          ) : (
            <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] divide-y divide-[#26262E]">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Judul Episode</span>
                <span className="font-semibold text-[#F8F7F4] text-right truncate max-w-[240px]">
                  {activeEpisode.title || '(Tanpa judul)'}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Resolusi &amp; FPS</span>
                <span className="font-mono tabular-nums text-[#F4F3EF]">
                  {activeEpisode.resolution.width} × {activeEpisode.resolution.height} ·{' '}
                  {activeEpisode.fps} FPS
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Durasi &amp; Struktur</span>
                <span className="font-mono tabular-nums text-[#F4F3EF]">
                  {formatTimecodeMs(activeEpisode.durationSec)} ·{' '}
                  {activeEpisode.scenes.length} adegan · {totalShots} shot ·{' '}
                  {activeEpisode.cues.length} cue
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Audio (VO / BGM / SFX)</span>
                <span className="font-mono tabular-nums text-[#F4F3EF] text-right">
                  VO {voReadyCount} · BGM {bgmReadyCount} · SFX {sfxCueCount} cue
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Subtitle Video</span>
                <span className="font-mono text-[11px] text-[#F4F3EF] text-right">
                  {activeEpisode.subtitleConfig.fontFamily}{' '}
                  {activeEpisode.subtitleConfig.fontWeight} ·{' '}
                  {activeEpisode.subtitleConfig.sizePercent}% ·{' '}
                  {activeEpisode.subtitleConfig.textColor} · Narasi{' '}
                  {activeEpisode.subtitleConfig.showNarration ? 'ON' : 'OFF'} / Dialog{' '}
                  {activeEpisode.subtitleConfig.showDialogue ? 'ON' : 'OFF'}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Watermark Sampul</span>
                <span className="font-mono text-[#F4F3EF]">
                  {activeEpisode.coverConfig.showWatermark ? '@kiboverse (Aktif)' : 'Nonaktif'}
                </span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[#8C8B86]">Status Aset &amp; Referensi</span>
                <span
                  className={`font-mono text-[11px] text-right ${
                    missingAudioCount > 0 ||
                    missingCoverMedia ||
                    activeEpisode.dependencyManifest.unresolvedCount > 0 ||
                    activeEpisode.dependencyManifest.conflictCount > 0 ||
                    shotsNeedingFix > 0
                      ? 'text-[#F6C453]'
                      : 'text-[#4ADE80]'
                  }`}
                >
                  {missingAudioCount === 0 &&
                  !missingCoverMedia &&
                  activeEpisode.dependencyManifest.unresolvedCount === 0 &&
                  activeEpisode.dependencyManifest.conflictCount === 0 &&
                  shotsNeedingFix === 0
                    ? 'Siap (tidak ada aset/referensi hilang)'
                    : `${
                        activeEpisode.dependencyManifest.unresolvedCount +
                        activeEpisode.dependencyManifest.conflictCount
                      } isu pemeran · ${shotsNeedingFix} shot perlu cek · ${missingAudioCount} audio hilang${
                        missingCoverMedia ? ' · gambar sampul hilang' : ''
                      }`}
                </span>
              </div>
            </div>
          )}

          <p className="text-[11px] text-[#8C8B86]">
            Untuk cadangan episode penuh saat ini, gunakan <span className="font-mono text-[#F4F3EF]">Export ZIP</span> atau <span className="font-mono text-[#F4F3EF]">JSON</span> di panel Manajemen Episode (tab Pemutar) atau Pengaturan.
          </p>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[#26262E] bg-[#0B0B0D] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] transition-colors cursor-pointer"
          >
            Buka Pengaturan (ZIP/JSON)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] transition-colors cursor-pointer"
          >
            Mengerti
          </button>
        </div>
      </div>
    </div>
  );
}
