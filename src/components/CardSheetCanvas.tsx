import React, { useMemo } from 'react';
import type {
  CardLayoutId,
  HostTier,
  PaperConfig,
  ThemeId,
  ThemeOption,
} from '../types/print';
import { generateQrMatrix, type QrMatrixResult } from '../utils/qrCode';

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'ink-saver',
    name: 'Ink Saver',
    description: 'Minimalist boutique typography in crisp black & white',
    isPro: false,
    swatchClasses: ['bg-[#FFFFFF]', 'bg-[#111111]', 'bg-[#71717A]'],
  },
  {
    id: 'boho-handmade',
    name: 'Boho Handmade',
    description: 'Warm Kraft-style flat border with botanical line art',
    isPro: true,
    swatchClasses: ['bg-[#F6EFE6]', 'bg-[#B86B4B]', 'bg-[#3B2A22]'],
  },
  {
    id: 'modern-luxe',
    name: 'Modern Luxe',
    description: 'Serif monogram frame with refined muted gold accents',
    isPro: true,
    swatchClasses: ['bg-[#FCFBF8]', 'bg-[#18181B]', 'bg-[#B08D57]'],
  },
  {
    id: 'sage-atelier',
    name: 'Sage Atelier',
    description: 'Soft sage tint with deep forest ribbon & studio typography',
    isPro: true,
    swatchClasses: ['bg-[#F2F6F3]', 'bg-[#2C4A3E]', 'bg-[#6D8A7B]'],
  },
];

export interface CardGridMetrics {
  cols: number;
  rows: number;
  cardCount: number;
  cutCount: number;
  orientationLabel: 'Portrait' | 'Landscape';
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
  gapPt: number;
  cardW: number;
  cardH: number;
  dimensionLabel: string;
}

// Print-production trim geometry (all marks stay cleanly inside the 36 pt safe margin):
// 4 pt outer bleed + 2 pt white clearance + 10 pt perimeter crop marks = 16 pt outer trim inset.
const BLEED_PT = 4;
const CROP_OFFSET_PT = 6;
const CROP_LENGTH_PT = 10;
const TRIM_INSET_PT = CROP_OFFSET_PT + CROP_LENGTH_PT;
const CARD_GAP_PT = 0;

export function getCardGridMetrics(
  paper: PaperConfig,
  layout: CardLayoutId
): CardGridMetrics {
  const cols = 2;
  const rows = layout === '4-up' ? 2 : layout === '6-up' ? 3 : 4;
  const cardCount = cols * rows;
  const cutCount = cols + 1 + (rows + 1);

  const gridX = paper.marginPt + TRIM_INSET_PT;
  const gridY = paper.marginPt + TRIM_INSET_PT;
  const gridW = paper.widthPt - gridX * 2;
  const gridH = paper.heightPt - gridY * 2;

  const cardW = (gridW - CARD_GAP_PT * (cols - 1)) / cols;
  const cardH = (gridH - CARD_GAP_PT * (rows - 1)) / rows;
  const orientationLabel: 'Portrait' | 'Landscape' =
    layout === '4-up' ? 'Portrait' : 'Landscape';

  const dimensionLabel =
    paper.id === 'a4'
      ? `${((cardW / 72) * 25.4).toFixed(1)} × ${((cardH / 72) * 25.4).toFixed(1)} mm`
      : `${(cardW / 72).toFixed(2)} × ${(cardH / 72).toFixed(2)} in`;

  return {
    cols,
    rows,
    cardCount,
    cutCount,
    orientationLabel,
    gridX,
    gridY,
    gridW,
    gridH,
    gapPt: CARD_GAP_PT,
    cardW,
    cardH,
    dimensionLabel,
  };
}

interface ThemePalette {
  cardFill: string;
  outerBorderStroke: string | null;
  insetFrameStroke: string | null;
  insetFrameWidth: number;
  insetFrameRadius: number;
  accentColor: string;
  secondaryAccent: string;
  dividerStroke: string;
  shopNameFill: string;
  taglineFill: string;
  bodyFill: string;
  footerFill: string;
  qrFill: string;
  qrLabelFill: string;
  cropMarkStroke: string;
  headingFont: string;
  bodyFont: string;
  footerFont: string;
}

