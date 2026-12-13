/**
 * Exact print-point text constraints and zero-truncation SVG layout fitting
 * calibrated for PDF Standard 14 fonts (Helvetica, Times, Courier) across
 * US Letter & A4 cards in 4-up, 6-up, and 8-up densities.
 */

export const CARD_TEXT_LIMITS = {
  shopNameMaxChars: 24,
  taglineMaxChars: 38,
  messageMaxChars: 150,
  messageMaxLines: 4,
  footerMaxLines: 2,
  footerMaxCharsPerLine: 26,
  footerMaxTotalChars: 53, // 26 + '\n' + 26
  qrUrlMaxChars: 160,
  qrLabelMaxChars: 16,
} as const;

export type PdfFontKind = 'helvetica' | 'helvetica-bold' | 'times' | 'times-bold' | 'courier';

/**
 * Clamp single-line text to an exact character limit while stripping line breaks.
 */
export function clampSingleLine(raw: string, maxChars: number): string {
  return raw.replace(/[\r\n]+/g, ' ').slice(0, maxChars);
}

/**
 * Clamp Card Message to a maximum number of explicit lines and total characters.
 */
export function clampMessageText(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const limitedLines = normalized
    .split('\n')
    .slice(0, CARD_TEXT_LIMITS.messageMaxLines)
    .join('\n');
  return limitedLines.slice(0, CARD_TEXT_LIMITS.messageMaxChars);
}

/**
 * Clamp Discount Code / Social Handle to at most 2 explicit lines,
 * with each individual line capped at 26 characters so neither line
 * can overflow or push the second line off the footer.
 */
export function clampFooterPromoText(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized
    .split('\n')
    .slice(0, CARD_TEXT_LIMITS.footerMaxLines)
    .map((line) => line.slice(0, CARD_TEXT_LIMITS.footerMaxCharsPerLine));
  return lines.join('\n').slice(0, CARD_TEXT_LIMITS.footerMaxTotalChars);
}

export function countExplicitLines(text: string): number {
  if (!text) return 1;
  return text.replace(/\r\n/g, '\n').split('\n').length;
}

export function getFooterLineLengths(text: string): [number, number] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return [lines[0]?.length ?? 0, lines[1]?.length ?? 0];
}

/**
 * Conservative PDF Standard 14 glyph advance width factors (in ems).
 * Slightly conservative (+3-5%) so browser preview and svg2pdf.js output
 * never exceed the measured bounding box.
 */
function charWidthEm(ch: string, font: PdfFontKind): number {
  if (font === 'courier') {
    return 0.62;
  }

  const isBold = font === 'helvetica-bold' || font === 'times-bold';
  const isSerif = font === 'times' || font === 'times-bold';
  const boldBoost = isBold ? 1.07 : 1.0;

  if (ch === ' ') return (isSerif ? 0.27 : 0.30) * boldBoost;
  if ('iIl1!|.,:;`\'"·•'.includes(ch)) return (isSerif ? 0.30 : 0.29) * boldBoost;
  if ('fjt()[]{}'.includes(ch)) return (isSerif ? 0.36 : 0.37) * boldBoost;
  if ('r-'.includes(ch)) return (isSerif ? 0.38 : 0.39) * boldBoost;
  if ('WM@%'.includes(ch)) return (isSerif ? 0.94 : 0.96) * boldBoost;
  if ('mw#&'.includes(ch)) return (isSerif ? 0.82 : 0.85) * boldBoost;
  if (ch >= 'A' && ch <= 'Z') {
    if ('OQCGD'.includes(ch)) return (isSerif ? 0.76 : 0.78) * boldBoost;
    return (isSerif ? 0.70 : 0.72) * boldBoost;
  }
  if (ch >= '0' && ch <= '9') return (isSerif ? 0.54 : 0.58) * boldBoost;
  return (isSerif ? 0.52 : 0.55) * boldBoost;
}

export function measurePdfTextWidth(
  text: string,
  fontSize: number,
  font: PdfFontKind,
  letterSpacing = 0
): number {
  if (!text) return 0;
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    width += charWidthEm(text[i], font) * fontSize;
  }
  if (text.length > 1 && letterSpacing > 0) {
    width += (text.length - 1) * letterSpacing;
  }
  return width;
}

export interface FittedSingleLine {
  text: string;
  fontSize: number;
  letterSpacing: number;
}

/**
 * Fit a single-line string into maxWidthPt by gently scaling down fontSize
 * and letterSpacing only if needed—never truncating characters.
 */
export function fitSingleLineText(
  rawText: string,
  maxWidthPt: number,
  baseFontSize: number,
  minFontSize: number,
  font: PdfFontKind,
  baseLetterSpacing = 0
): FittedSingleLine {
  const text = rawText.trim();
  if (!text) {
    return { text: '', fontSize: baseFontSize, letterSpacing: baseLetterSpacing };
  }

  let fontSize = baseFontSize;
  let letterSpacing = baseLetterSpacing;

  if (measurePdfTextWidth(text, fontSize, font, letterSpacing) <= maxWidthPt) {
    return { text, fontSize, letterSpacing };
  }

  // First proportionally scale fontSize and letterSpacing down smoothly
  const measured = measurePdfTextWidth(text, fontSize, font, letterSpacing);
  const ratio = maxWidthPt / measured;
  fontSize = Math.max(minFontSize, Number((baseFontSize * ratio * 0.985).toFixed(2)));
  letterSpacing =
    baseLetterSpacing > 0
      ? Number((baseLetterSpacing * Math.min(1, ratio)).toFixed(2))
      : 0;

  // Fine-tune in small steps if still slightly over width (e.g., extreme wide uppercase)
  while (
    fontSize > 3.5 &&
    measurePdfTextWidth(text, fontSize, font, letterSpacing) > maxWidthPt
  ) {
    fontSize = Number((fontSize - 0.15).toFixed(2));
    if (letterSpacing > 0) {
      letterSpacing = Math.max(0, Number((letterSpacing - 0.08).toFixed(2)));
    }
  }

  return { text, fontSize, letterSpacing };
}

