import type { AccessoryConfig } from '../studio/accessoriesEngine';
import type { BodyProfileId, BodyScaleVec, CharacterTypeId } from '../studio/bodyProfile';
import type { OutfitFittingConfig } from '../studio/clothingEngine';
import type { MotionTestMode } from '../studio/engine';
import type { ExpressionKey, EyeCustomConfig, FaceStyleId } from '../studio/faceEngine';
import type { ExternalAccessoryConfig } from '../studio/gltfAccessoryLoader';
import type { CustomClothingFitConfig } from '../studio/gltfClothingLoader';
import type { ExternalHairConfig } from '../studio/gltfHairLoader';
import type { HeadConfig } from '../studio/headEngine';

export type MainStudioTab = 'pemutar' | 'storyboard' | 'karakter' | 'sampul';

export const EPISODE_DATA_SCHEMA_VERSION = 2;

export interface ProductionEpisodeSummary {
  id: string;
  title: string;
  slug?: string;
  genre?: string;
  language?: string;
  durationSec: number;
  sceneCount: number;
  shotCount: number;
  cueCount?: number;
  castCount?: number;
  updatedAt?: number;
}

export interface SubtitleStyleConfig {
  fontFamily: string;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  uppercase: boolean;
  sizePercent: number;
  positionXPercent: number;
  positionYPercent: number;
  textColor: string;
  outlineColor: string;
  outlineWidthPx: number;
  outlineOrder: 'outer-stroke-first';
  shadowEnabled: boolean;
  goldAccentEnabled: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  letterSpacingPx: number;
  timingOffsetSec: number;
  showNarration: boolean;
  showDialogue: boolean;
  mode: 'word-by-word' | 'line-by-line';
  maxLines: number;
  maxShortWordsPerChunk: number;
  transition: 'instant-vo-sync';
}

export const PERMANENT_SUBTITLE_STANDARD: SubtitleStyleConfig = {
  fontFamily: 'Poppins',
  fontWeight: 800,
  fontStyle: 'normal',
  uppercase: true,
  sizePercent: 70,
  positionXPercent: 50,
  positionYPercent: 75,
  textColor: '#FFFFFF',
  outlineColor: '#000000',
  outlineWidthPx: 4,
  outlineOrder: 'outer-stroke-first',
  shadowEnabled: false,
  goldAccentEnabled: false,
  backgroundColor: 'transparent',
  backgroundOpacity: 0,
  letterSpacingPx: 0,
  timingOffsetSec: 0,
  showNarration: true,
  showDialogue: true,
  mode: 'word-by-word',
  maxLines: 1,
  maxShortWordsPerChunk: 2,
  transition: 'instant-vo-sync',
};

export interface ShotPlanningReference {
  position?: string;
  facing?: string;
  pose?: string;
  motion?: string;
  motionId?: string;
  expression?: string;
  gesture?: string;
  camera?: string;
  cameraPos?: string;
  cameraTarget?: string;
  cameraLensMm?: number;
  cameraMotion?: string;
  lightingSummary?: string;
  lightingSource?: string;
  lightingIntensity?: string;
  lightingColor?: string;
  lightingShadows?: boolean;
  ikContactNotes?: string;
  collisionNotes?: string;
  keyframesNote?: string;
  interaction?: string;
  continuity?: string;
}

export interface ShotCastPlacement3D {
  castId: string;
  positionCm?: { x: number; y: number; z: number };
  facingDeg?: number;
  pose?: string;
  motionId?: string;
  gesture?: string;
  expression?: ExpressionKey | string;
  keyframeCount?: number;
  ikContactNotes?: string;
  collisionNotes?: string;
}

export interface ShotCameraSpec3D {
  positionCm?: { x: number; y: number; z: number };
  targetCm?: { x: number; y: number; z: number };
  lensMm?: number;
  framing?: string;
  motion?: string;
  durationSec?: number;
}

export interface ShotLightingSpec3D {
  source?: string;
  intensity?: number;
  colorHex?: string;
  shadows?: boolean;
}

