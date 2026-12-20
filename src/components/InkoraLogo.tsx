/**
 * Inkora v1.0 brand logo component — faithfully reproduces the hollow ink droplet
 * with upturned folded page and the geometric bold "Inkora" lettering from
 * prancheta-identidade-v1.jpg as pure self-contained vector SVG paths.
 *
 * No external fonts are imported and no global CSS/theme tokens are modified.
 */

const BRAND_COLORS = {
  carbon: '#121212',
  offWhite: '#F6F5F0',
  graphite: '#28282B',
  lightGray: '#D5D4CD',
} as const;

export const INKORA_SYMBOL_PATHS = {
  /** Main hollow droplet arch: apex, left belly, upper-right arch */
  main: 'M 37.5 3.0 C 28.5 16.0 13.5 35.0 6.2 51.5 C -0.6 66.8 2.2 82.8 15.2 91.0 C 18.6 93.2 21.8 94.3 24.4 94.6 C 30.8 92.8 36.6 87.6 38.6 80.6 C 31.8 82.2 24.8 79.8 21.8 73.2 C 18.4 66.0 19.2 56.6 24.0 48.6 C 27.8 42.2 33.4 35.6 37.5 31.2 C 41.8 36.0 47.0 42.8 50.4 49.8 C 51.8 52.8 52.8 55.2 53.6 57.2 C 58.2 53.8 61.6 49.0 63.4 43.2 C 60.4 35.2 53.6 24.8 46.8 15.4 C 43.0 10.2 39.8 5.8 37.5 3.0 Z',
  /** Upturned folded page wing (bottom-right) */
  wing: 'M 65.8 40.4 C 63.4 50.2 57.4 59.6 49.4 64.0 C 46.0 65.8 42.2 66.8 38.8 66.8 C 41.2 71.0 42.0 76.2 40.6 81.8 C 38.4 90.2 30.6 96.2 20.6 96.8 C 26.8 99.6 33.4 100.8 40.2 100.4 C 56.4 99.4 69.2 88.6 72.8 72.6 C 75.2 62.0 72.2 50.2 65.8 40.4 Z',
  /** Fold crease shadow along lower-left inner belly */
  shadowLower:
    'M 38.6 80.6 C 36.6 87.6 30.8 92.8 24.4 94.6 C 21.8 94.3 18.6 93.2 15.2 91.0 C 22.8 92.4 30.2 88.2 34.4 81.4 C 35.8 81.3 37.2 81.0 38.6 80.6 Z',
  /** Fold crease shadow along upper-right inner wall */
  shadowUpper:
    'M 59.0 34.8 C 60.8 37.6 62.2 40.4 63.4 43.2 C 61.6 49.0 58.2 53.8 53.6 57.2 C 52.8 55.2 51.8 52.8 50.4 49.8 C 55.2 48.8 58.6 42.8 59.0 34.8 Z',
} as const;

/** Exact vector outline of the "Inkora" lettering from the brand sheet (viewBox 0 0 175 48) */
const WORDMARK_SOLID_PATH =
  'M 0 2 L 10 2 L 10 47 L 0 47 Z ' +
  'M 18 14.5 L 27 14.5 L 27 19.8 C 29.0 16.0 32.8 13.8 37.2 13.8 C 43.2 13.8 47.0 17.8 47.0 24.8 L 47.0 47 L 37.8 47 L 37.8 27.6 C 37.8 23.6 35.8 21.4 32.5 21.4 C 29.1 21.4 27.2 23.8 27.2 28.0 L 27.2 47 L 18 47 Z ' +
  'M 54 0 L 63.2 0 L 63.2 28.2 L 73.6 14.5 L 84.4 14.5 L 72.4 29.6 L 85.2 47 L 74.0 47 L 65.4 34.4 L 63.2 37.0 L 63.2 47 L 54 47 Z ' +
  'M 124 14.5 L 133 14.5 L 133 20.2 C 134.8 16.0 138.0 13.8 142.2 13.8 C 143.0 13.8 143.8 13.9 144.4 14.1 L 144.4 22.8 C 143.5 22.5 142.4 22.4 141.2 22.4 C 136.4 22.4 133.2 25.4 133.2 30.6 L 133.2 47 L 124 47 Z';

