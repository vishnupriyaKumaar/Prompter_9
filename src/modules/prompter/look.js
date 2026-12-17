// Every visual and timing choice for the prompter. Scripts store only what they override.
export const DEFAULT_LOOK = {
  mode: 'timed', // 'manual' | 'timed' | 'voice'
  wpm: 130,
  startDelay: 1,
  countdown: 3,
  direction: 'up',
  position: 'full',
  align: 'center',
  textWidth: 82,
  readLine: 34,
  fontFamily: 'Archivo',
  fontSize: 42,
  color: '#FFFFFF',
  bold: false,
  lineSpacing: 1.4,
  paraSpacing: 0.7,
  overlayOpacity: 100,
  textOpacity: 100,
  bgOpacity: 0,
  highlight: true,
  highlightColor: '#FFD32A',
  mirror: false,
};

export const FONTS = [
  { id: 'Archivo', label: 'Archivo', css: "'Archivo Variable', 'Noto Sans Tamil Variable', sans-serif" },
  { id: 'Atkinson', label: 'Atkinson (easy to read)', css: "'Atkinson Hyperlegible', 'Noto Sans Tamil Variable', sans-serif" },
  { id: 'Lora', label: 'Lora (serif)', css: "'Lora Variable', 'Noto Sans Tamil Variable', serif" },
  { id: 'Tamil', label: 'Noto Sans Tamil', css: "'Noto Sans Tamil Variable', 'Archivo Variable', sans-serif" },
  { id: 'Arial', label: 'Arial', css: "Arial, Helvetica, 'Noto Sans Tamil Variable', sans-serif" },
  { id: 'Georgia', label: 'Georgia', css: "Georgia, 'Noto Sans Tamil Variable', serif" },
  { id: 'Verdana', label: 'Verdana', css: "Verdana, 'Noto Sans Tamil Variable', sans-serif" },
];

export const fontCss = (id) => (FONTS.find((f) => f.id === id) || FONTS[0]).css;
export const TEXT_COLORS = ['#FFFFFF', '#FFD32A', '#7CC0FF', '#C9B8FF', '#9CF0B5'];

/** Canvas only draws fonts that have finished loading. */
export async function loadLookFonts(look, sample = 'Aa அ') {
  if (!document.fonts) return;
  const css = fontCss(look.fontFamily);
  await Promise.allSettled([`500 40px ${css}`, `700 40px ${css}`].map((f) => document.fonts.load(f, sample)));
}
