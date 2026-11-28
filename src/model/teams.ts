// Normalisatie van ploegnamen (gedeeld door parser en app; zonder zware afhankelijkheden).
export function cleanTeam(name: string): string {
  return name.replace(/^\d+\s*/, '').replace(/\s+/g, ' ').trim();
}
export function teamKey(name: string): string {
  return cleanTeam(name).replace(/\s+/g, '').toLowerCase();
}
