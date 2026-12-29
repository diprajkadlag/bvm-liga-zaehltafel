import {
  EMPTY_REPORT_DETAILS,
  buildReportContent,
  isSameReport,
  type BuildReportOptions,
  type ProtestSlot,
  type ReportContent,
  type ReportDetails,
  type ReportSlot,
} from '../../domain/matchReport';
import type { Signature } from '../../domain/signature';

/**
 * Remarks and signatures of a match report stay on this device. The cloud
 * database is open for reading, and nobody may copy a signature from there.
 */
export interface StoredReport {
  details: ReportDetails;
  /** Both captains sign the complete report after the last match. */
  signed: SignedReport | null;
  /**
   * A protest is signed at once, often before the first match. These two
   * signatures fix only the reason and the time of the protest.
   */
  protestSignatures: Partial<Record<ProtestSlot, Signature>>;
}

export interface SignedReport {
  /** Frozen copy: the captains signed exactly this content. */
  content: ReportContent;
  fingerprint: string;
  signatures: Partial<Record<ReportSlot, Signature>>;
}

export const reportStorageKey = (tieId: string) => `bvm_zaehl_report_${tieId}`;

export function loadReport(tieId: string): StoredReport {
  try {
    const stored = JSON.parse(
      localStorage.getItem(reportStorageKey(tieId)) ?? 'null',
    ) as Partial<StoredReport> | null;
    return {
      details: { ...EMPTY_REPORT_DETAILS, ...stored?.details },
      signed: Array.isArray(stored?.signed?.content?.rows)
        ? stored.signed
        : null,
      protestSignatures: stored?.protestSignatures ?? {},
    };
  } catch {
    return { details: EMPTY_REPORT_DETAILS, signed: null, protestSignatures: {} };
  }
}

/** Returns `false` when the browser does not store anything (private mode). */
export function saveReport(tieId: string, report: StoredReport): boolean {
  try {
    localStorage.setItem(reportStorageKey(tieId), JSON.stringify(report));
    return true;
  } catch {
    return false;
  }
}

/** For "Begegnung zurücksetzen": the report belongs to the deleted result. */
export function removeReport(tieId: string): void {
  try {
    localStorage.removeItem(reportStorageKey(tieId));
  } catch {
    // Without storage there is no report to delete
  }
}

/** For the match page: did both captains sign, and does it still fit? */
export function getReportState(
  options: BuildReportOptions,
): 'open' | 'signed' | 'changed' {
  const { details, signed } = loadReport(options.tie.id);
  if (!signed?.signatures.home || !signed.signatures.away) return 'open';
  return isSameReport(signed.content, buildReportContent({ ...options, details }))
    ? 'signed'
    : 'changed';
}