export interface StoryboardShotSkeleton {
  id: string;
  sceneId?: string;
  order?: number;
  title: string;
  framing?: string;
  action?: string;
  dialogueCue?: string;
  durationSec: number;
  startTimecode: string;
  startSec?: number;
  endSec?: number;
  thumbnail?: string;
  castRefs?: string[];
  castPlacements?: ShotCastPlacement3D[];
  cameraSpec?: ShotCameraSpec3D;
  lightingSpec?: ShotLightingSpec3D;
  planning?: ShotPlanningReference;
  referencesNeedFix?: boolean;
  missingCastIds?: string[];
}

export interface WorldPropSpec3D {
  id: string;
  name: string;
  geometry: string;
  dimensionsCm?: string;
  material?: string;
  colorHex?: string;
  positionCm?: string;
  orientationDeg?: string;
  condition?: string;
  interactionRule?: string;
  continuityRule?: string;
}

export interface StoryboardSceneSkeleton {
  id: string;
  order: number;
  title: string;
  location?: string;
  timeOfDay?: string;
  mood?: string;
  summary?: string;
  worldUnit?: 'cm';
  world3DRef?: string;
  worldFloorplanNote?: string;
  doorDimensionsCm?: string;
  furnitureDimensionsCm?: string;
  audioNote?: string;
  castIds?: string[];
  props?: WorldPropSpec3D[];
  durationSec: number;
  startTimecode: string;
  shots: StoryboardShotSkeleton[];
}

export type EpisodeCueKind = 'narration' | 'dialogue';

export interface EpisodeCueItem {
  id: string;
  kind: EpisodeCueKind;
  speakerId: string;
  speakerName: string;
  text: string;
  startSec: number;
  endSec: number;
  shotId?: string | null;
  sceneId?: string | null;
  voAssetId?: string | null;
  bgmTrackId?: string | null;
  sfxCueIds?: string[];
  subtitleChunks?: string[];
}

export type AudioAssetRole = 'vo' | 'bgm' | 'sfx';

export interface EpisodeAudioAssetMeta {
  mediaId: string;
  role: AudioAssetRole;
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256?: string | null;
  durationSec: number;
  sampleRate?: number | null;
  waveformPeaks?: number[] | null;
  catalogId?: string | null;
  missingMedia?: boolean;
  missingReason?: string | null;
  createdAt: number;
}

export interface MultiVoiceSpeakerTrack {
  speakerId: string;
  label: string;
  roleType: 'narrator' | 'kibo' | 'lumi' | 'npc';
  voiceGender?: 'male' | 'female' | 'neutral';
  order: number;
  gapSec: number;
  volume: number; // 0..1
  muted: boolean;
  mediaId: string | null;
  fadeInSec: number;
  fadeOutSec: number;
  startOffsetSec: number;
}

export interface BgmTrackItem {
  id: string;
  title: string;
  genreId: string;
  mediaId: string | null;
  sceneId?: string | null;
  loop: boolean;
  volume: number; // 0..1
  muted: boolean;
  startSec: number;
  offsetSec: number;
  durationSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  missingMedia?: boolean;
}

export interface SfxCueItem {
  id: string;
  catalogId?: string | null;
  label: string;
  mediaId: string | null;
  startSec: number;
  durationSec: number;
  gain: number; // 0..1.5
  muted: boolean;
  missingMedia?: boolean;
}

export interface EpisodeAudioMixerState {
  masterVolume: number; // 0..1, default 0.85
  masterMuted: boolean;
  voVolume: number; // 0..1, default 1.0
  voMuted: boolean;
  narratorVolume: number; // 0..1, default 1.0
  narratorMuted: boolean;
  characterDialogueVolume: number; // 0..1, default 1.0
  characterDialogueMuted: boolean;
  bgmVolume: number; // 0..1, default 0.2
  bgmMuted: boolean;
  sfxVolume: number; // 0..1, default 0.7
  sfxMuted: boolean;
}

