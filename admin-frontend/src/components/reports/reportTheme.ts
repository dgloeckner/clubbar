/**
 * The look of the reports page (UC-A50): its colours, and the one stylesheet
 * its charts share. Inline styles cannot express keyframes, hover states or
 * container queries, and these charts are made of all three.
 *
 * Classes are prefixed `rpt-`; the stylesheet is mounted once, by the page.
 */

import { theme, withAlpha } from '../../styles/design-system'
import { HEAT_GRADIENT } from '../../utils/chartScales'

export const chartColors = {
  /** The page's own line: this period. */
  current: '#67e8f9',
  currentDeep: '#3b82f6',
  glow: '#22d3ee',
  /** The period before: present, and out of the way. */
  previous: theme.colors.text.secondary,
  grid: withAlpha(theme.colors.text.secondary, 0.13),
  /** Months before the records begin: drawn, so the axis stays whole, and plainly not measured. */
  unrecorded: withAlpha(theme.colors.text.secondary, 0.5),
  unrecordedBand: withAlpha(theme.colors.text.secondary, 0.07),
  onBright: '#06121f',
  onDark: '#e2e8f0',
  kpi: {
    revenue: ['#3b82f6', '#22d3ee'],
    bookings: ['#8b5cf6', '#c084fc'],
    members: ['#0ea5e9', '#67e8f9'],
    days: ['#f59e0b', '#fcd34d'],
  },
} as const

const mono = '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'
const { colors, borderRadius } = theme

