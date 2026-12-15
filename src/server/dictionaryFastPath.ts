import { TECH_DICTIONARY } from "../data/dictionaryData";

export interface CuratedDictionaryMatch {
  term: string;
  oromooTerm: string;
  englishTerm: string;
  partOfSpeech: string;
  definitionOromo: string;
  definitionEnglish: string;
  whyItExists: string;
  exampleOromo: string;
  exampleEnglish: string;
  relatedTerms: string[];
  definition: string;
  source: "kilimaanjaroo-curated";
  verified: true;
}

function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Checks QAXALE's curated bilingual KILIMAANJAROO terminology database first,
 * delivering 0ms verified Afaan Oromoo & English definitions with zero API cost.
 */
export function lookupCuratedDictionaryTerm(rawTerm: string): CuratedDictionaryMatch | null {
  const q = normalizeQuery(rawTerm);
  if (!q) return null;

  const entry = TECH_DICTIONARY.find((item) => {
    const omNorm = normalizeQuery(item.termOromo);
    const enNorm = normalizeQuery(item.termEnglish);
    const omParts = omNorm.split(/[/,]/).map((s) => s.trim());
    const enParts = enNorm.split(/[/,]/).map((s) => s.trim());
    const omWords = omNorm.split(/[\s/,]+/).filter(Boolean);
    const enWords = enNorm.split(/[\s/,]+/).filter(Boolean);

    return (
      omNorm === q ||
      enNorm === q ||
      omParts.includes(q) ||
      enParts.includes(q) ||
      omWords.includes(q) ||
      enWords.includes(q) ||
      (q.length >= 3 && (omNorm.includes(q) || enNorm.includes(q)))
    );
  });

  if (!entry) return null;

  const related = TECH_DICTIONARY.filter(
    (other) => other.id !== entry.id && other.category === entry.category
  )
    .slice(0, 4)
    .map((r) => r.termOromo);

  return {
    term: rawTerm.trim(),
    oromooTerm: entry.termOromo,
    englishTerm: entry.termEnglish,
    partOfSpeech: "Noun / Technical Concept",
    definitionOromo: entry.definitionOromo,
    definitionEnglish: entry.definitionEnglish,
    whyItExists: `${entry.category} core terminology curated in KILIMAANJAROO bilingual corpus.`,
    exampleOromo: entry.exampleSentenceOromo,
    exampleEnglish: entry.exampleSentenceEnglish,
    relatedTerms: related.length > 0 ? related : ["Teeknooloojii", "Hubannoo"],
    definition: entry.definitionOromo,
    source: "kilimaanjaroo-curated",
    verified: true,
  };
}
