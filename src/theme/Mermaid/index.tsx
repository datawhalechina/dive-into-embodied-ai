import React, {type ReactNode, useEffect, useMemo, useRef} from 'react';
import ErrorBoundary from '@docusaurus/ErrorBoundary';
import {
  ErrorBoundaryErrorMessageFallback,
  useColorMode,
} from '@docusaurus/theme-common';
import {
  MermaidContainerClassName,
  useMermaidRenderResult,
  useMermaidThemeConfig,
} from '@docusaurus/theme-mermaid/client';
import type {Props} from '@theme/Mermaid';
import type {MermaidConfig, RenderResult} from 'mermaid';

// Keep literal hex values aligned with --site-* tokens in src/css/custom.css:
// Mermaid parses themeVariables with khroma and cannot resolve CSS var(...).
const MERMAID_FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif";

const LIGHT_THEME_VARIABLES = {
  darkMode: false,
  fontFamily: MERMAID_FONT_FAMILY,
  fontSize: '15px',
  background: '#ffffff', // --site-panel
  mainBkg: '#eaf2fc', // --ifm-menu-color-background-active
  nodeBkg: '#eaf2fc',
  nodeBorder: '#0066cc', // --site-blue
  nodeTextColor: '#1d1d1f', // --site-ink
  primaryColor: '#eaf2fc',
  primaryTextColor: '#1d1d1f',
  primaryBorderColor: '#0066cc',
  secondaryColor: '#f5f5f7', // --site-canvas
  secondaryTextColor: '#1d1d1f',
  secondaryBorderColor: '#8d8d96',
  tertiaryColor: '#f5f5f7',
  tertiaryTextColor: '#1d1d1f',
  tertiaryBorderColor: '#c4c4cc',
  clusterBkg: '#f5f5f7',
  clusterBorder: '#c4c4cc',
  titleColor: '#1d1d1f',
  textColor: '#1d1d1f',
  lineColor: '#606068', // --site-muted
  defaultLinkColor: '#606068',
  arrowheadColor: '#606068',
  edgeLabelBackground: '#ffffff',
  actorBkg: '#eaf2fc',
  actorBorder: '#0066cc',
  actorTextColor: '#1d1d1f',
  actorLineColor: '#c4c4cc',
  signalColor: '#606068',
  signalTextColor: '#1d1d1f',
  labelBoxBkgColor: '#f5f5f7',
  labelBoxBorderColor: '#c4c4cc',
  labelTextColor: '#1d1d1f',
  loopTextColor: '#1d1d1f',
  activationBkgColor: '#eaf2fc',
  activationBorderColor: '#0066cc',
  sequenceNumberColor: '#ffffff',
  noteBkgColor: '#fdf7ec',
  noteBorderColor: '#925600', // --site-accent-amber
  noteTextColor: '#1d1d1f',
  stateBkg: '#eaf2fc',
  stateLabelColor: '#1d1d1f',
  transitionColor: '#606068',
  transitionLabelColor: '#1d1d1f',
  labelBackgroundColor: '#ffffff',
  compositeBackground: '#f5f5f7',
  compositeTitleBackground: '#eaf2fc',
  compositeBorder: '#c4c4cc',
  altBackground: '#f5f5f7',
  innerEndBackground: '#606068',
  specialStateColor: '#0066cc',
};

const DARK_THEME_VARIABLES = {
  darkMode: true,
  fontFamily: MERMAID_FONT_FAMILY,
  fontSize: '15px',
  background: '#202022', // --site-panel
  mainBkg: '#29374a', // --ifm-menu-color-background-active (dark)
  nodeBkg: '#29374a',
  nodeBorder: '#75b8ff', // --site-blue (dark)
  nodeTextColor: '#f5f5f7', // --site-ink (dark)
  primaryColor: '#29374a',
  primaryTextColor: '#f5f5f7',
  primaryBorderColor: '#75b8ff',
  secondaryColor: '#2a2a2e',
  secondaryTextColor: '#f5f5f7',
  secondaryBorderColor: '#6e6e78',
  tertiaryColor: '#161617', // --site-canvas (dark)
  tertiaryTextColor: '#f5f5f7',
  tertiaryBorderColor: '#52525a',
  clusterBkg: '#161617',
  clusterBorder: '#52525a',
  titleColor: '#f5f5f7',
  textColor: '#f5f5f7',
  lineColor: '#b5b5bd', // --site-muted (dark)
  defaultLinkColor: '#b5b5bd',
  arrowheadColor: '#b5b5bd',
  edgeLabelBackground: '#202022',
  actorBkg: '#29374a',
  actorBorder: '#75b8ff',
  actorTextColor: '#f5f5f7',
  actorLineColor: '#52525a',
  signalColor: '#b5b5bd',
  signalTextColor: '#f5f5f7',
  labelBoxBkgColor: '#2a2a2e',
  labelBoxBorderColor: '#52525a',
  labelTextColor: '#f5f5f7',
  loopTextColor: '#f5f5f7',
  activationBkgColor: '#29374a',
  activationBorderColor: '#75b8ff',
  sequenceNumberColor: '#161617',
  noteBkgColor: '#292216',
  noteBorderColor: '#e8b96e', // --site-accent-amber (dark)
  noteTextColor: '#f5f5f7',
  stateBkg: '#29374a',
  stateLabelColor: '#f5f5f7',
  transitionColor: '#b5b5bd',
  transitionLabelColor: '#f5f5f7',
  labelBackgroundColor: '#202022',
  compositeBackground: '#161617',
  compositeTitleBackground: '#29374a',
  compositeBorder: '#52525a',
  altBackground: '#202022',
  innerEndBackground: '#b5b5bd',
  specialStateColor: '#75b8ff',
};

