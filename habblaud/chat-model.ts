import { intlLocale } from '../../../shared/i18n';

export const CHAT_LIMIT = 100;
export const CHAT_TEXT_MAX = 20_000;
/** Arquivos por mensagem e tamanho de cada um. O Paperclip aceita 20 arquivos de até 10 MB (o padrão dele). */
export const FILES_MAX = 10;
export const FILE_BYTES_MAX = 10 * 1024 * 1024;

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  mine: boolean;
  reset: boolean;
  agentReply: boolean;
  sourceRef?: string;
  /** Quem escreveu, quando não é "Você" nem o agente da janela (numa tarefa: outro agente, outra pessoa, o Paperclip). */
  author?: string;
}

/**
 * Um arquivo escolhido para ir junto da mensagem. Depois de subir para o Paperclip, guarda em que tarefa ficou e com que
 * id: tentar de novo não manda o arquivo outra vez.
 */
export interface OutgoingFile {
  key: string;
  blob: Blob;
  name: string;
  size: number;
  /** O tipo com que o arquivo sobe (de fileType). */
  type: string;
  issueId?: string;
  attachmentId?: string;
}

/** Os tipos que o Paperclip aceita por padrão, pelo final do nome: o navegador às vezes não diz o tipo do arquivo. */
const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', wav: 'audio/wav', weba: 'audio/webm',
  mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm',
  zip: 'application/zip',
  md: 'text/markdown', txt: 'text/plain', json: 'application/json', csv: 'text/csv', html: 'text/html', htm: 'text/html',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const ALLOWED = new Set([...Object.values(TYPES), 'image/jpg', 'image/heic-sequence', 'image/heif-sequence']);

/** O que a janela de escolher arquivo mostra. */
export const FILE_ACCEPT = Object.keys(TYPES).map((ext) => '.' + ext).join(',');

/** O tipo com que o arquivo sobe para o Paperclip, ou '' quando ele não está na lista (SVG e programas ficam de fora). */
export function fileType(name: string, browserType: string): string {
  const t = browserType.toLowerCase().split(';')[0].trim();
  if (ALLOWED.has(t)) return t;
  const ext = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  return Object.prototype.hasOwnProperty.call(TYPES, ext) ? TYPES[ext] : '';
}

/** O nome do arquivo dentro do link: sem colchete (fecharia o link antes da hora), sem quebra de linha, até 120 letras. */
export function linkName(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim();
  const chars = Array.from(clean || 'arquivo');
  return chars.length > 120 ? `${chars.slice(0, 119).join('')}…` : chars.join('');
}

/**
 * O texto que vai ao Paperclip: o que a pessoa escreveu e, embaixo, um link para cada arquivo, do mesmo jeito que a tela
 * do Paperclip faz. O link leva ao arquivo guardado no próprio Paperclip, que só abre com login.
 */
export function withFileLinks(text: string, files: ReadonlyArray<{ name: string; attachmentId?: string }>): string {
  return [text.trim(), ...files.map((f) => `[${linkName(f.name)}](/api/attachments/${f.attachmentId ?? ''}/content)`)].filter(Boolean).join('\n\n');
}

/** "3,3 MB", "120 KB". */
export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString(intlLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

export function taskTitle(text: string): string {
  const line = text.split(/\r\n?|\n/).find((part) => part.trim())?.trim().replace(/\s+/g, ' ') ?? '';
  const chars = Array.from(line);
  if (chars.length <= 90) return line;
  const start = chars.slice(0, 89).join('');
  const cut = chars[89] === ' ' ? start : start.slice(0, Math.max(0, start.lastIndexOf(' '))) || start;
  return `${cut}…`;
}

/**
 * A hora de uma resposta, em ms (0 sem hora). Nas tarefas o Paperclip manda "2026-12-10T01:58:46.086Z"; na lista de
 * conversas, o texto do banco ("2026-12-06 16:19:58.685409-03"), que nem todo navegador lê: vira o formato padrão antes.
 */
export function pcTime(s: string | null | undefined): number {
  if (!s) return 0;
  const standard = s.trim().replace(/^(\d{4}-\d\d-\d\d) /, '$1T').replace(/(\.\d{3})\d+/, '$1').replace(/(:\d\d(?:\.\d+)?[+-]\d\d)$/, '$1:00');
  return Date.parse(standard) || 0;
}

export function waitingSince(messages: ChatMessage[]): number | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.reset || msg.agentReply) return undefined;
    if (msg.mine) return Date.parse(msg.createdAt);
  }
  return undefined;
}