export const DEFAULT_AUDIO_MIXER_STATE: EpisodeAudioMixerState = {
  masterVolume: 0.85,
  masterMuted: false,
  voVolume: 1.0,
  voMuted: false,
  narratorVolume: 1.0,
  narratorMuted: false,
  characterDialogueVolume: 1.0,
  characterDialogueMuted: false,
  bgmVolume: 0.2,
  bgmMuted: false,
  sfxVolume: 0.7,
  sfxMuted: false,
};

export interface EpisodeAudioStudioState {
  mixer: EpisodeAudioMixerState;
  voMode: 'single' | 'multi_voice';
  singleVo: {
    mediaId: string | null;
    startOffsetSec: number;
    fadeInSec: number;
    fadeOutSec: number;
    volume: number;
    muted: boolean;
  };
  speakers: MultiVoiceSpeakerTrack[];
  cueVoMap: Record<string, string>; // cueId -> mediaId
  bgmTracks: BgmTrackItem[];
  sfxCues: SfxCueItem[];
  mediaAssets: Record<string, EpisodeAudioAssetMeta>;
}

export const INITIAL_AUDIO_STUDIO_STATE: EpisodeAudioStudioState = {
  mixer: { ...DEFAULT_AUDIO_MIXER_STATE },
  voMode: 'single',
  singleVo: {
    mediaId: null,
    startOffsetSec: 0,
    fadeInSec: 0,
    fadeOutSec: 0,
    volume: 1,
    muted: false,
  },
  speakers: [],
  cueVoMap: {},
  bgmTracks: [],
  sfxCues: [],
  mediaAssets: {},
};

export type EpisodeCastKind = 'library' | 'npc';

export type CastValidationStatus =
  | 'valid'
  | 'missing_source'
  | 'missing_asset'
  | 'id_conflict'
  | 'unreferenced';

export interface CastCharacterSnapshotConfig {
  characterType: CharacterTypeId;
  bodyProfile: BodyProfileId;
  bodyScale: BodyScaleVec;
  skinColor: string;
  head: HeadConfig;
  faceStyle: FaceStyleId;
  eyeConfig: EyeCustomConfig;
  gaze: { x: number; y: number };
  autoBlink: boolean;
  expression: ExpressionKey;
  expressionIntensity: number;
  outfitStyle: string;
  outfitFitting: OutfitFittingConfig;
  outfitFittingMap: Record<string, OutfitFittingConfig>;
  customOutfitFitMap: Record<string, CustomClothingFitConfig>;
  accessories: AccessoryConfig;
  externalConfig: ExternalHairConfig;
  externalAccessoryConfig: ExternalAccessoryConfig;
  motionMode: MotionTestMode;
}

export interface CastAssetReferences {
  hairAssetId: string | null;
  hairName: string | null;
  hairFileName: string | null;
  hairAssetUrl: string | null;
  clothingAssetId: string | null;
  clothingFileName: string | null;
  clothingAssetUrl: string | null;
  accessoryAssetId: string | null;
  accessoryFileName: string | null;
  accessoryAssetUrl: string | null;
}

export interface EpisodeCastBaseline {
  name: string;
  role: string;
  age?: string;
  gender?: string;
  kind: EpisodeCastKind;
  sourceCharacterId: string | null;
  snapshotConfig: CastCharacterSnapshotConfig;
  assetRefs: CastAssetReferences;
}

export interface EpisodeCastShotRef {
  sceneId: string;
  sceneOrder: number;
  shotId: string;
  shotTitle: string;
  planning?: ShotPlanningReference;
}

export interface EpisodeCastConflictPayload {
  incomingName: string;
  incomingRole: string;
  incomingKind: EpisodeCastKind;
  incomingSourceCharacterId: string | null;
  incomingBaseline: EpisodeCastBaseline;
  incomingThumbnail: string;
  incomingValidationStatus: CastValidationStatus;
  incomingValidationMessage: string | null;
}