type RgbColor = {r: number; g: number; b: number; a: number};

function parseCssRgb(value: string): RgbColor | null {
  const match = value.match(
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i,
  );
  if (!match) {
    return null;
  }
  return {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3]),
    a: match[4] === undefined ? 1 : Number(match[4]),
  };
}

function channelToLinear(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(color: RgbColor): number {
  return (
    0.2126 * channelToLinear(color.r) +
    0.7152 * channelToLinear(color.g) +
    0.0722 * channelToLinear(color.b)
  );
}

function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function ensureClusterLabelContrast(container: HTMLDivElement): void {
  const clusters = Array.from(
    container.querySelectorAll('.cluster, .statediagram-cluster'),
  );
  for (const cluster of clusters) {
    const bgRect = cluster.querySelector(':scope > rect, :scope > g > rect');
    if (!bgRect) {
      continue;
    }
    const bgColor = parseCssRgb(window.getComputedStyle(bgRect).fill);
    if (!bgColor || bgColor.a < 0.5) {
      continue;
    }
    const bgLum = relativeLuminance(bgColor);
    const preferredInk = bgLum > 0.5 ? '#1d1d1f' : '#f5f5f7';

    // Only touch this cluster's own title labels so nested nodes/classDefs keep their colors.
    const htmlLabels = Array.from(
      cluster.querySelectorAll(
        ':scope > .cluster-label span, :scope > .cluster-label p',
      ),
    );
    for (const label of htmlLabels) {
      if (!(label instanceof HTMLElement)) {
        continue;
      }
      const fgColor = parseCssRgb(window.getComputedStyle(label).color);
      if (fgColor && contrastRatio(bgLum, relativeLuminance(fgColor)) < 4.5) {
        label.style.setProperty('color', preferredInk);
      }
    }

    const svgLabels = Array.from(
      cluster.querySelectorAll(
        ':scope > .cluster-label text, :scope > .cluster-label tspan',
      ),
    );
    for (const label of svgLabels) {
      if (!(label instanceof SVGElement)) {
        continue;
      }
      const fgColor = parseCssRgb(window.getComputedStyle(label).fill);
      if (fgColor && contrastRatio(bgLum, relativeLuminance(fgColor)) < 4.5) {
        label.style.setProperty('fill', preferredInk);
      }
    }
  }
}

function setNaturalSvgWidthVar(container: HTMLDivElement): void {
  const svg = container.querySelector<SVGSVGElement>(':scope > svg');
  const viewBox = svg?.getAttribute('viewBox');
  if (!viewBox) {
    container.style.removeProperty('--mermaid-natural-width');
    return;
  }
  const parts = viewBox.trim().split(/[\s,]+/);
  const width = Number(parts[2]);
  if (Number.isFinite(width) && width > 0) {
    container.style.setProperty('--mermaid-natural-width', `${Math.ceil(width)}px`);
  } else {
    container.style.removeProperty('--mermaid-natural-width');
  }
}

function MermaidRenderResult({renderResult}: {renderResult: RenderResult}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const div = ref.current;
    if (!div) {
      return;
    }
    renderResult.bindFunctions?.(div);
    setNaturalSvgWidthVar(div);
    ensureClusterLabelContrast(div);
  }, [renderResult]);

  return (
    <div
      ref={ref}
      className={MermaidContainerClassName}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{__html: renderResult.svg}}
    />
  );
}

function MermaidRenderer({value}: Props) {
  const {colorMode} = useColorMode();
  const mermaidThemeConfig = useMermaidThemeConfig();

  const config = useMemo<MermaidConfig>(() => {
    const options = mermaidThemeConfig.options ?? {};
    const palette =
      colorMode === 'dark' ? DARK_THEME_VARIABLES : LIGHT_THEME_VARIABLES;
    return {
      startOnLoad: false,
      ...options,
      theme: 'base',
      themeVariables: {
        ...palette,
        ...options.themeVariables,
      },
    };
  }, [colorMode, mermaidThemeConfig.options]);

  const renderResult = useMermaidRenderResult({text: value, config});
  if (renderResult === null) {
    return null;
  }

  return <MermaidRenderResult renderResult={renderResult} />;
}

export default function Mermaid(props: Props): ReactNode {
  return (
    <ErrorBoundary
      fallback={(params) => <ErrorBoundaryErrorMessageFallback {...params} />}>
      <MermaidRenderer {...props} />
    </ErrorBoundary>
  );
}
