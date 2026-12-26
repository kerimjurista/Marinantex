# Editor UDF Integration

## What this feature does

This integration adds three new actions to the existing `editor` page:

- `UDF indir`
- `UDF iç kopyala`
- `UYAP uyumlu kopyala`

The editor core model is unchanged. UDF support is implemented as a separate adapter layer.

A separate page, `/tools/udf` (`components/tools/udf-workspace.tsx`), opens and writes UDF files, converts them to PDF in the browser and saves them to a case.

## File format

A UYAP `.udf` file is a ZIP archive. `content.xml` has a `template` root:

- `content`: the whole text in one CDATA block. Order is header, body, footer, and every paragraph ends with `\n`.
- `elements`: paragraphs, tables, `header` and `footer`. Runs point into the text with `startOffset` and `length`.
- UYAP Editör draws the page number in the middle of the footer's own text line, not below it. `placeBesidePageNumber` therefore moves our footer text to the left with `RightIndent`. A numbered footer that came from a file is left as it is.
- `properties/pageFormat`: page margins in points.
- `styles`: named styles that runs and paragraphs inherit through `resolver`.
- `sign.sgn`, when present, is the electronic signature. Signed files open read-only, and an edited copy is unsigned.

UYAP compresses entries and writes their sizes after the data, so `openZip` reads the central directory. Files made by older versions of this app (`udfContent` root) can still be opened, but are no longer written.

- `image`: base64 data with `width` and `height` in points. Its place in the text is held by `U+00B8`. Without a size, one pixel counts as one point.
- `page-break`: written around an empty paragraph. This form was opened in UYAP and moved the next line to a new page.

Images that share a line with text, and images in table cells, stay in place as the inline node `inlineImage`. An image alone in its paragraph is a block image.

`borderNone` tables and landscape pages follow public descriptions of the format. They have not been checked against files saved by UYAP Editör.

## Integration point in editor page

Main UI integration is done in:

- `apps/web/components/editor/editor-unified.tsx`

The existing toolbar and export/menu behavior remain in place. New actions are attached to current toolbar menus without removing any existing buttons.

## Architecture

### Core rule

- Editor keeps its own Tiptap JSON model.
- UDF export and clipboard compatibility work through adapter modules.
- UDF generation does not use raw DOM scraping or direct HTML serialization.

### Adapter modules

- `apps/web/lib/editor/udf/types.ts`
- `apps/web/lib/editor/udf/font-normalization.ts`
- `apps/web/lib/editor/udf/mapEditorToDocModel.ts`
- `apps/web/lib/editor/udf/importUdf.ts`
- `apps/web/lib/editor/udf/readZip.ts`
- `apps/web/lib/editor/udf/xmlParser.ts`
- `apps/web/lib/editor/udf/readTemplate.ts`
- `apps/web/lib/editor/udf/renderPdf.tsx`
- `apps/web/lib/editor/udf/units.ts`
- `apps/web/lib/editor/udf/xmlBuilder.ts`
- `apps/web/lib/editor/udf/zip.ts`
- `apps/web/lib/editor/udf/exportUdf.ts`
- `apps/web/lib/editor/udf/downloadUdf.ts`

- `apps/web/lib/editor/udf/listFormat.ts`: UYAP list attributes (`NumberType`, `ListId`, `Hanging`)
- `apps/web/lib/editor/udf/letterhead.ts`: builds and replaces the letterhead, footer and page number

### Other modules used by `/tools/udf`

