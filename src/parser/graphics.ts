// Beeldanalyse van veldkaarten (pijlen, receptiepunten, distributie). Wordt uitgewerkt in fase 3.
import type { PdfContent } from './pdf.ts';
import type { Check, DirectionPanel, ReceptionData, DistributionData, ReportType } from '../model/types.ts';

export function parseDirections(_c: PdfContent, _t: ReportType): { panels: DirectionPanel[]; checks: Check[] } {
  return { panels: [], checks: [] };
}
export function parseReception(_c: PdfContent): Pick<ReceptionData, 'rotations' | 'players' | 'checks'> {
  return { rotations: [], players: [], checks: [] };
}
export function parseDistribution(_c: PdfContent): Pick<DistributionData, 'panels' | 'checks'> {
  return { panels: [], checks: [] };
}
