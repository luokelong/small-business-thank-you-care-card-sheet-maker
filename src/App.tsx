import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Lock } from 'lucide-react';
import { WorkspaceLayout } from './components/WorkspaceLayout';
import {
  CardSheetCanvas,
  THEME_OPTIONS,
  getCardGridMetrics,
} from './components/CardSheetCanvas';
import type {
  CardLayoutId,
  CardPresetId,
  HostContext,
  HostTier,
  PaperSize,
  ThemeId,
  ToastNotice,
} from './types/print';
import {
  DEFAULT_HOST_CONTEXT,
  PAPER_CONFIGS,
  exportSvgStream,
  formatBytes,
  isStandaloneWindow,
  subscribeHostInit,
} from './utils/printBridge';
import { buildStorageKey, usePersistedFormState } from './utils/formStorage';
import {
  CARD_TEXT_LIMITS,
  clampFooterPromoText,
  clampMessageText,
  clampSingleLine,
  countExplicitLines,
  getFooterLineLengths,
} from './utils/cardTextLimits';

const TOOL_SLUG = 'small-business-thank-you-care-card-sheet-maker';
const FORM_STORAGE_KEY = buildStorageKey(TOOL_SLUG, 1);
const SHEET_PAGE_COUNT = 1;

interface CardCopyPreset {
  id: CardPresetId;
  label: string;
  shopName: string;
  tagline: string;
  message: string;
  footerPromo: string;
  qrUrl: string;
  qrLabel: string;
}

const CARD_PRESETS: Record<CardPresetId, CardCopyPreset> = {
  'thank-you': {
    id: 'thank-you',
    label: 'Thank-You Card',
    shopName: 'Wildflower Goods',
    tagline: 'Thank You for Supporting Small',
    message:
      'Every order is packed by hand in our studio with care. We hope this piece brings warmth to your everyday routine.',
    footerPromo: 'SAVE 15%: THANKYOU15\n@wildflowergoods',
    qrUrl: 'https://wildflowergoods.com',
    qrLabel: 'Scan to shop',
  },
  'care-card': {
    id: 'care-card',
    label: 'Care Card',
    shopName: 'Wildflower Goods',
    tagline: 'Product Care Instructions',
    message:
      '• Wash cold on gentle cycle inside out\n• Lay flat or hang dry away from heat\n• Avoid bleach or harsh stain removers\n• Steam lightly on low if needed',
    footerPromo: 'hello@wildflowergoods.com\n@wildflowergoods',
    qrUrl: 'https://wildflowergoods.com/care',
    qrLabel: 'Full care guide',
  },
};

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: CardLayoutId;
  label: string;
  gridHint: string;
}> = [
  { id: '4-up', label: '4-up', gridHint: '2×2 Portrait' },
  { id: '6-up', label: '6-up', gridHint: '2×3 Landscape' },
  { id: '8-up', label: '8-up', gridHint: '2×4 Landscape' },
];

interface CardMakerFormState extends Record<string, unknown> {
  presetId: CardPresetId;
  shopName: string;
  tagline: string;
  message: string;
  footerPromo: string;
  qrUrl: string;
  qrLabel: string;
  layout: CardLayoutId;
  showCropMarks: boolean;
  paperSize: PaperSize;
  themeId: ThemeId;
}

const DEFAULT_FORM_STATE: CardMakerFormState = {
  presetId: 'thank-you',
  shopName: CARD_PRESETS['thank-you'].shopName,
  tagline: CARD_PRESETS['thank-you'].tagline,
  message: CARD_PRESETS['thank-you'].message,
  footerPromo: CARD_PRESETS['thank-you'].footerPromo,
  qrUrl: CARD_PRESETS['thank-you'].qrUrl,
  qrLabel: CARD_PRESETS['thank-you'].qrLabel,
  layout: '4-up',
  showCropMarks: true,
  paperSize: 'letter',
  themeId: 'ink-saver',
};

const VALID_THEME_IDS = new Set<ThemeId>(THEME_OPTIONS.map((option) => option.id));
const VALID_LAYOUT_IDS = new Set<CardLayoutId>(['4-up', '6-up', '8-up']);

