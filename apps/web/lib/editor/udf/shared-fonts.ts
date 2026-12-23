/** Dosyası sitede duran yazı tipi; ekranda, her bilgisayarda ve PDF'te aynı görünür. */
export interface SharedFont {
  name: string;
  /** `public/fonts` içindeki dosya adının başı. */
  file: string;
  generic: "serif" | "sans-serif" | "monospace";
  group: "Office" | "Tırnaklı" | "Tırnaksız" | "Eşit aralıklı";
  /** Bilgisayarda yüklüyse o kullanılır; dosyadaki karşılığının harf genişlikleri aynıdır. */
  installedFirst?: boolean;
}

const serif = (name: string, file = name.replaceAll(" ", "")): SharedFont => ({ name, file, generic: "serif", group: "Tırnaklı" });
const sans = (name: string, file = name.replaceAll(" ", "")): SharedFont => ({ name, file, generic: "sans-serif", group: "Tırnaksız" });

export const SHARED_FONTS: readonly SharedFont[] = [
  { name: "Times New Roman", file: "LiberationSerif", generic: "serif", group: "Office", installedFirst: true },
  { name: "Arial", file: "LiberationSans", generic: "sans-serif", group: "Office", installedFirst: true },
  { name: "Calibri", file: "LexlieuHumanist", generic: "sans-serif", group: "Office", installedFirst: true },
  { name: "Cambria", file: "LexlieuBook", generic: "serif", group: "Office", installedFirst: true },
  { name: "Georgia", file: "Gelasio", generic: "serif", group: "Office", installedFirst: true },
  { name: "Courier New", file: "LexlieuMono", generic: "monospace", group: "Office", installedFirst: true },
  serif("Crimson Pro"),
  serif("EB Garamond"),
  serif("Literata"),
  serif("Newsreader"),
  serif("Noto Serif"),
  serif("Source Serif 4"),
  serif("Spectral"),
  sans("Inter"),
  sans("Jost"),
  sans("Libre Franklin"),
  sans("Montserrat"),
  sans("Noto Sans"),
  sans("Nunito"),
  sans("Open Sans"),
  sans("Poppins"),
  sans("Public Sans"),
  sans("Roboto"),
  sans("Work Sans"),
  { name: "Roboto Mono", file: "RobotoMono", generic: "monospace", group: "Eşit aralıklı" },
];

const FACES = [
  { suffix: "", face: "Regular", style: "normal", weight: 400 },
  { suffix: " Bold", face: "Bold", style: "normal", weight: 700 },
  { suffix: " Italic", face: "Italic", style: "italic", weight: 400 },
  { suffix: " Bold Italic", face: "BoldItalic", style: "italic", weight: 700 },
] as const;

/** Tarayıcı bir dosyayı ancak o yazı tipi kullanıldığında indirir. */
export const FONT_FACE_CSS = SHARED_FONTS.flatMap(({ name, file, installedFirst }) =>
  FACES.map(
    ({ suffix, face, style, weight }) =>
      `@font-face { font-family: "${name}"; src: ${installedFirst ? `local("${name}${suffix}"), ` : ""}url("/fonts/${file}-${face}.ttf") format("truetype"); font-style: ${style}; font-weight: ${weight}; font-display: swap; }`,
  ),
).join("\n");
