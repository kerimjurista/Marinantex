import { describe, expect, it } from 'vitest';
import { canSeeMember, sharedDetails } from '@/lib/social/members';
import { personalizationPatch, readPersonalization } from '@/lib/personalization/settings';

const person = (id: string, role: string | null, bureau_id: string | null) => ({ id, role, bureau_id });
const card = {
  style: 'lacivert', phone: '0212 000 00 00', email: '', kep: '', web: 'javascript:alert(1)', bar: 'İstanbul Barosu', registry: '12345', address: 'Şişli',
};

describe('LexWoow üye bilgileri', () => {
  it('avukatlar bürolar arası görünür; asistan ve müvekkil görünmez', () => {
    const viewer = person('a', 'lawyer', 'b1');
    expect(canSeeMember(viewer, person('x', 'lawyer', 'b2'))).toBe(true);
    expect(canSeeMember(viewer, person('x', 'assistant', 'b1'))).toBe(true);
    expect(canSeeMember(viewer, person('x', 'assistant', 'b2'))).toBe(false);
    expect(canSeeMember(viewer, person('x', 'client', 'b1'))).toBe(false);
    expect(canSeeMember(person('m', 'client', 'b1'), person('x', 'lawyer', 'b1'))).toBe(false);
    expect(canSeeMember(person('m', 'lawyer', null), person('x', 'lawyer', 'b1'))).toBe(false);
  });
  it('başlangıçta hiçbir bilgi açık değildir', () => {
    expect(sharedDetails(readPersonalization({ card, about: 'Tanıtım' }), 'hesap@ornek.test')).toEqual([]);
  });
  it('yalnızca açılan ve dolu bilgiler görünür', () => {
    const settings = readPersonalization({ card, shared: ['phone', 'kep', 'web', 'bar'] });
    const details = sharedDetails(settings, 'hesap@ornek.test');
    expect(details.map((detail) => detail.field)).toEqual(['phone', 'bar', 'web']);
    expect(details[0].href).toBe('tel:02120000000');
    expect(details[2].href).toBeNull();
    expect(JSON.stringify(details)).not.toMatch(/hesap@|Şişli/);
  });
  it('kartta e-posta yoksa hesabınki, kişi e-postayı açtığında görünür', () => {
    expect(sharedDetails(readPersonalization({ card, shared: ['email'] }), 'hesap@ornek.test')[0].value).toBe('hesap@ornek.test');
  });
  it('bilinmeyen alan kaydedilmez', () => {
    expect(personalizationPatch.safeParse({ shared: ['phone', 'tckn'] }).success).toBe(false);
  });
});
