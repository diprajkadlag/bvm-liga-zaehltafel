import type { AcroFormTextField, jsPDF } from 'jspdf';
import type {
  ReportContent,
  ReportRow,
  ReportSide,
  ReportSignatures,
} from '../../domain/matchReport';
import {
  signatureBounds,
  strokeToSegments,
  type Signature,
} from '../../domain/signature';

/**
 * Draws the official match report "Badminton-Spielbericht" (Anlage 3 of the
 * Spielordnung of BLV-NRW) as one A4 page in landscape format.
 *
 * All positions are in millimetres from the top left corner. They come from
 * the report form that the teams of the league already use.
 */

export interface RenderReportOptions {
  signatures?: ReportSignatures;
  /** Small text at the bottom right, e.g. time and fingerprint. */
  footer?: string;
  /** Empty places become form fields, so a person can type into the PDF. */
  fillable?: boolean;
}

const LEFT = 14;
const RIGHT = 283;
const TABLE_RIGHT = 288;
const TABLE_TOP = 36;
const HEAD_MIDDLE = 41;
const ROWS_TOP = 46;
const ROW_HEIGHT = 10;
const TOTAL_HEIGHT = 8;
const STANDARD_ROWS = 8;

const COLUMN = {
  playOrder: 14,
  discipline: 25,
  home: 39,
  away: 113,
  set1: 187,
  set2: 201,
  set3: 215,
  pointsHome: 229,
  pointsAway: 239,
  setsHome: 249,
  setsAway: 258,
  matchesHome: 267,
  matchesAway: 277,
} as const;

/**
 * jsPDF measures a text up to 2 % narrower than the PDF shows it: it knows the
 * letter widths with two digits only, and it breaks lines with kerning.
 */
const MEASURE_TOLERANCE = 0.98;

const SET_COLUMNS = [COLUMN.set1, COLUMN.set2, COLUMN.set3] as const;
const SET_WIDTH = 14;

const NUMBER_COLUMNS = [
  { title: 'Punkte', key: 'points', home: [229, 239], away: [239, 249] },
  { title: 'Sätze', key: 'setsWon', home: [249, 258], away: [258, 267] },
  { title: 'Spiele', key: 'matches', home: [267, 277], away: [277, 288] },
] as const;

const SIGNATURE_LINES = {
  home: { from: 99, to: 179, label: 'Mannschaftsführer Heimmannschaft' },
  away: { from: 196, to: 276, label: 'Mannschaftsführer Gastmannschaft' },
} as const;

type FontStyle = 'normal' | 'bold';
type Align = 'left' | 'center' | 'right';

interface TextStyle {
  size: number;
  style?: FontStyle;
  align?: Align;
  maxWidth?: number;
}

const middle = ([from, to]: readonly [number, number]) => (from + to) / 2;

/**
 * jsPDF's built-in Helvetica knows the letters of Western Europe (WinAnsi).
 * Other letters lose their accent or become "?", so a gap in a name is visible.
 * Without this step, one unknown letter would make the complete line unreadable.
 */
export function sanitizeForPdf(value: string): string {
  const WITHOUT_ACCENT: Record<string, string> = {
    Ł: 'L',
    ł: 'l',
    Đ: 'D',
    đ: 'd',
    ı: 'i',
    Ə: 'E',
    ə: 'e',
    '→': '->',
    '\u2212': '-',
  };
  return value
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFFŠšŽžŒœŸ€‚„“”‘’–—…•]/g, (char) => {
      const known = WITHOUT_ACCENT[char];
      if (known) return known;
      return char
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x20-\x7E\xA1-\xFF]/g, (rest) =>
          /\p{L}/u.test(rest) ? '?' : '',
        );
    });
}

/**
 * The winner is bold, also when the loser has more points. Without a winner
 * both sides look the same.
 */
function sideStyles(
  winner: ReportContent['winner'],
  equal: FontStyle,
): [home: FontStyle, away: FontStyle] {
  if (winner === 'home') return ['bold', 'normal'];
  if (winner === 'away') return ['normal', 'bold'];
  return [equal, equal];
}

