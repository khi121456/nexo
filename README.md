# Nexo

Nexo é um assistente de voz que funciona como app no celular. Por trás dele roda o Claude Code, através do Claude Agent SDK. Você fala, ele responde em voz alta e pode trabalhar de verdade no computador onde está instalado: criar arquivos, montar sites, rodar comandos e pesquisar.

```
Celular (app Nexo)  ──voz/texto──▶  Seu servidor (este projeto)  ──▶  Claude Code
   bolinha + fala   ◀──resposta───    server.mjs + pasta trabalho/
```

## O que você precisa

- Um computador que fique ligado: uma VPS ou o seu próprio PC (Linux, Mac ou Windows).
- Node.js 18 ou mais novo.
- Uma chave de API da Anthropic, criada em https://platform.claude.com. O uso é cobrado por consumo e não entra na assinatura do Claude.

## Instalação

```bash
git clone https://github.com/khi121456/nexo.git
cd nexo
npm install
```

## Rodar

```bash
export ANTHROPIC_API_KEY="sua-chave"
export NEXO_SENHA="uma-senha-forte-com-mais-de-8-caracteres"
npm start
```

Com isso, o Nexo fica disponível em `http://localhost:8787`.

Configurações opcionais:

| Variável | Padrão | Para quê |
|---|---|---|
| `NEXO_SENHA` | obrigatória | Senha para entrar no app |
| `NEXO_PASTA` | `./trabalho` | Pasta onde o Nexo cria e edita os projetos |
| `NEXO_MODELO` | `claude-opus-5-6` | Modelo usado (por exemplo `claude-sonnet-5-6`, que sai mais barato) |
| `PORT` | `8787` | Porta do servidor |

## Abrir no celular (precisa de HTTPS)

O microfone do celular só funciona em endereço `https://`. Os dois caminhos mais simples são estes:

- **Tailscale (recomendado, fica só pra você):** instale o Tailscale no servidor e no celular, entre na mesma conta e, no servidor, rode:
  ```bash
  tailscale serve --bg 8787
  ```
  Depois abra no celular o endereço `https://...ts.net` que ele mostrar.
- **Cloudflare Tunnel:** cria um endereço público com HTTPS. Nesse caso o endereço fica aberto na internet e só a senha protege o acesso, então use uma senha forte.

Para instalar como app, abra o endereço no Chrome (Android) e toque em **Adicionar à tela inicial / Instalar app**. No iPhone, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**.

## Como usar

- **Microfone:** liga a escuta contínua. Fale normalmente; quando você faz uma pausa, ele responde.
- **Interromper:** fale por cima dele ou toque na bolinha (ou no quadrado).
- **Autorização:** comandos no terminal pedem sua aprovação. Responda "pode" ou "não" falando, ou use os botões. A criação e a edição de arquivos dentro da pasta de trabalho são liberadas automaticamente.
- **Teclado:** para escrever em vez de falar.
- **Ajustes:** voz (as vozes do próprio celular), velocidade, "pode me interromper", nova conversa e sair.
- A conversa continua entre uma visita e outra. Use **Nova conversa** para começar do zero.

## Segurança

O Nexo roda comandos no computador onde está instalado.

- Use uma senha forte e, se puder, acesse só pelo Tailscale.
- De preferência, rode numa VPS ou numa conta de usuário separada, e não na sua máquina pessoal com todos os seus arquivos.
- Leia cada pedido de autorização antes de aprovar.

## Custos

Cada conversa consome tokens da API. Tarefas grandes, como montar um site inteiro, custam mais do que um papo rápido. Acompanhe os gastos no painel da Anthropic e defina um limite de gasto por lá. Para baratear, use `NEXO_MODELO=claude-sonnet-5-6`.
