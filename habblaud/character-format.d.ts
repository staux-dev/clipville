// Tipos de character-format.js para a tela (TypeScript). O módulo em si é JavaScript puro, porque o processo de fundo
// da extensão e a prévia (Node) usam o mesmo arquivo. As peças usam o tipo do próprio Habblaud (shared/appearance.ts):
// na montagem este arquivo fica em client/src/clipville/.
import type { AppearanceParts } from '../../../shared/appearance';

/** Um boneco guardado: a semente do sorteio, o jeito do sorteio e as peças escolhidas no editor. */
export interface StoredCharacter {
  seed?: number;
  look?: 'f' | 'm';
  parts?: AppearanceParts;
}

export type CharacterProblem = { ok: false; code: 'invalid'; msg: string; args: unknown[] };

export type CleanCharacterResult = { ok: true; character: StoredCharacter; empty: boolean } | CharacterProblem;

export type CleanCharactersResult = { ok: true; items: Record<string, StoredCharacter>; dropped: number } | CharacterProblem;

export const HAIR_STYLES: readonly string[];
export const TOP_STYLES: readonly string[];
export const ACCESSORIES: readonly string[];
export const FACIAL_HAIR: readonly string[];
export const BOTTOM_STYLES: readonly string[];
export const PART_KEYS: readonly (keyof AppearanceParts)[];
export const CHARACTER_LIMITS: Readonly<{ items: number; agentKey: number; seed: number }>;

export function cleanAgentKey(raw: unknown): string | null;
export function isEmptyCharacter(c: StoredCharacter | null | undefined): boolean;
export function cleanCharacter(input: unknown, who?: string): CleanCharacterResult;
export function cleanCharacters(input: unknown): CleanCharactersResult;
export function readCharacters(input: unknown): Record<string, StoredCharacter>;
export function sameCharacters(a: Record<string, StoredCharacter> | null | undefined, b: Record<string, StoredCharacter> | null | undefined): boolean;
