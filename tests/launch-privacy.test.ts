import {it,expect} from 'vitest';
import {signupMode,pageLabel} from '../lib/launch';
it('does not collect document ids, query strings or fragment data',()=>{
 expect(pageLabel('/dashboard/cases/secret?token=no#x')).toBe('/dashboard/cases/_');
});
it('accepts only explicit valid signup modes',()=>{
 expect(signupMode('')).toBe('open');expect(signupMode('invite')).toBe('invite');expect(signupMode('typo')).toBe('closed');
});
import {csv} from '../lib/workspace-export';
it('quotes spreadsheet formulas in exports',()=>{
 expect(csv([[' =A1','normal','"test"']])).toContain(`"' =A1";"normal";"""test"""`);
});
