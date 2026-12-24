import { expect, it } from 'vitest';
import { blocked } from '@/lib/hukuk-ai/context';

it.each(['KVKK kapsamında verilerim hakkında bilgi almak istiyorum.', 'Hesabımın silinmesini talep ediyorum.'])(
  'lets the settings page send its ready request: %s',
  (text) => expect(blocked(text, true)).toBeFalsy(),
);