- `apps/web/lib/editor/docx/readDocx.ts`: reads `.docx` in the browser with the same ZIP and XML readers. `.doc` and password protected files are refused with an explanation.
- `apps/web/lib/editor/review/`: pre-send check, masking of personal data, text comparison. Pure functions, no network.
- `lib/udf/templates.ts`: petition templates and `{{field}}` filling (`lib/udf/gaps.ts` `fillFromCase` writes the fields of the chosen case into an open document)
- `components/tools/udf/`: the dialogs. The draft and the office letterhead are always kept in the browser (`lexlieu:udf-draft:<user>`, `lexlieu:udf-letterhead:<user>`).
- `lib/udf/browser-documents.ts`: closed documents (`lexlieu:udf-recent:<user>`, last 10) and the user's own templates (`lexlieu:udf-templates:<user>`). The identity of a document comes from the opened file (`lib/udf/document-identity.ts`: hash of owner and bytes), so the same file opened in another tab or computer continues the same document; the notice offers the file's own text as a separate document. A file downloaded from a document is linked to it (`lexlieu:udf-file-links:<user>`). The account draft uses the same id (`documentId`). "Aynı metinleri bul" on the entry screen moves older records with the same name and text to the trash. There is only one draft key, so a document with unsaved work goes to the recent list before another one replaces it, and so does a draft written by another tab. The user is asked only when it does not fit.
- `lib/udf/word.ts`: writes `.docx` from the document model with the `docx` library of the root app.
- `lib/udf/document-transfer.ts`: hands the open document to Noblerai and a Noblerai answer to the editor through `sessionStorage`. Nothing is sent before the user presses `Gönder`.

### Simple editor view on `/tools/udf`

- `EditorUnified` takes `simple`. It replaces the full toolbar and the workflow, version, share and export panels with `simple-toolbar.tsx`, which only holds tools that survive a UDF export. The petition wizard keeps the full view.
- In this view the `/` and `@` menus and the AI right-click menu are off, and `Tab` inserts a tab character (next cell inside a table).
- The page fills the screen like Google Docs: name and menus (`menu-bar.tsx`), the toolbar (every row open on wide screens, one row on phones), notices, the document, and a status bar with page, word count and zoom. `/tools/udf` therefore has no dashboard header or phone navigation (`isDocumentRoute` in `app/(dashboard)/layout.tsx`). The menus are built in `components/tools/udf-workspace.tsx` and passed in with `renderSimpleHeader`.
- `document-canvas.tsx` draws the sheets, rulers, letterhead, footer and page numbers behind the text. They come from `pageSource` and are not editable there. Under 560 px of width the text flows without pages.
- `apps/web/lib/editor/pagination.ts` splits the text into pages on screen only. The document stays one ProseMirror document: floating boxes push lines to the next page, page breaks get a measured height, and tables are split between rows with a spacer row. Nothing of this is saved or exported. Page counts can differ from the PDF when lines are close to the page edge, because the browser and the PDF measure fonts separately.
- Typed text is converted only for lists (`- `, `1. `) and quotes. `---`, `# ` and `*a*` stay as typed, because a silent page break or heading changes the document. Shortcuts of tools that have no button here are off too.
- `LEGAL_TYPOGRAPHY` turns off automatic replacements such as `(c)` to `©` and `1/2` to `½` in every view, because they change legal text.

- `Yazdır` and `Ctrl/Cmd + P` print the PDF from a hidden frame. Phones and browsers without a PDF viewer download it instead.

### Entry screen

- `/tools/udf` opens on `components/tools/udf/documents-home.tsx`; the editor is `/tools/udf#belge`. The editor stays mounted behind the entry screen (`inert`), so the open document is not reloaded. Back, forward and refresh follow the hash.
- The list joins the open draft, account drafts, earlier documents of this browser, own templates and documents left by the removed `/editor` section (`lib/udf/old-editor-documents.ts`). An old document is deleted from its old place only after its new draft is saved.
- `/editor`, `/editor-copy` and `/editor/:id` redirect here (`next.config.ts`). `apps/web/app/editor` is the separately deployed copy and was left alone.

### Spelling and punctuation

- `lib/udf/proofing/` runs in a web worker: Hunspell (WASM) with the Turkspell dictionary for words, own rules for punctuation. Files are in `public/yazim/` with their licences and versions (`BENIOKU.txt`). No text leaves the browser. TDK has no public API.
- Suggestions: `speech.ts` opens spoken endings ("gidicem" to "gideceğim"), `guess.ts` restores Turkish letters, drops stretched letters and ranks all candidates by weighted typing distance, how common the word is (`common-words.ts`) and whether it stands in the same paragraph. Only forms the dictionary knows are offered.
- `apps/web/lib/editor/proofing.ts` draws the red lines as ProseMirror decorations, so nothing is saved or exported. The word being typed is not marked until it is finished, and text suggested for deletion is skipped.
- A paragraph where most words are unknown counts as another language and is not marked. Capitalised unknown words count as names when Hunspell has no close suggestion.
- The switch (`lexlieu:udf-yazim-denetimi`) and own words (`lexlieu:udf-sozluk:<owner>`) stay in the browser. When the engine cannot load, the browser's own spell check is used.

