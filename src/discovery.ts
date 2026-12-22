import {
  array,
  from,
  list,
  map,
  nullable,
  object,
  openEnum,
  plainEnvelope,
  string,
  uint,
  uint32,
} from "./decode.js";
import type { NamedWindow, OpenEnum, Rank, Role } from "./filters.js";
import type { ResponseMetadata } from "./response.js";

/** The API manifest: the current release, what stats can be scoped to, and the licence terms. */
export interface Manifest {
  /** API stability level, `"beta"` at the time of writing. */
  stability: string;
  /** ID of the data release every other response is computed from. */
  release: string;
  /** Patch the god and item catalogue describes. */
  cataloguePatch: string;
  /** Content version of the catalogue. */
  catalogue: VersionTag;
  /** Patch the `current-patch` window refers to. */
  currentPatch: string;
  /** When the stats were last recomputed, as an RFC 3339 timestamp. */
  statsComputedAt: string;
  /** Content version of the recent-builds data. */
  recentBuilds: VersionTag;
  /** The ranks, roles and time windows stats can be scoped to. */
  scopes: Scopes;
  /** URLs of the bulk downloads for this release. */
  bulk: BulkUrls;
  /** Documentation and related links, keyed by name. */
  links: Record<string, string>;
  /** Free-text notes about the data. */
  notes: string[];
  /** Licence terms for the data. */
  license: License;
}

/** An opaque content version; it changes when the content does. */
export interface VersionTag {
  version: string;
}

/** What stats can be scoped to. */
export interface Scopes {
  /** Rank floors. Each rank includes all higher ranks. */
  ranks: RankScope[];
  /** Role IDs, such as `"jungle"`. */
  roles: OpenEnum<Role>[];
  /** Sample sizes, keyed by window ID and then by rank ID. `null` while a window is pending. */
  samples: Record<string, Record<string, SampleSize> | null>;
  /** Time windows stats are available for. */
  windows: ManifestWindow[];
}

/** A rank floor stats can be filtered to. */
export interface RankScope {
  /** Rank ID, such as `"master"`. */
  id: OpenEnum<Rank>;
  /** Lowest SR included. */
  minSr: number;
  /** Display label, such as `"Master and above"`. */
  label: string;
}

/** How much data backs a window at a rank. */
export interface SampleSize {
  matches: number;
  games: number;
}

/** A time window stats are available for. */
export interface ManifestWindow {
  /** Window ID: a named window such as `"7d"`, or a patch ID such as `"ob50"`. */
  id: OpenEnum<NamedWindow>;
  /** The patch this window covers. `null` for rolling windows. */
  patch: string | null;
  /** Display name of the patch. `null` for rolling windows. */
  name: string | null;
  /** Availability: stats can be queried when it is `"ready"`. */
  status: OpenEnum<"ready" | "pending">;
  /** Start of the window, as an RFC 3339 timestamp. */
  startsAt: string | null;
  /** End of the window, as an RFC 3339 timestamp. */
  endsAt: string | null;
  /** Content version of the window's stats. */
  version: string | null;
}

/** URLs of the bulk downloads for the current release. */
export interface BulkUrls {
  /** The full god catalogue. */
  gods: string;
  /** The full item catalogue. */
  items: string;
  /** God detail stats, keyed by rank ID and then by role ID (or `"all"`). */
  godDetails: Record<string, Record<string, string>>;
  /** Recent builds, keyed by rank ID. */
  recentBuilds: Record<string, string>;
}

/** Licence terms for the data the API serves. */
export interface License {
  /** Terms for the stats, including how to credit them. */
  stats: string;
  /** The credit line to show, such as `"Stats by smitebrain"`. */
  attribution: string;
  /** Ownership notice for game names, text and art. */
  gameContent: string;
}

