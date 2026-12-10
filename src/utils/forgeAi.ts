import type { ElementType, RarityTier } from '../types/game';

export const FORGE_ELEMENTS: ElementType[] = [
  'DARK',
  'FIRE',
  'LIGHT',
  'POISON / DARK',
  'LIGHTNING',
  'FROST',
  'EARTH',
];

export const FORGE_RARITIES: RarityTier[] = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
];

/** Every editable stat on the Battle Card Forge form. */
export interface ForgeCardDraft {
  name: string;
  element: ElementType;
  power: number;
  attack: number;
  health: number;
  rarity: RarityTier;
  effectText: string;
  artPrompt: string;
}

/** Result of the post-forge Gemini analysis shown in the "Card Complete" panel. */
export interface ForgeAnalysis {
  summary: string;
  synergyTags: string[];
  alternateArtPrompts: string[];
  balanceNote: string;
}

export type ForgeFieldKey = keyof ForgeCardDraft;

const FORGE_SYSTEM_PROMPT = [
  'You are the card designer engine for "Abyssal Legends", a dark fantasy tactical card battler.',
  'You design balanced, flavorful cards that fit a game where POWER is a 0-100 deploy cost,',
  'ATTACK is 0-1000 damage, HEALTH is 1-1000, and RARITY tiers are COMMON, UNCOMMON, RARE, EPIC, LEGENDARY.',
  'Elements are: DARK, FIRE, LIGHT, POISON / DARK, LIGHTNING, FROST, EARTH.',
  'Always answer with a single valid JSON object and nothing else — no markdown fences, no commentary.',
  'Keep card names uppercase and 3-26 characters. Effect text must be 6-220 characters and describe a concrete in-battle trigger.',
  'Stat guidance: COMMON ~ power 10-35, UNCOMMON ~ 30-55, RARE ~ 50-72, EPIC ~ 68-86, LEGENDARY ~ 82-100.',
  'Attack and health should track rarity (COMMON ~ 60-250, LEGENDARY ~ 600-950).',
].join(' ');

async function callForgeApi(system: string, prompt: string): Promise<string> {
  const res = await fetch('/api/generate-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ system, prompt }),
  });

  const data = (await res.json()) as { text?: string; error?: string };
  if (!res.ok || !data.text) {
    throw new Error(data.error || 'Gemini request failed. Please try again.');
  }
  return data.text;
}

/** Pull the first JSON object out of a model response, tolerating stray prose or fences. */
function parseJsonResponse<T>(raw: string): T {
  const stripped = raw.replace(/```(?:json)?/gi, '').trim();
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('AI returned an unreadable response. Please try again.');
  }
  return JSON.parse(stripped.slice(start, end + 1)) as T;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function normalizeElement(value: unknown): ElementType {
  const v = String(value ?? '').trim().toUpperCase();
  return (FORGE_ELEMENTS as string[]).includes(v)
    ? (v as ElementType)
    : FORGE_ELEMENTS[Math.floor(Math.random() * FORGE_ELEMENTS.length)];
}

function normalizeRarity(value: unknown): RarityTier {
  const v = String(value ?? '').trim().toUpperCase();
  return (FORGE_RARITIES as string[]).includes(v) ? (v as RarityTier) : 'RARE';
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * Generate one or more draft fields from a free-text concept.
 * `fields` limits which keys the model must return — pass a single key for the per-field AI buttons.
 */
export async function generateForgeDraft(
  concept: string,
  fields: ForgeFieldKey[]
): Promise<Partial<ForgeCardDraft>> {
  const wants = fields.length > 0 ? fields : (Object.keys({} as ForgeCardDraft) as ForgeFieldKey[]);
  const prompt = [
    `Design a card for this concept: "${concept.trim()}"`,
    `Return JSON containing exactly these keys: ${wants.join(', ')}.`,
    'Value formats:',
    '- name: uppercase string, 3-26 chars',
    '- element: one of the allowed elements',
    '- power: integer 0-100',
    '- attack: integer 0-1000',
    '- health: integer 1-1000',
    '- rarity: one of COMMON, UNCOMMON, RARE, EPIC, LEGENDARY',
    '- effectText: 6-220 chars describing an in-battle trigger',
    '- artPrompt: a vivid 15-40 word image prompt for a dark fantasy character portrait, no text or borders',
  ].join('\n');

  const raw = await callForgeApi(FORGE_SYSTEM_PROMPT, prompt);
  const parsed = parseJsonResponse<Record<string, unknown>>(raw);

  const out: Partial<ForgeCardDraft> = {};
  for (const key of fields) {
    const value = parsed[key];
    if (value === undefined || value === null) continue;
    switch (key) {
      case 'name':
        out.name = cleanText(value, 26).toUpperCase();
        break;
      case 'element':
        out.element = normalizeElement(value);
        break;
      case 'power':
        out.power = clampInt(value, 0, 100, 50);
        break;
      case 'attack':
        out.attack = clampInt(value, 0, 1000, 300);
        break;
      case 'health':
        out.health = clampInt(value, 1, 1000, 300);
        break;
      case 'rarity':
        out.rarity = normalizeRarity(value);
        break;
      case 'effectText':
        out.effectText = cleanText(value, 220);
        break;
      case 'artPrompt':
        out.artPrompt = cleanText(value, 400);
        break;
    }
  }
  return out;
}

/** Generate the artwork prompt only, shaped to work well with the Gemini image model. */
export async function generateForgeArtPrompt(
  name: string,
  element: ElementType,
  effectText: string
): Promise<string> {
  const draft = await generateForgeDraft(
    `Portrait artwork prompt for ${name || 'a new abyssal champion'} (${element} element). Ability: ${
      effectText || 'unspecified'
    }`,
    ['artPrompt']
  );
  if (!draft.artPrompt) throw new Error('AI could not draft an artwork prompt. Please refine it manually.');
  return draft.artPrompt;
}

/** Synergy tags + alternate artwork suggestions for a finished card. */
export async function analyzeForgedCard(draft: ForgeCardDraft): Promise<ForgeAnalysis> {
  const prompt = [
    'Analyze this finished Battle Mode card and return JSON with these keys:',
    '- summary: one sentence (max 120 chars) on how the card plays',
    '- synergyTags: array of 3-5 short uppercase tag strings (e.g. "BURN SCALING", "TANK FRONTLINE")',
    '- alternateArtPrompts: array of 2-3 vivid 15-40 word alternate artwork prompts (different pose/scene, no text)',
    '- balanceNote: one sentence (max 120 chars) judging whether stats fit the rarity',
    '',
    `Card: ${draft.name} | ${draft.element} | ${draft.rarity} | power ${draft.power} | attack ${draft.attack} | health ${draft.health}`,
    `Effect: ${draft.effectText}`,
  ].join('\n');

  const raw = await callForgeApi(FORGE_SYSTEM_PROMPT, prompt);
  const parsed = parseJsonResponse<Record<string, unknown>>(raw);

  const tags = Array.isArray(parsed.synergyTags)
    ? parsed.synergyTags.map((t) => cleanText(t, 28).toUpperCase()).filter(Boolean)
    : [];
  const alts = Array.isArray(parsed.alternateArtPrompts)
    ? parsed.alternateArtPrompts.map((t) => cleanText(t, 400)).filter(Boolean)
    : [];

  return {
    summary: cleanText(parsed.summary, 160),
    synergyTags: tags.slice(0, 5),
    alternateArtPrompts: alts.slice(0, 3),
    balanceNote: cleanText(parsed.balanceNote, 160),
  };
}
