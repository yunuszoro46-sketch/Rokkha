import localFont from "next/font/local";

// The fonts are files in ./fonts, so a build never needs Google: a short outage there used to fail the build.
// Manrope for headings, Inter for text, IBM Plex Mono for data labels (times, coordinates, model
// details); Noto Sans Bengali for Bangla (the Latin fonts have no Bengali letters).
// Each file holds one group of letters, and the browser fetches it only when a page uses one of them. globals.css
// joins the groups into --font-inter, --font-manrope, --font-plex-mono and --font-noto-bengali.
// next/font needs plain values here, so the letter ranges are written out each time.

const interExt = localFont({
  src: "./fonts/inter-latin-ext.woff2", weight: "100 900", display: "swap", variable: "--font-inter-ext", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
const inter = localFont({
  src: "./fonts/inter-latin.woff2", weight: "100 900", display: "swap", variable: "--font-inter-latin", preload: true,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const manropeExt = localFont({
  src: "./fonts/manrope-latin-ext.woff2", weight: "500 800", display: "swap", variable: "--font-manrope-ext", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
const manrope = localFont({
  src: "./fonts/manrope-latin.woff2", weight: "500 800", display: "swap", variable: "--font-manrope-latin", preload: true,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const plexMonoExt = localFont({
  src: [{ path: "./fonts/ibm-plex-mono-latin-ext-400.woff2", weight: "400" }, { path: "./fonts/ibm-plex-mono-latin-ext-500.woff2", weight: "500" }, { path: "./fonts/ibm-plex-mono-latin-ext-600.woff2", weight: "600" }], display: "swap", variable: "--font-plex-mono-ext", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
const plexMono = localFont({
  src: [{ path: "./fonts/ibm-plex-mono-latin-400.woff2", weight: "400" }, { path: "./fonts/ibm-plex-mono-latin-500.woff2", weight: "500" }, { path: "./fonts/ibm-plex-mono-latin-600.woff2", weight: "600" }], display: "swap", variable: "--font-plex-mono-latin", preload: true,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const bengali = localFont({
  src: "./fonts/noto-sans-bengali-bengali.woff2", weight: "400 700", display: "swap", variable: "--font-bengali", preload: true, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0,U+1CD2,U+1CD5-1CD6,U+1CD8,U+1CE1,U+1CEA,U+1CED,U+1CF2,U+1CF5-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1,U+11DF0-11DF1" }],
});
const bengaliExt = localFont({
  src: "./fonts/noto-sans-bengali-latin-ext.woff2", weight: "400 700", display: "swap", variable: "--font-bengali-ext", preload: false, adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
const bengaliLatin = localFont({
  src: "./fonts/noto-sans-bengali-latin.woff2", weight: "400 700", display: "swap", variable: "--font-bengali-latin", preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});

export const fontVariables = [interExt, inter, manropeExt, manrope, plexMonoExt, plexMono, bengali, bengaliExt, bengaliLatin]
  .map((f) => f.variable).join(" ");