class ReportPage {
  constructor(
    private readonly doc: jsPDF,
    private readonly fillable: boolean,
  ) {}

  /** Invisible form field over an empty place. `y` is the lower edge. */
  field(
    name: string,
    x: number,
    y: number,
    width: number,
    { size = 9.5, align = 'left' as Align, height = 5.4 } = {},
  ): void {
    if (!this.fillable) return;
    const TextField = this.doc.AcroForm.TextField as unknown as new () => AcroFormTextField;
    const field = new TextField();
    field.fieldName = name;
    field.x = x;
    field.y = y - height;
    field.width = width;
    field.height = height;
    field.fontName = 'helvetica';
    field.fontSize = size;
    field.textAlign = align;
    this.doc.addField(field);
  }

  text(value: string, x: number, y: number, text: TextStyle): void {
    if (!value) return;
    const { doc } = this;
    const clean = sanitizeForPdf(value);
    doc.setFont('helvetica', text.style ?? 'normal');
    doc.setFontSize(text.size);
    if (text.maxWidth) {
      const width = this.widthOf(clean, text.size, text.style);
      const limit = text.maxWidth * MEASURE_TOLERANCE;
      if (width > limit) doc.setFontSize((text.size * limit) / width);
    }
    doc.text(clean, x, y, { align: text.align ?? 'left' });
  }

  /** Width as the text is drawn, so without kerning between the letters. */
  widthOf(value: string, size: number, style: FontStyle = 'normal'): number {
    const { doc } = this;
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    const units = doc.getStringUnitWidth(sanitizeForPdf(value), {
      doKerning: false,
    });
    return (units * size) / doc.internal.scaleFactor;
  }

  /** Breaks a text into lines that fit into `width`. */
  wrap(value: string, size: number, width: number): string[] {
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(size);
    return this.doc.splitTextToSize(
      sanitizeForPdf(value),
      width * MEASURE_TOLERANCE,
    ) as string[];
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.2): void {
    this.doc.setLineWidth(width);
    this.doc.line(x1, y1, x2, y2);
  }

  /** "Label: value" with a writing line below the value */
  labelled(
    label: string,
    value: string,
    x: number,
    y: number,
    lineEnd: number,
    style: FontStyle = 'bold',
  ): void {
    this.text(label, x, y, { size: 9 });
    const valueX = x + this.widthOf(label, 9) + 1.5;
    this.text(value, valueX, y - 0.4, {
      size: 10,
      style,
      maxWidth: lineEnd - valueX,
    });
    this.line(valueX, y + 0.8, lineEnd, y + 0.8);
    if (!value) {
      this.field(label.replace(/[^A-Za-zäöüß]/g, ''), valueX, y + 0.6, lineEnd - valueX);
    }
  }

  /** One set score. The winner of the set is bold, a star marks awarded points. */
  setScore(set: ReportRow['sets'][number], centerX: number, y: number): void {
    const size = 9.5;
    const winner =
      set.home === set.away ? null : set.home > set.away ? 'home' : 'away';
    const [homeStyle, awayStyle] = sideStyles(winner, 'normal');
    const parts: [string, FontStyle][] = [
      [String(set.home), homeStyle],
      [':', 'normal'],
      [String(set.away), awayStyle],
      ...(set.credited ? ([['*', 'normal']] as [string, FontStyle][]) : []),
    ];
    const total = parts.reduce(
      (sum, [value, style]) => sum + this.widthOf(value, size, style),
      0,
    );
    let x = centerX - total / 2;
    for (const [value, style] of parts) {
      this.text(value, x, y, { size, style });
      x += this.widthOf(value, size, style);
    }
  }

