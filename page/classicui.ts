// Fcitx5 classic UI theme support: renders a theme.conf (the format of
// ~/.local/share/fcitx5/themes/<name>/theme.conf) with the existing DOM.
// The panel becomes the classic window: its background image is nine-sliced
// by Background/Margin, the content is inset by ContentMargin, every
// candidate by TextMargin, and the overlay image is placed by Gravity.
import { reapplyDefaultTheme } from './customize'
import { theme } from './selector'

type Ini = Record<string, Record<string, string>>
interface Margin { t: number, r: number, b: number, l: number }

const HEX_DIGITS = /^[0-9a-f]*/i
const RGB = /^\s*(\d+)\s+(\d+)\s+(\d+)/

let active = false

export function classicThemeActive() {
  return active
}

function parseIni(text: string): Ini {
  const ini: Ini = {}
  let section = ''
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith(';')) {
      continue
    }
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1)
      continue
    }
    const i = line.indexOf('=')
    if (i > 0) {
      let value = line.slice(i + 1).trim()
      if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1)
      }
      (ini[section] ??= {})[line.slice(0, i).trim()] = value
    }
  }
  return ini
}

// Parse a color the way fcitx::Color::setFromString does: #rrggbb, #rrggbbaa
// or "r g b". Only the normalized #rrggbbaa form reaches CSS, so a theme value
// can't inject rules.
export function parseColor(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }
  const s = value.trimStart()
  if (s.startsWith('#')) {
    const digits = s.slice(1).match(HEX_DIGITS)![0]
    if (digits.length === 6) {
      return `#${digits.toLowerCase()}ff`
    }
    if (digits.length === 8) {
      return `#${digits.toLowerCase()}`
    }
    return undefined
  }
  const m = s.match(RGB)
  if (!m) {
    return undefined
  }
  const hex = (n: string) => Math.min(Number(n), 255).toString(16).padStart(2, '0')
  return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}ff`
}

export function setClassicTheme(conf: string, files: Record<string, string>) {
  let style = document.head.querySelector('#fcitx-classicui') as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = 'fcitx-classicui'
    // After the built-in style, before User CSS so that users can still override.
    const user = document.head.querySelector('#fcitx-user')
    if (user) {
      user.before(style)
    }
    else {
      document.head.append(style)
    }
  }
  active = !!conf
  theme.classList.toggle('fcitx-classicui', active)
  style.textContent = active
    ? themeToCss(parseIni(conf), files)
    : ''
  // macOS look is replaced, not layered under the classic one.
  reapplyDefaultTheme()
}

function themeToCss(ini: Ini, files: Record<string, string>) {
  const get = (section: string, key: string, fallback = '') => ini[section]?.[key] ?? fallback
  // Integers like Fcitx's IntConstrain: anything unparsable falls back.
  const int = (section: string, key: string, fallback: number, min = 0, max = Infinity) => {
    const n = Number.parseInt(get(section, key), 10)
    return Number.isNaN(n)
      ? fallback
      : Math.min(Math.max(n, min), max)
  }
  const margin = (section: string): Margin => ({
    t: int(section, 'Top', 0),
    r: int(section, 'Right', 0),
    b: int(section, 'Bottom', 0),
    l: int(section, 'Left', 0),
  })
  const px = (m: Margin, sign = 1) => `${sign * m.t}px ${sign * m.r}px ${sign * m.b}px ${sign * m.l}px`
  const url = (name: string) => (name && files[name])
    ? `url(${JSON.stringify(files[name])})`
    : ''
  // fallback is a trusted literal or an already parsed color.
  const color = (section: string, key: string, fallback: string) => parseColor(ini[section]?.[key]) ?? fallback

  // Paint a theme image nine-sliced by margin m, stretching the middle like Fcitx does.
  function nineSlice(section: string, m: Margin, defaultColor: string) {
    const image = url(get(section, 'Image'))
    if (image) {
      return `border-image: ${image} ${m.t} ${m.r} ${m.b} ${m.l} fill / ${px(m)} stretch;`
    }
    return `background-color: ${color(section, 'Color', defaultColor)};
  box-shadow: inset 0 0 0 ${int(section, 'BorderWidth', 0)}px ${color(section, 'BorderColor', '#ffffff00')};`
  }

  const P = 'InputPanel'
  const B = `${P}/Background`
  const H = `${P}/Highlight`
  const normal = color(P, 'NormalColor', '#000000')
  const highlightText = color(P, 'HighlightCandidateColor', '#ffffff')
  const label = color(P, 'CandidateLabelColor', normal)
  const highlightLabel = color(P, 'HighlightCandidateLabelColor', highlightText)
  const comment = color(P, 'CandidateCommentColor', normal)
  const highlightComment = color(P, 'HighlightCandidateCommentColor', highlightText)
  const labelFactor = int(P, 'LabelTextSizeFactor', 100, 0, 400) / 100
  const commentFactor = int(P, 'CommentTextSizeFactor', 75, 0, 400) / 100
  const fullWidth = get(P, 'FullWidthHighlight', 'True') === 'True'
  const textMargin = margin(`${P}/TextMargin`)
  const contentMargin = margin(`${P}/ContentMargin`)
  const align = {
    'Top': 'flex-start',
    'First Candidate': 'center',
    'Center': 'center',
    'Last Candidate': 'center',
    'Bottom': 'flex-end',
  }[get(P, 'PageButtonAlignment', 'Bottom')] ?? 'flex-end'

  // Overlay is clipped to the window minus OverlayClipMargin and placed by Gravity + offsets.
  const overlay = url(get(B, 'Overlay'))
  const clip = margin(`${B}/OverlayClipMargin`)
  const gravity = get(B, 'Gravity', 'Top Left')
  const ox = int(B, 'OverlayOffsetX', 0, -Infinity)
  const oy = int(B, 'OverlayOffsetY', 0, -Infinity)
  const horizontal = gravity.endsWith('Left')
    ? `left: ${ox - clip.l}px;`
    : gravity.endsWith('Right')
      ? `right: ${ox - clip.r}px;`
      : `left: calc(50% + ${(clip.r - clip.l) / 2 + ox}px); --tx: -50%;`
  const vertical = gravity.startsWith('Top')
    ? `top: ${oy - clip.t}px;`
    : gravity.startsWith('Bottom')
      ? `bottom: ${oy - clip.b}px;`
      : `top: calc(50% + ${(clip.b - clip.t) / 2 + oy}px); --ty: -50%;`

  // Like Fcitx5, page buttons exist only when both images do.
  const prev = url(get(`${P}/PrevPage`, 'Image'))
  const next = url(get(`${P}/NextPage`, 'Image'))
  // Height of one candidate row, to bound the expanded (scroll mode) grid.
  const rowHeight = `(1.5em + ${textMargin.t + textMargin.b}px)`
  const T = '#fcitx-theme.fcitx-classicui'
  return `
