'use client';

import { useMemo, useState } from 'react';
import type { JSONContent } from '@tiptap/react';
import { Button } from '@/components/ui/button';
import { MAX_COLUMNS, MAX_ROWS, SheetError, cellsIn, parseRange, rangeName, readSpreadsheet, toTable, usedRange, type Sheet } from '@/lib/udf/spreadsheet';
import { DialogError, DialogFrame } from './dialog-frame';

const PREVIEW_ROWS = 8;

export function SpreadsheetDialog({ close, onInsert }: { close: () => void; onInsert: (table: JSONContent, rows: number) => void }) {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [index, setIndex] = useState(0);
  const [range, setRange] = useState('');
  const [header, setHeader] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sheet = sheets[index];

  function show(list: Sheet[], at: number) {
    const used = list[at] ? usedRange(list[at]) : null;
    setSheets(list);
    setIndex(at);
    setRange(used ? rangeName(used) : '');
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError('');
    setSheets([]);
    try {
      show(await readSpreadsheet(file.name, new Uint8Array(await file.arrayBuffer())), 0);
    } catch (cause) {
      setError(cause instanceof SheetError ? cause.message : 'Dosya okunamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  const { cells, problem } = useMemo(() => {
    if (!sheet) return { cells: null, problem: '' };
    const parsed = parseRange(range);
    if (!parsed) return { cells: null, problem: 'Aralığı A1:D12 gibi yazın.' };
    const rows = parsed.bottom - parsed.top + 1;
    const columns = parsed.right - parsed.left + 1;
    if (rows > MAX_ROWS || columns > MAX_COLUMNS) return { cells: null, problem: `Seçilen aralık ${rows} satır ve ${columns} sütun. En fazla ${MAX_ROWS} satır ve ${MAX_COLUMNS} sütun alınabilir, aralığı daraltın.` };
    return { cells: cellsIn(sheet, parsed), problem: '' };
  }, [range, sheet]);

  return (
    <DialogFrame title="Excel’den tablo al" close={close} busy={busy} wide>
      <label className="block space-y-1 text-sm">
        <span>Excel (.xlsx) veya CSV dosyası</span>
        <input
          type="file"
          accept=".xlsx,.xlsm,.csv"
          className="block"
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </label>
      <DialogError>{error || problem}</DialogError>
      {sheet && (
        <div className="flex flex-wrap items-end gap-3 text-sm">
          {sheets.length > 1 && (
            <label className="space-y-1">
              <span className="block">Sayfa</span>
              <select value={index} className="h-9 max-w-60 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2" onChange={(event) => show(sheets, Number(event.target.value))}>
                {sheets.map((item, at) => (
                  <option key={at} value={at}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="space-y-1">
            <span className="block">Alınacak hücreler</span>
            <input value={range} className="h-9 w-32 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2" onChange={(event) => setRange(event.target.value)} />
          </label>
          <label className="flex h-9 items-center gap-2">
            <input type="checkbox" checked={header} onChange={(event) => setHeader(event.target.checked)} />
            İlk satır başlık olsun
          </label>
        </div>
      )}
      {cells && (
        <>
          <div className="overflow-x-auto rounded-lg border bg-white p-3 text-black">
            <table className="w-full border-collapse text-xs">
              <tbody>
                {cells.slice(0, PREVIEW_ROWS).map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, column) => (
                      <td key={column} className={`border border-slate-300 px-2 py-1 ${header && rowIndex === 0 ? 'text-center font-semibold' : cell.numeric ? 'text-right' : ''}`}>
                        {cell.text}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p role="status" className="text-sm">
            {cells.length} satır, {cells[0]?.length ?? 0} sütun alınacak{cells.length > PREVIEW_ROWS ? `. İlk ${PREVIEW_ROWS} satır gösteriliyor` : ''}.
          </p>
        </>
      )}
      <p className="text-xs text-[var(--secondary)]">
        Formüllerin son sonucu yazılır. Hücre renkleri ve birleştirilmiş hücreler alınmaz. Dosya bu cihazda okunur.
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={busy} onClick={close}>
          Vazgeç
        </Button>
        <Button disabled={busy || !cells} onClick={() => cells && onInsert(toTable(cells, header), cells.length)}>
          Tabloyu ekle
        </Button>
      </div>
    </DialogFrame>
  );
}