### Style suggestions, "Metni düzelt" and AI signs

- `lib/udf/proofing/style.ts` holds rules only, no AI: formal words, repeated meaning ("geri iade"), and Turkish suffix changes ("yapmış olduğu" to "yaptığı"). They run in the same worker with the kind `style` (blue dotted line). Text in quotation marks is skipped. The switch is `lexlieu:udf-uslup-onerileri`.
- `fixes-card.tsx` shows all changes of the paragraph, selection or document. `applyFixes` writes them in one transaction, so one undo takes all back and suggesting mode keeps them as suggestions.
- `lib/udf/ai-signs.ts` looks for signs listed in Wikipedia's "Signs of AI writing", adapted to Turkish. It runs only when the user starts it on selected text, and calls no AI. The level comes from the densest part of about 150 words. It never gives a percentage or a verdict: plain, formal AI text leaves no signs. When adding a phrase, check that laws and court decisions still give `none`.
- Favourite laws and articles are `lawFavorites` in the personalization settings (`6098` or `6098:Madde 344`), so no table was added. They show only in the editor's law window (toolbar "Kanun"), on top of the list, not on the entry screen.

### Writing overview, consistency and synonyms

- `lib/udf/writing/` holds the rules and runs when "Yazı özeti" is open (`writing-card.tsx`; status bar "Özet", menu Araçlar). It sits beside the page (`SideCard docked`, in the same slot as the style panel; below the page on narrow screens), so it never covers the text. Where the replacement is certain (`fix` in `patterns.ts`: swallowed endings, `!`, `??`) the card offers "Uygula"; everything else is only shown. There is no score: the card shows measures and places to look at.
- `sentences.ts` splits Turkish legal text ("Av. Ali", "3. Hukuk Dairesi", dates). Headings and "DAVACI : Ali" lines are left out of the sentence average.
- `patterns.ts` holds the wording rules (harsh, unsure, vague, colloquial). `*` in a rule stands for any suffix. `SHAPES` looks at the build of a phrase, not its words ("sorumsuzluk abidesi", a sentence ending in bare "-mış"). Vague words are marked only when the sentence has no number. Text in quotation marks and names of crimes ("yalan tanıklık") are left alone.
- `idioms.ts` finds about 9,800 idioms in any inflection ("gününü gün ediyordu"). The list, `public/yazim/deyimler.txt`, is loaded when the card opens. It comes from Çağrı Çöltekin's CC BY 4.0 corpus; idioms that occur in the laws or in court decisions were taken out, because they are normal in formal text.
- `repeats.ts` finds the same thought said twice in other words (shared stems, first five letters, rare stems weigh more) and one word crowded into a few lines.
- `report.ts` puts these together with minority person or address ("ederiz" and "ederim"), long paragraphs, long sentences (over 50 words for a court, 25 for a client), repeated openings and, for a client, legal terms with a short explanation. Reading time assumes 200 words a minute, reading aloud 130.
- Rules can't catch everything: on texts written after the rules were set they found 13 of 43, and after the idioms were added 17 of 30 planted problems. When you add a rule, measure it on new text, and check that real decisions stay unmarked.
- "Yapay zekâ ile incele" (`review-section.tsx`, `review.ts`) is the only part that sends text, and only when pressed. It uses the `review` action of `/api/hukuk-ai/edit`, so consent, hidden names, bot check and the daily limit are the same as in the AI card. The model answers in `tür | alıntı | neden | öneri` lines; a quote that is not in the text is dropped, and a suggestion that changes a number is not offered. Parts are at most 2,500 characters, because longer ones came close to the 60-second limit.
- The Ateşman readability level shows only for a client: court decisions always come out as "çok zor", so it says nothing about a petition.
- `consistency.ts` finds one thing written in two ways: names ("Yılmaz", "Yilmaz"), dates, thousands separators, "m." and "md.", and circumflexes. "Hepsini böyle yaz" changes all in one transaction.
- `synonyms.ts` is a short hand-written list for the right-click menu. Words that differ in law ("fesih", "dönme") are left out on purpose; the open Turkish thesaurus (mythes-tr) was too noisy. Suffixes are rebuilt ("taleplerimizin" to "istemlerimizin"), and a test checks every form against the dictionary.

