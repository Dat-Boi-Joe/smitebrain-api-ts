import { boolean, object } from "./decode.js";
import type { ResponseMetadata } from "./response.js";

/** The kind of problem a {@link FeedbackReport} is about. */
export type FeedbackCategory =
  "wrong_data" | "missing_data" | "error" | "confusing_docs" | "feature_request" | "other";

/** The most characters each field of a {@link FeedbackReport} may hold. */
export const FEEDBACK_LIMITS = {
  summary: 1000,
  tool: 100,
  route: 100,
  details: 2000,
} as const;

/**
 * A report about the API. It goes to the SmiteBrain operators: leave
 * credentials and personal information out of it, `details` especially.
 */
export interface FeedbackReport {
  /** The kind of problem. */
  readonly category: FeedbackCategory;
  /** What went wrong or was missing, in 1 to 1,000 characters. */
  readonly summary: string;
  /** The MCP tool the report is about, in at most 100 characters. */
  readonly tool?: string | undefined;
  /** The REST route the report is about, such as `"/v1/gods"`, in at most 100 characters. */
  readonly route?: string | undefined;
  /** What was sent and what came back, in at most 2,000 characters. */
  readonly details?: string | undefined;
}

/** A text field of a {@link FeedbackReport}. */
export type FeedbackField = keyof typeof FEEDBACK_LIMITS;

/** Why a {@link FeedbackReport} breaks the API's limits. */
export type FeedbackProblem =
  | { readonly reason: "empty-summary" }
  | {
      readonly reason: "too-long";
      /** The field that is too long. */
      readonly field: FeedbackField;
      /** The most characters it may hold. */
      readonly max: number;
      /** How many characters it holds. */
      readonly length: number;
    };

/** The API's answer to a report: it was received. */
export interface FeedbackReceipt extends Pick<ResponseMetadata, "rateLimitPolicy"> {
  /** Whether the report was accepted. The API sends `true`. */
  accepted: boolean;
}

/**
 * Check a report against the API's limits, as `client.feedback` does before it
 * sends anything. Returns the first problem, or `null` if the report is fine.
 */
export function checkFeedback(report: FeedbackReport): FeedbackProblem | null {
  if (report.summary === "") return { reason: "empty-summary" };
  for (const field of ["summary", "tool", "route", "details"] as const) {
    // Spreading counts characters rather than UTF-16 units.
    const length = [...(report[field] ?? "")].length;
    const max = FEEDBACK_LIMITS[field];
    if (length > max) return { reason: "too-long", field, max, length };
  }
  return null;
}

export const receiptBody = object<{ accepted: boolean }>({ accepted: boolean });