${T} .fcitx-decoration {
  position: relative;
  padding: ${px(contentMargin)};
  ${nineSlice(B, margin(`${B}/Margin`), '#ffffff')}
}
${T} .fcitx-panel-center { position: relative; z-index: 1; }
${T} .fcitx-panel-topleft {
  display: ${overlay ? 'block' : 'none'};
  grid-area: auto; /* else the absolute box is sized by its empty grid cell */
  position: absolute;
  inset: ${px(clip)};
  overflow: hidden;
  pointer-events: none;
}
${T} .fcitx-panel-topleft::before {
  content: ${overlay || 'none'};
  display: block;
  position: absolute;
  line-height: 0;
  ${horizontal}
  ${vertical}
  transform: translate(var(--tx, 0), var(--ty, 0));
}
${T} .fcitx-panel {
  background: none;
  border: none;
  border-radius: 0;
  box-shadow: none;
}
${T} .fcitx-blur { backdrop-filter: none; }
${T} .fcitx-hoverables { background-image: none; }
${T} :is(.fcitx-preedit, .fcitx-aux-up, .fcitx-aux-down, .fcitx-candidate-inner) {
  line-height: normal;
  font-family: var(--text-font-family, sans-serif);
  font-size: var(--text-font-size, 16px);
  font-weight: var(--text-font-weight, normal);
  color: ${normal};
}
${T} :is(.fcitx-pre-caret, .fcitx-post-caret) { color: ${normal}; }
${T} .fcitx-caret.fcitx-no-text { align-self: stretch; inline-size: 2px; background-color: ${normal}; }
${T} .fcitx-header:has(> :not(.fcitx-hidden)), ${T} .fcitx-aux-down { padding: ${px(textMargin)}; }
${T} .fcitx-candidate-inner {
  margin: ${px(textMargin)};
  padding: 0;
  isolation: isolate;
  ${fullWidth ? '' : 'inline-size: fit-content;'}
}
${T} .fcitx-label { color: ${label}; font-size: calc(var(--text-font-size, 16px) * ${labelFactor}); }
${T} .fcitx-label::after { content: ' '; }
${T} .fcitx-text { color: ${normal}; }
${T} .fcitx-comment { color: ${comment}; font-size: calc(var(--text-font-size, 16px) * ${commentFactor}); margin-inline-start: 0.3em; }
${T} .fcitx-highlighted .fcitx-label { color: ${highlightLabel}; }
${T} .fcitx-highlighted .fcitx-text { color: ${highlightText}; }
${T} .fcitx-highlighted .fcitx-comment { color: ${highlightComment}; }
${T} .fcitx-highlighted .fcitx-candidate-inner::before {
  content: '';
  position: absolute;
  inset: ${px(margin(`${H}/Margin`), -1)};
  z-index: -1;
  ${nineSlice(H, margin(`${H}/Margin`), '#a5a5a5')}
}
${T} .fcitx-mark { display: none; }
${T} .fcitx-panel:has(.fcitx-horizontal-scroll) {
  /* Same width as the default look: scroll.ts lays out --max-column cells per row. */
  inline-size: calc(var(--cell-width, 65px) * var(--max-column, 6) + var(--scrollbar-redundancy-width, 2px) + var(--scrollbar-width, 8px));
}
${T} .fcitx-horizontal-scroll .fcitx-scroll-area {
  font-size: var(--text-font-size, 16px);
  max-block-size: calc(var(--max-row, 6) * ${rowHeight});
}
${T} .fcitx-horizontal-scroll .fcitx-candidate { min-inline-size: var(--cell-width, 65px); }
${T} .fcitx-horizontal-scroll .fcitx-candidate-inner { inline-size: auto; flex: 1; }
${T} .fcitx-paging { ${prev && next
  ? `align-self: ${align};`
  : 'display: none;'} }
