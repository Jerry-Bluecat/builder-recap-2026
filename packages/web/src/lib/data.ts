import catalogJson from '../../../../data/builder-personas.json';
import sampleJson from '../../../../fixtures/sample-report.json';
// Same validator the collector and server use, so local preview and upload agree on what is valid.
import { validateReport as validate } from '../../../collector/src/validate.mjs';
import type { Badge, Persona, PersonaDetail, Report } from './types';

export const catalog = catalogJson as unknown as { axes: any; badges: Badge[]; personas: Persona[] };
export const sampleReport = sampleJson as unknown as Report;

export const isLowSample = (r: Report) => !(r.chat_style.sample_sufficient ?? r.chat_style.message_count >= 15);

export function sanitizeReportProjects(report: Report): Report {
  const next = structuredClone(report);
  if (typeof next.top_project_name === 'string' && !next.top_project_name.trim()) next.top_project_name = null;
  if (next.top_project_name === null) {
    delete next.top_projects;
    return next;
  }
  if (Array.isArray(next.top_projects)) {
    const cleaned = next.top_projects.filter(p => typeof p?.name === 'string' && p.name.trim().length > 0);
    if (!cleaned.length) delete next.top_projects;
    else if (cleaned[0].name !== next.top_project_name) next.top_projects = [{ ...cleaned[0], name: next.top_project_name }];
    else next.top_projects = cleaned;
  }
  return next;
}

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
