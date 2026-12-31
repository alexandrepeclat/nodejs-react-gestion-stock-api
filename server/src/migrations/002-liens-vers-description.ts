/**
 * Version 2 : le champ `links` des pièces disparaît, les liens sont recopiés dans la description.
 * Les types décrivent les données d'époque : ne pas les remplacer par ceux de `@stock/shared`.
 */
interface OldPart {
  links?: { label: string; url: string }[];
  description?: string;
}

export const version = 2;

export function up(data: { parts: OldPart[] }): void {
  for (const part of data.parts) {
    if (part.links?.length) {
      const list = part.links.map(({ label, url }) => `- [${label.replace(/[[\]]/g, '') || url}](<${url}>)`);
      part.description = [part.description?.trimEnd(), `## Liens\n\n${list.join('\n')}`].filter(Boolean).join('\n\n');
    }
    delete part.links;
  }
}
