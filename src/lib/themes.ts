// Color themes. Each maps onto the CSS custom properties defined in styles.css,
// so switching a theme recolors the whole app (matrix, panels, buttons, the
// sign-in wipe). The tokens run from the page to the text: --ink (page), --space
// (panels), --cerulean (borders), --sky (accents), --white (text). Dark themes go
// dark → light; light ones (mode: 'light') are flipped, light → dark, so there
// "--ink" is the palest color and "--white" the darkest.
// Palettes beyond "ocean" come from curated Coolors exports.

export interface Theme {
  id: string;
  name: string;
  /** Dark unless it says otherwise. */
  mode?: 'light';
  /** Representative swatches for the picker: dark → light, or light → dark for a light theme. */
  swatch: string[];
  vars: Record<string, string>;
}

export const THEMES: Theme[] = [
  {
    id: 'ocean',
    name: 'Ocean',
    swatch: ['#00171f', '#003459', '#007ea7', '#00a8e8'],
    vars: {
      '--ink': '#00171f',
      '--space': '#003459',
      '--space-2': '#002a49',
      '--cerulean': '#007ea7',
      '--sky': '#00a8e8',
      '--signal': '#ff3b5c',
    },
  },
  {
    id: 'aqua-mahogany',
    name: 'Aqua Mahogany',
    swatch: ['#2f0601', '#553a41', '#32908f', '#26c485'],
    vars: {
      '--ink': '#2f0601',
      '--space': '#553a41',
      '--space-2': '#1e0402',
      '--cerulean': '#32908f',
      '--sky': '#26c485',
      '--signal': '#ff5a7a',
    },
  },
  {
    id: 'sakura',
    name: 'Sakura',
    swatch: ['#180c12', '#3a2430', '#a04668', '#bc8da0'],
    vars: {
      '--ink': '#180c12',
      '--space': '#3a2430',
      '--space-2': '#120810',
      '--cerulean': '#a04668',
      '--sky': '#bc8da0',
      '--signal': '#ff4d6d',
    },
  },
  {
    id: 'lagoon',
    name: 'Lagoon',
    swatch: ['#051014', '#15302f', '#a599b5', '#accdcb'],
    vars: {
      '--ink': '#051014',
      '--space': '#15302f',
      '--space-2': '#030c10',
      '--cerulean': '#a599b5',
      '--sky': '#accdcb',
      '--signal': '#e8617a',
    },
  },
  {
    id: 'sunset',
    name: 'Sunset',
    swatch: ['#0b032d', '#4e224a', '#843b62', '#ffb997'],
    vars: {
      '--ink': '#0b032d',
      '--space': '#4e224a',
      '--space-2': '#2a1030',
      '--cerulean': '#843b62',
      '--sky': '#ffb997',
      '--signal': '#f67e7d',
    },
  },
  {
    id: 'sunrise',
    name: 'Sunrise',
    swatch: ['#1e1838', '#392f5a', '#254e70', '#ffc857'],
    vars: {
      '--ink': '#1e1838',
      '--space': '#392f5a',
      '--space-2': '#120e26',
      '--cerulean': '#254e70',
      '--sky': '#ffc857',
      '--signal': '#e5625e',
    },
  },
  {
    id: 'coral-reef',
    name: 'Coral Reef',
    swatch: ['#0a3a47', '#00b4d8', '#caf0f8', '#ed217c'],
    vars: {
      '--ink': '#062630', // deep water
      '--space': '#0c3b49', // teal panels
      '--space-2': '#04202a',
      '--cerulean': '#00b4d8', // cyan borders / grid
      '--sky': '#ed217c', // hot-pink coral — dots & primary accents
      '--signal': '#f3dfa2', // sandy gold for overdue
    },
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    swatch: ['#22202b', '#565264', '#a6808c', '#ccb7ae'],
    vars: {
      '--ink': '#22202b',
      '--space': '#38333f',
      '--space-2': '#18161f',
      '--cerulean': '#a6808c',
      '--sky': '#ccb7ae',
      '--signal': '#cf6f7e',
    },
  },
  {
    id: 'hex-cauldron',
    name: 'Hex Cauldron',
    swatch: ['#170312', '#33032f', '#531253', '#97d8b2'],
    vars: {
      '--ink': '#170312',
      '--space': '#33032f', // plum panels
      '--space-2': '#24021f',
      '--cerulean': '#7a2a7a', // the palette's #531253, lifted a little so borders show on the plum panels
      '--sky': '#97d8b2', // mint — dots & primary accents
      '--signal': '#ff5a7a',
      '--white': '#fffffc',
    },
  },
  {
    id: 'noir',
    name: 'Noir',
    swatch: ['#000000', '#66666e', '#9999a1', '#f4f4f6'],
    vars: {
      '--ink': '#000000',
      '--space': '#16161a', // near-black panels so white text stays crisp
      '--space-2': '#0b0b0d',
      '--cerulean': '#66666e', // grey borders / grid
      '--sky': '#e6e6e9', // silver accents
      '--signal': '#ff4d5e', // the one color: overdue work has to stand out
      '--white': '#f4f4f6',
    },
  },
  {
    id: 'trench',
    name: 'Trench',
    swatch: ['#121420', '#1b2432', '#403f4c', '#ee6c4d'],
    vars: {
      '--ink': '#121420',
      '--space': '#2c2b3c',
      '--space-2': '#1b2432',
      '--cerulean': '#55546a', // the palette's #403f4c, lifted a little so borders show on the panels
      '--sky': '#ee6c4d', // orange accents
      '--signal': '#ffd166', // gold for overdue (red would blend with the orange)
    },
  },
  {
    id: 'volcanic',
    name: 'Volcanic',
    swatch: ['#0e131f', '#38405f', '#8b939c', '#ff0035'],
    vars: {
      '--ink': '#0e131f',
      '--space': '#252b40', // between the palette's #0e131f and #38405f, so text reads well
      '--space-2': '#171c2b',
      '--cerulean': '#59546c',
      '--sky': '#ff0035', // lava red accents
      '--signal': '#ffb020', // amber for overdue (red is already the accent)
    },
  },
  {
    id: 'canopy',
    name: 'Canopy',
    swatch: ['#011502', '#104f55', '#32746d', '#9ec5ab'],
    vars: {
      '--ink': '#011502',
      '--space': '#0b2e2a', // between the palette's #01200f and #104f55: deep forest panels
      '--space-2': '#01200f',
      '--cerulean': '#32746d', // teal borders / grid
      '--sky': '#9ec5ab', // sage — dots & primary accents
      '--signal': '#ff7a6b', // coral for overdue (the palette has no warm color)
    },
  },
  {
    id: 'dark-sakura',
    name: 'Dark Sakura',
    swatch: ['#1b2021', '#30343f', '#89023e', '#ea638c'],
    vars: {
      '--ink': '#1b2021',
      '--space': '#30343f', // slate panels
      '--space-2': '#24282c',
      '--cerulean': '#b0215a', // the palette's #89023e, lifted a little so borders show on the slate
      '--sky': '#ea638c', // blossom pink accents
      '--signal': '#ffc65c', // gold for overdue (red would blend with the pinks)
      '--white': '#fff3f3', // a hint of the palette's #ffd9da in the text
    },
  },
  {
    id: 'nebula',
    name: 'Nebula',
    swatch: ['#011638', '#2e294e', '#9055a2', '#d499b9'],
    vars: {
      '--ink': '#011638',
      '--space': '#2e294e', // indigo panels
      '--space-2': '#1a1d42',
      '--cerulean': '#9055a2', // violet borders / grid
      '--sky': '#d499b9', // orchid accents
      '--signal': '#ffb347', // amber for overdue (red would blend with the pinks)
    },
  },
  {
    id: 'sea-glass',
    name: 'Sea Glass',
    mode: 'light',
    swatch: ['#fad4d8', '#b4ceb3', '#88a0a8', '#546a76'],
    vars: {
      '--ink': '#f7faf5',
      '--space': '#e0ebdf', // the palette's #b4ceb3, lightened for the panels
      '--space-2': '#cbdeca',
      '--cerulean': '#88a0a8', // blue-grey borders / grid
      '--sky': '#4a616d', // the palette's #546a76 slate, deepened a touch
      '--signal': '#b23654', // the palette's #fad4d8 pink, deepened so overdue stands out
      '--white': '#232f36',
    },
  },
  {
    id: 'berry-mocha',
    name: 'Berry Mocha',
    swatch: ['#241715', '#402a2c', '#957186', '#d9b8c4'],
    vars: {
      '--ink': '#241715',
      '--space': '#402a2c', // mocha panels
      '--space-2': '#4e2c3c', // the palette's #703d57 plum, deepened
      '--cerulean': '#957186', // mauve borders / grid
      '--sky': '#d9b8c4', // rose-pink accents
      '--signal': '#ff6b6b', // coral-red for overdue (it stands apart from the soft pinks)
      '--white': '#f8eef1',
    },
  },
  {
    id: 'lychee',
    name: 'Lychee',
    swatch: ['#450920', '#a53860', '#ffa5ab', '#f9dbbd'],
    vars: {
      '--ink': '#2a0513', // the palette's #450920, darkened for the background
      '--space': '#450920', // wine panels
      '--space-2': '#370718',
      '--cerulean': '#a53860', // berry borders / grid
      '--sky': '#ffa5ab', // lychee-pink accents
      '--signal': '#ffc857', // gold for overdue (red would blend with the pinks)
      '--white': '#f9dbbd', // peach text
    },
  },
  {
    id: 'nightshade',
    name: 'Nightshade',
    swatch: ['#170f11', '#402039', '#9b287b', '#e2fcef'],
    vars: {
      '--ink': '#170f11',
      '--space': '#402039', // aubergine panels
      '--space-2': '#2e1729',
      '--cerulean': '#9b287b', // magenta borders / grid
      '--sky': '#e07ccc', // the palette's #9b287b magenta, brightened so accents read on the dark panels
      '--signal': '#ffb347', // amber for overdue
      '--white': '#e2fcef', // mint text
    },
  },
  {
    id: 'taro',
    name: 'Taro',
    mode: 'light',
    swatch: ['#f6c0d0', '#d0a5c0', '#8e7c93', '#485665'],
    vars: {
      '--ink': '#fdf4f7', // the palette's #f6c0d0 pink, lightened for the page
      '--space': '#f7e0e8',
      '--space-2': '#efcddb',
      '--cerulean': '#b48fab', // the palette's #d0a5c0, deepened for borders / grid
      '--sky': '#7a5487', // taro-purple accents (from the palette's #8e7c93)
      '--signal': '#b5371b', // brick red for overdue
      '--white': '#333e4a', // the palette's #485665 slate, deepened for text
    },
  },
  {
    id: 'melon-fizz',
    name: 'Melon Fizz',
    mode: 'light',
    swatch: ['#e7efc5', '#bfd7b5', '#ffa3a5', '#413c58'],
    vars: {
      '--ink': '#f8fbea', // the palette's #e7efc5, lightened for the page
      '--space': '#e7efc5', // honeydew panels
      '--space-2': '#d3e2bd',
      '--cerulean': '#86ac9f', // the palette's #a3c4bc mint, deepened for borders / grid
      '--sky': '#c43a58', // the palette's #ffa3a5 melon pink, deepened so it reads on light panels
      '--signal': '#954800', // burnt orange for overdue (red would blend with the pink)
      '--white': '#35304a', // the palette's #413c58, for text
    },
  },
  {
    id: 'orchid',
    name: 'Orchid',
    mode: 'light',
    swatch: ['#ecfff8', '#e3daff', '#c589e8', '#4c191b'],
    vars: {
      '--ink': '#ecfff8', // mint-white page
      '--space': '#e3daff', // lavender panels
      '--space-2': '#d2c4fa',
      '--cerulean': '#ad76d3', // the palette's #c589e8, deepened a little for borders / grid
      '--sky': '#8438b4', // deep orchid accents
      '--signal': '#b3173c', // rose-red for overdue
      '--white': '#4c191b', // mahogany text
    },
  },
  {
    id: 'safari',
    name: 'Safari',
    mode: 'light',
    swatch: ['#f5fdc6', '#f5c396', '#a89f68', '#41521f'],
    vars: {
      '--ink': '#f9fddc', // the palette's #f5fdc6, lightened for the page
      '--space': '#f3e5bd', // sand panels
      '--space-2': '#ecd3a0',
      '--cerulean': '#a89f68', // dry-grass borders / grid
      '--sky': '#566b1f', // savanna-green accents (from the palette's #41521f)
      '--signal': '#b2361a', // terracotta red for overdue
      '--white': '#2d3916', // the palette's #41521f, deepened for text
    },
  },
  {
    id: 'storm-cloud',
    name: 'Storm Cloud',
    swatch: ['#272838', '#7d6b91', '#989fce', '#347fc4'],
    vars: {
      '--ink': '#191a25', // the palette's #272838, darkened for the background
      '--space': '#2c2c3e',
      '--space-2': '#22232f',
      '--cerulean': '#7d6b91', // violet-grey borders / grid
      '--sky': '#559fe2', // the palette's #347fc4 blue, brightened so accents read on the dark panels
      '--signal': '#ffc24b', // lightning yellow for overdue
      '--white': '#eceefa', // the palette's #989fce, lightened for text
    },
  },
  {
    id: 'sugarplum',
    name: 'Sugarplum',
    swatch: ['#412234', '#6d466b', '#b49fcc', '#ead7d7'],
    vars: {
      '--ink': '#26121d', // the palette's #412234, darkened for the background
      '--space': '#412234', // plum panels
      '--space-2': '#331a29',
      '--cerulean': '#85577f', // the palette's #6d466b, lifted a little so borders show on the plum
      '--sky': '#b49fcc', // lilac accents
      '--signal': '#ff8070', // coral for overdue
      '--white': '#ffffff',
    },
  },
  {
    id: 'tidepool',
    name: 'Tidepool',
    mode: 'light',
    swatch: ['#f6f1d1', '#cfd7c7', '#70a9a1', '#0b2027'],
    vars: {
      '--ink': '#f6f1d1', // sandy page
      '--space': '#dfe5d5', // between the palette's #f6f1d1 and #cfd7c7
      '--space-2': '#cfd7c7',
      '--cerulean': '#70a9a1', // sea-green borders / grid
      '--sky': '#2f6577', // the palette's #40798c, deepened so accents read on light panels
      '--signal': '#b03f14', // starfish orange for overdue
      '--white': '#0b2027',
    },
  },
  {
    id: 'tiramisu',
    name: 'Tiramisu',
    swatch: ['#5a2a27', '#5c4742', '#8d5b4c', '#c4bbaf'],
    vars: {
      '--ink': '#1e1311', // espresso: the palette's browns, darkened for the background
      '--space': '#3d2e2a', // the palette's #5c4742, darkened for the panels
      '--space-2': '#3a1c1a', // the palette's #5a2a27, darkened
      '--cerulean': '#8d5b4c', // cocoa borders / grid
      '--sky': '#d3c3ac', // the palette's #c4bbaf cream, warmed a little
      '--signal': '#ff7a5c', // burnt orange for overdue
      '--white': '#f5f0e8',
    },
  },
  {
    id: 'vaporwave',
    name: 'Vaporwave',
    mode: 'light',
    swatch: ['#ddfff7', '#93e1d8', '#ffa69e', '#462255'],
    vars: {
      '--ink': '#ddfff7', // mint page
      '--space': '#ffe5e1', // the palette's #ffa69e salmon, lightened for the panels
      '--space-2': '#ffd1cb',
      '--cerulean': '#52b5aa', // the palette's #93e1d8 aqua, deepened for borders / grid
      '--sky': '#76399a', // neon-violet accents (from the palette's #462255)
      '--signal': '#b0284f', // the palette's #aa4465 raspberry, sharpened for overdue
      '--white': '#462255', // violet text
    },
  },
  {
    id: 'wisteria',
    name: 'Wisteria',
    mode: 'light',
    swatch: ['#f5e6e8', '#d5c6e0', '#aaa1c8', '#192a51'],
    vars: {
      '--ink': '#fbf2f4', // the palette's #f5e6e8 blush, lightened for the page
      '--space': '#e8def0', // the palette's #d5c6e0 lilac, lightened for the panels
      '--space-2': '#d5c6e0',
      '--cerulean': '#9c91c0', // the palette's #aaa1c8, deepened for borders / grid
      '--sky': '#5a4c9c', // wisteria-blue accents
      '--signal': '#b52f3c', // red for overdue
      '--white': '#192a51', // midnight-blue text
    },
  },
];

export const DEFAULT_THEME = 'ocean';

const byName = (a: Theme, b: Theme) => a.name.localeCompare(b.name);
/** The picker's two groups, each in alphabetical order. */
export const THEME_GROUPS = [
  { name: 'Dark', themes: THEMES.filter((t) => t.mode !== 'light').sort(byName) },
  { name: 'Light', themes: THEMES.filter((t) => t.mode === 'light').sort(byName) },
];

/** Paint a theme onto :root. Falls back to the default for unknown ids. */
export function applyTheme(id: string | undefined): void {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  const root = document.documentElement.style;
  document.documentElement.dataset.mode = t.mode ?? 'dark'; // (styles.css: softer shadows, dark form controls' icons, …)
  root.removeProperty('--white'); // only some themes tint the text; the rest use the default white
  for (const [k, v] of Object.entries(t.vars)) root.setProperty(k, v);
  // Faded text and faint lines are the text color, see-through. (Plain white on every dark theme.)
  if (t.mode === 'light') root.setProperty('--fg', [1, 3, 5].map((i) => parseInt(t.vars['--white'].slice(i, i + 2), 16)).join(' '));
  else root.removeProperty('--fg');
}
