import { describe, expect, it } from 'vitest';
import { answerToDocument, readDocumentTransfer } from '../lib/udf/document-transfer';
import { answerSections } from '../lib/hukuk-ai/review';

describe('readDocumentTransfer', () => {
  const raw = JSON.stringify({ id: 'a', title: 'Dilekçe', text: 'metin' });

  it('returns the text only for the matching id', () => {
    expect(readDocumentTransfer(raw, 'a')).toEqual({ id: 'a', title: 'Dilekçe', text: 'metin' });
    expect(readDocumentTransfer(raw, 'b')).toBeNull();
    expect(readDocumentTransfer(raw, null)).toBeNull();
  });

  it('ignores missing, broken and empty records', () => {
    expect(readDocumentTransfer(null, 'a')).toBeNull();
    expect(readDocumentTransfer('{', 'a')).toBeNull();
    expect(readDocumentTransfer(JSON.stringify({ id: 'a', title: '', text: '  ' }), 'a')).toBeNull();
  });
});

describe('answerToDocument', () => {
  it('writes each line as a paragraph and section names in bold', () => {
    const { content = [] } = answerToDocument(`${answerSections[0]}\nBirinci satır\n\nİkinci satır`);
    expect(content).toHaveLength(4);
    expect(content[0]?.content?.[0]).toMatchObject({ text: answerSections[0], marks: [{ type: 'bold' }] });
    expect(content[1]?.content?.[0]).toEqual({ type: 'text', text: 'Birinci satır' });
    expect(content[2]?.content).toBeUndefined();
  });
});
