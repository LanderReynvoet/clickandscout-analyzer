import { describe, it, expect } from 'vitest';
import { sameTeam } from '../src/lib/merge.ts';

describe('ploegnamen samenvoegen', () => {
  it('herkent afgekorte namen uit de kop van statistiekrapporten', () => {
    expect(sameTeam('Promo Mo...', 'Promo Moeskroen')).toBe(true);
    expect(sameTeam('1 Promo Moeskroen', 'Promo Mo...')).toBe(true);
    expect(sameTeam('VC Kalken A', 'VC Kalken A')).toBe(true);
  });
  it('voegt verschillende ploegen niet samen', () => {
    expect(sameTeam('Promo Mo...', 'Balti Kortrijk')).toBe(false);
    expect(sameTeam('VC Kalken A', 'VC Kalken B')).toBe(false);
    expect(sameTeam('V...', 'VC Kalken A')).toBe(false);
  });
});