export const REPORT_CSS = `
.rpt { container-type: inline-size; }
.rpt-body { display: grid; gap: 18px; transition: opacity .2s; }
.rpt-body.is-stale { opacity: .5; }
.rpt-kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.rpt-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
@container (max-width: 940px) {
  .rpt-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rpt-pair { grid-template-columns: minmax(0, 1fr); }
}

.rpt-periods { display: inline-flex; gap: 2px; padding: 4px; background: ${colors.bg.secondary}; border: 1px solid ${colors.border.light}; border-radius: ${borderRadius.md}; }
.rpt-period { appearance: none; border: 0; background: transparent; color: ${colors.text.secondary}; font: inherit; font-size: 14px; font-weight: 500; padding: 8px 14px; border-radius: 9px; cursor: pointer; white-space: nowrap; transition: color .15s, background .15s; }
.rpt-period:hover { color: ${colors.text.primary}; }
.rpt-period[aria-pressed="true"] { color: #fff; background: linear-gradient(135deg, #2f6fe0, ${colors.semantic.primary}); box-shadow: 0 4px 18px ${withAlpha(colors.semantic.primary, 0.4)}; }
.rpt-period:focus-visible { outline: 2px solid ${chartColors.glow}; outline-offset: 2px; }

.rpt-card { position: relative; min-width: 0; padding: 18px 18px 16px; color: ${colors.text.primary}; border: 1px solid ${colors.border.light}; border-radius: 18px; background: linear-gradient(180deg, #1f2f52 0%, ${colors.bg.card} 38%); box-shadow: 0 1px 0 ${withAlpha('#ffffff', 0.04)} inset, 0 18px 40px -24px ${withAlpha('#000000', 0.7)}; animation: rpt-fade-up .5s both; }
.rpt-view { display: flex; flex-direction: column; }
.rpt-card h2 { margin: 0; font-size: 15px; font-weight: 600; }
.rpt-card h2 + p { margin: 2px 0 12px; font-size: 12.5px; color: ${colors.text.secondary}; }
.rpt-chart { position: relative; width: 100%; }
.rpt-chart svg { display: block; width: 100%; overflow: visible; }
.rpt-foot { display: flex; flex-wrap: wrap; gap: 6px 16px; align-items: center; margin-top: auto; padding-top: 10px; font-size: 12.5px; color: ${colors.text.secondary}; }
.rpt-foot b { font-weight: 600; color: ${colors.text.primary}; }
.rpt-foot .end { margin-left: auto; }
.rpt-axis { fill: ${colors.text.secondary}; font-size: 11px; }
.rpt-num { font-family: ${mono}; font-variant-numeric: tabular-nums; }
.rpt-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; vertical-align: -1px; margin-right: 6px; }
.rpt-key { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: middle; margin-right: 6px; background: linear-gradient(90deg, ${chartColors.currentDeep}, ${chartColors.current}); }
.rpt-key.before { height: 0; border-radius: 0; background: none; border-top: 2px dashed ${chartColors.previous}; }

.rpt-kpi { padding: 16px 18px 0; overflow: hidden; }
.rpt-kpi .label { font-size: 13px; color: ${colors.text.secondary}; }
.rpt-kpi .value { margin-top: 4px; font: 700 30px/1.15 ${mono}; letter-spacing: -0.02em; white-space: nowrap; }
.rpt-kpi .value small, .rpt-big small { margin-left: 6px; font: 500 13px/1 ${theme.typography.fontFamily.base}; letter-spacing: 0; color: ${colors.text.secondary}; }
.rpt-delta { display: inline-flex; align-items: center; gap: 5px; margin-top: 6px; padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.rpt-delta.up { color: ${colors.pastel.green}; background: ${withAlpha('#22c55e', 0.12)}; }
.rpt-delta.down { color: ${colors.banner.warningText}; background: ${withAlpha('#f59e0b', 0.12)}; }
.rpt-delta.none { color: ${colors.text.secondary}; background: none; border: 1px dashed ${withAlpha('#94a3b8', 0.4)}; }
.rpt-delta.flat { color: ${colors.text.secondary}; background: ${withAlpha('#94a3b8', 0.12)}; }
.rpt-vs { margin-left: 6px; font-size: 12px; color: ${colors.text.secondary}; }
.rpt-spark { height: 46px; margin: 8px -18px 0; }

@container (max-width: 1100px) { .rpt-vs { display: block; margin: 4px 0 0; } }
@container (max-width: 480px) {
  .rpt-kpis { gap: 10px; }
  .rpt-kpi { padding: 12px 12px 0; }
  .rpt-kpi .value { font-size: 21px; }
  .rpt-spark { margin: 6px -12px 0; }
}

.rpt-bubble { transform-box: fill-box; transform-origin: center; animation: rpt-pop .6s cubic-bezier(.2, .9, .3, 1.2) both; cursor: default; }
.rpt-float { animation: rpt-float 5s ease-in-out infinite; }
.rpt-bubble circle { transition: filter .15s; }
.rpt-bubble:hover circle { filter: brightness(1.2) drop-shadow(0 0 10px ${withAlpha('#ffffff', 0.35)}); }
.rpt-bubble text { fill: #fff; text-anchor: middle; pointer-events: none; }

.rpt-heat { display: grid; margin: auto 0; gap: 4px; align-items: center; }
.rpt-heat .hour { font-size: 11px; text-align: center; color: ${colors.text.secondary}; transition: color .12s; }
.rpt-heat .day { padding-right: 4px; font-size: 12px; color: ${colors.text.secondary}; transition: color .12s; }
.rpt-heat .hot { font-weight: 600; color: ${chartColors.current}; }
.rpt-cell { display: grid; place-items: center; aspect-ratio: 1 / 1; width: 100%; min-height: 18px; max-height: 34px; border-radius: 6px; font: 700 11px ${mono}; outline: 2px solid transparent; outline-offset: 1px; animation: rpt-pop .45s both; transition: outline-color .1s, transform .12s; }
.rpt-cell:hover { outline-color: ${chartColors.onDark}; transform: scale(1.12); z-index: 2; }
.rpt-cell.peak { animation: rpt-pop .45s both, rpt-ring 1.8s 1.2s infinite; }
.rpt-scale { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; font-size: 11.5px; }
.rpt-scale i { width: 96px; height: 8px; border-radius: 4px; background: ${HEAT_GRADIENT}; }

.rpt-light { transform-box: fill-box; transform-origin: center; animation: rpt-pop .5s both; }
.rpt-light .core { transform-box: fill-box; transform-origin: center; transition: transform .12s; }
.rpt-light-hit:hover .core { transform: scale(1.5); }

.rpt-day { stroke: transparent; stroke-width: 1.5; animation: rpt-fade .5s both; transition: stroke .1s; }
.rpt-day:hover { stroke: ${chartColors.onDark}; }

.rpt-line { stroke-dasharray: 1; stroke-dashoffset: 1; animation: rpt-draw 1.6s cubic-bezier(.3, .7, .2, 1) forwards; }
.rpt-pulse { transform-box: fill-box; transform-origin: center; animation: rpt-pulse 1.8s 1.6s infinite; }

.rpt-part { display: flex; flex: 1; flex-wrap: wrap; align-content: center; gap: 18px 28px; align-items: center; padding: 8px 0 4px; }
.rpt-big { font: 700 44px/1 ${mono}; letter-spacing: -0.03em; }
.rpt-big small { font-size: 16px; }
.rpt-part .sub { max-width: 220px; margin-top: 8px; font-size: 13px; color: ${colors.text.secondary}; }
.rpt-dots { display: grid; flex: 1 1 240px; max-width: 420px; }
.rpt-dot { aspect-ratio: 1 / 1; border-radius: 50%; background: ${withAlpha('#94a3b8', 0.1)}; border: 1px solid ${withAlpha('#94a3b8', 0.22)}; animation: rpt-pop .45s both; }
.rpt-dot.on { border-color: transparent; background: radial-gradient(circle at 35% 30%, #cffafe, ${chartColors.glow} 42%, #2563eb); box-shadow: 0 0 12px ${withAlpha(chartColors.glow, 0.6)}; }

.rpt-tip { position: fixed; z-index: 60; min-width: 150px; max-width: 280px; padding: 10px 12px; pointer-events: none; font-size: 12.5px; color: ${colors.text.primary}; background: ${withAlpha(colors.bg.secondary, 0.82)}; -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid ${withAlpha('#94a3b8', 0.28)}; border-radius: ${borderRadius.md}; box-shadow: 0 16px 40px ${withAlpha('#000000', 0.55)}; opacity: 0; transform: translateY(4px) scale(.98); transition: opacity .12s, transform .12s; }
.rpt-tip.on { opacity: 1; transform: none; }
.rpt-tip .title { margin-bottom: 4px; color: ${colors.text.secondary}; }
.rpt-tip .row { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; }
.rpt-tip .row span { display: inline-flex; align-items: center; gap: 6px; color: ${colors.text.secondary}; }
.rpt-tip .row i { width: 12px; height: 3px; border-radius: 2px; }
.rpt-tip .row b { font: 700 13px ${mono}; }

@keyframes rpt-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes rpt-fade-up { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes rpt-pop { 0% { transform: scale(0); opacity: 0; } 70% { transform: scale(1.08); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
@keyframes rpt-pulse { 0% { transform: scale(1); opacity: .55; } 100% { transform: scale(3.2); opacity: 0; } }
@keyframes rpt-ring { 0% { box-shadow: 0 0 0 0 ${withAlpha(chartColors.current, 0.65)}; } 100% { box-shadow: 0 0 0 10px ${withAlpha(chartColors.current, 0)}; } }
@keyframes rpt-float { 0%, 100% { translate: 0 0; } 50% { translate: 0 -4px; } }
@keyframes rpt-draw { to { stroke-dashoffset: 0; } }

@media (prefers-reduced-motion: reduce) {
  .rpt *, .rpt-tip { animation-duration: .001s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: .001s !important; }
}
`

