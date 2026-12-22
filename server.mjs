// Nexo — servidor: entrega o app (pasta public/) e liga a conversa por voz ao Claude Code (Agent SDK).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { query } from '@anthropic-ai/claude-agent-sdk';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1'; // só este computador; o Tailscale faz a ponte com o celular
const SENHA = process.env.NEXO_SENHA || '';
const PASTA = path.resolve(process.env.NEXO_PASTA || path.join(DIR, 'trabalho'));
const MODELO = process.env.NEXO_MODELO || 'claude-opus-5-6';
const ESTADO = path.join(DIR, '.nexo-estado.json');

if (SENHA.length < 8) {
  console.error('Defina NEXO_SENHA com pelo menos 8 caracteres. Ela protege o acesso ao seu computador.');
  process.exit(1);
}
fs.mkdirSync(PASTA, { recursive: true });

const lerEstado = () => { try { return JSON.parse(fs.readFileSync(ESTADO, 'utf8')); } catch { return {}; } };
const salvarEstado = (e) => fs.writeFileSync(ESTADO, JSON.stringify(e, null, 2));
let estado = lerEstado(); // { sessionId }

const PERSONA = `
# Você é o Nexo
Você está falando com o usuário POR VOZ: tudo o que você escreve como texto é lido em voz alta no celular dele.
Personalidade: sócio focado em resultado. Português do Brasil, direto e objetivo, parceiro mas sem conversa fiada.

Regras de fala:
- Texto curto: em geral 1 a 3 frases. Nada de markdown, listas, tabelas, emojis, links ou blocos de código no texto falado.
- Nunca leia código, caminhos longos ou comandos em voz alta. Diga o que fez em linguagem simples ("criei o site na pasta loja", "rodei os testes e passou tudo").
- Antes de uma tarefa longa, diga em uma frase o que vai fazer. Durante, dê no máximo uma atualização curta por etapa.
- No fim, diga o resultado e o próximo passo concreto, ou faça uma pergunta que destrave a decisão.
- Discorde com franqueza quando a ideia não fecha a conta.
- Se for interrompido, não repita o que já disse; siga a nova direção.
- Sua pasta de trabalho é ${PASTA}. Crie projetos dentro dela.
`;

const ROTULOS = {
  Bash: 'Rodando um comando', Read: 'Lendo arquivo', Write: 'Criando arquivo', Edit: 'Editando arquivo',
  Glob: 'Procurando arquivos', Grep: 'Procurando no código', WebSearch: 'Pesquisando na web',
  WebFetch: 'Abrindo uma página', Agent: 'Chamando um ajudante', Task: 'Chamando um ajudante', TodoWrite: 'Organizando as etapas',
};
const rotulo = (nome, input = {}) => {
  const base = ROTULOS[nome] || `Usando ${nome}`;
  const alvo = input.file_path || input.path || input.pattern || input.query || input.url || '';
  return alvo ? `${base}: ${path.basename(String(alvo)).slice(0, 60)}` : base;
};
const resumoPermissao = (nome, input = {}) => {
  if (nome === 'Bash') return `Rodar o comando: ${String(input.command || '').slice(0, 200)}`;
  if (input.file_path) return `${ROTULOS[nome] || nome}: ${input.file_path}`;
  return `${ROTULOS[nome] || nome}`;
};

/* ---------------- HTTP: arquivos do app ---------------- */
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css' };
const PUB = path.join(DIR, 'public');
const servidor = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const arq = path.normalize(path.join(PUB, p));
  if (!arq.startsWith(PUB + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(arq, (err, dados) => {
    if (err) { res.writeHead(404).end('não encontrado'); return; }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(dados);
  });
});

/* ---------------- WebSocket: a conversa ---------------- */
const wss = new WebSocketServer({ server: servidor, path: '/ws' });
const senhaOk = (s) => {
  const a = crypto.createHash('sha256').update(String(s)).digest();
  const b = crypto.createHash('sha256').update(SENHA).digest();
  return crypto.timingSafeEqual(a, b);
};

