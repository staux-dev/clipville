// Clipville: testes de engines.ts. Rodam na montagem, pelo vitest do Habblaud (build.sh).
import { describe, expect, it } from 'vitest';
import { brandOf, engineOf } from './engines';

const runner = (provider?: string, acpxAgent?: string) => engineOf({ adapterType: 'paperclip_runner', adapterConfig: { provider, acpxAgent } });

describe('engineOf', () => {
  it('mantém o Claude e o Codex', () => {
    expect(engineOf({ adapterType: 'claude_local' })).toEqual({ id: 'claude', name: 'Claude', short: 'C' });
    expect(engineOf({ adapterType: 'codex_local' })).toEqual({ id: 'codex', name: 'Codex', short: 'X' });
  });
  it('lê o motor de dentro do paperclip_runner', () => {
    expect(runner('grok_bot')).toEqual({ id: 'grok_bot', name: 'Grok Bot', short: 'G' });
    expect(runner('codex').id).toBe('codex');
    expect(runner('acpx', 'claude').id).toBe('claude');
    expect(runner('acpx', 'grok').name).toBe('Grok');
    expect(runner('openai_dot').name).toBe('OpenAI Dot');
    expect(runner('cursor_cloud').name).toBe('Cursor');
  });
  it('não chama de Claude o que não conhece', () => {
    expect(engineOf({ adapterType: 'paperclip_runner', adapterConfig: {} }).name).toBe('Paperclip Runner');
    expect(engineOf({ adapterType: 'gemini_local' }).name).toBe('Gemini');
    expect(engineOf({ adapterType: 'motor-novo_local' }).name).toBe('Motor Novo');
    expect(engineOf({ adapterType: 'constructor' }).name).toBe('Constructor');
  });
});

describe('brandOf', () => {
  it('vale a conexão antes do motor', () => {
    expect(brandOf('xai', 'opencode')).toBe('xai');
    expect(brandOf('openrouter', 'claude')).toBe('openrouter');
    expect(brandOf(undefined, 'claude')).toBe('anthropic');
    expect(brandOf(undefined, 'grok')).toBe('xai');
    expect(brandOf(undefined, 'opencode')).toBe('');
    expect(brandOf('empresa-nova', 'claude')).toBe('');
  });
});
