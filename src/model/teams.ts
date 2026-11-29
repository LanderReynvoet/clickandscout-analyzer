// Normalisatie van ploegnamen (gedeeld door parser en app; zonder zware afhankelijkheden).
export function cleanTeam(name: string): string {
  return name.replace(/^\d+\s*/, '').replace(/\s+/g, ' ').trim();
}
export function teamKey(name: string): string {
  return cleanTeam(name).replace(/\s+/g, '').toLowerCase();
}

// Click&Scout kort lange ploegnamen af ("Promo Mo..."): dan volstaat een gelijk begin.
const truncated = (k: string) => k.endsWith('...') || k.endsWith('…');
const stem = (k: string) => k.replace(/(\.\.\.|…)$/, '');
export const isTruncated = (name: string) => truncated(teamKey(name));
export function sameTeam(a: string, b: string): boolean {
  const x = teamKey(a), y = teamKey(b);
  if (x === y) return true;
  if (truncated(x) && stem(x).length >= 3 && stem(y).startsWith(stem(x))) return true;
  if (truncated(y) && stem(y).length >= 3 && stem(x).startsWith(stem(y))) return true;
  return false;
}
