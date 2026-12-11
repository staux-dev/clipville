// Tipos de form-format.js para a tela (TypeScript). O módulo em si é JavaScript puro, porque o processo de fundo da
// extensão e a prévia (Node) usam o mesmo arquivo pela conferência da configuração.

export type FormFieldType = 'section' | 'text' | 'textarea' | 'number' | 'money' | 'date' | 'url' | 'urls' | 'select' | 'multi' | 'list';

export interface FormOption {
  value: string;
  label: string;
}

export interface FormField {
  id: string;
  type: FormFieldType;
  label: string;
  hint?: string;
  required?: boolean;
  default?: string | number | string[];
  options?: FormOption[];
  min?: number;
  max?: number;
  /** O campo só aparece quando o campo de escolha `field` tem um dos valores de `is`. */
  when?: { field: string; is: string[] };
  /** Só na lista: os campos de cada linha. */
  fields?: FormField[];
}

export interface OfficeForm {
  id: string;
  /** O agente que recebe o pedido (código ou nome): o botão aparece no painel dele. */
  agent: string;
  /** O nome do botão e da janela. */
  label: string;
  intro?: string;
  /** O modelo do título da tarefa, com {campo}. */
  title: string;
  /** Os endereços destes campos entram na lista de rede deste agente antes de a tarefa nascer. */
  sites?: { agent: string; fields: string[] };
  /** false: a janela não oferece anexos. */
  files?: false;
  fields: FormField[];
}

/** O que a pessoa escreveu: texto, a escolha, a lista de escolhas, a lista de endereços ou as linhas de uma lista. */
export type FormAnswer = string | string[] | Array<Record<string, string>>;
export type FormAnswers = Record<string, FormAnswer>;
export type FormValues = Record<string, unknown>;

export const FORM_LIMITS: Readonly<{
  forms: number;
  formId: number;
  label: number;
  buttonLabel: number;
  intro: number;
  titleTemplate: number;
  fields: number;
  subFields: number;
  fieldId: number;
  hint: number;
  options: number;
  optionValue: number;
  optionLabel: number;
  text: number;
  textarea: number;
  urls: number;
  listRows: number;
  siteFields: number;
  networkList: number;
}>;
export const FIELD_TYPES: readonly FormFieldType[];

export function oneLine(s: string): string;
export function multiLine(s: string): string;
export function cleanForms(input: unknown): { forms: OfficeForm[]; ignored: string[] };
export function isFormError(err: unknown): boolean;
export function fieldShown(field: FormField, answers: Record<string, unknown>, form?: OfficeForm): boolean;
export function defaultAnswers(form: OfficeForm): FormAnswers;
export function emptyRow(list: FormField): Record<string, string>;
export function parseMoney(s: string): number | null;
export function parseInteger(s: string): number | null;
export function normalizeUrl(s: string): string | null;
export function siteHosts(urls: readonly string[]): string[];
export function checkAnswers(
  form: OfficeForm,
  answers: FormAnswers,
): { ok: true; values: FormValues } | { ok: false; errors: Record<string, [string, ...unknown[]]> };
export function buildRequest(
  form: OfficeForm,
  values: FormValues,
  opts?: { t?: (s: string, args?: unknown[]) => string; lang?: string; files?: ReadonlyArray<{ name: string }>; notes?: readonly string[] },
): { title: string; text: string };