### Word-like tools

- `apps/web/lib/editor/word-tools.ts`: paragraph format, format painter, clear formatting, ready-made text types, outline and counts. `text-case.ts` changes case with Turkish rules and never changes the text length, because marks are placed by position.
- `toolbar-panels.tsx` holds the panels of `simple-toolbar.tsx`; `ruler-indents.tsx` holds the draggable indents. The dialogs are `paragraph-dialog.tsx`, `margins-dialog.tsx` and `shortcuts-dialog.tsx` in `components/tools/udf/`.
- UDF has no named styles. A text type is only a set of paragraph and text formats, so a heading comes back from a UDF as bold, larger text. The outline therefore also lists short lines that are entirely bold.
- Margins typed in cm are stored in `pageMeta.pageMargins` (pt) and win over the preset and the opened file's own margins. Picking a preset removes them.
- UDF stores whole points, so the size box rounds.
- Not offered, because no UDF attribute for them was seen in real files: columns, watermarks.

### Styles, footnotes and bibliography

- `apps/web/lib/editor/styles/` holds the style system. `model.ts`: the `StyleDef` type, the ready styles and sets, inheritance (`resolveProps`) and the checks for stored data. `apply.ts`: apply, update, count, inspect. `extension.ts`: document attributes, the next style on Enter, "Otomatik güncelle". `toc.ts`: table of contents.
- A style stores only what it sets itself; the rest comes from `parentStyleId`. A missing `fontFamily` or `textAlign` means "keep what the paragraph has", so real UDF files do not look hand-formatted.
- Formatting is still written on the paragraph and its text, because UDF, PDF and Word read it there. Manual formatting is never stored: `inspect` compares the text with the style. When a style changes, `restyle` moves only values equal to the old style, so manual formatting stays.
- The order is ready styles, then the person's template (`textStyles` in the personalization settings, at most 20), then the document (`doc.attrs.styles`). A template style is copied into the document when it is used. Own sets are `styleSets`.
- UDF has no place for styles: names, borders, shading and the table of contents link are kept in drafts only. A paragraph from a UDF is recognised by its look. PDF and Word get borders, shading and heading levels (bookmarks, outline).
- Style changes are not marked by suggesting mode (`untracked`).
- `components/tools/udf/`: `use-text-styles.ts` (commands and shortcuts), `style-dialog.tsx`, `styles-panel.tsx`, `style-manager-dialog.tsx`. The toolbar menu is `apps/web/components/editor/style-menu.tsx`.
- `keepNext`, `keepLines` and `singleLines` go to PDF and Word only. On screen `keepSpace` in `pagination.ts` pushes the block; `singleLines` is not shown on screen.
- Footnotes (`footnotes.ts`, `udf/footnote-blocks.ts`): the number is never stored, it follows the order. Word gets real page footnotes. UDF and PDF get superscript numbers and a plain "DİPNOTLAR" list at the end of the document. When such a UDF is opened again, the list becomes footnotes only if numbers and list match exactly; another superscript number in the text (m²) leaves everything as plain text.
- Bibliography (`lib/udf/bibliography.ts`): plain paragraphs under "KAYNAKÇA", sorted with Turkish rules. There is no hidden source list, so it survives every file format and can be edited by hand.

### Reading like a book

- `components/tools/udf/book-reader.tsx` (Görünüm > Kitap gibi oku) shows a read-only copy of the document in full screen; `apps/web/lib/editor/book-layout.ts` splits it into pages. Pages follow the screen and the chosen text size, so page numbers differ from the A4 pages. Suggestions are shown as accepted. The letterhead and footer are not shown.
- Footnotes stand on the page of their number. Pages are settled one after another and the space kept for notes only grows, so a number and its note cannot jump between two pages. Finished pages are hidden while the rest is measured; without that, long documents take many times longer.
- The dialog must be open before measuring. iPhone Safari has no full screen for pages; the reader then fills the window.