export interface FittedFooterLines {
  lines: string[];
  primaryFontSize: number;
  secondaryFontSize: number;
  lineHeight: number;
  letterSpacing: number;
}

/**
 * Fit up to 2 explicit footer lines (Discount Code / Social Handle) so EVERY
 * explicit line renders intact on its own single line without wrapping into
 * another line or truncating any character.
 */
export function fitFooterLines(
  rawText: string,
  maxWidthPt: number,
  baseFontSize: number,
  baseLineHeight: number,
  primaryFont: PdfFontKind,
  secondaryFont: PdfFontKind,
  baseLetterSpacing = 0.25
): FittedFooterLines {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, CARD_TEXT_LIMITS.footerMaxLines);

  if (lines.length === 0) {
    return {
      lines: [],
      primaryFontSize: baseFontSize,
      secondaryFontSize: Number((baseFontSize * 0.92).toFixed(2)),
      lineHeight: baseLineHeight,
      letterSpacing: baseLetterSpacing,
    };
  }

  let scale = 1;
  let letterSpacing = baseLetterSpacing;

  const fitsAtScale = (s: number, ls: number): boolean => {
    const pSize = baseFontSize * s;
    const sSize = baseFontSize * 0.92 * s;
    for (let i = 0; i < lines.length; i++) {
      const fSize = i === 0 ? pSize : sSize;
      const font = i === 0 ? primaryFont : secondaryFont;
      if (measurePdfTextWidth(lines[i], fSize, font, ls) > maxWidthPt) {
        return false;
      }
    }
    return true;
  };

  while (scale > 0.55 && !fitsAtScale(scale, letterSpacing)) {
    scale = Number((scale - 0.025).toFixed(3));
    if (letterSpacing > 0) {
      letterSpacing = Math.max(0, Number((letterSpacing - 0.02).toFixed(2)));
    }
  }

  const primaryFontSize = Number((baseFontSize * scale).toFixed(2));
  const secondaryFontSize = Number((baseFontSize * 0.92 * scale).toFixed(2));
  const lineHeight = Number(
    Math.max(primaryFontSize * 1.26, baseLineHeight * Math.max(0.82, scale)).toFixed(2)
  );

  return {
    lines,
    primaryFontSize,
    secondaryFontSize,
    lineHeight,
    letterSpacing,
  };
}

function splitUnbrokenWord(
  word: string,
  maxWidthPt: number,
  fontSize: number,
  font: PdfFontKind
): string[] {
  const parts: string[] = [];
  let start = 0;
  while (start < word.length) {
    let end = start + 1;
    while (
      end < word.length &&
      measurePdfTextWidth(word.slice(start, end + 1), fontSize, font) <= maxWidthPt
    ) {
      end++;
    }
    parts.push(word.slice(start, end));
    start = end;
  }
  return parts;
}

function wrapAllLinesNoTruncation(
  rawText: string,
  maxWidthPt: number,
  fontSize: number,
  font: PdfFontKind
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized
    .split('\n')
    .slice(0, CARD_TEXT_LIMITS.messageMaxLines);
  const lines: string[] = [];

  for (let p = 0; p < paragraphs.length; p++) {
    const paragraph = paragraphs[p].trim();
    if (!paragraph) {
      if (lines.length > 0) {
        lines.push('');
      }
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = '';

    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measurePdfTextWidth(candidate, fontSize, font) <= maxWidthPt) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = '';
        }
        if (measurePdfTextWidth(word, fontSize, font) <= maxWidthPt) {
          currentLine = word;
        } else {
          const chunks = splitUnbrokenWord(word, maxWidthPt, fontSize, font);
          for (let c = 0; c < chunks.length - 1; c++) {
            lines.push(chunks[c]);
          }
          currentLine = chunks[chunks.length - 1] ?? '';
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

export interface FittedMessageBlock {
  lines: string[];
  fontSize: number;
  lineHeight: number;
}

/**
 * Fit multi-line Card Message cleanly inside (maxWidthPt × maxBaselineSpanPt)
 * with ZERO dropped lines and ZERO ellipsis truncation.
 */
export function fitMessageBlock(
  rawText: string,
  maxWidthPt: number,
  maxBaselineSpanPt: number,
  baseFontSize: number,
  baseLineHeight: number,
  font: PdfFontKind
): FittedMessageBlock {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { lines: [], fontSize: baseFontSize, lineHeight: baseLineHeight };
  }

  const lineHeightRatio = baseLineHeight / baseFontSize;
  let fontSize = baseFontSize;
  let lineHeight = baseLineHeight;
  let lines = wrapAllLinesNoTruncation(trimmed, maxWidthPt, fontSize, font);

  const baselineSpanWithDescender = (
    lineCount: number,
    fSize: number,
    lHeight: number
  ): number => (lineCount <= 1 ? fSize * 0.25 : (lineCount - 1) * lHeight + fSize * 0.25);

  while (
    fontSize > 4.6 &&
    baselineSpanWithDescender(lines.length, fontSize, lineHeight) > maxBaselineSpanPt
  ) {
    fontSize = Number((fontSize - 0.2).toFixed(2));
    lineHeight = Number((fontSize * Math.max(1.24, lineHeightRatio * 0.97)).toFixed(2));
    lines = wrapAllLinesNoTruncation(trimmed, maxWidthPt, fontSize, font);
  }

  return { lines, fontSize, lineHeight };
}