function sanitizeFormState(
  raw: Record<string, unknown>,
  defaults: CardMakerFormState
): CardMakerFormState {
  const presetId: CardPresetId =
    raw.presetId === 'thank-you' || raw.presetId === 'care-card'
      ? raw.presetId
      : defaults.presetId;
  const shopName =
    typeof raw.shopName === 'string'
      ? clampSingleLine(raw.shopName, CARD_TEXT_LIMITS.shopNameMaxChars)
      : defaults.shopName;
  const tagline =
    typeof raw.tagline === 'string'
      ? clampSingleLine(raw.tagline, CARD_TEXT_LIMITS.taglineMaxChars)
      : defaults.tagline;
  const message =
    typeof raw.message === 'string'
      ? clampMessageText(raw.message)
      : defaults.message;
  const footerPromo =
    typeof raw.footerPromo === 'string'
      ? clampFooterPromoText(raw.footerPromo)
      : defaults.footerPromo;
  const qrUrl =
    typeof raw.qrUrl === 'string'
      ? clampSingleLine(raw.qrUrl, CARD_TEXT_LIMITS.qrUrlMaxChars)
      : defaults.qrUrl;
  const qrLabel =
    typeof raw.qrLabel === 'string'
      ? clampSingleLine(raw.qrLabel, CARD_TEXT_LIMITS.qrLabelMaxChars)
      : defaults.qrLabel;
  const layout: CardLayoutId =
    typeof raw.layout === 'string' && VALID_LAYOUT_IDS.has(raw.layout as CardLayoutId)
      ? (raw.layout as CardLayoutId)
      : defaults.layout;
  const showCropMarks =
    typeof raw.showCropMarks === 'boolean'
      ? raw.showCropMarks
      : defaults.showCropMarks;
  const paperSize: PaperSize =
    raw.paperSize === 'letter' || raw.paperSize === 'a4'
      ? raw.paperSize
      : defaults.paperSize;
  const themeId: ThemeId =
    typeof raw.themeId === 'string' && VALID_THEME_IDS.has(raw.themeId as ThemeId)
      ? (raw.themeId as ThemeId)
      : defaults.themeId;

  return {
    presetId,
    shopName,
    tagline,
    message,
    footerPromo,
    qrUrl,
    qrLabel,
    layout,
    showCropMarks,
    paperSize,
    themeId,
  };
}

function toSafeFilename(rawShopName: string, layout: CardLayoutId): string {
  const shopSlug = rawShopName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  if (!shopSlug) {
    return `${TOOL_SLUG}.pdf`;
  }
  return `${shopSlug}-${layout}-cards.pdf`;
}