### Ready petitions

- `lib/udf/petitions.ts` holds the petitions and notices, written for this project. `note` (deadline, warning) is shown above the document and is never part of it. Check the cited articles again when a law changes.
- "Dilekçelerim" is the user's own template list.

### Laws

- `scripts/mevzuat/kanun-dosyalari.mjs` downloads the laws in its `LAWS` list from the Ministry of Justice archive and writes one gzip file per law to `public/mevzuat/` and the index `lib/udf/laws.json`. Nothing is in the database. The browser downloads a law only when it is opened.
- To refresh: `NODE_USE_ENV_PROXY=1 node scripts/mevzuat/kanun-dosyalari.mjs <empty folder>`, read the printed list (missing or repeated articles), then run `tests/udf-laws.test.ts`. The archive is not a promised API and may change. Requests that come too fast get 429.
- `/mevzuat/` is open to guests in `middleware.ts`. The separate data for Noblerai in `lib/mevzuat/data` was left alone.
- Change notes such as "(Değişik: ...)" are removed from the text; repealed articles stay in the list with their note.

### Fonts

- The families in the font menu, on the page and in the PDF come from `apps/web/lib/editor/udf/shared-fonts.ts`. A font from Google Fonts must be OFL without a Reserved Font Name and static TTF. UYAP Editör shows a font only when it is installed on that computer.
- `LexlieuHumanist`, `LexlieuBook` and `LexlieuMono` in `public/fonts` are renamed subsets of Carlito, Caladea and Liberation Mono. Their letter widths equal Calibri, Cambria and Courier New. `₺` and boxes come from `LexlieuSymbols`.
- `/tools/udf` declares `@font-face` rules that use the installed font first and these files when it is missing, so lines break at the same place on phones and Macs.
- A new font with its own files needs an entry in `SHARED_FONTS`.

### PDF pitfalls (`renderPdf.tsx`)

- The library reads the first-line indent from the first text run, not from the paragraph.
- The PDF library drops spaces at the start of a line, which moves headings that were centred with spaces. `keepLeadingSpaces` keeps them.
- It treats a run of spaces, or a word whose style changes in the middle, as a hyphenation point and adds a `-` to the text. The hyphenation callback and `NEVER_BREAK_WORDS` prevent this.
- A fixed `lineHeight` makes an inline image overlap the next line, so paragraphs with an image have none.

### Signatures, scans and bulk upload
- `apps/web/lib/editor/udf/readSignatures.ts`: reads `sign.sgn`, a detached CMS/PKCS#7 signature over the raw bytes of `content.xml`. It returns the name, title, issuer and claimed signing time, and checks the content digest and the RSA signature with WebCrypto. It does not check the certificate chain, expiry or revocation, so the page never calls a signature "valid". Elliptic curve signatures are reported as not checked. The identity number in the certificate is not returned.
- `components/tools/udf/scan-reader.ts` and `lib/udf/scan-layout.ts`: open a PDF, JPG or PNG as text in the browser. Pages with real text use that text; scanned pages use the Turkish OCR files in `public/hukuk-ai`. Only text and alignment are kept. pdf.js does not load under `next dev` (webpack `eval` source maps), so try PDFs with `next build` and `next start`.
- `lib/udf/bulk-files.ts` and `components/tools/udf/bulk-upload-dialog.tsx`: add many files or a ZIP to a case, one request per file. A file with the same name and size as an existing document is skipped.
- `lib/hukuk-ai/files.ts` `extract()` accepts `.udf`; the text goes through the same masking, preview and consent as other attachments.

### Account storage