  signature(
    signature: Signature,
    centerX: number,
    lineY: number,
    maxHeight: number,
  ): void {
    const bounds = signatureBounds(signature.strokes);
    if (!bounds) return;
    const MAX_WIDTH = 56;
    const BELOW_LINE = 0.6;
    const scale = Math.min(
      MAX_WIDTH / Math.max(bounds.width, 0.01),
      maxHeight / Math.max(bounds.height, 0.01),
      // A tiny signature must not become a giant one
      30,
    );
    const left = centerX - (bounds.width * scale) / 2;
    const top = lineY + BELOW_LINE - bounds.height * scale;
    const px = (x: number) => left + (x - bounds.x) * scale;
    const py = (y: number) => top + (y - bounds.y) * scale;

    const { doc } = this;
    doc.setLineWidth(0.35);
    doc.setLineCap('round');
    doc.setLineJoin('round');
    for (const stroke of signature.strokes) {
      for (const s of strokeToSegments(stroke)) {
        if (s.type === 'move') doc.moveTo(px(s.x), py(s.y));
        else if (s.type === 'line') doc.lineTo(px(s.x), py(s.y));
        else {
          doc.curveTo(px(s.x1), py(s.y1), px(s.x2), py(s.y2), px(s.x), py(s.y));
        }
      }
      doc.stroke();
    }
    doc.setLineCap('butt');
    doc.setLineJoin('miter');
  }
}

function drawHeader(page: ReportPage, content: ReportContent): void {
  page.text('Badminton-Spielbericht', LEFT, 16, { size: 16, style: 'bold' });
  if (content.mini) {
    const titleWidth = page.widthOf('Badminton-Spielbericht', 16, 'bold');
    page.text('für Minimannschaften', LEFT + titleWidth + 1.5, 16, {
      size: 7.5,
      maxWidth: 104 - LEFT - titleWidth,
    });
  }

  // The losing team is a little lighter, so the winner is visible at once
  const [homeStyle, awayStyle] = sideStyles(content.winner, 'bold');
  page.labelled('Gruppenbezeichnung:', content.groupCode, 106, 16, 170);
  page.labelled('Staffel-Nr.:', content.groupNumber, 176, 16, 208);
  page.labelled('Datum:', content.date, 214, 16, RIGHT);
  page.labelled('Heimverein:', content.homeTeam, LEFT, 24, 134, homeStyle);
  page.labelled('Gastverein:', content.awayTeam, 142, 24, RIGHT, awayStyle);
  page.labelled('Austragungsstätte:', content.venue, LEFT, 31, 204);
  page.text(content.division, RIGHT, 31, {
    size: 8,
    align: 'right',
    maxWidth: RIGHT - 208,
  });
}

function drawTableHead(page: ReportPage): void {
  const head: TextStyle = { size: 7.5, style: 'bold' };
  const secondLine = 39.8 + 3.04;
  page.text('Spiel-', 19.5, 39.8, { ...head, align: 'center' });
  page.text('folge', 19.5, secondLine, { ...head, align: 'center' });
  page.text('Diszi-', 32, 39.8, { ...head, align: 'center' });
  page.text('plin', 32, secondLine, { ...head, align: 'center' });
  page.text('Heimverein', COLUMN.home + 1.2, 39.8, head);
  page.text('Name, Vorname', COLUMN.home + 1.2, secondLine, head);
  page.text('Gastverein', COLUMN.away + 1.2, 39.8, head);
  page.text('Name, Vorname', COLUMN.away + 1.2, secondLine, head);
  SET_COLUMNS.forEach((x, i) =>
    page.text(`${i + 1}. Satz`, x + SET_WIDTH / 2, 44.6, {
      ...head,
      align: 'center',
    }),
  );
  for (const { title, home, away } of NUMBER_COLUMNS) {
    page.text(title, home[0] + 1, 39.6, head);
    page.line(home[0], HEAD_MIDDLE, away[1], HEAD_MIDDLE);
    page.text('Heim', middle(home), 44.6, { ...head, align: 'center' });
    page.text('Gast', middle(away), 44.6, { ...head, align: 'center' });
  }
}

function drawPairFields(
  page: ReportPage,
  name: string,
  home: readonly [number, number],
  away: readonly [number, number],
  y: number,
): void {
  for (const [label, [from, to]] of [
    ['Heim', home],
    ['Gast', away],
  ] as const) {
    page.field(`${name} ${label}`, from + 0.5, y, to - from - 1, {
      align: 'center',
    });
  }
}

