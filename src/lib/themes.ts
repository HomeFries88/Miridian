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
];

export const DEFAULT_THEME = 'ocean';

/** Paint a theme onto :root. Falls back to the default for unknown ids. */
export function applyTheme(id: string | undefined): void {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(t.vars)) root.setProperty(k, v);
}
