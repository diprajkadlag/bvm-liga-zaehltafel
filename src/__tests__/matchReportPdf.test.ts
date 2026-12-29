import { jsPDF } from 'jspdf';
import { describe, expect, it } from 'vitest';
import {
  buildReportContent,
  type ReportContent,
} from '../domain/matchReport';
import {
  createMatchReportPdf,
  renderMatchReport,
  sanitizeForPdf,
  type RenderReportOptions,
} from '../services/pdf/matchReportPdf';
import {
  HOME_HALL,
  disciplinesWith,
  makeTeam,
  makeTie,
  sets,
} from './helpers/leagueFixtures';

interface PdfText {
  text: string;
  bold: boolean;
  /** Font size and left edge in points */
  size: number;
  x: number;
}

function render(content: ReportContent, options: RenderReportOptions = {}) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: false,
  });
  renderMatchReport(doc, content, options);
  const raw = doc.output();
  const boldFont = String(doc.setFont('helvetica', 'bold').getFont().id);
  const texts: PdfText[] = [];
  let font = '';
  let size = 0;
  let x = 0;
  for (const m of raw.matchAll(
    /\/(F\d+) ([\d.]+) Tf|([\d.]+) [\d.]+ Td|\(((?:\\.|[^\\)])*)\) Tj/g,
  )) {
    if (m[1]) {
      font = m[1];
      size = Number(m[2]);
    } else if (m[3]) {
      x = Number(m[3]);
    } else {
      const text = m[4]!.replace(/\\(.)/g, '$1');
      texts.push({ text, bold: font === boldFont, size, x });
    }
  }
  return { raw, texts, pages: doc.getNumberOfPages() };
}

const isBold = (texts: PdfText[], text: string) => {
  const hits = texts.filter((t) => t.text === text);
  expect(hits, `"${text}" in the PDF`).not.toHaveLength(0);
  return hits.every((t) => t.bold);
};

const TIE = makeTie({
  status: 'completed',
  disciplines: disciplinesWith({
    '1HD': {
      homePlayers: ['Max Muster', 'Jan Beispiel'],
      awayPlayers: ['Ole Test', 'Tim Probe'],
      sets: sets('21:8', '21:19'),
      outcome: 'completed',
    },
    '1HE': {
      homePlayers: ['Karl Krug'],
      awayPlayers: ['Udo Ufer'],
      sets: sets('14:21', '13:21'),
      outcome: 'completed',
    },
    '2HE': {
      homePlayers: ['Hans Holm'],
      awayPlayers: ['Bernd Berg'],
      sets: sets('21:12', '21:10'),
      outcome: 'completed',
    },
  }),
});
const CONTENT = buildReportContent({
  tie: TIE,
  team: makeTeam({ groupCode: 'O19-N1-KL', groupNumber: '065' }),
  venue: HOME_HALL,
});

