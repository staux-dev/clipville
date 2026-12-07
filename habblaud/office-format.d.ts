// Tipos de office-format.js para a tela (TypeScript). O módulo em si é JavaScript puro, porque o processo de fundo da
// extensão e a prévia (Node) usam o mesmo arquivo.

/** Uma sala criada na configuração. `id` é fixo (renomear não muda), `agents` tem o código (ou o nome) de cada agente. */
export interface OfficeRoom {
  id: string;
  name: string;
  agents: string[];
}

export interface OfficeAccount {
  /** O código da conexão no Paperclip (ou o nome dela, num arquivo escrito à mão). */
  match: string;
  name?: string;
  short?: string;
  color?: string;
}

/** A configuração do escritório, versão 1. */
export interface OfficeConfig {
  version: 1;
  rooms?: OfficeRoom[];
  fallbackRoom?: string;
  hide?: string[];
  hideProcessAgents?: boolean;
  titles?: Record<string, string>;
  accounts?: OfficeAccount[];
  orders?: { to?: string[] | 'any'; byUser?: Record<string, string> };
  publish?: { action: string; url: string };
  looks?: Record<string, 'f' | 'm'>;
  createAgent?: boolean;
}

export type CleanResult =
  | { ok: true; config: OfficeConfig; ignored: string[] }
  | { ok: false; code: 'invalid' | 'too_large'; msg: string; args: unknown[] };

export const FORMAT_VERSION: 1;
export const DEFAULT_CONFIG: Readonly<OfficeConfig>;
export const DEFAULT_FALLBACK: string;
export const LIMITS: Readonly<{
  bytes: number;
  rooms: number;
  roomId: number;
  roomName: number;
  roomAgents: number;
  agentKey: number;
  hide: number;
  titles: number;
  title: number;
  looks: number;
  accounts: number;
  match: number;
  accountName: number;
  short: number;
  ordersTo: number;
  byUser: number;
  userKey: number;
  publishAction: number;
  publishUrl: number;
}>;

export function sameName(a: string, b: string): boolean;
export function cleanText(s: string): string;
export function byteSize(text: string): number;
export function roomIdFor(name: string, taken: Iterable<string>): string;
export function cleanConfig(input: unknown): CleanResult;
export function sameConfig(a: OfficeConfig | null | undefined, b: OfficeConfig | null | undefined): boolean;
export function publishChanged(a: OfficeConfig | null | undefined, b: OfficeConfig | null | undefined): boolean;
