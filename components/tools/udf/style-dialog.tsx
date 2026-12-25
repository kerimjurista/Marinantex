'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, Underline, X } from 'lucide-react';
import { captureProps } from '@/apps/web/lib/editor/styles/apply';
import { ALIGN_LABELS, BORDER_LABELS, LIST_LABELS, TABLE_LABELS, TAKEN_SHORTCUTS, TYPE_LABELS, previewCss, shortcutLabel, shortcutOf } from '@/apps/web/lib/editor/styles/describe';
import { editorSheet } from '@/apps/web/lib/editor/styles/extension';
import { MAX_STYLE_NAME, chainOf, isReady, isTextStyle, levelOf, ownProps, resolveProps, styleOfId, type StyleAlign, type StyleDef, type StyleProps, type StyleType } from '@/apps/web/lib/editor/styles/model';
import { SHARED_FONTS } from '@/apps/web/lib/editor/udf/shared-fonts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogError, DialogFrame } from './dialog-frame';
import { formatDecimal, parseDecimal } from './decimal';

const FIELD = 'h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm disabled:opacity-60';
const ALIGNS: [StyleAlign, typeof AlignLeft][] = [['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]];
const LIMITS = { fontSize: [1, 200], lineHeight: [0.5, 10], spaceBefore: [0, 400], spaceAfter: [0, 400], indentLeft: [0, 20], indentRight: [0, 20], firstLine: [-20, 20] } as const;
type NumberKey = keyof typeof LIMITS;
const NUMBER_LABELS: Record<NumberKey, string> = { fontSize: 'Boyut', lineHeight: 'Satır aralığı', spaceBefore: 'Önceki boşluk', spaceAfter: 'Sonraki boşluk', indentLeft: 'Sol girinti', indentRight: 'Sağ girinti', firstLine: 'İlk satır' };
const TYPE_HINTS: Record<StyleType, string> = {
  paragraph: 'Paragrafın tamamına uygulanır.',
  character: 'Yalnız seçili yazıya uygulanır.',
  linked: 'Paragrafın bir bölümü seçiliyse yazıya, değilse paragrafa uygulanır.',
  table: 'İmlecin bulunduğu tabloya uygulanır.',
  list: 'Seçili paragrafları listeye çevirir.',
};

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Rengi seçtirir; "Otomatik" veya "Yok" rengi kaldırır. */
function ColorField({ label, empty, value, change }: { label: string; empty: string; value: string | null | undefined; change: (value: string | null) => void }) {
  return (
    <div className="space-y-1 text-sm">
      <span>{label}</span>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} value={value ?? '#000000'} onChange={(event) => change(event.target.value)} className="h-10 w-12 cursor-pointer rounded-md border border-[var(--border)] bg-[var(--surface)] p-1" />
        <button type="button" disabled={!value} onClick={() => change(null)} className="min-h-9 rounded-md px-2 text-sm underline-offset-4 hover:underline disabled:opacity-60 disabled:no-underline">
          {value ? `${empty} yap` : empty}
        </button>
      </div>
    </div>
  );
}

/** Word'deki stil penceresinin sade hâli: temel ayarlar görünür, gerisi "Gelişmiş Ayarlar" altındadır. */
export function StyleDialog({ editor, id, onSave, close }: { editor: Editor; id: string | null; onSave: (style: StyleDef) => string | null; close: () => void }) {
  const [sheet] = useState(() => editorSheet(editor));
  const [draft, setDraft] = useState<StyleDef>(() => {
    const existing = styleOfId(sheet, id);
    if (existing) return existing;
    const fresh: StyleDef = { id: `own-${crypto.randomUUID().slice(0, 8)}`, name: '', type: 'paragraph', parentStyleId: 'normal', nextStyleId: null, shortcuts: [], scope: 'document', galleryVisible: true, hideUntilUsed: false, autoUpdate: false, props: {} };
    return { ...fresh, props: captureProps(editor.state, sheet, fresh) };
  });
  /** Yazılmakta olan sayılar; geçerli olunca stile geçer. */
  const [numbers, setNumbers] = useState<Partial<Record<NumberKey, string>>>({});
  const [error, setError] = useState('');
  const ready = isReady(draft.id);
  const isNew = !styleOfId(sheet, draft.id);
  const text = isTextStyle(draft);
  const run = text || draft.type === 'character';
  const shown = resolveProps(sheet, draft);
  const set = (props: StyleProps) => setDraft((old) => ({ ...old, props: { ...old.props, ...props } }));
  const drop = (key: keyof StyleProps) =>
    setDraft((old) => ({ ...old, props: Object.fromEntries(Object.entries(old.props).filter(([name]) => name !== key)) }));

  const number = (key: NumberKey, unit: string) => (
    <Labeled label={`${NUMBER_LABELS[key]} (${unit})`}>
      <Input
        inputMode="decimal"
        value={numbers[key] ?? (shown[key] === undefined ? '' : formatDecimal(shown[key]))}
        placeholder={shown[key] === undefined ? 'Değişmez' : undefined}
        className="!min-h-10 !py-1"
        onChange={(event) => {
          const raw = event.target.value;
          setNumbers((old) => ({ ...old, [key]: raw }));
          const value = parseDecimal(raw);
          if (value !== null && value >= LIMITS[key][0] && value <= LIMITS[key][1]) set({ [key]: value });
          else if (!raw.trim() && draft.type === 'character') drop(key);
        }}
      />
    </Labeled>
  );
  const toggle = (key: 'bold' | 'italic' | 'underline', label: string, Icon: typeof Bold) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={Boolean(shown[key])}
      onClick={() => (draft.type === 'character' && shown[key] ? drop(key) : set({ [key]: !shown[key] }))}
      className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border)] aria-pressed:border-transparent aria-pressed:bg-[var(--ink-accent,#1a4447)] aria-pressed:text-white"
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );

  function changeType(type: StyleType) {
    setNumbers({});
    setDraft((old) => {
      const next: StyleDef = { ...old, type, parentStyleId: type === 'paragraph' || type === 'linked' ? 'normal' : null, nextStyleId: null, autoUpdate: false, props: {} };
      const props = type === 'table' ? { table: 'grid' as const } : type === 'list' ? { list: 'bullet' as const } : captureProps(editor.state, sheet, next);
      return { ...next, props };
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) return setError('Stile bir ad yazın.');
    for (const [key, raw] of Object.entries(numbers) as [NumberKey, string][]) {
      const value = parseDecimal(raw);
      const [min, max] = LIMITS[key];
      if (!raw.trim() && draft.type === 'character') continue;
      if (value === null || value < min || value > max) return setError(`${NUMBER_LABELS[key]} ${formatDecimal(min)} ile ${formatDecimal(max)} arasında olmalı.`);
    }
    // Üst stille aynı değerler yazılmaz; üst stil değişince bu stil de değişir.
    const problem = onSave({ ...draft, name, props: ownProps(sheet, draft, draft.props) });
    if (problem) setError(problem);
    else close();
  }

  const family = run ? !chainOf(sheet, draft).some((item) => item.props.fontFamily) : false;
  const parents = sheet.filter((style) => style.id !== draft.id && (text ? isTextStyle(style) : style.type === draft.type) && !chainOf(sheet, style).some((item) => item.id === draft.id));
  const followers = sheet.filter((style) => isTextStyle(style) && style.id !== draft.id);
  const level = levelOf(sheet, draft);
  const visibility = !draft.galleryVisible ? 'hide' : draft.hideUntilUsed ? 'used' : 'show';

  return (
    <DialogFrame title={isNew ? 'Yeni stil oluştur' : `Stili düzenle: ${styleOfId(sheet, draft.id)?.name}`} wide close={close}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Labeled label="Stil adı">
            <Input autoFocus={isNew} value={draft.name} disabled={ready} maxLength={MAX_STYLE_NAME} className="!min-h-10 !py-1" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </Labeled>
          <Labeled label="Stil türü">
            <select value={draft.type} disabled={!isNew} className={FIELD} onChange={(event) => changeType(event.target.value as StyleType)}>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Labeled>
        </div>
        <p className="!mt-1 text-xs text-[var(--secondary)]">{TYPE_HINTS[draft.type]}</p>

        <Preview style={draft} props={shown} />

        {run && (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_auto_auto]">
            <Labeled label="Yazı tipi">
              <select value={shown.fontFamily ?? ''} className={FIELD} onChange={(event) => (event.target.value ? set({ fontFamily: event.target.value }) : drop('fontFamily'))}>
                {(family || draft.props.fontFamily) && <option value="">{text ? 'Belgedeki yazı tipi' : 'Değişmez'}</option>}
                {shown.fontFamily && !SHARED_FONTS.some((font) => font.name === shown.fontFamily) && <option value={shown.fontFamily}>{shown.fontFamily}</option>}
                {SHARED_FONTS.map((font) => (
                  <option key={font.name} value={font.name}>
                    {font.name}
                  </option>
                ))}
              </select>
            </Labeled>
            {number('fontSize', 'nk')}
            <div className="space-y-1 text-sm" role="group" aria-label="Yazı biçimi">
              <span aria-hidden>Biçim</span>
              <div className="flex gap-1">
                {toggle('bold', 'Kalın', Bold)}
                {toggle('italic', 'İtalik', Italic)}
                {toggle('underline', 'Altı çizili', Underline)}
              </div>
            </div>
            <ColorField label="Renk" empty="Otomatik" value={shown.color} change={(value) => (value === null && draft.type === 'character' ? drop('color') : set({ color: value }))} />
          </div>
        )}
        {text && (
          <div className="grid grid-cols-3 gap-4 sm:grid-cols-[auto_1fr_1fr_1fr]">
            <div className="col-span-3 space-y-1 text-sm sm:col-span-1" role="group" aria-label="Hizalama">
              <span aria-hidden>Hizalama</span>
              <div className="flex gap-1">
                {ALIGNS.map(([value, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={ALIGN_LABELS[value]}
                    title={shown.textAlign === value ? `${ALIGN_LABELS[value]} (yeniden tıklarsanız paragrafın kendi hizası kalır)` : ALIGN_LABELS[value]}
                    aria-pressed={shown.textAlign === value}
                    onClick={() => (draft.props.textAlign === value ? drop('textAlign') : set({ textAlign: value }))}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[var(--border)] aria-pressed:border-transparent aria-pressed:bg-[var(--ink-accent,#1a4447)] aria-pressed:text-white"
                  >
                    <Icon className="h-4 w-4" aria-hidden />
                  </button>
                ))}
              </div>
            </div>
            {number('lineHeight', 'kat')}
            {number('spaceBefore', 'nk')}
            {number('spaceAfter', 'nk')}
          </div>
        )}
        {draft.type === 'table' && (
          <Labeled label="Tablo görünümü">
            <select value={shown.table} className={FIELD} onChange={(event) => set({ table: event.target.value as StyleProps['table'] })}>
              {Object.entries(TABLE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Labeled>
        )}
        {draft.type === 'list' && <ListField label="Liste biçimi" value={shown.list} change={(list) => set({ list })} />}

        <details className="rounded-lg border border-[var(--border)]">
          <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-medium">Gelişmiş Ayarlar</summary>
          <div className="space-y-4 border-t border-[var(--border)] p-4">
            {run && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Labeled label="Temel aldığı stil">
                  <select value={draft.parentStyleId ?? ''} disabled={draft.id === 'normal'} className={FIELD} onChange={(event) => setDraft({ ...draft, parentStyleId: event.target.value || null })}>
                    <option value="">Stil yok</option>
                    {parents.map((style) => (
                      <option key={style.id} value={style.id}>
                        {style.name}
                      </option>
                    ))}
                  </select>
                </Labeled>
                {text && (
                  <Labeled label="Enter’dan sonraki stil">
                    <select value={draft.nextStyleId ?? ''} className={FIELD} onChange={(event) => setDraft({ ...draft, nextStyleId: event.target.value || null })}>
                      <option value="">Aynı stille sürsün</option>
                      {followers.map((style) => (
                        <option key={style.id} value={style.id}>
                          {style.name}
                        </option>
                      ))}
                    </select>
                  </Labeled>
                )}
                {level ? <p className="text-xs text-[var(--secondary)] sm:col-span-2">Bu stil belgenin ana hattında {level}. düzey başlıktır.</p> : null}
              </div>
            )}
            {text && (
              <>
                <div className="grid grid-cols-3 gap-4">
                  {number('indentLeft', 'cm')}
                  {number('indentRight', 'cm')}
                  {number('firstLine', 'cm')}
                </div>
                <p className="!mt-1 text-xs text-[var(--secondary)]">İlk satırda eksi değer asılı girintidir.</p>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Labeled label="Kenarlık">
                    <select value={shown.border ?? ''} className={FIELD} onChange={(event) => set({ border: (event.target.value || null) as StyleProps['border'] })}>
                      <option value="">Yok</option>
                      {Object.entries(BORDER_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Labeled>
                  <ColorField label="Gölgelendirme" empty="Yok" value={shown.shading} change={(shading) => set({ shading })} />
                  {level ? null : <ListField label="Madde işareti veya numara" none value={shown.list} change={(list) => set({ list })} />}
                </div>
                <p className="!mt-1 text-xs text-[var(--secondary)]">Kenarlık ve gölgelendirme PDF ve Word’e geçer, UDF dosyası taşımaz.</p>
              </>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {draft.type !== 'table' && draft.type !== 'list' && (
                <Labeled label="Araç çubuğu menüsünde">
                  <select value={visibility} className={FIELD} onChange={(event) => setDraft({ ...draft, galleryVisible: event.target.value !== 'hide', hideUntilUsed: event.target.value === 'used' })}>
                    <option value="show">Göster</option>
                    <option value="used">Kullanılana kadar gizle</option>
                    <option value="hide">Gösterme</option>
                  </select>
                </Labeled>
              )}
              <div className="space-y-1 text-sm">
                <label htmlFor="stil-kisayol">Klavye kısayolu</label>
                <div className="flex gap-1">
                  <Input
                    id="stil-kisayol"
                    readOnly
                    value={draft.shortcuts[0] ? shortcutLabel(draft.shortcuts[0]) : ''}
                    placeholder={`${shortcutLabel('Mod-Alt-')} ile harf veya rakama basın`}
                    className="!min-h-10 !py-1"
                    onKeyDown={(event) => {
                      if (event.key === 'Tab' || event.key === 'Escape' || event.key === 'Enter') return;
                      event.preventDefault();
                      if (event.key === 'Backspace' || event.key === 'Delete') return setDraft({ ...draft, shortcuts: [] });
                      const shortcut = shortcutOf(event.nativeEvent);
                      if (!shortcut) return;
                      if (TAKEN_SHORTCUTS[shortcut]) return setError(`${shortcutLabel(shortcut)} “${TAKEN_SHORTCUTS[shortcut]}” için kullanılıyor.`);
                      setError('');
                      setDraft({ ...draft, shortcuts: [shortcut] });
                    }}
                  />
                  {draft.shortcuts.length > 0 && (
                    <button type="button" aria-label="Kısayolu kaldır" className="inline-flex h-10 w-10 shrink-0 items-center justify-center" onClick={() => setDraft({ ...draft, shortcuts: [] })}>
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
              </div>
            </div>
            {text && (
              <div className="space-y-1 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={draft.autoUpdate} onChange={(event) => setDraft({ ...draft, autoUpdate: event.target.checked })} />
                  Otomatik güncelle
                </label>
                {draft.autoUpdate && (
                  <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Bu stildeki bir paragrafı elle biçimlediğinizde, belgede bu stili kullanan her yer aynı anda değişir.
                  </p>
                )}
              </div>
            )}
            <fieldset className="space-y-1 text-sm">
              <legend className="mb-1">Kapsam</legend>
              {(
                [
                  ['document', 'Yalnızca bu belge'],
                  ['template', 'Yeni belgeler için şablona kaydet'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex items-center gap-2">
                  <input type="radio" name="kapsam" checked={draft.scope === value} onChange={() => setDraft({ ...draft, scope: value })} />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>
        </details>
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit">{isNew ? 'Stili oluştur' : 'Kaydet'}</Button>
        </div>
      </form>
    </DialogFrame>
  );
}

function ListField({ label, none, value, change }: { label: string; none?: boolean; value: StyleProps['list']; change: (value: StyleProps['list']) => void }) {
  return (
    <Labeled label={label}>
      <select value={value ?? ''} className={FIELD} onChange={(event) => change((event.target.value || null) as StyleProps['list'])}>
        {none && <option value="">Yok</option>}
        {Object.entries(LIST_LABELS).map(([kind, text]) => (
          <option key={kind} value={kind}>
            {text}
          </option>
        ))}
      </select>
    </Labeled>
  );
}

const MARKERS = { bullet: ['•', '•'], decimal: ['1.', '2.'], 'lower-alpha': ['a.', 'b.'], 'upper-roman': ['I.', 'II.'], multilevel: ['1.', '1.1.'] } as const;

function Preview({ style, props }: { style: StyleDef; props: StyleProps }) {
  const border = '1px solid #0f172a';
  if (style.type === 'table') {
    const headed = props.table === 'header' || props.table === 'banded';
    const lines = props.table === 'none' || props.table === 'outline' ? undefined : props.table === 'lines' ? { borderBottom: border } : { border };
    return (
      <div aria-label="Önizleme" className="rounded-lg border border-[var(--border)] bg-white p-4 text-sm text-slate-900">
        <table className="w-full border-collapse" style={props.table === 'outline' ? { border } : undefined}>
          <tbody>
            {[['Tarih', 'Tutar'], ['12.03.2026', '4.500 TL'], ['18.04.2026', '7.250 TL']].map((row, index) => (
              <tr key={row[0]} style={{ background: headed && !index ? '#d9d9d9' : props.table === 'banded' && index % 2 === 0 ? '#f2f2f2' : undefined }}>
                {row.map((cell) => (
                  <td key={cell} className="px-2 py-1" style={{ ...lines, fontWeight: headed && !index ? 700 : 400 }}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  const css = previewCss(props, 40);
  const text = style.type === 'paragraph' || style.type === 'linked';
  const cm = 18;
  const markers = props.list ? MARKERS[props.list] : null;
  const block = text
    ? {
        ...css,
        textAlign: props.textAlign ?? 'left',
        lineHeight: (props.lineHeight ?? 1) * 1.15,
        marginLeft: (props.indentLeft ?? 0) * cm,
        marginRight: (props.indentRight ?? 0) * cm,
        textIndent: (props.firstLine ?? 0) * cm,
        ...(props.shading ? { backgroundColor: props.shading } : {}),
        ...(props.border === 'box' ? { border, padding: '3px 6px' } : props.border ? { [`border${props.border[0]!.toUpperCase()}${props.border.slice(1)}`]: border, padding: props.border === 'left' ? '0 0 0 6px' : '3px 0' } : {}),
      }
    : undefined;
  return (
    <div aria-label="Önizleme" className="max-h-52 overflow-auto rounded-lg border border-[var(--border)] bg-white p-4 text-slate-900">
      {text && <p className="text-xs text-slate-500">Önceki paragrafın metni.</p>}
      <div style={text ? { paddingTop: props.spaceBefore, paddingBottom: props.spaceAfter } : undefined}>
        {text || style.type === 'list' ? (
          (markers ?? ['']).map((marker, index) => (
            <p key={index} style={{ ...(block ?? { fontFamily: css.fontFamily }), ...(marker === '1.1.' ? { marginLeft: 24 } : {}) }}>
              {marker && `${marker} `}
              {index ? 'İkinci madde.' : 'Taraflar arasındaki sözleşme 12 Mart 2026 tarihinde imzalanmıştır.'}
            </p>
          ))
        ) : (
          <p style={{ fontFamily: '"Times New Roman", serif' }}>
            Taraflar arasındaki <span style={{ ...css, fontSize: props.fontSize ? css.fontSize : undefined, fontFamily: props.fontFamily ? css.fontFamily : undefined }}>sözleşme</span> imzalanmıştır.
          </p>
        )}
      </div>
      {text && <p className="text-xs text-slate-500">Sonraki paragrafın metni.</p>}
    </div>
  );
}
