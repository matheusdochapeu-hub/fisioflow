# Memória Persistente do Projeto — FisioFlow (`fisioflow`)

Este documento registra de forma definitiva a arquitetura, regras de negócio aprendidas, decisões técnicas e histórico consolidado da plataforma multi-tenant FisioFlow.

---

## 📌 Identificação e Tecnologias
- **Repositório:** `matheusdochapeu-hub/fisioflow` (Branch: `main`)
- **PWA & Front-End:** Single Page Application (SPA) em HTML5/Vanilla JavaScript + CSS moderno (alta performance em dispositivos móveis).
- **Back-End / API:** Google Apps Script (`Code.gs`) integrado ao Google Sheets com arquitetura multi-tenant.
- **Service Worker:** `fisioflow-v46` (`sw.js`).
- **Suíte de Testes:** Node.js native test runner (`node --test test/helpers.test.js`) com 100% de aprovação (136 testes integrados).

---

## 🏛️ Estrutura e Ordem das Abas Principais

A interface é composta por 5 abas com proporção uniforme de 20%, sem quebra de texto (`white-space: nowrap`) e navegação fluida por toque e gestos:

1. **`Check-in` (Aba Inicial Padrão):**
   - Atendimento diário ágil para rotina clínica em trânsito.
   - Navegação temporal dinâmica: Dia atual (`Hoje`), dias futuros (`D+1`, `D+2`...) e anteriores (`D-1`, `D-2`...) via botões direcionais `[◀]` e `[▶]`.
   - Seletor nativo de calendário com 1 toque no título da data e botão de atalho `[📅 Voltar p/ Hoje]`.
   - **Regra de ouro:** Assim que o check-in é realizado (`Confirmar Atendimento`), o paciente **desaparece imediatamente** da lista do dia (permanecendo acessível nas abas Agenda, Pacientes, Evoluções e Financeiro).
   - Card comemorativo quando todos os atendimentos do dia forem concluídos.

2. **`Pacientes`:**
   - Gestão cadastral completa, anamnese, busca rápida, prontuário individual e histórico do paciente.

3. **`Agenda`:**
   - Exibição por padrão **apenas do dia vigente**.
   - Botão em evidência para alternância rápida: `[📅 Ver apenas hoje]` / `[📅 Ver mês inteiro]` (`#agendaToggleScopeBtn`).
   - Calendário mensal com destaque visual para o dia atual ("HOJE") e chips de KPI interativos.
   - Alertas inteligentes de trânsito, tempo de deslocamento e estimativa de combustível.

4. **`Evoluções`:**
   - Registro de prontuário clínico com campo obrigatório de **SPO2 (Saturação de Oxigênio)** no formato `SPO2: XX%`.
   - Campo dedicado para **Observações** logo abaixo de Condutas.
   - Botão **`[📋 Copiar conduta anterior]`** que puxa automaticamente a última conduta clínica do mesmo paciente.
   - Botão **`[✏️ Editar]`** disponível tanto no feed geral de evoluções quanto no histórico clínico de cada paciente.
   - Botão **`[📄 Exportar em PDF]`** no topo da aba: exporta evoluções em lote permitindo selecionar o período (**Dia específico**, **Semana**, **Mês**, **Ano** ou **Todo o período**) e filtrar por um ou múltiplos pacientes com contadores dinâmicos de evoluções por paciente em tempo real.

5. **`Financeiro`:**
   - Controle de honorários, sessões realizadas vs pendentes, previsão mensal e relatório de ausências/férias.

---

## 📱 Gestos & Interatividade (Swipe Views / Carousel)
- **Arrasto em Tela Cheia:** Transição contínua entre abas arrastando horizontalmente a tela para a esquerda ou direita.
- **Acompanhamento Físico em Tempo Real:** O carrossel acompanha milimetricamente o movimento do dedo (`translate3d`), com resistência elástica nas pontas e retorno suave por amortecimento (`cubic-bezier`).
- **Navegação Bidirecional Inteligente:** Abas seguintes deslizam da direita para a esquerda e abas anteriores da esquerda para a direita.

---

## 🔒 Regras de Negócio Críticas & Google Agenda
1. **Google Agenda por Usuário:**
   - No FisioFlow, os eventos são criados diretamente na agenda do **usuário logado/configurado**.
2. **Formatação Estrita no Calendário:**
   - O título do evento no Google Agenda deve ser estritamente o **Nome do Paciente** (sem prefixos desnecessários).
   - Atribuição automática e determinística de cores por paciente (paleta de 1 a 11).
   - Criação silenciosa sem envio de convites ou notificações desnecessárias.