const THEME_PALETTES: Record<ThemeId, ThemePalette> = {
  'ink-saver': {
    cardFill: '#FFFFFF',
    outerBorderStroke: '#D4D4D8',
    insetFrameStroke: null,
    insetFrameWidth: 0,
    insetFrameRadius: 0,
    accentColor: '#111111',
    secondaryAccent: '#71717A',
    dividerStroke: '#E4E4E7',
    shopNameFill: '#111111',
    taglineFill: '#52525B',
    bodyFill: '#27272A',
    footerFill: '#111111',
    qrFill: '#111111',
    qrLabelFill: '#52525B',
    cropMarkStroke: '#71717A',
    headingFont: '"Helvetica", Arial, sans-serif',
    bodyFont: '"Helvetica", Arial, sans-serif',
    footerFont: '"Helvetica", Arial, sans-serif',
  },
  'boho-handmade': {
    cardFill: '#F6EFE6',
    outerBorderStroke: null,
    insetFrameStroke: '#B86B4B',
    insetFrameWidth: 0.85,
    insetFrameRadius: 3,
    accentColor: '#B86B4B',
    secondaryAccent: '#7C8A70',
    dividerStroke: '#D9C5B2',
    shopNameFill: '#3B2A22',
    taglineFill: '#9F583B',
    bodyFill: '#4E3B31',
    footerFill: '#3B2A22',
    qrFill: '#3B2A22',
    qrLabelFill: '#785B4C',
    cropMarkStroke: '#8C7A6B',
    headingFont: '"Times", Georgia, serif',
    bodyFont: '"Helvetica", Arial, sans-serif',
    footerFont: '"Helvetica", Arial, sans-serif',
  },
  'modern-luxe': {
    cardFill: '#FCFBF8',
    outerBorderStroke: null,
    insetFrameStroke: '#B08D57',
    insetFrameWidth: 0.7,
    insetFrameRadius: 0,
    accentColor: '#B08D57',
    secondaryAccent: '#876A3D',
    dividerStroke: '#DFD0B4',
    shopNameFill: '#18181B',
    taglineFill: '#876A3D',
    bodyFill: '#3F3F46',
    footerFill: '#18181B',
    qrFill: '#18181B',
    qrLabelFill: '#71717A',
    cropMarkStroke: '#71717A',
    headingFont: '"Times", Georgia, serif',
    bodyFont: '"Helvetica", Arial, sans-serif',
    footerFont: '"Times", Georgia, serif',
  },
  'sage-atelier': {
    cardFill: '#F2F6F3',
    outerBorderStroke: null,
    insetFrameStroke: '#B8C9BF',
    insetFrameWidth: 0.7,
    insetFrameRadius: 0,
    accentColor: '#2C4A3E',
    secondaryAccent: '#6D8A7B',
    dividerStroke: '#C5D4CB',
    shopNameFill: '#1F362D',
    taglineFill: '#4E6E5E',
    bodyFill: '#2F3E37',
    footerFill: '#1F362D',
    qrFill: '#1F362D',
    qrLabelFill: '#557062',
    cropMarkStroke: '#6E8278',
    headingFont: '"Helvetica", Arial, sans-serif',
    bodyFont: '"Helvetica", Arial, sans-serif',
    footerFont: '"Courier", monospace',
  },
};

interface DensityLayoutSpec {
  padX: number;
  padY: number;
  ornamentY: number;
  ornamentScale: number;
  shopNameY: number;
  shopNameSize: number;
  taglineY: number;
  taglineSize: number;
  dividerY: number;
  messageStartY: number;
  messageSize: number;
  messageLineHeight: number;
  maxMessageLines: number;
  footerRuleOffset: number;
  qrSize: number;
  qrQuietPad: number;
  qrLabelSize: number;
  footerFontSize: number;
  footerLineHeight: number;
}

function getDensitySpec(layout: CardLayoutId, cardH: number): DensityLayoutSpec {
  if (layout === '4-up') {
    return {
      padX: 24,
      padY: 22,
      ornamentY: 36,
      ornamentScale: 1,
      shopNameY: 75,
      shopNameSize: 14,
      taglineY: 92,
      taglineSize: 8.2,
      dividerY: 106,
      messageStartY: 127,
      messageSize: 9.2,
      messageLineHeight: 14.2,
      maxMessageLines: Math.max(7, Math.floor((cardH - 222) / 14.2)),
      footerRuleOffset: 80,
      qrSize: 44,
      qrQuietPad: 2.5,
      qrLabelSize: 6.2,
      footerFontSize: 8.2,
      footerLineHeight: 11.5,
    };
  }

  if (layout === '6-up') {
    return {
      padX: 21,
      padY: 17,
      ornamentY: 26,
      ornamentScale: 0.78,
      shopNameY: 53,
      shopNameSize: 12,
      taglineY: 66,
      taglineSize: 7.4,
      dividerY: 75,
      messageStartY: 90,
      messageSize: 8.1,
      messageLineHeight: 11.8,
      maxMessageLines: Math.max(4, Math.floor((cardH - 164) / 11.8)),
      footerRuleOffset: 65,
      qrSize: 35,
      qrQuietPad: 2,
      qrLabelSize: 5.8,
      footerFontSize: 7.4,
      footerLineHeight: 10.2,
    };
  }

  return {
    padX: 19,
    padY: 14,
    ornamentY: 20,
    ornamentScale: 0.62,
    shopNameY: 41,
    shopNameSize: 10.5,
    taglineY: 51.5,
    taglineSize: 6.8,
    dividerY: 58.5,
    messageStartY: 70.5,
    messageSize: 7.2,
    messageLineHeight: 9.6,
    maxMessageLines: Math.max(3, Math.floor((cardH - 134) / 9.6)),
    footerRuleOffset: 56,
    qrSize: 29,
    qrQuietPad: 1.8,
    qrLabelSize: 5.2,
    footerFontSize: 6.8,
    footerLineHeight: 9.2,
  };
}