describe('PDF of the match report', () => {
  const { texts, pages, raw } = render(CONTENT, { footer: 'Erstellt heute' });

  it('is one A4 page in landscape format with the texts of the form', () => {
    expect(pages).toBe(1);
    expect(raw).toMatch(/\/MediaBox \[0 0 841\.\d+ 595\.\d+\]/);
    const all = texts.map((t) => t.text);
    for (const label of [
      'Badminton-Spielbericht',
      'Gruppenbezeichnung:',
      'Staffel-Nr.:',
      'Heimverein:',
      'Gastverein:',
      'Besondere Vorkommnisse:',
      'Protestvorbehalt gem. SpO BLV-NRW:',
      'Mannschaftsführer Heimmannschaft',
      'Mannschaftsführer Gastmannschaft',
      'O19-N1-KL',
      '065',
      'Erstellt heute',
    ]) {
      expect(all).toContain(label);
    }
  });

  it('prints the winner bold and the other side in normal letters', () => {
    expect(isBold(texts, 'Muster, Max')).toBe(true);
    expect(isBold(texts, 'Beispiel, Jan')).toBe(true);
    expect(isBold(texts, 'Test, Ole')).toBe(false);
    expect(isBold(texts, 'Ufer, Udo')).toBe(true);
    expect(isBold(texts, 'Krug, Karl')).toBe(false);
    // Home leads 2:1
    expect(isBold(texts, 'Tbd. Osterfeld 2')).toBe(false);
  });

  it('prints the larger number of a set bold', () => {
    expect(isBold(texts, '8')).toBe(false);
    expect(isBold(texts, '14')).toBe(false);
    expect(isBold(texts, '19')).toBe(false);
    expect(texts.filter((t) => t.text === '21').every((t) => t.bold)).toBe(true);
    // Points of HD1: 42 to 27
    expect(isBold(texts, '42')).toBe(true);
    expect(isBold(texts, '27')).toBe(false);
  });

  it('names no winner in bold when both sides have the same result', () => {
    const draw = render({
      ...CONTENT,
      winner: 'draw',
      totals: { points: [200, 200], sets: [8, 8], matches: [4, 4] },
    });
    expect(draw.texts.map((t) => t.text)).toContain('unentschieden');
    expect(isBold(draw.texts, '1. BV Mülheim 7')).toBe(true);
    expect(isBold(draw.texts, 'Tbd. Osterfeld 2')).toBe(true);
  });

  it('has form fields for empty places, but not in a signed report', () => {
    const open = render(CONTENT, { fillable: true });
    expect(open.raw).toContain('/AcroForm');
    expect(open.raw).toMatch(/\/T \(HD2 Heim 1\)/);
    // No field on top of a printed name
    expect(open.raw).not.toMatch(/\/T \(HD1 Heim 1\)/);
    expect(raw).not.toContain('/AcroForm');
  });

  it('draws a signature as a line above "Mannschaftsführer"', () => {
    const curves = (text: string) => (text.match(/ c$/gm) ?? []).length;
    const signed = render(CONTENT, {
      signatures: {
        home: {
          signedAt: '2026-12-19T20:00:00Z',
          strokes: [[0.1, 0.5, 0.3, 0.2, 0.5, 0.8, 0.9, 0.4]],
        },
      },
    });
    expect(curves(raw)).toBe(0);
    expect(curves(signed.raw)).toBe(2);
  });

  it('puts a very long remark on a second page, complete', () => {
    const words = Array.from({ length: 160 }, (_, i) => `Wort${i}`);
    const long = render({ ...CONTENT, incidents: words.join(' ') });
    expect(long.pages).toBe(2);
    const all = long.texts.map((t) => t.text).join(' ');
    expect(all).toContain('siehe Seite 2');
    for (const word of words) expect(all).toContain(word);
  });

  it('keeps a middle-length remark on the first page', () => {
    const remark = Array.from({ length: 34 }, (_, i) => `Hinweis${i}`).join(' ');
    const result = render({ ...CONTENT, incidents: remark });
    expect(result.pages).toBe(1);
    expect(result.texts.map((t) => t.text).join(' ')).toContain('Hinweis33');
  });

  it('makes a long text smaller until it ends before the border', () => {
    // Every "n" of Helvetica and Helvetica-Bold is this wide on the paper
    const WIDTH_OF_N = { normal: 0.556, bold: 0.611 };
    const MM = 25.4 / 72;
    const rightEdge = ({ text, size, x, bold }: PdfText) =>
      (x + text.length * size * WIDTH_OF_N[bold ? 'bold' : 'normal']) * MM;

    const remark = 'n'.repeat(150);
    const name = 'n'.repeat(60);
    const [first, ...others] = CONTENT.rows;
    const { texts: all } = render({
      ...CONTENT,
      incidents: remark,
      rows: [{ ...first!, home: [name, 'Beispiel, Jan'] }, ...others],
    });
    const remarkText = all.find((t) => t.text === remark)!;
    const nameText = all.find((t) => t.text === name)!;
    // The writing line ends at 283 mm, the column of the home team at 113 mm
    expect(rightEdge(remarkText)).toBeGreaterThan(275);
    expect(rightEdge(remarkText)).toBeLessThanOrEqual(283);
    expect(nameText.bold).toBe(true);
    expect(rightEdge(nameText)).toBeLessThanOrEqual(112);
  });

  it('a Mini team report has six rows and says so', () => {
    const mini = render(
      buildReportContent({
        tie: makeTie({ disciplines: disciplinesWith({}, 'nrw-6-21') }),
        team: makeTeam({ scoringFormat: 'nrw-6-21' }),
      }),
    );
    const all = mini.texts.map((t) => t.text);
    expect(all).toContain('für Minimannschaften');
    expect(all).toContain('E4');
    expect(all).not.toContain('HE3');
  });

  it('becomes a small PDF file', async () => {
    const file = await createMatchReportPdf(CONTENT);
    expect(file.type).toBe('application/pdf');
    expect(file.size).toBeGreaterThan(2_000);
    expect(file.size).toBeLessThan(60_000);
  });
});

describe('Letters in the PDF', () => {
  it.each([
    ['Müßig – „Öl“ … 5 €', 'Müßig – „Öl“ … 5 €'],
    ['Łukasz Đorđević', 'Lukasz Dordevic'],
    ['Şahin  Çelik\nĞ', 'Sahin Çelik G'],
    ['Šimić Žan', 'Šimic Žan'],
    ['Sieg 🏸!', 'Sieg !'],
  ])('%s', (input, expected) => {
    expect(sanitizeForPdf(input)).toBe(expected);
  });
});