/** The API home: what the API is and where its documentation lives. */
export interface ApiHome {
  /** The API's name, `"smitebrain API"` at the time of writing. */
  name: string;
  /** API stability level, `"beta"` at the time of writing. */
  stability: string;
  /** Where an agent should start reading. */
  start: string;
  /** Where the API's documentation and endpoints live. */
  links: HomeLinks;
}

/** The links the API home names. */
export interface HomeLinks {
  /** The manifest: the current release and the available scopes. */
  manifest: string;
  /** The HTML API reference. */
  docs: string;
  /** The Markdown quick start. */
  quickStart: string;
  /** The OpenAPI JSON document. */
  openapi: string;
  /** The plain-text guide for agents. */
  llms: string;
  /** The MCP Streamable HTTP endpoint. */
  mcp: string;
  /** The agent guide with REST and MCP examples. */
  skill: string;
}

/**
 * The API catalogue ([RFC 9727](https://www.rfc-editor.org/info/rfc9727)):
 * links to the API's description and documentation, grouped by API.
 */
export interface ApiCatalog {
  /** One entry per API the catalogue lists. */
  linkset: ApiCatalogEntry[];
}

/** One API in an {@link ApiCatalog} and its links. */
export interface ApiCatalogEntry {
  /** The API's base URL. */
  anchor: string;
  /** Machine-readable descriptions, such as the OpenAPI document (`service-desc` in the JSON). */
  serviceDesc: ApiCatalogLink[];
  /** Human-readable documentation (`service-doc` in the JSON). */
  serviceDoc: ApiCatalogLink[];
  /** Other documents that describe the API, such as a plain-text guide. */
  describedby: ApiCatalogLink[];
}

/** A link in an {@link ApiCatalogEntry}. */
export interface ApiCatalogLink {
  /** The document's URL. */
  href: string;
  /** The document's media type, such as `"text/plain"`, if the API gave one. */
  type: string | null;
}

/** A fetched {@link ApiCatalog}. It is not computed from a data release, so it names none. */
export interface ApiCatalogResponse extends ResponseMetadata {
  /** The catalogue. */
  data: ApiCatalog;
}

const versionTag = object<VersionTag>({ version: string });

export const manifestBody = plainEnvelope(
  object<Manifest>({
    stability: string,
    release: string,
    cataloguePatch: string,
    catalogue: versionTag,
    currentPatch: string,
    statsComputedAt: string,
    recentBuilds: versionTag,
    scopes: object<Scopes>({
      ranks: array(
        object<RankScope>({ id: openEnum<OpenEnum<Rank>>(), minSr: uint32, label: string }),
      ),
      roles: array(openEnum<OpenEnum<Role>>()),
      samples: map(nullable(map(object<SampleSize>({ matches: uint, games: uint })))),
      windows: array(
        object<ManifestWindow>({
          id: openEnum<ManifestWindow["id"]>(),
          patch: nullable(string),
          name: nullable(string),
          status: openEnum<ManifestWindow["status"]>(),
          startsAt: nullable(string),
          endsAt: nullable(string),
          version: nullable(string),
        }),
      ),
    }),
    bulk: object<BulkUrls>({
      gods: string,
      items: string,
      godDetails: map(map(string)),
      recentBuilds: map(string),
    }),
    links: map(string),
    notes: list(string),
    license: object<License>({ stats: string, attribution: string, gameContent: string }),
  }),
);

export const homeBody = plainEnvelope(
  object<ApiHome>({
    name: string,
    stability: string,
    start: string,
    links: object<HomeLinks>({
      manifest: string,
      docs: string,
      quickStart: string,
      openapi: string,
      llms: string,
      mcp: string,
      skill: string,
    }),
  }),
);

const links = list(object<ApiCatalogLink>({ href: string, type: nullable(string) }));

export const apiCatalogBody = object<ApiCatalog>({
  linkset: array(
    object<ApiCatalogEntry>({
      anchor: string,
      serviceDesc: from("service-desc", links),
      serviceDoc: from("service-doc", links),
      describedby: links,
    }),
  ),
});