3. **Google Cloud Console & OAuth 2.0 (Resolução do Erro 403: access_denied):**
   - **Projeto:** `Concursos` (ID: `concursos-512413`, Número: `1006150921481`).
   - **Link Direto:** [https://console.cloud.google.com/apis/credentials/consent?project=concursos-512413](https://console.cloud.google.com/apis/credentials/consent?project=concursos-512413).
   - **Para liberar e-mail de teste:** Em *Público* > *Usuários de teste* > `+ Adicionar usuários` (`corredoresantifascistas@gmail.com`).
   - **Para liberar para terceiros:** Em *Público* > *Status da publicação* > `Publicar aplicativo`.
   - **Guia Completo no Repositório:** Consulte `GUIA_LIBERAR_GOOGLE_AGENDA.md`.
4. **Assinatura iCal Permanente (Opção 2 - Recomendada):**
   - Botão `[📅 Abrir e Assinar no Google Agenda]` abre diretamente o feed universal `webcal://`, permitindo sincronização em tempo real sem expiração de token e sem bloqueios de tela de consentimento do Google Cloud.
3. **Regra de Mesmo Endereço (Deslocamento Zero):**
   - Atendimentos consecutivos no mesmo local/residência possuem tempo de deslocamento calculado como **0 min** e distância **0 km** ("📍 Mesmo endereço / Sem deslocamento").

---

## 🛠️ Resoluções Técnicas e Prevenção de Regressões
- **Bug da Tela em Branco:** Um fragmento órfão `catch(e){}` dentro de `switchMainTab` impedia a compilação do JavaScript da página, impedindo que `init()` exibisse `#mainScreen`. A função foi reescrita de forma atômica e limpa, e o container `#tabsCarouselViewport` foi devidamente fechado.
- **Proteção de Modais:** Proteção temporal `_modalOpenTs` com 350ms em `closeModalBg` impede que toques no celular fechem acidentalmente os modais de cadastro e edição no primeiro clique.
- **Sincronização Multi-Dispositivo:** Ao abrir no celular ou computador, a versão mais recente da planilha do Google Sheets sempre prevalece sobre os caches locais de IndexedDB/localStorage.
- **Limpeza de Planilhas:** As abas obsoletas `exercicios` e `rotinas` foram descontinuadas do fluxo ativo.
- **PDFs sem Planos de Fundo:** Todos os PDFs exportados (Extrato, Prontuário de Evoluções, Comprovantes, Recibos e Relatórios) são gerados com fundo branco puro, limpo e profissional, sem marcas d'água decorativas, flores ou folhas (`marcaDaguaOutono` desativada).
- **Aba Inicial Configurável:** A aba inicial ao abrir o app é por padrão o `Check-in Diário`, com seletor no painel de Configurações (`#defaultTabSelect`) permitindo ao fisioterapeuta escolher livremente qualquer uma das 5 abas (`getDefaultTab()`), com persistência local e fallback seguro.
- **Exportação em Lote de Evoluções em PDF:** Função `openExportEvolutionsBatchModal` com suporte a filtros temporais (`dia`, `semana` com intervalo de segunda a domingo, `mes`, `ano` e `todo`), seleção de múltiplos pacientes, contagem reativa por paciente e cálculo de total no botão de geração, gerando prontuários limpos e individuais por paciente com `SPO2`, `Observações`, cabeçalho sem marcas d'água e carimbo profissional com data de emissão.
- **Sincronização Google Agenda (Fisioflow) Oficial via Assinatura Direta:**
  - Remoção definitiva do botão de OAuth 1-clique e do formulário do Google Cloud Console.
  - O nome da agenda no Google Agenda / RFC 5545 foi definido estritamente como **Fisioflow** (`X-WR-CALNAME:Fisioflow`, `NAME:Fisioflow`, `X-WR-CALDESC:Atendimentos Fisioflow`).
  - Resolução multi-tenant blindada em `resolveSpreadsheet_` e `doGet`: aceita tanto `usuarioId` quanto `email`, cruzando identificadores e garantindo que o feed iCal encontre a planilha do usuário e carregue seus agendamentos reais em vez de uma planilha em branco.
  - Passo de assinatura destacado como etapa inicial no onboarding (`setupScreen`) e abertura automática do modal de inclusão da agenda após criação da planilha.
  - Botões de apoio ("Me pague um café", "Fale com o desenvolvedor" e "LGPD & Privacidade") removidos do topo e da área de setup, permanecendo exclusivamente no rodapé (`<footer>`) no final do aplicativo.
  - Validação via suíte de testes com 92 testes passando (100% de sucesso). Cache do service worker atualizado para `fisioflow-v37`.

- **Fase 2 — Templates WhatsApp, Assinatura Digital nos PDFs e Importador Visual CSV/Excel (`fisioflow-v84`):**
  - **WhatsApp em 1 toque (`openWhatsAppTemplateModal`):** gatilhos na Agenda (`💬 WhatsApp`), Pacientes (`WhatsApp 💬`) e Financeiro (`💬 Cobrar no WhatsApp`) com 6 modelos editáveis (Lembrete, Estou a caminho, Lembrete de pagamento, Remarcação, Pós-atendimento e Conversa livre), cópia rápida e abertura direta `wa.me`.
  - **Assinatura Digital desenhada no dedo (`openSignaturePadModal`):** quadro `<canvas>` touch/mouse em Configurações e no Editor de PDF com 3 cores e recorte automático em PNG; persiste em `ff_signature_data_url` + sincroniza em `Configuracao` (`AssinaturaDigital`) e estampa automaticamente na última página dos PDFs via `compilePdfEditorSessionToJsPdf()` (com checkbox `✍️ Assinatura digital` no editor/pré-visualização).
  - **Importador Visual de Planilhas (`openPatientSpreadsheetImportModal`):** acessível em Pacientes e Configurações > Backup; aceita `.csv`, `.tsv`, `.txt`, `.xlsx` (parser nativo offline) e colagem direta do Excel/Google Sheets, com mapeamento automático de colunas, download de modelo `.csv`, detecção de duplicados por nome e envio em lote via `bulk_import` (com suporte completo no Modo Demonstração).
  - **Testes:** `test/fase2_features.test.js` (8 novos testes; total **180/180 passando**).

## [2026-12-28 12:20] - Revisão e Correção Automática (/autofix)

### 🔍 Problemas Identificados & Causa Raiz
- **XSS armazenado em anexos**: upload aceitava image/* (incluindo SVG), guardava o MIME e abria blob na origem do app.
- **XSS por IDs em handlers inline**: IDs de agenda/paciente/entrada entravam em onclick/onchange sem escape de string JS.
- **PIN fraco**: hash SHA-256 simples de PIN de 6 dígitos; sem migração automática.
- **PII/erros**: e-mails pessoais em DEV_AUTHORIZED_EMAILS; erros internos devolvidos ao cliente.
- **Sem teste de migração**: contas com PinHash legado não tinham cobertura de login.

### 🛠️ Correções Implementadas
- Anexos: somente PDF/PNG/JPEG/WebP, validação de MIME + magic bytes no upload e antes de abrir/baixar; limite de 30 MB; aceitos restritos.
- IDs: helper escapeJsAttr e uso nos handlers inline de agenda, paciente, anexos, evoluções e financeiro.
- PIN: PBKDF2-HMAC-SHA256 com 12.000 iterações (configurável por FISIOFLOW_PIN_KDF_ITERATIONS), formato versionado e migração automática do SHA-256 legado no login.
- Removidos e-mails pessoais; painel dev continua protegido por hash privado.
- Erros internos agora são logados e o cliente recebe mensagem genérica; códigos de PIN continuam orientando o usuário.
- Service worker atualizado para fisioflow-v89; testes novos de segurança e migração.

### 🧪 Validação
- node --test test/*.test.js: **191 testes, 0 falhas**.
- Cobertura nova: anexos (PNG/PDF aceitos; SVG/HTML rejeitados), IDs escapados e migração de PinHash.

### 🧠 Regras & Decisões Aprendidas
- Nunca abrir anexo na mesma origem sem whitelist de tipo e magic bytes; nunca aceitar image/* em documentos clínicos.
- Novos PINs usam PBKDF2; manter verificação do hash legado até todos migrarem.
- Não devolver err.toString() ao cliente; logs privados com mensagem genérica.
- Pendências desta rodada: 2FA/TOTP, migração de dados do Drive do desenvolvedor e logging de segurança dedicado.


## [2026-12-28 14:35] - Logging de seguranca do PIN

- recordPinFailure_ registra ARGOS_PIN_FAIL com a chave hash do escopo e a contagem.
- assertPinNotLocked_ registra ARGOS_PIN_LOCKED quando o limite e atingido.
- Logs sao enviados ao console/Stackdriver do Apps Script sem e-mail nem PIN em texto claro.
- Alertas podem ser configurados no Google Cloud Logging filtrando por ARGOS_PIN_FAIL/ARGOS_PIN_LOCKED.