function drawRow(page: ReportPage, row: ReportRow, index: number): void {
  const top = ROWS_TOP + index * ROW_HEIGHT;
  const baseline = top + 6.2;
  page.line(LEFT, top, TABLE_RIGHT, top);
  page.text(row.playOrder, 19.5, baseline, { size: 9.5, align: 'center' });
  if (!row.playOrder) {
    page.field(`Spielfolge ${row.label}`, 14.6, top + 8, 9.8, { align: 'center' });
  }
  page.text(row.label, 32, baseline, {
    size: 9,
    style: 'bold',
    align: 'center',
  });

  for (const side of ['home', 'away'] as const) {
    const names = row[side];
    const x = (side === 'home' ? COLUMN.home : COLUMN.away) + 1.2;
    names.forEach((name, i) => {
      const y = names.length === 1 ? top + 6.1 : top + 4 + i * 4.2;
      page.text(name, x, y, {
        size: 9.5,
        style: row.winner === side ? 'bold' : 'normal',
        maxWidth: 71,
      });
      if (!name && row.winner === null) {
        page.field(
          `${row.label} ${side === 'home' ? 'Heim' : 'Gast'} ${i + 1}`,
          x - 0.6,
          y + 1.1,
          72,
          { height: 4.4 },
        );
      }
    });
  }

  row.sets.forEach((set, i) => {
    page.setScore(set, SET_COLUMNS[i]! + SET_WIDTH / 2, baseline);
  });
  if (row.matches === null) {
    SET_COLUMNS.slice(row.sets.length).forEach((x, i) =>
      page.field(
        `${row.label} Satz ${row.sets.length + i + 1}`,
        x + 0.6,
        top + 8,
        SET_WIDTH - 1.2,
        { align: 'center' },
      ),
    );
  }

  for (const { title, key, home, away } of NUMBER_COLUMNS) {
    const pair = row[key];
    if (!pair) {
      drawPairFields(page, `${row.label} ${title}`, home, away, top + 8);
      continue;
    }
    const [homeStyle, awayStyle] = sideStyles(row.winner, 'normal');
    page.text(String(pair[0]), middle(home), baseline, {
      size: 9.5,
      style: homeStyle,
      align: 'center',
    });
    page.text(String(pair[1]), middle(away), baseline, {
      size: 9.5,
      style: awayStyle,
      align: 'center',
    });
  }
}

function drawTotals(
  page: ReportPage,
  content: ReportContent,
  top: number,
): void {
  const baseline = top + 5.5;
  page.line(LEFT, top, TABLE_RIGHT, top, 0.4);
  page.text('Sieger:', 16, baseline, { size: 10, style: 'bold' });
  const winner =
    content.winner === 'home'
      ? content.homeTeam
      : content.winner === 'away'
        ? content.awayTeam
        : content.winner === 'draw'
          ? 'unentschieden'
          : '';
  page.text(winner, 32, baseline, { size: 10, style: 'bold', maxWidth: 130 });
  if (!winner) page.field('Sieger', 31.5, top + 7, 130, { size: 10 });
  page.text('Ergebnis:', 185, baseline, {
    size: 10,
    style: 'bold',
    align: 'right',
  });

  const totals = [
    content.totals.points,
    content.totals.sets,
    content.totals.matches,
  ];
  NUMBER_COLUMNS.forEach(({ title, home, away }, i) => {
    const pair = totals[i];
    if (!pair) {
      drawPairFields(page, `Ergebnis ${title}`, home, away, top + 7);
      return;
    }
    const [homeStyle, awayStyle] = sideStyles(content.winner, 'bold');
    page.text(String(pair[0]), middle(home), baseline, {
      size: 10.5,
      style: homeStyle,
      align: 'center',
    });
    page.text(String(pair[1]), middle(away), baseline, {
      size: 10.5,
      style: awayStyle,
      align: 'center',
    });
  });
}

