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
  {
    id: 'melon-fizz',
    name: 'Melon Fizz',
    swatch: ['#413c58', '#a3c4bc', '#e7efc5', '#ffa3a5'],
    vars: {
      '--ink': '#1d1b29', // the palette's #413c58, darkened for the background
      '--space': '#353149',
      '--space-2': '#292638',
      '--cerulean': '#7f9f9b', // the palette's #a3c4bc mint, softened for borders / grid
      '--sky': '#ffa3a5', // melon-pink accents
      '--signal': '#ffd166', // gold for overdue (red would blend with the pink)
      '--white': '#f3f8de', // the palette's #e7efc5 lime, lightened for text
    },
  },
  {
    id: 'orchid',
    name: 'Orchid',
    swatch: ['#4c191b', '#963d5a', '#c589e8', '#e3daff'],
    vars: {
      '--ink': '#2a0d0f', // the palette's #4c191b, darkened for the background
      '--space': '#4c191b', // mahogany panels
      '--space-2': '#3b1315',
      '--cerulean': '#963d5a', // rose borders / grid
      '--sky': '#c589e8', // orchid accents
      '--signal': '#ffc857', // gold for overdue (red would sink into the panels)
      '--white': '#ecfff8', // mint-white text
    },
  },
  {
    id: 'safari',
    name: 'Safari',
    swatch: ['#41521f', '#a89f68', '#f5c396', '#f5fdc6'],
    vars: {
      '--ink': '#1b230c', // the palette's #41521f, darkened for the background
      '--space': '#34421a', // savanna-green panels
      '--space-2': '#273213',
      '--cerulean': '#a89f68', // dry-grass borders / grid
      '--sky': '#f5c396', // sandy-peach accents
      '--signal': '#ff7f6b', // coral-red for overdue
      '--white': '#f5fdc6', // pale sunlight text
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
    swatch: ['#0b2027', '#40798c', '#70a9a1', '#f6f1d1'],
    vars: {
      '--ink': '#0b2027',
      '--space': '#16343f', // between the palette's #0b2027 and #40798c
      '--space-2': '#102a33',
      '--cerulean': '#40798c', // blue-teal borders / grid
      '--sky': '#7fbab1', // the palette's #70a9a1 sea green, brightened a touch
      '--signal': '#ff8a65', // starfish orange for overdue
      '--white': '#f6f1d1', // sandy text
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
    swatch: ['#462255', '#aa4465', '#ffa69e', '#93e1d8'],
    vars: {
      '--ink': '#25112e', // the palette's #462255, darkened for the background
      '--space': '#462255', // deep-violet panels
      '--space-2': '#361a42',
      '--cerulean': '#aa4465', // raspberry borders / grid
      '--sky': '#93e1d8', // aqua accents
      '--signal': '#ffa69e', // salmon for overdue: the one warm light against the aqua
      '--white': '#ddfff7', // mint text
    },
  },
  {
    id: 'wisteria',
    name: 'Wisteria',
    swatch: ['#192a51', '#967aa1', '#aaa1c8', '#d5c6e0'],
    vars: {
      '--ink': '#0e1830', // the palette's #192a51, darkened for the background
      '--space': '#192a51', // midnight-blue panels
      '--space-2': '#132141',
      '--cerulean': '#967aa1', // mauve borders / grid
      '--sky': '#d5c6e0', // pale-lilac accents
      '--signal': '#ff8a7a', // coral for overdue
      '--white': '#f5e6e8', // blush text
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
