// Icons for the app's own tabs, panel titles and section headings (not the markers' icons: icons.ts). Simple
// strokes on a 16×16 grid in the current colour, so each heading or tab says at a glance what it is.
const P: Record<string, string> = {
  overworld: '<path d="M8 2.5 4 8h2.2L3.5 12h9L9.8 8H12z"/><path d="M8 12v2"/>',
  nether: '<path d="M8 14c-2.8 0-4.5-1.9-4.5-4.2 0-2.6 2.2-3.6 2.4-6.3 1.7 1 2.4 2.5 2.4 3.8.7-.6 1.1-1.5 1.1-2.4 1.9 1.4 3.1 3.1 3.1 5 0 2.3-1.7 4.1-4.5 4.1z"/>',
  end: '<path d="M1.8 8S4.3 4 8 4s6.2 4 6.2 4-2.5 4-6.2 4S1.8 8 1.8 8z"/><path d="M8 5.8 9.4 8 8 10.2 6.6 8z"/>',
  village: '<path d="M2.5 8 6 4.5 9.5 8M3.5 7.2v6h5v-6M9 6l2.5-2.5L14 6v7.2h-3.5"/>',
  outpost: '<path d="M5 14V5h6v9M4 5l4-3 4 3M7 14v-3h2v3M6.5 7.5h3"/>',
  monument: '<path d="M2 13.5h12M3.5 13.5V9l4.5-5 4.5 5v4.5M6 13.5V10h4v3.5"/><path d="M1.5 11.5c1 .7 1.8.7 2.8 0s1.8-.7 2.8 0 1.8.7 2.8 0 1.8-.7 2.8 0"/>',
  mansion: '<path d="M1.8 13.5h12.4M2.5 13.5V7L8 3l5.5 4v6.5M5 13.5v-3h2v3M9 10.5h2v1.5H9zM5 7.5h1.5M9.5 7.5H11"/>',
  temple: '<path d="M8 2.5 14 13.5H2zM5.5 9h5M7 13.5V11h2v2.5"/>',
  bastion: '<path d="M2.5 14V6h2v1.5H6V6h4v1.5h1.5V6h2v8zM6.5 14v-3h3v3"/>',
  endcity: '<path d="M6 14V5l2-2.5L10 5v9M4 14V8h2M10 8h2v6M7.2 7.5h1.6M7.2 10.5h1.6"/>',
  spawner: '<rect x="3" y="3" width="10" height="10"/><path d="M6.3 3v10M9.7 3v10M3 6.3h10M3 9.7h10"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>',
  biome: '<path d="M2 13.5h12M4 13.5c0-3 1.5-5 4-6M8 7.5c2.6.3 4.4 2.2 4.5 6M5.5 6.5c-.2-2 1-3.6 2.5-4 1.5.4 2.7 2 2.5 4"/>',
  list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M3.6 12.4 5 11M11 5l1.4-1.4"/>',
  tools: '<path d="M10.5 2.5a3 3 0 0 0-2.8 4L2.5 11.7l1.8 1.8 5.2-5.2a3 3 0 0 0 4-2.8l-1.8 1.8-1.8-.4-.4-1.8z"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  tag: '<path d="M2.5 2.5h5.5l6 6-5.5 5.5-6-6zM5.5 5.5h.01"/>',
  pin: '<path d="M8 14s-4.5-4.1-4.5-7.5a4.5 4.5 0 0 1 9 0C12.5 9.9 8 14 8 14z"/><circle cx="8" cy="6.5" r="1.6"/>',
  cloud: '<path d="M4.5 12.5h7.2a2.8 2.8 0 0 0 .3-5.6 4 4 0 0 0-7.7-.4 3 3 0 0 0 .2 6z"/>',
  globe: '<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c1.6 1.6 2.4 3.6 2.4 5.8S9.6 12.2 8 13.8C6.4 12.2 5.6 10.2 5.6 8S6.4 3.8 8 2.2z"/>',
  display: '<rect x="2" y="3" width="12" height="8.5" rx="1"/><path d="M6 14h4M8 11.5V14"/>',
  data: '<ellipse cx="8" cy="4" rx="5" ry="1.8"/><path d="M3 4v8c0 1 2.2 1.8 5 1.8s5-.8 5-1.8V4M3 8c0 1 2.2 1.8 5 1.8S13 9 13 8"/>',
  portal: '<rect x="4" y="2" width="8" height="12" rx=".5"/><path d="M6.3 4.5v7M9.7 4.5v7M6.3 8h3.4"/>',
  ruler: '<path d="M2 11 11 2l3 3-9 9zM5 8l1.5 1.5M7 6l1.5 1.5M9 4l1.5 1.5"/>',
  swap: '<path d="M3 5h10l-2.5-2.5M13 11H3l2.5 2.5"/>',
  slime: '<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M5.5 7.5h1.5M9 7.5h1.5M6.5 10.5h3"/>',
  target: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2"/>',
  bulb: '<path d="M6 12.5h4M6.5 14.5h3M5.8 10.5c-1.2-1-2-2.3-2-3.9a4.2 4.2 0 0 1 8.4 0c0 1.6-.8 2.9-2 3.9z"/>',
  layers: '<path d="M8 2 14 5.2 8 8.4 2 5.2zM2 8l6 3.2L14 8M2 10.8 8 14l6-3.2"/>',
};
export type Glyph = keyof typeof P;
/** A glyph as an inline SVG (aria-hidden: the words beside it say what it is). */
export function glyph(name: string, size = 16): string {
  return `<svg class="glyph" viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] ?? P.pin}</svg>`;
}
/** Each structure kind's glyph (the kind switch's tabs). */
export const KIND_GLYPH: Record<string, string> = { village: 'village', outpost: 'outpost', monument: 'monument', mansion: 'mansion', temple: 'temple', nether: 'bastion', end: 'endcity' };
/** A panel title's glyph. */
export function titleGlyph(title: string): string {
  if (title === 'Markers') return 'list';
  if (title === 'Settings') return 'gear';
  if (title === 'Tools') return 'tools';
  if (title === 'Measure') return 'ruler';
  if (title === 'Convert') return 'swap';
  if (title === 'Categories') return 'tag';
  if (title === 'New marker') return 'plus';
  if (/^Find biome|^Search/.test(title)) return 'search';
  if (/^Suggested /.test(title)) return 'bastion';
  return 'pin';
}
/** A section heading's glyph, from its words. */
export function headingGlyph(text: string): string {
  const t = text.toLowerCase();
  const pairs: [RegExp, string][] = [[/sync/, 'cloud'], [/^world/, 'globe'], [/display/, 'display'], [/^data/, 'data'], [/⇄|1:8/, 'swap'], [/measure/, 'ruler'], [/portal/, 'portal'], [/slime/, 'slime'], [/nearest/, 'target'], [/smarter/, 'bulb'], [/layers/, 'layers'], [/location/, 'pin'], [/biome/, 'biome'], [/structure/, 'bastion']];
  return pairs.find(([re]) => re.test(t))?.[1] ?? 'tag';
}
