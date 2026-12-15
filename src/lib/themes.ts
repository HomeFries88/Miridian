// Color themes. Each maps onto the CSS custom properties defined in styles.css,
// so switching a theme recolors the whole app (matrix, panels, buttons, the
// sign-in wipe). All themes are dark-background; text stays white-on-dark.
// Palettes beyond "ocean" come from curated Coolors exports.

export interface Theme {
  id: string;
  name: string;
  /** Representative swatches for the picker (bg → brightest accent). */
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
    swatch: ['#546a76', '#88a0a8', '#b4ceb3', '#fad4d8'],
    vars: {
      // The palette is all light colors, so the background is its #546a76, darkened.
      '--ink': '#1c262c',
      '--space': '#2e3e46',
      '--space-2': '#243139',
      '--cerulean': '#88a0a8', // blue-grey borders / grid
      '--sky': '#b4ceb3', // sea-glass green accents
      '--signal': '#f4919c', // the palette's #fad4d8 pink, deepened so overdue stands out
      '--white': '#f6f1eb', // the palette's #dbd3c9 sand, lightened for text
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
    swatch: ['#485665', '#8e7c93', '#d0a5c0', '#f6c0d0'],
    vars: {
      // The palette is mostly light colors, so the background is its #485665 slate, darkened.
      '--ink': '#1c222a',
      '--space': '#2e3743',
      '--space-2': '#252d37',
      '--cerulean': '#8e7c93', // mauve-grey borders / grid
      '--sky': '#d0a5c0', // taro-purple accents
      '--signal': '#ff8f70', // coral for overdue
      '--white': '#fbeef3', // the palette's #f6c0d0 pink, lightened for text
    },
  },
];

export const DEFAULT_THEME = 'ocean';

/** Paint a theme onto :root. Falls back to the default for unknown ids. */
export function applyTheme(id: string | undefined): void {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  const root = document.documentElement.style;
  root.removeProperty('--white'); // only some themes tint the text; the rest use the default white
  for (const [k, v] of Object.entries(t.vars)) root.setProperty(k, v);
}
