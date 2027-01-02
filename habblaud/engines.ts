// Clipville: qual motor um agente do Paperclip usa (Claude, Codex, Grok Bot, Gemini...) e de que empresa é a conta de IA
// dele. Puro (sem tela): testado em engines.test.ts. Os nomes são os que o Paperclip mostra.

/** O que o Paperclip diz do agente e interessa aqui. Sem permissão de ver configurações, só vem o adapterType. */
export interface EngineSource {
  adapterType: string;
  adapterConfig?: { provider?: unknown; acpxAgent?: unknown } | null;
}

export interface Engine {
  id: string;
  name: string;
  /** A letra do selo. */
  short: string;
}

/** A empresa da conta de IA. Vazio: o Paperclip não disse, e o motor também não deixa claro. */
export type Brand = 'anthropic' | 'openai' | 'xai' | 'google' | 'openrouter' | 'github' | '';

const NAMES: Record<string, string> = {
  claude: 'Claude',
  claude_managed: 'Claude Managed Agents',
  claude_duet: 'Claude Duet',
  codex: 'Codex',
  openai_dot: 'OpenAI Dot',
  grok: 'Grok',
  grok_bot: 'Grok Bot',
  gemini: 'Gemini',
  antigravity: 'Google Antigravity',
  copilot: 'GitHub Copilot',
  cursor: 'Cursor',
  opencode: 'OpenCode',
  openclaw: 'OpenClaw',
  aws_agentcore: 'AWS AgentCore',
  azure_foundry: 'Microsoft Foundry',
  http: 'HTTP',
};

const ENGINE_BRAND: Record<string, Brand> = { claude: 'anthropic', codex: 'openai', grok: 'xai', gemini: 'google', antigravity: 'google', copilot: 'github' };

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * O motor do agente. No "paperclip_runner", o motor de verdade vem na configuração: em `provider` ou, quando ele é
 * "acpx", em `acpxAgent`. Um motor que não está na lista aparece com o nome que o Paperclip dá a ele.
 */
export function engineOf(a: EngineSource): Engine {
  const provider = text(a.adapterConfig?.provider);
  const inner = a.adapterType === 'paperclip_runner' ? (provider === 'acpx' ? text(a.adapterConfig?.acpxAgent) : provider) : '';
  const id = (inner || a.adapterType).replace(/_(?:local|gateway|cloud|runtime)$/, '');
  const name = Object.hasOwn(NAMES, id) ? NAMES[id] : id.replace(/[_-]+/g, ' ').trim().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) || '?';
  return { id, name, short: id === 'codex' ? 'X' : (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? '?').toUpperCase() };
}

/** A empresa da conta: a que a conexão informa ou, sem ela, a do motor. */
export function brandOf(provider: unknown, engineId = ''): Brand {
  const p = text(provider).toLowerCase();
  if (/anthropic|claude/.test(p)) return 'anthropic';
  if (/openai|codex|chatgpt/.test(p)) return 'openai';
  if (/^xai$|grok/.test(p)) return 'xai';
  if (/google|gemini/.test(p)) return 'google';
  if (p === 'openrouter') return 'openrouter';
  if (/github|copilot/.test(p)) return 'github';
  return !p && Object.hasOwn(ENGINE_BRAND, engineId) ? ENGINE_BRAND[engineId] : '';
}