function estimateCharWidthFactor(
  ch: string,
  isSerif: boolean,
  isMono = false
): number {
  if (isMono) return 0.62;
  if (ch === ' ') return 0.28;
  if ('iIl1!|.,:;`\'"'.includes(ch)) return 0.27;
  if ('fjt()[]{}'.includes(ch)) return 0.34;
  if ('mwMW@#%&'.includes(ch)) return isSerif ? 0.84 : 0.86;
  if (ch >= 'A' && ch <= 'Z') return isSerif ? 0.68 : 0.67;
  if (ch >= '0' && ch <= '9') return 0.56;
  return isSerif ? 0.49 : 0.52;
}

function measureApproxWidth(
  text: string,
  fontSize: number,
  isSerif: boolean,
  letterSpacing = 0,
  isMono = false
): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    width += estimateCharWidthFactor(text[i], isSerif, isMono) * fontSize;
  }
  if (text.length > 1 && letterSpacing > 0) {
    width += (text.length - 1) * letterSpacing;
  }
  return width;
}

function truncateToWidth(
  text: string,
  maxWidthPt: number,
  fontSize: number,
  isSerif: boolean,
  letterSpacing = 0,
  isMono = false
): string {
  const cleaned = text.trim();
  if (!cleaned) return '';
  if (
    measureApproxWidth(cleaned, fontSize, isSerif, letterSpacing, isMono) <=
    maxWidthPt
  ) {
    return cleaned;
  }
  let end = cleaned.length;
  while (
    end > 1 &&
    measureApproxWidth(
      `${cleaned.slice(0, end).trimEnd()}…`,
      fontSize,
      isSerif,
      letterSpacing,
      isMono
    ) > maxWidthPt
  ) {
    end--;
  }
  return `${cleaned.slice(0, end).trimEnd()}…`;
}

function wrapTextLines(
  rawText: string,
  maxWidthPt: number,
  fontSize: number,
  isSerif: boolean,
  maxLines: number,
  isMono = false,
  letterSpacing = 0
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized || maxLines <= 0) return [];

  const paragraphs = normalized.split('\n');
  const lines: string[] = [];

  for (let p = 0; p < paragraphs.length; p++) {
    const paragraph = paragraphs[p].trim();
    if (!paragraph) {
      if (lines.length > 0 && lines.length < maxLines) {
        lines.push('');
      }
      continue;
    }

    const words = paragraph.split(/\s+/);
    let currentLine = '';

    for (let w = 0; w < words.length; w++) {
      const word = words[w];
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (
        measureApproxWidth(candidate, fontSize, isSerif, letterSpacing, isMono) <=
        maxWidthPt
      ) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          if (lines.length >= maxLines) {
            lines[maxLines - 1] = truncateToWidth(
              `${lines[maxLines - 1]} ${word}`,
              maxWidthPt,
              fontSize,
              isSerif,
              letterSpacing,
              isMono
            );
            return lines;
          }
        }
        // Handle single very long unbroken token (e.g., long code or URL)
        if (
          measureApproxWidth(word, fontSize, isSerif, letterSpacing, isMono) >
          maxWidthPt
        ) {
          currentLine = truncateToWidth(
            word,
            maxWidthPt,
            fontSize,
            isSerif,
            letterSpacing,
            isMono
          );
        } else {
          currentLine = word;
        }
      }
    }

    if (currentLine) {
      lines.push(currentLine);
      if (lines.length >= maxLines) {
        if (p < paragraphs.length - 1 && paragraphs.slice(p + 1).some((s) => s.trim())) {
          lines[maxLines - 1] = truncateToWidth(
            `${lines[maxLines - 1]}…`,
            maxWidthPt,
            fontSize,
            isSerif,
            letterSpacing,
            isMono
          );
        }
        return lines;
      }
    }
  }

  return lines.slice(0, maxLines);
}