const WORDMARK_COUNTERS_PATH =
  'M 102 13.8 C 111.8 13.8 118.2 20.6 118.2 30.8 C 118.2 41.0 111.8 47.8 102 47.8 C 92.2 47.8 85.8 41.0 85.8 30.8 C 85.8 20.6 92.2 13.8 102 13.8 Z ' +
  'M 102 21.4 C 97.4 21.4 95.0 25.0 95.0 30.8 C 95.0 36.6 97.4 40.2 102 40.2 C 106.6 40.2 109.0 36.6 109.0 30.8 C 109.0 25.0 106.6 21.4 102 21.4 Z ' +
  'M 146.4 37.8 C 146.4 31.6 151.0 28.2 159.4 27.6 L 165.4 27.2 L 165.4 26.0 C 165.4 22.6 163.4 20.8 160.0 20.8 C 156.8 20.8 154.8 22.4 154.2 25.0 L 146.2 24.4 C 147.2 17.8 152.6 13.8 160.6 13.8 C 169.4 13.8 174.4 18.2 174.4 26.2 L 174.4 47 L 165.8 47 L 165.8 42.6 C 163.8 46.0 160.2 47.8 155.8 47.8 C 150.2 47.8 146.4 44.0 146.4 37.8 Z ' +
  'M 165.4 33.4 L 165.4 32.6 L 160.8 33.0 C 157.0 33.3 155.0 34.8 155.0 37.4 C 155.0 39.8 156.8 41.2 159.4 41.2 C 163.0 41.2 165.4 38.4 165.4 33.4 Z';

export type InkoraLogoVariant = 'symbol' | 'horizontal' | 'vertical';
export type InkoraLogoTone = 'light' | 'dark' | 'current';

interface InkoraLogoProps {
  variant?: InkoraLogoVariant;
  /** 'light' = white/off-white on dark; 'dark' = carbon black on light; 'current' = inherit */
  tone?: InkoraLogoTone;
  /** Shows the subtle fold shadow tones from the brand sheet inside the droplet */
  shaded?: boolean;
  className?: string;
  symbolClassName?: string;
  wordmarkClassName?: string;
  alt?: string;
}

export function InkoraSymbol({
  tone = 'light',
  shaded = true,
  className = 'w-8 h-8',
  title = 'Inkora',
}: {
  tone?: InkoraLogoTone;
  shaded?: boolean;
  className?: string;
  title?: string;
}) {
  const primaryFill =
    tone === 'light'
      ? BRAND_COLORS.offWhite
      : tone === 'dark'
        ? BRAND_COLORS.carbon
        : 'currentColor';
  const shadowFill =
    tone === 'light'
      ? BRAND_COLORS.lightGray
      : tone === 'dark'
        ? BRAND_COLORS.graphite
        : 'currentColor';
  const showShade = shaded && tone !== 'current';

  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label={title}
    >
      <g transform="translate(14.5, 4.5) scale(0.94, 0.88)">
        <path d={INKORA_SYMBOL_PATHS.main} fill={primaryFill} />
        {showShade && (
          <>
            <path d={INKORA_SYMBOL_PATHS.shadowLower} fill={shadowFill} />
            <path d={INKORA_SYMBOL_PATHS.shadowUpper} fill={shadowFill} />
          </>
        )}
        <path d={INKORA_SYMBOL_PATHS.wing} fill={primaryFill} />
      </g>
    </svg>
  );
}

function InkoraWordmark({
  tone = 'light',
  className = 'h-6 w-auto',
  title = 'Inkora',
}: {
  tone?: InkoraLogoTone;
  className?: string;
  title?: string;
}) {
  const fill =
    tone === 'light'
      ? BRAND_COLORS.offWhite
      : tone === 'dark'
        ? BRAND_COLORS.carbon
        : 'currentColor';

  return (
    <svg
      viewBox="0 0 175 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label={title}
    >
      <path d={WORDMARK_SOLID_PATH} fill={fill} />
      <path d={WORDMARK_COUNTERS_PATH} fill={fill} fillRule="evenodd" />
    </svg>
  );
}

export function InkoraLogo({
  variant = 'symbol',
  tone = 'light',
  shaded = true,
  className = '',
  symbolClassName,
  wordmarkClassName,
  alt = 'Inkora',
}: InkoraLogoProps) {
  if (variant === 'symbol') {
    return (
      <InkoraSymbol
        tone={tone}
        shaded={shaded}
        className={symbolClassName || className || 'w-8 h-8'}
        title={alt}
      />
    );
  }

  if (variant === 'vertical') {
    return (
      <span
        className={`inline-flex flex-col items-center justify-center gap-2 select-none ${className}`}
        aria-label={alt}
      >
        <InkoraSymbol
          tone={tone}
          shaded={shaded}
          className={symbolClassName || 'w-12 h-12'}
          title={alt}
        />
        <InkoraWordmark
          tone={tone}
          className={wordmarkClassName || 'h-6 w-auto'}
          title={alt}
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
      aria-label={alt}
    >
      <InkoraSymbol
        tone={tone}
        shaded={shaded}
        className={symbolClassName || 'w-8 h-8 shrink-0'}
        title={alt}
      />
      <InkoraWordmark
        tone={tone}
        className={wordmarkClassName || 'h-5 w-auto'}
        title={alt}
      />
    </span>
  );
}