export interface EpisodeCastMember {
  episodeId: string;
  draftId: string;
  castId: string;
  name: string;
  role: string;
  age?: string;
  gender?: string;
  heightCm?: number;
  shoeStyle?: string;
  kind: EpisodeCastKind;
  sourceCharacterId: string | null;
  sourceCharacterName?: string | null;
  sourceLocked?: boolean;
  sourceVersion?: number;
  promotedLibraryId?: string | null;
  snapshotConfig: CastCharacterSnapshotConfig;
  assetRefs: CastAssetReferences;
  baselineSnapshot: EpisodeCastBaseline;
  localOverride: boolean;
  localOverrideAt?: number;
  validationStatus: CastValidationStatus;
  validationMessage?: string | null;
  conflictDetails?: EpisodeCastConflictPayload | null;
  thumbnail: string;
  shotRefs: EpisodeCastShotRef[];
}

export interface EpisodeDependencyManifest {
  schema: 'kiboverse-episode-dependency-manifest-v1';
  episodeId: string;
  draftId: string;
  updatedAt: number;
  subtitleStandard: SubtitleStyleConfig;
  sourceCharacters: Array<{
    castId: string;
    name: string;
    kind: EpisodeCastKind;
    sourceCharacterId: string | null;
    locked: boolean;
    sourceVersion?: number;
    validationStatus: CastValidationStatus;
  }>;
  assetRefs: Array<{
    castId: string;
    assetKind: 'hair' | 'clothing' | 'accessory';
    assetId: string;
    fileName?: string | null;
    url?: string | null;
  }>;
  mediaAssetIds?: string[];
  coverMediaIds?: string[];
  unresolvedCount: number;
  conflictCount: number;
}

export interface StoryboardDraftState {
  episodeId: string;
  draftId: string;
  updatedAt: number;
  episodeTitle: string;
  slug?: string;
  genre?: string;
  language?: string;
  premise?: string;
  hook?: string;
  targetDurationSec?: number;
  scriptText: string;
  cast: EpisodeCastMember[];
  scenes: StoryboardSceneSkeleton[];
  cues?: EpisodeCueItem[];
  subtitleStyle: SubtitleStyleConfig;
  dependencyManifest: EpisodeDependencyManifest;
}

export type CoverTemplateMode = 'single' | 'collage_3';

export interface CoverSlotConfig {
  sourceType: 'none' | 'episode_frame' | 'upload_image';
  timecodeSec: number;
  mediaId: string | null;
  fileName?: string | null;
  missingMedia?: boolean;
}

export interface CoverDraftState {
  title: string;
  goldSubtitle: string;
  tagline: string;
  templateMode: CoverTemplateMode;
  showWatermark: boolean;
  titleFont: 'Fraunces' | 'Plus Jakarta Sans';
  titleColor: string;
  subtitleColor: string;
  titleSizePercent: number;
  subtitleSizePercent: number;
  textPosXPercent: number;
  textPosYPercent: number;
  singleSlot: CoverSlotConfig;
  collageSlots: [CoverSlotConfig, CoverSlotConfig, CoverSlotConfig];
}

export type SocialPlatformKey = 'facebook' | 'instagram' | 'tiktok';

export interface SocialPlatformCaption {
  hook: string;
  body: string;
  question: string;
  hashtags: string;
  includeHashtags: boolean;
  fullTextOverride?: string | null;
}

export interface SocialCaptionsState {
  facebook: SocialPlatformCaption;
  instagram: SocialPlatformCaption;
  tiktok: SocialPlatformCaption;
}

export interface EpisodeResetBaselineSnapshot {
  capturedAt: number;
  title: string;
  slug: string;
  genre: string;
  language: string;
  premise: string;
  hook: string;
  targetDurationSec: number;
  scriptText: string;
  cast: EpisodeCastMember[];
  scenes: StoryboardSceneSkeleton[];
  cues: EpisodeCueItem[];
  subtitleConfig: SubtitleStyleConfig;
  coverConfig: CoverDraftState;
  socialCaptions: SocialCaptionsState;
}