function isBulletedCareMessage(rawText: string): boolean {
  const nonEmptyLines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (nonEmptyLines.length < 2) return false;
  const bulletCount = nonEmptyLines.filter((line) =>
    /^([•\-*·]|\d+[.)])\s+/.test(line)
  ).length;
  return bulletCount >= 2;
}

function extractMonogramInitials(shopName: string): string {
  const words = shopName
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'S';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function renderBotanicalSprig(
  cx: number,
  cy: number,
  scale: number,
  primaryColor: string,
  secondaryColor: string
) {
  return (
    <g transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      {/* Gentle arched horizontal stem */}
      <path
        d="M -26 2 Q -12 -3 0 -1 Q 12 -3 26 2"
        fill="none"
        stroke={primaryColor}
        strokeWidth={0.85}
        strokeLinecap="round"
      />
      {/* Left leaf cluster */}
      <path
        d="M -16 0 C -19 -6 -13 -9 -10 -2 C -12 -1 -14 0 -16 0 Z"
        fill="none"
        stroke={secondaryColor}
        strokeWidth={0.75}
      />
      <path
        d="M -9 -1 C -11 5 -5 7 -4 0 C -6 -1 -7 -1 -9 -1 Z"
        fill="none"
        stroke={primaryColor}
        strokeWidth={0.75}
      />
      {/* Right leaf cluster */}
      <path
        d="M 16 0 C 19 -6 13 -9 10 -2 C 12 -1 14 0 16 0 Z"
        fill="none"
        stroke={secondaryColor}
        strokeWidth={0.75}
      />
      <path
        d="M 9 -1 C 11 5 5 7 4 0 C 6 -1 7 -1 9 -1 Z"
        fill="none"
        stroke={primaryColor}
        strokeWidth={0.75}
      />
      {/* Center upright bud & flanking dots */}
      <path
        d="M 0 -1 L 0 -9"
        fill="none"
        stroke={primaryColor}
        strokeWidth={0.75}
        strokeLinecap="round"
      />
      <ellipse
        cx={0}
        cy={-11.2}
        rx={2.2}
        ry={3.2}
        fill="none"
        stroke={primaryColor}
        strokeWidth={0.75}
      />
      <circle cx={-28.5} cy={2.5} r={1} fill={secondaryColor} />
      <circle cx={28.5} cy={2.5} r={1} fill={secondaryColor} />
    </g>
  );
}

function renderMonogramEmblem(
  cx: number,
  cy: number,
  scale: number,
  initials: string,
  palette: ThemePalette
) {
  const radius = 12 * scale;
  const wingGap = radius + 4 * scale;
  const wingLen = 22 * scale;
  const fontSize = (initials.length > 1 ? 8.5 : 10) * scale;

  return (
    <g>
      <line
        x1={cx - wingGap - wingLen}
        y1={cy}
        x2={cx - wingGap}
        y2={cy}
        stroke={palette.dividerStroke}
        strokeWidth={0.6}
      />
      <line
        x1={cx + wingGap}
        y1={cy}
        x2={cx + wingGap + wingLen}
        y2={cy}
        stroke={palette.dividerStroke}
        strokeWidth={0.6}
      />
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill={palette.cardFill}
        stroke={palette.accentColor}
        strokeWidth={0.8}
      />
      <text
        x={cx}
        y={cy + fontSize * 0.34}
        fill={palette.shopNameFill}
        fontFamily={palette.headingFont}
        fontSize={fontSize}
        fontWeight={700}
        letterSpacing={initials.length > 1 ? 0.6 : 0}
        textAnchor="middle"
        dominantBaseline="alphabetic"
      >
        {initials}
      </text>
    </g>
  );
}

function renderPerimeterCropMarks(
  gridX: number,
  gridY: number,
  gridW: number,
  gridH: number,
  cols: number,
  rows: number,
  cardW: number,
  cardH: number,
  stroke: string
) {
  const off = CROP_OFFSET_PT;
  const len = CROP_LENGTH_PT;
  const rightX = gridX + gridW;
  const bottomY = gridY + gridH;

  const verticalLines: number[] = [];
  for (let c = 0; c <= cols; c++) {
    verticalLines.push(gridX + c * cardW);
  }

  const horizontalLines: number[] = [];
  for (let r = 0; r <= rows; r++) {
    horizontalLines.push(gridY + r * cardH);
  }

  return (
    <g>
      {/* Ultra-thin light-gray dashed cut guides along internal card seams */}
      <g
        stroke="#B8BFC8"
        strokeWidth={0.45}
        strokeDasharray="2.5 3.5"
        strokeLinecap="butt"
      >
        {verticalLines.slice(1, -1).map((x, idx) => (
          <line key={`iv-${idx}`} x1={x} y1={gridY} x2={x} y2={bottomY} />
        ))}
        {horizontalLines.slice(1, -1).map((y, idx) => (
          <line key={`ih-${idx}`} x1={gridX} y1={y} x2={rightX} y2={y} />
        ))}
      </g>

      {/* Outer perimeter straight-through trimmer guides outside bleed */}
      <g stroke={stroke} strokeWidth={0.55} strokeLinecap="butt">
        {verticalLines.map((x, idx) => (
          <React.Fragment key={`v-${idx}`}>
            <line x1={x} y1={gridY - off - len} x2={x} y2={gridY - off} />
            <line x1={x} y1={bottomY + off} x2={x} y2={bottomY + off + len} />
          </React.Fragment>
        ))}
        {horizontalLines.map((y, idx) => (
          <React.Fragment key={`h-${idx}`}>
            <line x1={gridX - off - len} y1={y} x2={gridX - off} y2={y} />
            <line x1={rightX + off} y1={y} x2={rightX + off + len} y2={y} />
          </React.Fragment>
        ))}
      </g>
    </g>
  );
}

function renderQrVectorBlock(
  qr: QrMatrixResult,
  boxX: number,
  boxY: number,
  boxSize: number,
  quietPad: number,
  darkFill: string,
  borderStroke: string
) {
  const innerSize = boxSize - quietPad * 2;
  const moduleSize = innerSize / qr.size;
  const startX = boxX + quietPad;
  const startY = boxY + quietPad;

  return (
    <g>
      {/* Crisp white quiet-zone backing guarantees smartphone scanning on any card tint */}
      <rect
        x={boxX}
        y={boxY}
        width={boxSize}
        height={boxSize}
        fill="#FFFFFF"
        stroke={borderStroke}
        strokeWidth={0.35}
      />
      {qr.runs.map((run, idx) => (
        <rect
          key={idx}
          x={Number((startX + run.col * moduleSize).toFixed(3))}
          y={Number((startY + run.row * moduleSize).toFixed(3))}
          width={Number((run.length * moduleSize + 0.04).toFixed(3))}
          height={Number((moduleSize + 0.04).toFixed(3))}
          fill={darkFill}
        />
      ))}
    </g>
  );
}

export interface CardSheetCanvasProps {
  shopName: string;
  tagline: string;
  message: string;
  footerPromo: string;
  qrUrl: string;
  qrLabel: string;
  layout: CardLayoutId;
  showCropMarks: boolean;
  paper: PaperConfig;
  themeId: ThemeId;
  hostTier?: HostTier;
  sheetWidthClass?: string;
  onRegisterSvg: (pageIndex: number, el: SVGSVGElement | null) => void;
}

export function CardSheetCanvas({
  shopName,
  tagline,
  message,
  footerPromo,
  qrUrl,
  qrLabel,
  layout,
  showCropMarks,
  paper,
  themeId,
  hostTier = 'free',
  sheetWidthClass = 'sheet-fit-letter',
  onRegisterSvg,
}: CardSheetCanvasProps) {
  const palette = THEME_PALETTES[themeId];
  const activeTheme =
    THEME_OPTIONS.find((option) => option.id === themeId) ?? THEME_OPTIONS[0];
  const showFreeWatermark = hostTier !== 'pro' && !activeTheme.isPro;

  const metrics = useMemo(
    () => getCardGridMetrics(paper, layout),
    [paper, layout]
  );

  const qrMatrix = useMemo(() => generateQrMatrix(qrUrl), [qrUrl]);

  const { widthPt, heightPt } = paper;
  const { cols, rows, gridX, gridY, gridW, gridH, gapPt, cardW, cardH } = metrics;
  const spec = getDensitySpec(layout, cardH);
  const hasTintedFill = palette.cardFill !== '#FFFFFF';
  const frameInset = 11;

  const isHeadingSerif = palette.headingFont.includes('Times');
  const isFooterSerif = palette.footerFont.includes('Times');

  const contentW = cardW - spec.padX * 2;
  const centerX = cardW / 2;

  const displayShopName = truncateToWidth(
    (shopName || 'Your Shop Name').toUpperCase(),
    contentW,
    spec.shopNameSize,
    isHeadingSerif,
    1.4
  );

  const displayTagline = truncateToWidth(
    tagline,
    contentW,
    spec.taglineSize,
    isHeadingSerif,
    0.4
  );

  const alignMessageLeft = isBulletedCareMessage(message);
  const messageLines = useMemo(
    () =>
      wrapTextLines(
        message,
        alignMessageLeft ? contentW - 4 : contentW - 2,
        spec.messageSize,
        false,
        spec.maxMessageLines
      ),
    [message, alignMessageLeft, contentW, spec.messageSize, spec.maxMessageLines]
  );

  const hasQr = qrMatrix !== null;
  const qrCaptionText = truncateToWidth(
    qrLabel.trim(),
    spec.qrSize + 16,
    spec.qrLabelSize,
    false,
    0.2
  );

  const footerTopY = cardH - spec.footerRuleOffset;
  const qrBoxX = cardW - spec.padX - spec.qrSize;
  const qrBoxY = footerTopY + (layout === '4-up' ? 8 : layout === '6-up' ? 6 : 4.5);

  const isFooterMono = palette.footerFont.includes('Courier');
  const footerPromoMaxW = hasQr ? contentW - spec.qrSize - 12 : contentW;
  const footerPromoLines = useMemo(
    () =>
      wrapTextLines(
        footerPromo,
        footerPromoMaxW,
        spec.footerFontSize,
        isFooterSerif,
        2,
        isFooterMono,
        0.3
      ),
    [footerPromo, footerPromoMaxW, spec.footerFontSize, isFooterSerif, isFooterMono]
  );

  const monogramInitials = extractMonogramInitials(shopName || 'Shop');

  // Precompute card tile coordinates across the flush single-cut sheet grid
  const cardTiles = useMemo(() => {
    const tiles: Array<{ row: number; col: number; x: number; y: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        tiles.push({
          row: r,
          col: c,
          x: gridX + c * (cardW + gapPt),
          y: gridY + r * (cardH + gapPt),
        });
      }
    }
    return tiles;
  }, [rows, cols, gridX, gridY, cardW, cardH, gapPt]);

  const aspectClass =
    paper.id === 'a4' ? 'aspect-[595.28/841.89]' : 'aspect-[612/792]';

  // Build vertical centering offset for the message block so short & long messages look balanced
  const messageBlockBottomLimit = footerTopY - (layout === '4-up' ? 14 : 9);
  const availableMsgH = Math.max(0, messageBlockBottomLimit - spec.messageStartY);
  const actualMsgH =
    messageLines.length > 0
      ? (messageLines.length - 1) * spec.messageLineHeight + spec.messageSize
      : 0;
  const messageVerticalShift = Math.max(
    0,
    Math.min(18, (availableMsgH - actualMsgH) * 0.35)
  );

  // Vertically balance footer promo text against QR box or bottom footer area
  const footerTextBlockH =
    footerPromoLines.length > 0
      ? (footerPromoLines.length - 1) * spec.footerLineHeight + spec.footerFontSize
      : 0;
  const footerZoneCenterY = hasQr
    ? qrBoxY + spec.qrSize / 2
    : footerTopY + (cardH - frameInset - footerTopY) / 2;
  const footerFirstLineY =
    footerZoneCenterY - footerTextBlockH / 2 + spec.footerFontSize * 0.8;

  const renderCardFace = (key: string, tx: number, ty: number) => (
    <g key={key} transform={`translate(${tx.toFixed(2)}, ${ty.toFixed(2)})`}>
      {/* Pro theme forgiving inset frame (11 pt / ~3.9 mm safe margin from trim edge) */}
      {palette.insetFrameStroke ? (
        <rect
          x={frameInset}
          y={frameInset}
          width={cardW - frameInset * 2}
          height={cardH - frameInset * 2}
          rx={palette.insetFrameRadius}
          ry={palette.insetFrameRadius}
          fill="none"
          stroke={palette.insetFrameStroke}
          strokeWidth={palette.insetFrameWidth}
        />
      ) : null}

      {/* Sage Atelier inset deep forest header bar (safely 11 pt inside cut edge—zero trim risk) */}
      {themeId === 'sage-atelier' ? (
        <rect
          x={frameInset}
          y={frameInset}
          width={cardW - frameInset * 2}
          height={layout === '4-up' ? 5 : layout === '6-up' ? 4 : 3.5}
          fill={palette.accentColor}
        />
      ) : null}

      {/* Modern Luxe architectural inner corner ticks */}
      {themeId === 'modern-luxe' ? (
        <g stroke={palette.accentColor} strokeWidth={0.55} fill="none">
          {/* Top-Left */}
          <polyline
            points={`${frameInset + 3.5},${frameInset + 8.5} ${frameInset + 3.5},${frameInset + 3.5} ${frameInset + 8.5},${frameInset + 3.5}`}
          />
          {/* Top-Right */}
          <polyline
            points={`${cardW - frameInset - 8.5},${frameInset + 3.5} ${cardW - frameInset - 3.5},${frameInset + 3.5} ${cardW - frameInset - 3.5},${frameInset + 8.5}`}
          />
          {/* Bottom-Left */}
          <polyline
            points={`${frameInset + 3.5},${cardH - frameInset - 8.5} ${frameInset + 3.5},${cardH - frameInset - 3.5} ${frameInset + 8.5},${cardH - frameInset - 3.5}`}
          />
          {/* Bottom-Right */}
          <polyline
            points={`${cardW - frameInset - 8.5},${cardH - frameInset - 3.5} ${cardW - frameInset - 3.5},${cardH - frameInset - 3.5} ${cardW - frameInset - 3.5},${cardH - frameInset - 8.5}`}
          />
        </g>
      ) : null}

      {/* Top Theme Ornament */}
      {themeId === 'ink-saver' ? (
        <line
          x1={centerX - 14 * spec.ornamentScale}
          y1={spec.ornamentY + 6}
          x2={centerX + 14 * spec.ornamentScale}
          y2={spec.ornamentY + 6}
          stroke={palette.accentColor}
          strokeWidth={1.1}
        />
      ) : themeId === 'boho-handmade' ? (
        renderBotanicalSprig(
          centerX,
          spec.ornamentY + 6,
          spec.ornamentScale,
          palette.accentColor,
          palette.secondaryAccent
        )
      ) : themeId === 'sage-atelier' ? (
        <g
          transform={`translate(${centerX}, ${spec.ornamentY + 6}) scale(${spec.ornamentScale})`}
        >
          <line
            x1={-26}
            y1={0}
            x2={-9}
            y2={0}
            stroke={palette.dividerStroke}
            strokeWidth={0.7}
          />
          <line
            x1={9}
            y1={0}
            x2={26}
            y2={0}
            stroke={palette.dividerStroke}
            strokeWidth={0.7}
          />
          <polygon
            points="0,-5 5,0 0,5 -5,0"
            fill="none"
            stroke={palette.accentColor}
            strokeWidth={0.85}
          />
          <circle cx={0} cy={0} r={1.3} fill={palette.secondaryAccent} />
          <circle cx={-28.5} cy={0} r={0.9} fill={palette.secondaryAccent} />
          <circle cx={28.5} cy={0} r={0.9} fill={palette.secondaryAccent} />
        </g>
      ) : (
        renderMonogramEmblem(
          centerX,
          spec.ornamentY + 4,
          spec.ornamentScale,
          monogramInitials,
          palette
        )
      )}

      {/* Shop Name */}
      <text
        x={centerX}
        y={spec.shopNameY}
        fill={palette.shopNameFill}
        fontFamily={palette.headingFont}
        fontSize={spec.shopNameSize}
        fontWeight={700}
        letterSpacing={1.4}
        textAnchor="middle"
        dominantBaseline="alphabetic"
      >
        {displayShopName}
      </text>

      {/* Tagline / Card Heading */}
      {displayTagline ? (
        <text
          x={centerX}
          y={spec.taglineY}
          fill={palette.taglineFill}
          fontFamily={palette.headingFont}
          fontSize={spec.taglineSize}
          fontWeight={400}
          letterSpacing={0.4}
          textAnchor="middle"
          dominantBaseline="alphabetic"
        >
          {displayTagline}
        </text>
      ) : null}

      {/* Minimal Header-to-Body Hairline Divider */}
      <line
        x1={centerX - 24}
        y1={spec.dividerY}
        x2={centerX + 24}
        y2={spec.dividerY}
        stroke={palette.dividerStroke}
        strokeWidth={0.6}
      />

      {/* Card Message / Care Instructions */}
      {messageLines.map((line, lineIdx) =>
        line ? (
          <text
            key={lineIdx}
            x={alignMessageLeft ? spec.padX + 2 : centerX}
            y={
              spec.messageStartY +
              messageVerticalShift +
              lineIdx * spec.messageLineHeight
            }
            fill={palette.bodyFill}
            fontFamily={palette.bodyFont}
            fontSize={spec.messageSize}
            fontWeight={400}
            textAnchor={alignMessageLeft ? 'start' : 'middle'}
            dominantBaseline="alphabetic"
          >
            {line}
          </text>
        ) : null
      )}

      {/* Subtle Footer Hairline Separator */}
      {footerPromoLines.length > 0 || hasQr ? (
        <line
          x1={spec.padX}
          y1={footerTopY}
          x2={cardW - spec.padX}
          y2={footerTopY}
          stroke={palette.dividerStroke}
          strokeWidth={0.5}
        />
      ) : null}

      {/* Footer Discount Code / Social Handle */}
      {footerPromoLines.map((line, idx) => (
        <text
          key={idx}
          x={hasQr ? spec.padX : centerX}
          y={footerFirstLineY + idx * spec.footerLineHeight}
          fill={idx === 0 ? palette.footerFill : palette.taglineFill}
          fontFamily={palette.footerFont}
          fontSize={idx === 0 ? spec.footerFontSize : spec.footerFontSize * 0.92}
          fontWeight={idx === 0 ? 700 : 400}
          letterSpacing={0.3}
          textAnchor={hasQr ? 'start' : 'middle'}
          dominantBaseline="alphabetic"
        >
          {line}
        </text>
      ))}

      {/* Optional Offline Vector QR Code + Editable Short Caption */}
      {hasQr && qrMatrix ? (
        <g>
          {renderQrVectorBlock(
            qrMatrix,
            qrBoxX,
            qrBoxY,
            spec.qrSize,
            spec.qrQuietPad,
            palette.qrFill,
            palette.dividerStroke
          )}
          {qrCaptionText ? (
            <text
              x={qrBoxX + spec.qrSize / 2}
              y={qrBoxY + spec.qrSize + spec.qrLabelSize + 2.2}
              fill={palette.qrLabelFill}
              fontFamily={palette.bodyFont}
              fontSize={spec.qrLabelSize}
              fontWeight={400}
              letterSpacing={0.2}
              textAnchor="middle"
              dominantBaseline="alphabetic"
            >
              {qrCaptionText}
            </text>
          ) : null}
        </g>
      ) : null}
    </g>
  );

  return (
    <div
      className={`print-sheet-frame mx-auto shrink-0 overflow-hidden ${aspectClass} ${sheetWidthClass} bg-white shadow-[0_12px_32px_rgba(15,23,42,0.12),0_2px_6px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/8`}
    >
      <svg
        ref={(el) => onRegisterSvg(0, el)}
        xmlns="http://www.w3.org/2000/svg"
        width={widthPt}
        height={heightPt}
        viewBox={`0 0 ${widthPt} ${heightPt}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-auto block"
        role="img"
        aria-label={`${shopName || 'Small Business'} ${layout} printable card sheet on ${paper.shortLabel}`}
      >
        {/* Full-bleed flat white sheet background */}
        <rect x={0} y={0} width={widthPt} height={heightPt} fill="#FFFFFF" />

        {/* Unified self-bleeding tinted card block with 4 pt outer bleed for Pro themes */}
        {hasTintedFill ? (
          <rect
            x={gridX - BLEED_PT}
            y={gridY - BLEED_PT}
            width={gridW + BLEED_PT * 2}
            height={gridH + BLEED_PT * 2}
            fill={palette.cardFill}
          />
        ) : null}

        {/* Tiled Multi-Up Card Cells (Flush single-cut shared lines) */}
        <g>
          {cardTiles.map((tile) =>
            renderCardFace(`card-${tile.row}-${tile.col}`, tile.x, tile.y)
          )}
        </g>

        {/* Optional 10 pt Perimeter Hairline Crop Marks (Outside Bleed, Zero Ink on Cards) */}
        {showCropMarks
          ? renderPerimeterCropMarks(
              gridX,
              gridY,
              gridW,
              gridH,
              cols,
              rows,
              cardW,
              cardH,
              palette.cropMarkStroke
            )
          : null}

        {/* Conditional Free-Tier Centered Footer Watermark (Never on Pro themes or Pro tier) */}
        {showFreeWatermark ? (
          <text
            x={widthPt / 2}
            y={heightPt - 18}
            fill="#999999"
            fontFamily='"Helvetica", Arial, sans-serif'
            fontSize={7.5}
            fontWeight={400}
            letterSpacing={0.4}
            textAnchor="middle"
            dominantBaseline="alphabetic"
          >
            PrintReadyTool.com
          </text>
        ) : null}
      </svg>
    </div>
  );
}