- `supabase/migrations/20261222100000_udf_account_storage.sql`: drafts, versions and letterhead. It must be applied by hand. Until then the API answers `STORAGE_OFF` and the page works with the browser copy only.
- `app/api/udf/drafts`, `app/api/udf/letterhead`: every query is limited to the signed-in user and their current office. The tables are closed to the browser.
- `components/tools/udf/account-drafts.ts`: sends the open draft 2.5 seconds after the last change. One document is always one draft: if it was changed elsewhere, the local text is saved over it and the other text is kept as an earlier version (`Sürümler`). A tab that comes back into view takes the newest text from the other tab or the account first. Closed documents in `udf-recent` carry `account`, the id of their draft, so reopening one continues the same draft.
- `supabase/migrations/20261223140000_udf_library.sql`, `app/api/udf/library`, `components/tools/udf/account-library.ts`: ready paragraphs and own templates, at most 200 of each. Same rules and the same `STORAGE_OFF` fallback.
- Signed documents are never stored as drafts. Guests have browser storage only.

### Clipboard modules

- `apps/web/lib/editor/clipboard/types.ts`
- `apps/web/lib/editor/clipboard/selection.ts`
- `apps/web/lib/editor/clipboard/renderUyapCompatibleHtml.ts`
- `apps/web/lib/editor/clipboard/copyInternalUdfFragment.ts`
- `apps/web/lib/editor/clipboard/copyUyapCompatible.ts`
- `apps/web/lib/editor/clipboard/pasteInternalUdfFragment.ts`
- `apps/web/lib/editor/clipboard/cleanPastedHtml.ts`

## How `UDF indir` works

1. Read editor internal JSON (`editor.getJSON()`).
2. Convert JSON to `DocModel`.
3. Normalize fonts and collect compatibility warnings.
4. Build `content.xml` in the UYAP `template` structure.
5. Run structural validation on generated XML (`validateUdfContentXml`).
6. Package files as ZIP (`content.xml` only).
7. Download with `.udf` extension.

## How `UDF iç kopyala` works

1. Capture selected fragment (or full content if selection is empty).
2. Build a high-fidelity custom clipboard payload:
   - `application/x-marinantex-udf-fragment+json` (primary source)
   - `text/html`
   - `text/plain`
3. Paste flow on this editor checks in order:
   - custom mime payload
   - internal marked HTML
   - plain text paragraph fallback
4. If modern Clipboard API is unavailable, copy falls back to legacy `execCommand("copy")` path.

## How `UYAP uyumlu kopyala` works

1. Capture selected fragment from internal model.
2. Convert to `DocModel`.
3. Render simplified inline-style HTML (no class-based styles).
4. Prefer safe font fallback (`Times New Roman`) for compatibility.
5. Write both `text/html` + `text/plain` to clipboard.
   UYAP Editör 5.4.21 on macOS was tried with both: it ignores `text/html` and pastes only the plain text. It also copies out plain text only. So list numbers and table columns are written into the plain text, and formatting needs the `.udf` file.
6. If modern Clipboard API is unavailable, copy falls back to legacy `execCommand("copy")` path.

This mode is intentionally best-effort, not strict round-trip fidelity.

## Keyboard shortcuts