function drawTableLines(page: ReportPage, rowsBottom: number): void {
  const bottom = rowsBottom + TOTAL_HEIGHT;
  const names = [COLUMN.discipline, COLUMN.home, COLUMN.away];
  for (const x of names) page.line(x, TABLE_TOP, x, rowsBottom);
  for (const x of [COLUMN.set1, COLUMN.pointsHome, COLUMN.setsHome, COLUMN.matchesHome]) {
    page.line(x, TABLE_TOP, x, bottom, 0.4);
  }
  for (const x of [COLUMN.set2, COLUMN.set3]) page.line(x, TABLE_TOP, x, bottom);
  for (const x of [COLUMN.pointsAway, COLUMN.setsAway, COLUMN.matchesAway]) {
    page.line(x, HEAD_MIDDLE, x, bottom);
  }
}

const SMALLEST_REMARK = 6.5;

/**
 * Text behind a label on one writing line. A long text gets smaller, then a
 * second line. What still does not fit is the return value: it goes to an extra
 * page, so that nothing is lost and everything stays readable.
 */
function drawRemark(
  page: ReportPage,
  label: string,
  value: string,
  y: number,
  [from, to] = [LEFT + page.widthOf(label, 9) + 2, RIGHT],
): string | null {
  page.text(label, LEFT, y, { size: 9 });
  const width = to - from;
  page.line(from, y + 0.8, to, y + 0.8);
  if (!value) {
    page.field(label.replace(/[^A-Za-zäöüß]/g, ''), from, y + 0.7, width, {
      size: 9,
      height: 4.8,
    });
    return null;
  }

  const oneLineSize = Math.min(
    9,
    (9 * width * MEASURE_TOLERANCE) / page.widthOf(value, 9),
  );
  if (oneLineSize >= SMALLEST_REMARK) {
    page.text(value, from, y - 0.1, { size: oneLineSize });
    return null;
  }
  const lines = page.wrap(value, SMALLEST_REMARK, width);
  if (lines.length <= 2) {
    lines.forEach((line, i) =>
      page.text(line, from, y - 2.2 + i * 2.4, { size: SMALLEST_REMARK }),
    );
    return null;
  }
  page.text('siehe Seite 2', from, y - 0.1, { size: 9 });
  return value;
}

const LAST_LINE = 200;

/** Page 2 and the following ones, for texts that need more than two lines. */
function drawExtraPages(
  doc: jsPDF,
  page: ReportPage,
  content: ReportContent,
  parts: Array<{ title: string; text: string }>,
  footer: string,
): void {
  let y = Infinity;
  const moveDown = (distance: number) => {
    y += distance;
    if (y <= LAST_LINE) return;
    doc.addPage('a4', 'landscape');
    doc.setTextColor(120);
    page.text(footer, RIGHT, 207, { size: 7, align: 'right' });
    doc.setTextColor(0);
    page.text(
      `Seite ${doc.getNumberOfPages()} zum Spielbericht ${content.homeTeam} – ${content.awayTeam}, ${content.date}`,
      LEFT,
      16,
      { size: 11, style: 'bold', maxWidth: RIGHT - LEFT },
    );
    y = 26;
  };
  for (const { title, text } of parts) {
    moveDown(10);
    page.text(title, LEFT, y, { size: 9, style: 'bold' });
    for (const line of page.wrap(text, 9, RIGHT - LEFT)) {
      moveDown(4.6);
      page.text(line, LEFT, y, { size: 9 });
    }
  }
}

function drawSignatureLine(
  page: ReportPage,
  side: ReportSide,
  y: number,
  signature: Signature | undefined,
  maxHeight: number,
): void {
  const { from, to, label } = SIGNATURE_LINES[side];
  const center = middle([from, to]);
  page.line(from, y, to, y);
  page.text(label, center, y + 3.5, { size: 8, align: 'center' });
  if (signature) page.signature(signature, center, y, maxHeight);
}

