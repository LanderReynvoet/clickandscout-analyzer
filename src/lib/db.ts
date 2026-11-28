// Lokale opslag (IndexedDB) en JSON export/import van een seizoen.
import Dexie, { type Table } from 'dexie';
import type { Match } from '../model/types.ts';

class ScoutDB extends Dexie {
  matches!: Table<Match, string>;
  constructor() {
    super('clickandscout');
    this.version(1).stores({ matches: 'id' });
  }
}
export const db = new ScoutDB();

export async function loadMatches(): Promise<Match[]> {
  const all = await db.matches.toArray();
  return all.sort((a, b) => (a.header.date + a.header.time).localeCompare(b.header.date + b.header.time));
}
export async function saveMatches(ms: Match[]) { await db.transaction('rw', db.matches, async () => { await db.matches.bulkPut(ms); }); }
export async function deleteMatch(id: string) { await db.matches.delete(id); }
export async function clearAll() { await db.matches.clear(); }

export const EXPORT_FORMAT = 'clickandscout-analyzer/v1';
export function exportJson(ms: Match[]): Blob {
  return new Blob([JSON.stringify({ format: EXPORT_FORMAT, exportedAt: new Date().toISOString(), matches: ms })], { type: 'application/json' });
}
export async function importJson(file: File): Promise<Match[]> {
  const d = JSON.parse(await file.text());
  if (d?.format !== EXPORT_FORMAT || !Array.isArray(d.matches)) throw new Error('Geen geldig ClickAndScout-exportbestand');
  return d.matches as Match[];
}

const OWN_KEY = 'cs.ownTeam';
export function getOwnTeam(): string | null { try { return localStorage.getItem(OWN_KEY); } catch { return null; } }
export function setOwnTeam(k: string) { try { localStorage.setItem(OWN_KEY, k); } catch { /* geen opslag */ } }