- `Ctrl/Cmd + Alt + C`: `UDF iç kopyala`
- `Ctrl/Cmd + Alt + U`: `UYAP uyumlu kopyala`
- On `/tools/udf` only: `Shift + F3` case, `Ctrl + Space` or `Ctrl/Cmd + \` clear formatting, `Ctrl/Cmd + Enter` new page

## Why two copy modes exist

- `UDF iç kopyala`: optimized for same-app high-fidelity round-trip.
- `UYAP uyumlu kopyala`: optimized for external closed editors with simplified output.

## Supported formatting

- Paragraphs
- Inline text
- Tab character
- Basic alignment
- Basic font family + size
- Bold / Italic / Underline / Strikethrough / Superscript / Subscript
- Left, right, first-line and hanging indent, space before and after, line spacing
- Page margins and orientation
- Tables / rows / cells
- Basic table borders
- Empty paragraph protection

## Degraded/unsupported behaviors

- A table that only wraps another table is removed and the inner table is kept, with a warning. Other nested tables become text, with a warning.
- Numbered, bulleted and nested lists stay real lists in both directions. Each nested list gets its own `ListId`, because one id shares its counter across levels. Letter lists longer than three items (UYAP counts a, b, c, ç) and a new list that does not start at 1 are written as plain text.
- A cell merged across columns is written as one cell with the row's own `columnSpans`. UDF has no row spans, so cells merged downwards are written with a warning.
- Unknown fonts are normalized to safe fallback.
- Complex advanced border combinations are simplified.

## Known limitations

- Closed UDF format compatibility cannot be guaranteed 100%.
- Export is best-effort and model-driven.
- Some external editors may ignore inline CSS or collapse complex structures.

## CI compatibility gate

- Command: `npm run test:udf:compat`
- Script: `scripts/run-udf-compat-check.mjs`
- Workflow: `.github/workflows/ci.yml` -> `Web UDF Compatibility Harness`
- Manual external gate: `docs/editor/udf-external-validation-checklist.md`

## Sağ tık menüsü, Noblerai, ekler ve Excel

- **Noblerai ile düzelt** (`components/tools/udf/ai-card.tsx`, `lib/udf/ai-edit.ts`, `POST /api/hukuk-ai/edit`): kişisel bilgiler tarayıcıda `[KİŞİ1]` gibi etiketlere çevrilir, yanıt gelince geri yazılır. Sunucu aynı denetimi tekrarlar, metni kaydetmez. Metin yalnız Cloudflare Workers AI'a (`@cf/openai/gpt-oss-120b`) gider, Google'a yedek olarak da gönderilmez. Yayından önce `workers/noblerai` yeniden dağıtılmalı (eski sürüm 4.000 karakterden uzun metni reddeder) ve `AI_FREE_VERIFIED` içinde `cloudflare` bulunmalıdır. Ücretsiz hak site geneli için günde 10.000 nöron, 00.00 UTC'de yenilenir. Üyenin günde 15 düzeltme hakkı sohbet sorularından ayrı sayılır, misafirin toplam 3 hakkı ortaktır.
- **Sağ tık menüsü** (`apps/web/components/editor/context-menu.tsx`, satırlar `udf-workspace.tsx` içinde): ilk düzeyde yalnız `AI` ve `Belge` vardır. `AI` düzeltme işlemlerini, `Belge` pano, yorum, bağlantı, çeviri, sözlük ve biçim işlemlerini açar. Çeviri de `/api/hukuk-ai/edit` ile yapılır ve düzeltme hakkından düşer.
- **Yorumlar** (`apps/web/lib/editor/comment-mark.ts`, `components/tools/udf/comments-card.tsx`): metindeki `comment` işaretinde durur, taslakla saklanır. UDF, PDF, Word, şablon ve panoya yorumun metni yazılmaz.
- **Bağlantı**: PDF ve Word'e tıklanır yazılır, UDF'de karşılığı olmadığı için yalnız metni kalır. Sade görünümde yazılan adres kendiliğinden bağlantı olmaz. `Ctrl+K` yazının içinde bağlantı, dışında site araması açar.
- **Markdown** (`lib/udf/markdown.ts`) ve **birleştirerek yapıştırma** (`clipboard/pasteMerged.ts`): ikisi de metni imleçteki yazı tipi ve paragraf biçimiyle ekler.
- **Yerinde yazma** (`apps/web/lib/editor/passage.ts`): yalnız değişen sözcükler değişir, kalın ve italik korunur. Satır sonu, sekme ve görsel U+E000 aralığındaki işaretlerle taşınır. Bölüm bu arada değiştiyse öneri yazılmaz.
- **Hazır paragraflar** `lexlieu:udf-paragraphs:<sahip>` anahtarıyla bu tarayıcıda durur.
- **Ekler** (`apps/web/lib/editor/exhibits.ts`): liste belgede düz metindir (`Ek-1: ad`), ayrıca saklanmaz. Tek PDF'te ekler sayfa görüntüsüdür; PDF birleştirme kütüphanesi yoktur.
- **Excel** (`lib/udf/spreadsheet.ts`): kütüphane kullanılmaz. `.xls`, `.xlsb` ve parolalı dosya reddedilir; birleştirilmiş hücre ve renk alınmaz.
- **Araç çubuğu ekleri**: `EditorUnified`, `toolbarActions` verilirse yazdırma, yapıştırma, yazım denetimi, bağlantı, yorum, sesle yazma, okuma modu ve menü gizleme düğmelerini gösterir. Verilmezse çubukta yalnız biçim araçları ve yakınlaştırma kalır.
- **Onay listesi**: UDF, PDF ve Word'e `☑` ve `☐` işaretli düz satır olarak yazılır; UDF yeniden açılınca tıklanabilir kutu olmaz.
- **Sesle yazma** (`components/tools/udf/dictation-card.tsx`, `lib/udf/dictation.ts`): tarayıcının Web Speech API'si `tr-TR` ile kullanılır. Ses tarayıcı üreticisine gidebilir, ilk kullanımda bildirilir. Firefox desteklemez. Yapay zekâya bağlanana kadar gizlidir: `udf-workspace.tsx` içindeki `DICTATION_READY`. Açılınca `app/bilgi` metnine sesin nereye gittiği yazılmalıdır.
- **Paylaş** (`share-dialog.tsx`): dosya Web Share ile cihazın paylaşma penceresine verilir. Tarayıcı dosya türünü kabul etmezse dosya indirilir. Bağlantıyla paylaşım yoktur.
- **Araç ara** (`lib/udf/tool-search.ts`): üst menü ve sağ tık satırlarında arar; yeni menü satırı kendiliğinden aramaya girer.
- **Düz metin yapıştırma** (`clipboard/parsePlainText.ts`): UYAP Editör yalnız düz metin verir. Tek satır cümlenin içine girer, boş satırlar kalır, imleçteki biçim uygulanır.
- **Yeni sayfa** (`apps/web/lib/editor/page-break.ts`): boş satır eklemez, numaralı listeyi kaldığı numaradan sürdürür, tabloda çalışmaz.
- **İşlem bildirimi**: `announce` altta 5 saniye görünür. `setStatus` yalnız taslak kaydı içindir, işlem sonucu için kullanılmaz.
- **Yazım önerileri**: tarayıcı önerileri sayfaya vermez, bizim sağ tık menümüzde gösterilemez. Shift+sağ tık tarayıcının menüsünü açar.
- UDF'nin taşıdığı görülmediği için eklenmeyenler: sütun, filigran, bağlantı, yorum, izlenen değişiklik.
- **Hak sayımı** (`lib/hukuk-ai/quota.server.ts`): üyenin günde 15 soru ve ayrıca 15 düzeltme hakkı vardır. `hai_reserve` ikisini birlikte sayar; öteki türün kullanımı sınıra eklendiği için migration gerekmez. Düzeltme satırlarında `hai_usage.reason = 'udf_edit'` yazar.
- **Girişsiz belgeler** (`adoptVisitorDocuments`): tarayıcı kayıtları kişiye göre ayrılır. Giriş yapılınca girişsiz yazılanlar hesaba taşınır, hesabın kendi taslağının üstüne yazılmaz.
- **Tablo** (`apps/web/lib/editor/table/`): çizgi, renk, dikey hiza, satır yüksekliği ve sütun genişliği hücre ve satır özelliğidir; UDF, PDF, Word ve panoya aynı değerler yazılır. UDF karşılıkları (`fillColor`, `borderSpec`, `height_min`, `align`) UYAP Editör'de denenmedi.
- **Öneri modu** (`apps/web/lib/editor/suggestions.ts`): yalnız yazı ekleme ve silme izlenir. Biçim, yeni paragraf ve tablo yapısı (satır silme, birleştirme) hemen uygulanır. Tek yerdeki silmede işlem geri alınıp metin yalnızca işaretlenir; böylece tablo ve liste bozulmaz. Dosyaya ve panoya kabul edilmiş hâl yazılır. Hücreler arası silme hücre hücre uygulanır, hücreler birleşmez.
- **Uzun tablo** (`pagination.ts`): tablonun başlangıcı ekrandaki yerinden değil önceki bloğun bitişinden bulunur; sayfa arası tabloyu çerçevesinin içinde de itebilir.
- **Hücre yapıştırma** (`table/paste-cells.ts`): prosemirror-tables, alt veya sağ kenarı birleşik hücreleri yapıştırırken hata verir; o durumda hücreler ayrılarak yapıştırılır.