/** Draws the complete report into an empty A4 landscape document. */
export function renderMatchReport(
  doc: jsPDF,
  content: ReportContent,
  { signatures = {}, footer = '', fillable = false }: RenderReportOptions = {},
): void {
  const page = new ReportPage(doc, fillable);
  doc.setDrawColor(0);
  doc.setTextColor(0);

  drawHeader(page, content);

  const rowsBottom = ROWS_TOP + content.rows.length * ROW_HEIGHT;
  doc.setLineWidth(0.5);
  doc.rect(
    LEFT,
    TABLE_TOP,
    TABLE_RIGHT - LEFT,
    rowsBottom + TOTAL_HEIGHT - TABLE_TOP,
  );
  drawTableHead(page);
  page.line(LEFT, ROWS_TOP, TABLE_RIGHT, ROWS_TOP);
  content.rows.forEach((row, i) => drawRow(page, row, i));
  drawTableLines(page, rowsBottom);
  drawTotals(page, content, rowsBottom);

  // A Mini team plays 6 matches: everything below the table moves up
  const up = (STANDARD_ROWS - content.rows.length) * ROW_HEIGHT;
  page.text(
    'Die Richtigkeit wird bescheinigt. Das Spiel hat unter Beachtung der zuständigen Spielordnung stattgefunden. Die Spielberechtigungsliste hat vorgelegen.',
    LEFT,
    138.5 - up,
    { size: 8 },
  );
  const incidents = drawRemark(
    page,
    'Besondere Vorkommnisse:',
    content.incidents,
    143.5 - up,
  );
  const substitutes = drawRemark(
    page,
    'Eingesetzte (vorgesehene) Ersatzspieler:',
    content.substitutes,
    149.5 - up,
  );

  drawSignatureLine(page, 'home', 167.5 - up, signatures.home, 15);
  drawSignatureLine(page, 'away', 167.5 - up, signatures.away, 15);

  page.text('Protestvorbehalt gem. SpO BLV-NRW:', LEFT, 176.5 - up, { size: 9 });
  const protestReason = drawRemark(
    page,
    'Protestgrund:',
    content.protestReason,
    181.5 - up,
    [36, 159],
  );
  page.text('Uhrzeit:', 164, 181.5 - up, { size: 9 });
  page.line(177, 182.3 - up, 199, 182.3 - up);
  page.text(content.protestTime, 177.5, 181.4 - up, { size: 9, maxWidth: 21 });
  const isProtestSigned = signatures.protestHome || signatures.protestAway;
  if (!content.protestTime && !isProtestSigned) {
    page.field('Protest Uhrzeit', 177, 182.2 - up, 22, { size: 9, height: 4.8 });
  }
  // Less height here: the line for "Protestgrund" is right above
  drawSignatureLine(page, 'home', 192.5 - up, signatures.protestHome, 9.5);
  drawSignatureLine(page, 'away', 192.5 - up, signatures.protestAway, 9.5);

  doc.setTextColor(120);
  page.text('Anlage 3 der SpO', LEFT, 207, { size: 7 });
  page.text(footer, RIGHT, 207, { size: 7, align: 'right' });
  doc.setTextColor(0);

  const longTexts = [
    { title: 'Besondere Vorkommnisse', text: incidents },
    { title: 'Eingesetzte (vorgesehene) Ersatzspieler', text: substitutes },
    { title: 'Protestgrund', text: protestReason },
  ].flatMap(({ title, text }) => (text ? [{ title, text }] : []));
  drawExtraPages(doc, page, content, longTexts, footer);
}

/** Creates the PDF file. The PDF library loads only when a person needs it. */
export async function createMatchReportPdf(
  content: ReportContent,
  options: RenderReportOptions = {},
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    // jsPDF would compress the form fields too, and then no viewer finds them
    compress: !options.fillable,
  });
  doc.setProperties({
    title: `Spielbericht ${content.homeTeam} – ${content.awayTeam}`,
    subject: content.date,
    creator: 'BVM Liga',
  });
  renderMatchReport(doc, content, options);
  return doc.output('blob');
}
