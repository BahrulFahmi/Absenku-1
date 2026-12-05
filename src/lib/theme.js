// Tema warna aplikasi. Dipilih admin di Pengaturan, diterapkan sebagai CSS custom properties.
// Semua tema memakai dasar hangat bernada rendah (tidak putih menyilaukan) dan kontras teks AA.
export const THEMES = {
  teduh: {
    label: 'AbsenKu (bawaan)',
    vars: {
      '--bg': '#f4f2ea', '--surface': '#fffdf7', '--surface-2': '#f8f6ef', '--surface-3': '#ebe8dd', '--border': '#dedacb', '--border-strong': '#c8c2ae', '--text': '#11201a', '--text-2': '#3f4c45', '--muted': '#5f6b64', '--primary': '#1d7656', '--primary-h': '#145a41', '--primary-soft': '#d8ece1', '--side': '#0c1612', '--side-2': '#15241d', '--side-3': '#1f3329', '--side-text': '#b4c3bb',
    },
  },
  laut: {
    label: 'Hijau laut',
    vars: {
      '--bg': '#ebefee', '--surface': '#fafcfb', '--surface-2': '#f2f6f5', '--surface-3': '#e2e9e7',
      '--border': '#d3dcd9', '--border-strong': '#b0bfbb',
      '--text': '#14211f', '--text-2': '#3a4a47', '--muted': '#5f706c',
      '--primary': '#2f6b63', '--primary-h': '#24564f', '--primary-soft': '#dbeae7',
      '--side': '#13221f', '--side-2': '#1d322e', '--side-3': '#29463f', '--side-text': '#b9ccc7',
    },
  },
  anggur: {
    label: 'Merah anggur',
    vars: {
      '--bg': '#efebea', '--surface': '#fcfafa', '--surface-2': '#f6f2f1', '--surface-3': '#ebe4e2',
      '--border': '#ddd4d2', '--border-strong': '#c0b3b0',
      '--text': '#26181a', '--text-2': '#4c3a3d', '--muted': '#6e5b5e',
      '--primary': '#7d3442', '--primary-h': '#662a36', '--primary-soft': '#f0dfe2',
      '--side': '#26161a', '--side-2': '#362026', '--side-3': '#4a2c33', '--side-text': '#d4c2c5',
    },
  },
  kopi: {
    label: 'Cokelat kopi',
    vars: {
      '--bg': '#eeeae4', '--surface': '#fbf9f6', '--surface-2': '#f5f1eb', '--surface-3': '#e9e2d8',
      '--border': '#dcd3c7', '--border-strong': '#bfb2a2',
      '--text': '#261c14', '--text-2': '#4a3c30', '--muted': '#6c5c4e',
      '--primary': '#6b4a32', '--primary-h': '#563b27', '--primary-soft': '#ece2d8',
      '--side': '#221a13', '--side-2': '#30251b', '--side-3': '#433426', '--side-text': '#cfc3b6',
    },
  },
  grafit: {
    label: 'Grafit gelap',
    vars: {
      '--bg': '#e9eae8', '--surface': '#fafaf9', '--surface-2': '#f3f3f2', '--surface-3': '#e4e5e3',
      '--border': '#d4d6d3', '--border-strong': '#b3b6b2',
      '--text': '#1b1d1c', '--text-2': '#414542', '--muted': '#626763',
      '--primary': '#2e3532', '--primary-h': '#1f2422', '--primary-soft': '#dfe3e0',
      '--side': '#181b1a', '--side-2': '#242927', '--side-3': '#333a37', '--side-text': '#c1c7c3',
    },
  },
};

export function applyTheme(name) {
  const t = THEMES[name] || THEMES.teduh;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(k, v);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.vars['--primary']);
}