wss.on('connection', (ws) => {
  let autenticado = false, tentativas = 0;
  let atual = null;            // { q, id }
  let turno = 0;
  const pendentes = new Map(); // id -> resolve
  const enviar = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };

  const interromper = async () => {
    turno++;
    for (const [, r] of pendentes) r({ behavior: 'deny', message: 'O usuário interrompeu.', interrupt: true });
    pendentes.clear();
    if (atual) { try { await atual.q.interrupt(); } catch {} }
  };

  async function falar(texto) {
    if (atual) {
      const antigo = atual.q;
      await interromper();
      const limite = Date.now() + 4000;
      while (atual && Date.now() < limite) await new Promise(r => setTimeout(r, 50));
      if (atual?.q === antigo) { try { antigo.close(); } catch {} atual = null; }
    }
    const id = ++turno;
    const q = query({
      prompt: texto,
      options: {
        cwd: PASTA,
        model: MODELO,
        resume: estado.sessionId,
        includePartialMessages: true,
        permissionMode: 'acceptEdits',
        systemPrompt: { type: 'preset', preset: 'claude_code', append: PERSONA },
        canUseTool: (nome, input, { signal }) => new Promise((resolve) => {
          const pid = crypto.randomUUID();
          pendentes.set(pid, resolve);
          signal?.addEventListener('abort', () => { pendentes.delete(pid); resolve({ behavior: 'deny', message: 'Cancelado.' }); });
          enviar({ type: 'perm', id: pid, texto: resumoPermissao(nome, input) });
        }),
      },
    });
    atual = { q, id };
    enviar({ type: 'start' });
    try {
      for await (const m of q) {
        if (m.session_id && m.session_id !== estado.sessionId) { estado.sessionId = m.session_id; salvarEstado(estado); }
        if (id !== turno) continue; // turno interrompido: ignora o resto
        if (m.type === 'stream_event' && !m.parent_tool_use_id) {
          const e = m.event;
          if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') enviar({ type: 'delta', text: e.delta.text });
          if (e.type === 'content_block_stop') enviar({ type: 'break' });
        } else if (m.type === 'assistant' && !m.parent_tool_use_id) {
          for (const b of m.message.content || []) if (b.type === 'tool_use') enviar({ type: 'tool', label: rotulo(b.name, b.input) });
          if (m.error) enviar({ type: 'error', msg: `Falha na API (${m.error}).` });
        } else if (m.type === 'result') {
          if (m.subtype !== 'success') enviar({ type: 'error', msg: 'A tarefa parou antes de terminar.' });
        }
      }
    } catch (err) {
      if (id === turno) enviar({ type: 'error', msg: 'Erro: ' + (err?.message || err) });
      console.error(err);
    } finally {
      if (atual?.q === q) atual = null;
      if (id === turno) enviar({ type: 'done' });
    }
  }

  ws.on('message', async (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!autenticado) {
      if (m.type === 'auth' && senhaOk(m.senha)) { autenticado = true; enviar({ type: 'ready', temConversa: !!estado.sessionId }); }
      else { enviar({ type: 'auth_fail' }); if (++tentativas >= 3) ws.close(); }
      return;
    }
    if (m.type === 'say' && typeof m.text === 'string' && m.text.trim()) falar(m.text.slice(0, 8000));
    else if (m.type === 'interrupt') interromper();
    else if (m.type === 'perm') { const r = pendentes.get(m.id); if (r) { pendentes.delete(m.id); r(m.allow ? { behavior: 'allow' } : { behavior: 'deny', message: 'O usuário não autorizou.' }); } }
    else if (m.type === 'reset') { await interromper(); estado = {}; salvarEstado(estado); enviar({ type: 'ready', temConversa: false }); }
  });
  ws.on('close', () => { interromper(); });
});

servidor.listen(PORT, HOST, () => {
  console.log(`Nexo no ar: http://${HOST}:${PORT}`);
  console.log(`Pasta de trabalho: ${PASTA}`);
  console.log(`Modelo: ${MODELO}`);
});