${T} .fcitx-vertical .fcitx-paging { align-self: flex-end; }
${T} :is(.fcitx-paging-inner, .fcitx-paging.fcitx-scroll .fcitx-expand) { inline-size: auto; block-size: auto; }
${T} :is(.fcitx-paging-inner, .fcitx-expand) svg { display: none; }
${T} .fcitx-prev .fcitx-paging-inner::before { content: ${prev || 'none'}; line-height: 0; }
${T} :is(.fcitx-next .fcitx-paging-inner, .fcitx-expand)::before { content: ${next || 'none'}; line-height: 0; }
${T} .fcitx-paging-inner:not(.fcitx-hoverable-inner) { opacity: 0.3; }
${T} .fcitx-contextmenu {
  color: ${color('Menu', 'NormalColor', '#000000')};
  padding: ${px(margin('Menu/ContentMargin'))};
  ${nineSlice('Menu/Background', margin('Menu/Background/Margin'), '#ffffff')}
}
${T} .fcitx-menu-item { padding: ${px(margin('Menu/TextMargin'))}; }
${T} .fcitx-menu-item:hover {
  color: ${color('Menu', 'HighlightCandidateColor', '#ffffff')};
  background-color: ${color('Menu/Highlight', 'Color', '#a5a5a5')};
}
`
}
