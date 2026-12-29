import {
  buildReportFilename,
  fingerprintReport,
  type ReportContent,
} from '../../domain/matchReport';
import { formatGermanTimestampWithSeconds } from '../../domain/timezone';
import type { Tie } from '../../types/domain';
import { createMatchReportPdf } from '../pdf/matchReportPdf';
import type { StoredReport } from './reportStorage';

/** Creates the PDF file. With `signed`, the frozen and signed version counts. */
export async function createReportFile(
  tie: Tie,
  content: ReportContent,
  { signed, protestSignatures }: Partial<StoredReport> = {},
): Promise<File> {
  const signedAt = Object.values(signed?.signatures ?? {})
    .map((signature) => signature.signedAt)
    .sort()
    .at(-1);
  const fingerprint = signed?.fingerprint ?? (await fingerprintReport(content));
  const time = formatGermanTimestampWithSeconds(
    signedAt ?? new Date().toISOString(),
  );

  const pdf = await createMatchReportPdf(signed?.content ?? content, {
    signatures: { ...signed?.signatures, ...protestSignatures },
    footer: `${signedAt ? 'Festgeschrieben' : 'Erstellt'} ${time} · Fingerabdruck ${fingerprint}`,
    // Nobody may type into a report that a captain has signed
    fillable: !signedAt,
  });
  return new File([pdf], buildReportFilename(tie), { type: 'application/pdf' });
}
