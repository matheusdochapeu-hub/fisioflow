# AGENTS.md — FisioFlow

> Contexto para agentes de IA. Escopo: **esta pasta**.

## O que é

PWA de gestão clínica para fisioterapeutas: pacientes, prontuários CREFITO,
agenda/check-in, evoluções com sinais vitais, financeiro com recibos e PDFs.

**Este é o produto que será disponibilizado para terceiros** (arquitetura
multi-tenant). Ele **não** é a versão da Scarlet — essa é `../matheus-app-fisioterapia`.
As duas pastas são parecidas e evoluem em paralelo **de propósito**: não unifique.

## Stack

- PWA em HTML/CSS/vanilla JS (SPA), mobile-first.
- Backend: Google Apps Script (`Code.gs`) + Google Sheets, **multi-tenant**.
- Sem frameworks e sem build.

## Rodar localmente

```powershell
python -m http.server 8000   # e abrir http://localhost:8000
```

## Testes

```powershell
node --test test/*.test.js   # suíte completa (helpers, pós-ações, provisionamento e segurança)
```

## Deploy

- **Produção (link público para terceiros — Netlify):** <https://fisioflow-app.netlify.app>
- Espelho GitHub Pages a partir da `main`: <https://matheusdochapeu-hub.github.io/fisioflow/>
- CI em `.github/workflows/ci.yml`: roda a suíte de testes em todo push/PR.

## Arquivos-chave

| Arquivo | Papel |
|---|---|
| `atendimentos.html` | SPA completa do aplicativo (4 abas: Agenda, Pacientes, Evoluções e Financeiro) |
| `index.html` | Página de entrada/redirecionamento PWA para `atendimentos.html` |
| `Code.gs` | Backend Apps Script multi-tenant (provisionamento, pasta dedicada no Drive, proteção anti-IDOR + PIN) |
| `sw.js` | Service Worker (`fisioflow-vN`) |
| `MEMORY.md` | Histórico e decisões do projeto |
| `plans/` | Planos de implementação e auditoria |

## Regras críticas

1. **Nunca commitar o ID/URL de implantação do Apps Script com acesso aberto.**
   Existe plano para blindar isso em `plans/005-protect-script-url-and-credentials.md`.
2. **Isolamento multi-tenant, anti-IDOR e PIN:** leituras (`doGet` / `calendar_feed`) e escritas normais aceitam apenas o token opaco `usuarioId` (nunca consulta por e-mail); somente `POST register_user` (sob `ScriptLock`) faz lookup por e-mail e provisiona novas planilhas (sempre dentro da pasta `FisioFlow - Planilhas de Usuários` no Drive), exigindo validação do PIN (hash SHA-256 em `_Usuarios.PinHash`) em novos aparelhos.
3. **Regra do check-in:** ao confirmar um atendimento, o agendamento é marcado como realizado e lançado no financeiro sem duplicidade.
4. **Sinais vitais (SpO2) e observações nunca podem ser sobrescritos** por uma resposta da
   planilha com campos vazios — há cache persistente dedicado para isso.
5. Ao subir assets, **incrementar a versão do `CACHE_VERSION`** no `sw.js`.
6. Dados de pacientes são dados sensíveis de saúde: não use dados reais em testes,
   fixtures ou screenshots.

## Vizinhança (ecossistema)

- `../matheus-app-fisioterapia` — versão privada da Scarlet (código irmão, **não** duplicar
  correções automaticamente; avalie caso a caso).
- `../matrix` — consome o faturamento clínico via `satellite-connectors.js`.
