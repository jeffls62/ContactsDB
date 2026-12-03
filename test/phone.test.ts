import { describe, expect, it } from 'vitest';
import { normalizePhone, parsePhone } from '../src/core/phone';

describe('phone numbers', () => {
  it.each([
    ['6145780434', '614-578-0434'],
    ['614-578-0434', '614-578-0434'],
    ['614.578.0434', '614.578.0434'.replace(/\./g, '-')],
    ['(614) 578-0434', '614-578-0434'],
    ['614 578 0434', '614-578-0434'],
    ['+1 (614) 578-0434', '614-578-0434'],
    ['1-614-578-0434', '614-578-0434'],
    ['Cell: 614.578.0434', '614-578-0434'],
    ['  (614)578-0434 ', '614-578-0434'],
  ])('%s → %s', (input, out) => {
    expect(parsePhone(input).number).toBe(out);
    expect(parsePhone(input).valid).toBe(true);
  });

  it('keeps the extension separately', () => {
    expect(parsePhone('614-578-0434 x 12')).toEqual({ number: '614-578-0434', ext: '12', valid: true });
    expect(parsePhone('614.578.0434 ext. 5117')).toEqual({ number: '614-578-0434', ext: '5117', valid: true });
    expect(parsePhone('(614) 578-0434, Ext 9')).toEqual({ number: '614-578-0434', ext: '9', valid: true });
    expect(normalizePhone('614 578 0434 extension 77')).toBe('614-578-0434 x77');
  });

  it('uses the chosen format', () => {
    expect(parsePhone('6145780434', 'parens').number).toBe('(614) 578-0434');
    expect(parsePhone('6145780434', 'dots').number).toBe('614.578.0434');
  });

  it('keeps numbers it cannot read as typed, and says so', () => {
    expect(parsePhone('614-578-043')).toEqual({ number: '614-578-043', ext: '', valid: false });
    expect(parsePhone('+44 20 7946 0958')).toEqual({ number: '+44 20 7946 0958', ext: '', valid: false });
    expect(parsePhone('-')).toEqual({ number: '', ext: '', valid: true });
    expect(parsePhone('')).toEqual({ number: '', ext: '', valid: true });
  });
});