export default function App() {
  const [formState, setFormState] = usePersistedFormState(
    FORM_STORAGE_KEY,
    DEFAULT_FORM_STATE,
    sanitizeFormState
  );
  const {
    presetId,
    shopName,
    tagline,
    message,
    footerPromo,
    qrUrl,
    qrLabel,
    layout,
    showCropMarks,
    paperSize,
    themeId,
  } = formState;
  const pageCount = SHEET_PAGE_COUNT;

  const updateFormField = useCallback(
    <K extends keyof CardMakerFormState>(field: K, value: CardMakerFormState[K]) => {
      setFormState((prev) =>
        prev[field] === value ? prev : { ...prev, [field]: value }
      );
    },
    [setFormState]
  );

  const [hostContext, setHostContext] = useState<HostContext>(DEFAULT_HOST_CONTEXT);
  const showDevTierToggle = useMemo(
    () => import.meta.env.DEV && isStandaloneWindow(),
    []
  );
  const [devTierOverride, setDevTierOverride] = useState<HostTier | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const svgRefs = useRef<(SVGSVGElement | null)[]>([]);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribeHostInit((incoming) => {
      setHostContext(incoming);
    });
  }, []);

  useEffect(() => {
    svgRefs.current.length = pageCount;
  }, [pageCount]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), ...notice });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const handleRegisterSvg = useCallback(
    (pageIndex: number, el: SVGSVGElement | null) => {
      svgRefs.current[pageIndex] = el;
    },
    []
  );

  const handleApplyPreset = useCallback(
    (nextPresetId: CardPresetId) => {
      const preset = CARD_PRESETS[nextPresetId];
      setFormState((prev) => ({
        ...prev,
        presetId: nextPresetId,
        shopName: preset.shopName,
        tagline: preset.tagline,
        message: preset.message,
        footerPromo: preset.footerPromo,
        qrUrl: preset.qrUrl,
        qrLabel: preset.qrLabel,
      }));
      showToast({
        tone: 'info',
        title: `${preset.label} preset applied`,
        detail: 'Sample copy loaded while keeping your paper size, layout, and theme.',
      });
    },
    [setFormState, showToast]
  );

  const handleReset = useCallback(() => {
    setFormState(DEFAULT_FORM_STATE);
    showToast({
      tone: 'info',
      title: 'Workspace reset',
      detail: 'Restored default Thank-You card copy, 4-up US Letter layout, and Ink Saver theme.',
    });
  }, [setFormState, showToast]);

  const paper = PAPER_CONFIGS[paperSize];
  const gridMetrics = useMemo(
    () => getCardGridMetrics(paper, layout),
    [paper, layout]
  );
  const activeTheme =
    THEME_OPTIONS.find((option) => option.id === themeId) ?? THEME_OPTIONS[0];
  const effectiveTier: HostTier =
    showDevTierToggle && devTierOverride !== null ? devTierOverride : hostContext.tier;
  const showProLock = activeTheme.isPro && effectiveTier === 'free';

  const handleExport = () => {
    const activeRefs = svgRefs.current.slice(0, pageCount);
    const result = exportSvgStream(activeRefs, {
      pageSize: paper.id,
      widthPt: paper.widthPt,
      heightPt: paper.heightPt,
      filename: toSafeFilename(shopName, layout),
      isProTheme: activeTheme.isPro,
    });

    if (result.pageCount === 0) {
      showToast({
        tone: 'error',
        title: 'No printable vector sheet found',
        detail: 'Unable to serialize SVG stream from the preview stage.',
      });
      return;
    }

    const sizeLabel = formatBytes(result.totalBytes);
    const proFlag = activeTheme.isPro ? 'Pro theme' : 'Free theme';
    const layoutLabel = `${layout} (${gridMetrics.cardCount} cards)`;

    if (result.mode === 'standalone') {
      showToast({
        tone: 'success',
        title: 'Vector SVG stream generated',
        detail: `${layoutLabel} · ${paper.shortLabel} · ${proFlag} · ${sizeLabel}`,
      });
    } else if (result.mode === 'iframe') {
      showToast({
        tone: 'info',
        title: 'Sent to PrintReady host',
        detail: `${layoutLabel} · ${paper.shortLabel} · ${sizeLabel}`,
      });
    } else if (result.mode === 'android') {
      showToast({
        tone: 'info',
        title: 'Sent to Android print bridge',
        detail: `${layoutLabel} · ${paper.shortLabel} · ${sizeLabel}`,
      });
    } else {
      showToast({
        tone: 'info',
        title: 'Sent to iOS print bridge',
        detail: `${layoutLabel} · ${paper.shortLabel} · ${sizeLabel}`,
      });
    }
  };

  const headerActions = (
    <>
      <span className="text-xs font-medium text-slate-500 sm:hidden">Paper Size</span>

      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        {showDevTierToggle ? (
          <div
            role="group"
            aria-label="Simulate host tier"
            className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 sm:bg-slate-100 border border-slate-200/90 sm:border-slate-200/80 rounded-xl shrink-0"
          >
            {(['free', 'pro'] as const).map((tierValue) => {
              const active = effectiveTier === tierValue;
              return (
                <button
                  key={tierValue}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDevTierOverride(tierValue)}
                  className={`min-h-[28px] sm:min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                    active
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tierValue}
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Paper Size Selector (top bar across desktop & mobile) */}
        <div
          role="group"
          aria-label="Paper size"
          className="inline-flex items-center gap-0.5 p-1 bg-slate-200/70 sm:bg-slate-100 border border-slate-200/90 sm:border-slate-200/80 rounded-xl shrink-0"
        >
          {(['letter', 'a4'] as PaperSize[]).map((sizeKey) => {
            const cfg = PAPER_CONFIGS[sizeKey];
            const isSelected = paperSize === sizeKey;
            return (
              <button
                key={sizeKey}
                type="button"
                aria-pressed={isSelected}
                onClick={() => updateFormField('paperSize', sizeKey)}
                className={`min-h-[28px] sm:min-h-[30px] px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                  isSelected
                    ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cfg.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  const primaryAction = (
    <button
      type="button"
      onClick={handleExport}
      className="w-full lg:w-auto min-h-[42px] lg:min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:bg-slate-950 shadow-xs transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap touch-manipulation cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
    >
      {showProLock ? (
        <Lock className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
      ) : (
        <Download className="w-4 h-4 text-slate-200 shrink-0" aria-hidden="true" />
      )}
      <span className="truncate">Download Vector PDF</span>
    </button>
  );

  const inputBaseClass =
    'w-full min-h-[40px] px-3 py-2 text-base lg:text-sm text-slate-900 bg-slate-50/70 border border-slate-300 rounded-xl placeholder:text-slate-400 hover:border-slate-400 focus:bg-white focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 focus:outline-none transition-colors';

  const controls = (
    <>
      {/* 1. Card Content */}
      <section aria-labelledby="section-content" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="section-content" className="text-xs font-semibold text-slate-900">
            1. Card Content
          </h2>
          <button
            type="button"
            onClick={handleReset}
            className="text-xs font-medium text-slate-400 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 rounded px-1 py-0.5"
          >
            Reset
          </button>
        </div>

        {/* Quick-Fill Card Presets */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-700 block">
            Quick Preset
          </span>
          <div
            role="group"
            aria-label="Card quick presets"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
          >
            {(['thank-you', 'care-card'] as CardPresetId[]).map((id) => {
              const preset = CARD_PRESETS[id];
              const isSelected = presetId === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleApplyPreset(id)}
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="shop-name" className="text-xs font-medium text-slate-700">
              Shop Name
            </label>
            <span className="text-[11px] text-slate-400 font-mono font-tabular">
              {shopName.length}/{CARD_TEXT_LIMITS.shopNameMaxChars}
            </span>
          </div>
          <input
            id="shop-name"
            type="text"
            value={shopName}
            maxLength={CARD_TEXT_LIMITS.shopNameMaxChars}
            onChange={(e) =>
              updateFormField(
                'shopName',
                clampSingleLine(e.target.value, CARD_TEXT_LIMITS.shopNameMaxChars)
              )
            }
            placeholder="Wildflower Goods"
            className={inputBaseClass}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="card-tagline" className="text-xs font-medium text-slate-700">
              Tagline
            </label>
            <span className="text-[11px] text-slate-400 font-mono font-tabular">
              {tagline.length}/{CARD_TEXT_LIMITS.taglineMaxChars}
            </span>
          </div>
          <input
            id="card-tagline"
            type="text"
            value={tagline}
            maxLength={CARD_TEXT_LIMITS.taglineMaxChars}
            onChange={(e) =>
              updateFormField(
                'tagline',
                clampSingleLine(e.target.value, CARD_TEXT_LIMITS.taglineMaxChars)
              )
            }
            placeholder="Thank You for Supporting Small"
            className={inputBaseClass}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="card-message" className="text-xs font-medium text-slate-700">
              Card Message
            </label>
            <span className="text-[11px] text-slate-400 font-mono font-tabular">
              {countExplicitLines(message)}/{CARD_TEXT_LIMITS.messageMaxLines} lines ·{' '}
              {message.length}/{CARD_TEXT_LIMITS.messageMaxChars}
            </span>
          </div>
          <textarea
            id="card-message"
            rows={4}
            value={message}
            maxLength={CARD_TEXT_LIMITS.messageMaxChars}
            onChange={(e) =>
              updateFormField('message', clampMessageText(e.target.value))
            }
            placeholder="Write a thank-you note or up to 4 care steps..."
            className={`${inputBaseClass} resize-y leading-relaxed`}
          />
          <p className="text-[11px] text-slate-500 leading-snug">
            Up to {CARD_TEXT_LIMITS.messageMaxLines} lines ({CARD_TEXT_LIMITS.messageMaxChars} chars). Lines starting with &ldquo;•&rdquo; or &ldquo;-&rdquo; left-align as care checklists.
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="footer-promo" className="text-xs font-medium text-slate-700">
              Discount Code / Social Handle
            </label>
            {(() => {
              const [line1Len, line2Len] = getFooterLineLengths(footerPromo);
              const lineCount = countExplicitLines(footerPromo);
              return (
                <span className="text-[11px] text-slate-400 font-mono font-tabular whitespace-nowrap">
                  {lineCount > 1
                    ? `L1 ${line1Len}/${CARD_TEXT_LIMITS.footerMaxCharsPerLine} · L2 ${line2Len}/${CARD_TEXT_LIMITS.footerMaxCharsPerLine}`
                    : `${line1Len}/${CARD_TEXT_LIMITS.footerMaxCharsPerLine} · max ${CARD_TEXT_LIMITS.footerMaxLines} lines`}
                </span>
              );
            })()}
          </div>
          <textarea
            id="footer-promo"
            rows={2}
            value={footerPromo}
            maxLength={CARD_TEXT_LIMITS.footerMaxTotalChars}
            onChange={(e) =>
              updateFormField('footerPromo', clampFooterPromoText(e.target.value))
            }
            placeholder="SAVE 15%: THANKYOU15&#10;@wildflowergoods"
            className={`${inputBaseClass} resize-none leading-snug`}
          />
          <p className="text-[11px] text-slate-500 leading-snug">
            Up to {CARD_TEXT_LIMITS.footerMaxLines} lines, {CARD_TEXT_LIMITS.footerMaxCharsPerLine} chars per line so neither line clips beside the QR code.
          </p>
        </div>

        <div className="space-y-2.5 pt-0.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="qr-url" className="text-xs font-medium text-slate-700">
                QR Code URL <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <span className="text-[11px] text-slate-400 font-mono font-tabular">
                {qrUrl.length}/{CARD_TEXT_LIMITS.qrUrlMaxChars}
              </span>
            </div>
            <input
              id="qr-url"
              type="url"
              value={qrUrl}
              maxLength={CARD_TEXT_LIMITS.qrUrlMaxChars}
              onChange={(e) =>
                updateFormField(
                  'qrUrl',
                  clampSingleLine(e.target.value, CARD_TEXT_LIMITS.qrUrlMaxChars)
                )
              }
              placeholder="https://yourshop.com"
              className={inputBaseClass}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="qr-label" className="text-xs font-medium text-slate-700">
                QR Caption
              </label>
              <span className="text-[11px] text-slate-400 font-mono font-tabular">
                {qrLabel.length}/{CARD_TEXT_LIMITS.qrLabelMaxChars}
              </span>
            </div>
            <input
              id="qr-label"
              type="text"
              value={qrLabel}
              maxLength={CARD_TEXT_LIMITS.qrLabelMaxChars}
              disabled={!qrUrl.trim()}
              onChange={(e) =>
                updateFormField(
                  'qrLabel',
                  clampSingleLine(e.target.value, CARD_TEXT_LIMITS.qrLabelMaxChars)
                )
              }
              placeholder="Scan to shop"
              className={`${inputBaseClass} disabled:opacity-50 disabled:cursor-not-allowed`}
            />
            <p className="text-[11px] text-slate-500 leading-snug">
              Rendered offline as pure vector SVG modules. Leave URL blank to hide the QR code.
            </p>
          </div>
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* 2. Sheet Layout & Trimming */}
      <section aria-labelledby="section-layout" className="space-y-3.5">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h2 id="section-layout" className="text-xs font-semibold text-slate-900 shrink-0">
            2. Sheet Layout
          </h2>
          <span className="text-[11px] text-slate-500 font-tabular whitespace-nowrap truncate min-w-0">
            {gridMetrics.orientationLabel} · {gridMetrics.dimensionLabel}
          </span>
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-medium text-slate-700 block">
            Cards Per Sheet
          </span>
          <div
            role="group"
            aria-label="Cards per sheet layout"
            className="grid grid-cols-3 gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-xl"
          >
            {LAYOUT_OPTIONS.map((option) => {
              const isSelected = layout === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => updateFormField('layout', option.id)}
                  className={`min-w-0 min-h-[42px] px-1.5 sm:px-2 py-1.5 rounded-lg text-center overflow-hidden transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                    isSelected
                      ? 'bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="block text-xs font-semibold font-tabular leading-tight truncate">
                    {option.label}
                  </span>
                  <span className="block text-[10px] text-slate-500 leading-tight mt-0.5 truncate">
                    {option.gridHint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Toggle: Show Vector Crop Marks */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="min-w-0">
            <label
              htmlFor="toggle-crop-marks"
              className="text-xs font-medium text-slate-800 block cursor-pointer"
            >
              Show Vector Crop Marks
            </label>
            <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
              Outer trimmer marks + light internal dashed guides ({gridMetrics.cutCount} straight cuts)
            </p>
          </div>
          <button
            id="toggle-crop-marks"
            type="button"
            role="switch"
            aria-checked={showCropMarks}
            onClick={() => updateFormField('showCropMarks', !showCropMarks)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
              showCropMarks ? 'bg-slate-900' : 'bg-slate-300'
            }`}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                showCropMarks ? 'translate-x-5' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* 3. Print Themes */}
      <section aria-labelledby="section-theme" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="section-theme" className="text-xs font-semibold text-slate-900">
            3. Print Themes
          </h2>
          <span className="text-[11px] text-slate-500 whitespace-nowrap">
            Live preview
          </span>
        </div>

        <div role="radiogroup" aria-label="Print theme" className="space-y-2.5">
          {THEME_OPTIONS.map((option) => {
            const isSelected = themeId === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => updateFormField('themeId', option.id)}
                className={`w-full p-3 rounded-xl border-2 text-left transition-colors flex items-center gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${
                  isSelected
                    ? 'border-slate-900 bg-slate-50/90 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                {/* Left Swatch Preview Tile */}
                <div
                  className="w-10 h-10 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <div className="flex items-center gap-1">
                    {option.swatchClasses.map((bgClass, idx) => (
                      <span
                        key={idx}
                        className={`w-2 h-5 rounded-xs border border-slate-900/10 block ${bgClass}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 whitespace-nowrap">
                      {option.name}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap ${
                        option.isPro ? 'text-slate-700' : 'text-slate-500'
                      }`}
                    >
                      {option.isPro ? 'Pro' : 'Free'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 leading-snug">
                    {option.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </>
  );

  const proNotice = showProLock ? (
    <div className="bg-amber-50/90 border-b border-amber-200/90 px-4 sm:px-6 py-2 flex items-center gap-2 text-xs text-amber-950">
      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
      <p className="leading-snug min-w-0">
        <span className="font-semibold">Pro Theme</span>
        <span aria-hidden="true" className="mx-1.5 text-amber-400">
          ·
        </span>
        <span>Free to preview, Pro required to download.</span>
      </p>
    </div>
  ) : undefined;

  const printGuide = (
    <section
      aria-labelledby="print-guide-heading"
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 text-xs text-slate-600"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
        <h2 id="print-guide-heading" className="text-sm font-semibold text-slate-900">
          Print &amp; Cardstock Guide
        </h2>
        <span className="text-[11px] text-slate-500 font-tabular">
          Recommended · 65–110 lb (176–300 gsm) matte cardstock
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 leading-relaxed">
        <div>
          <strong className="text-slate-900 font-semibold block mb-0.5">
            1. Print at 100% / Actual Size
          </strong>
          Disable &ldquo;Fit to Page&rdquo; or &ldquo;Shrink to Fit&rdquo; so your multi-up card
          grid and hairline crop marks print at exact scale.
        </div>
        <div>
          <strong className="text-slate-900 font-semibold block mb-0.5">
            2. {gridMetrics.cutCount} Straight Trimmer Cuts
          </strong>
          Align a paper trimmer with the outer perimeter crop marks or follow the light internal
          dashed guides—shared flush edges and built-in bleed prevent white slivers.
        </div>
        <div>
          <strong className="text-slate-900 font-semibold block mb-0.5">
            3. Crisp Vector QR Codes
          </strong>
          QR modules and small typography export as pure vector paths so phones scan reliably even
          on compact 8-up insert cards.
        </div>
      </div>
    </section>
  );

  return (
    <WorkspaceLayout
      toolTitle="Small Business Thank-You & Care Card Sheet Maker"
      toolSubtitle="Multi-up vector printable cards with crop marks & QR code"
      paper={paper}
      pageCount={pageCount}
      controls={controls}
      headerActions={headerActions}
      primaryAction={primaryAction}
      proNotice={proNotice}
      printGuide={printGuide}
      toast={toast}
      onDismissToast={dismissToast}
      renderPreview={(sheetWidthClass) => (
        <CardSheetCanvas
          shopName={shopName}
          tagline={tagline}
          message={message}
          footerPromo={footerPromo}
          qrUrl={qrUrl}
          qrLabel={qrLabel}
          layout={layout}
          showCropMarks={showCropMarks}
          paper={paper}
          themeId={themeId}
          hostTier={effectiveTier}
          sheetWidthClass={sheetWidthClass}
          onRegisterSvg={handleRegisterSvg}
        />
      )}
    />
  );
}