export interface KiboverseEpisodeRecord {
  schemaVersion: number;
  episodeId: string;
  draftId: string;
  title: string;
  slug: string;
  genre: string;
  language: string;
  premise: string;
  hook: string;
  targetDurationSec: number;
  resolution: { width: 1080; height: 1920 };
  fps: 30;
  durationSec: number;
  scriptText: string;
  cast: EpisodeCastMember[];
  scenes: StoryboardSceneSkeleton[];
  cues: EpisodeCueItem[];
  audioStudio: EpisodeAudioStudioState;
  subtitleConfig: SubtitleStyleConfig;
  coverConfig: CoverDraftState;
  socialCaptions: SocialCaptionsState;
  dependencyManifest: EpisodeDependencyManifest;
  resetBaselineSnapshot: EpisodeResetBaselineSnapshot | null;
  timestamps: {
    createdAt: number;
    updatedAt: number;
    lastSavedAt: number;
    lastSourceSavedAt?: number;
  };
  sourcePersistence?: {
    persistedToSource: boolean;
    verified: boolean;
    lastError?: string | null;
  };
}

export const DEFAULT_ISOLATED_EPISODE_ID = 'episode_draft_p1_3';
export const DEFAULT_ISOLATED_DRAFT_ID = 'draft_storyboard_v1';

export function buildEmptyDependencyManifest(
  episodeId = DEFAULT_ISOLATED_EPISODE_ID,
  draftId = DEFAULT_ISOLATED_DRAFT_ID
): EpisodeDependencyManifest {
  return {
    schema: 'kiboverse-episode-dependency-manifest-v1',
    episodeId,
    draftId,
    updatedAt: 0,
    subtitleStandard: { ...PERMANENT_SUBTITLE_STANDARD },
    sourceCharacters: [],
    assetRefs: [],
    mediaAssetIds: [],
    coverMediaIds: [],
    unresolvedCount: 0,
    conflictCount: 0,
  };
}

export const INITIAL_STORYBOARD_DRAFT: StoryboardDraftState = {
  episodeId: DEFAULT_ISOLATED_EPISODE_ID,
  draftId: DEFAULT_ISOLATED_DRAFT_ID,
  updatedAt: 0,
  episodeTitle: '',
  slug: '',
  genre: '',
  language: 'id',
  premise: '',
  hook: '',
  targetDurationSec: 0,
  scriptText: '',
  cast: [],
  scenes: [],
  cues: [],
  subtitleStyle: { ...PERMANENT_SUBTITLE_STANDARD },
  dependencyManifest: buildEmptyDependencyManifest(),
};

export function createDefaultCoverSlot(): CoverSlotConfig {
  return {
    sourceType: 'none',
    timecodeSec: 0,
    mediaId: null,
    fileName: null,
    missingMedia: false,
  };
}

export const INITIAL_COVER_DRAFT: CoverDraftState = {
  title: '',
  goldSubtitle: '',
  tagline: '',
  templateMode: 'single',
  showWatermark: true,
  titleFont: 'Fraunces',
  titleColor: '#F8F7F4',
  subtitleColor: '#F6C453',
  titleSizePercent: 100,
  subtitleSizePercent: 100,
  textPosXPercent: 50,
  textPosYPercent: 50,
  singleSlot: createDefaultCoverSlot(),
  collageSlots: [createDefaultCoverSlot(), createDefaultCoverSlot(), createDefaultCoverSlot()],
};

export function createEmptySocialCaption(): SocialPlatformCaption {
  return {
    hook: '',
    body: '',
    question: '',
    hashtags: '',
    includeHashtags: true,
    fullTextOverride: null,
  };
}

export const INITIAL_SOCIAL_CAPTIONS: SocialCaptionsState = {
  facebook: createEmptySocialCaption(),
  instagram: createEmptySocialCaption(),
  tiktok: createEmptySocialCaption(),
};

export function formatTimecodeMs(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '00:00.000';
  }
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000) % 1000;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}
