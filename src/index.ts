/**
 * Unofficial type-safe client for the [SmiteBrain API](https://api.smitebrain.com/docs),
 * which serves a read-only SMITE 2 catalogue and ranked Conquest stats.
 *
 * This package is not affiliated with SmiteBrain or Hi-Rez Studios. Stats are
 * licensed CC BY 4.0: credit "Stats by smitebrain" with a link to
 * <https://smitebrain.com>. Game names, text and art belong to Hi-Rez Studios.
 *
 * @packageDocumentation
 */

export type {
  Ability,
  AbilityCost,
  AbilityScaling,
  AbilityValue,
  BaseStat,
  CatalogueStatus,
  God,
  GodAspect,
  GodRatings,
  GodScaling,
  Item,
  ItemDetail,
  ItemShop,
  ItemStat,
  KitStat,
  Rating,
  RequestedItem,
  ScalingTerm,
  Skin,
  SkinRecolor,
  StatPoint,
  XpThreshold,
} from "./catalogue.js";
export { type ClientOptions, type Media, SmiteBrainClient } from "./client.js";
export type {
  CounterPick,
  CounterPickList,
  CounterPickOpponent,
  CounterPickOptions,
  CounterPickRecord,
  Opponents,
} from "./counter-picks.js";
export { opponents } from "./counter-picks.js";
export type {
  ApiCatalog,
  ApiCatalogEntry,
  ApiCatalogLink,
  ApiCatalogResponse,
  ApiHome,
  BulkUrls,
  HomeLinks,
  License,
  Manifest,
  ManifestWindow,
  RankScope,
  SampleSize,
  Scopes,
  VersionTag,
} from "./discovery.js";
export {
  AbortError,
  ApiError,
  type ApiErrorFields,
  type ClientError,
  DecodeError,
  type ErrorCode,
  InvalidFeedbackError,
  InvalidOpponentsError,
  type InvalidParam,
  type OpponentsProblem,
  SmiteBrainError,
  type Suggestion,
  TransportError,
  type TransportReason,
} from "./errors.js";
export {
  checkFeedback,
  FEEDBACK_LIMITS,
  type FeedbackCategory,
  type FeedbackField,
  type FeedbackProblem,
  type FeedbackReceipt,
  type FeedbackReport,
} from "./feedback.js";
export type {
  AspectStatsOrder,
  BuildResultFilter,
  CallOptions,
  ConditionalOptions,
  CounterPickOrder,
  EquipmentType,
  GodStatsSort,
  ItemSlot,
  ItemStatsSort,
  MatchupOrder,
  NamedWindow,
  OpenEnum,
  PatchTrendsOrder,
  Rank,
  RankTrendsOrder,
  RecordType,
  ReleaseOptions,
  Role,
  RoleFilter,
  StatsWindow,
} from "./filters.js";
export { ITEM_SLOTS, isItemSlot, isRank, isRole, RANKS, ROLES } from "./filters.js";
export type {
  BulkGodDetailsOptions,
  GodAspectStats,
  GodCoreItemStats,
  GodDetail,
  GodDetailCounts,
  GodDetailsList,
  GodItemStats,
  GodMatchups,
  GodMatchupsOptions,
  GodRankStats,
  GodRankStatsOptions,
  GodRoleStats,
  GodStarterStats,
  GodStats,
  GodStatsDetail,
  GodStatsDetailOptions,
  GodStatsList,
  GodStatsOptions,
  MatchupBaseline,
  MatchupStats,
  RankBandStats,
  RankBreakdown,
  RankFloor,
  RankFloorSamples,
  RankFloorStats,
  RoleOptions,
  RoleOrMainOptions,
  RowOptions,
  StatAverages,
  StatsContext,
  StatsSample,
  WindowOptions,
  WindowScope,
  WinRecord,
} from "./god-stats.js";
export type {
  AspectStats,
  AspectStatsList,
  AspectStatsOptions,
  ItemGodStats,
  ItemSlotRank,
  ItemSlotStats,
  ItemStatsDetail,
  ItemStatsDetailOptions,
  ItemStatsList,
  ItemStatsOptions,
  ItemUsageStats,
} from "./item-stats.js";
export type {
  BuildCount,
  BuildEquipment,
  BuildScope,
  BuildsContext,
  BulkRecentBuildsOptions,
  GodBuilds,
  GodRecentBuilds,
  GodRecentBuildsOptions,
  RecentBuild,
  RecentBuildsList,
} from "./recent-builds.js";
export type {
  LadderRank,
  NameEntry,
  Patch,
  RanksOptions,
  RowCount,
  SearchMatch,
  SearchNote,
  SearchOptions,
  SearchResults,
} from "./reference.js";
export type { ApiResponse, NotModified, ResponseMetadata, Revalidated } from "./response.js";
export type { RetryPolicy } from "./retry.js";
export type { FetchLike } from "./transport.js";
export type {
  PatchTrend,
  PatchTrendRecord,
  PatchTrends,
  PatchTrendsOptions,
  PatchTrendsScope,
  RankTrend,
  RankTrends,
  RankTrendsOptions,
  RankTrendsScope,
} from "./trends.js";
export { DEFAULT_BASE_URL, DEFAULT_USER_AGENT } from "./version.js";
