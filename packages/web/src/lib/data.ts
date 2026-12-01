import catalogJson from '../../../../data/builder-personas.json';
import sampleJson from '../../../../fixtures/sample-report.json';
// Same validator the collector and server use, so local preview and upload agree on what is valid.
import { validateReport as validate } from '../../../collector/src/validate.mjs';
import type { Badge, Persona, PersonaDetail, Report } from './types';

export const catalog = catalogJson as unknown as { axes: any; badges: Badge[]; personas: Persona[] };
export const sampleReport = sampleJson as unknown as Report;

export function validateReport(input: unknown): Report {
  return validate(input) as Report;
}
export const personaOf = (code: string) => catalog.personas.find(p => p.code === code)!;
export const badgeOf = (id: string) => catalog.badges.find(b => b.id === id);

export function localPersonaDetail(r: Report): PersonaDetail {
  const p = r.builder_persona;
  return {
    primary: personaOf(p.primary_code),
    secondary: personaOf(p.secondary_code),
    badges: p.badges.map(badgeOf).filter((b): b is Badge => !!b),
  };
}
