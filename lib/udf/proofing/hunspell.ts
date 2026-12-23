import { LEGAL_WORDS } from './spelling';
import type { Speller } from './types';

/** public/yazim/hunspell.js modülünün kullanılan bölümü. */
export type HunspellModule = {
  HEAPU8: Uint8Array;
  FS: { writeFile: (path: string, data: Uint8Array) => void; unlink: (path: string) => void };
  _malloc: (size: number) => number;
  _free: (address: number) => void;
  _Hunspell_create: (aff: number, dic: number) => number;
  _Hunspell_spell: (handle: number, word: number) => number;
  _Hunspell_suggest: (handle: number, list: number, word: number) => number;
  _Hunspell_free_list: (handle: number, list: number, count: number) => void;
  _Hunspell_add_with_affix: (handle: number, word: number, example: number) => number;
};

export function createSpeller(engine: HunspellModule, aff: Uint8Array, dic: Uint8Array): Speller {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  // Bellek büyüyünce HEAPU8 değişir; her okumada yeniden alınır.
  const withTexts = <Result>(texts: string[], run: (...addresses: number[]) => Result): Result => {
    const addresses = texts.map((text) => {
      const bytes = encoder.encode(text);
      const address = engine._malloc(bytes.length + 1);
      engine.HEAPU8.set(bytes, address);
      engine.HEAPU8[address + bytes.length] = 0;
      return address;
    });
    try {
      return run(...addresses);
    } finally {
      addresses.forEach((address) => engine._free(address));
    }
  };
  const readPointer = (address: number) => new DataView(engine.HEAPU8.buffer).getUint32(address, true);
  const readText = (address: number) => decoder.decode(engine.HEAPU8.slice(address, engine.HEAPU8.indexOf(0, address)));

  engine.FS.writeFile('tr.aff', aff);
  engine.FS.writeFile('tr.dic', dic);
  const handle = withTexts(['tr.aff', 'tr.dic'], engine._Hunspell_create);
  engine.FS.unlink('tr.aff');
  engine.FS.unlink('tr.dic');
  if (!handle) throw new Error('Türkçe sözlük açılamadı.');
  for (const [word, example] of LEGAL_WORDS) withTexts([word, example], (at, exampleAt) => engine._Hunspell_add_with_affix(handle, at, exampleAt));

  return {
    spell: (word) => withTexts([word], (at) => engine._Hunspell_spell(handle, at) !== 0),
    suggest: (word) =>
      withTexts([word], (at) => {
        const list = engine._malloc(4);
        try {
          const count = engine._Hunspell_suggest(handle, list, at);
          if (!count) return [];
          const start = readPointer(list);
          const words = Array.from({ length: count }, (_, index) => readText(readPointer(start + index * 4)));
          engine._Hunspell_free_list(handle, list, count);
          return words;
        } finally {
          engine._free(list);
        }
      }),
  };
}
