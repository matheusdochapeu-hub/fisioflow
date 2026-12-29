const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', 'atendimentos.html');
const htmlSource = fs.readFileSync(htmlPath, 'utf8');

function extractMainScript(html) {
  const scripts = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .map((m) => m[1])
    .filter((s) => s.trim().length > 1000);
  assert.ok(scripts.length > 0, 'Script principal não encontrado em atendimentos.html');
  return scripts[scripts.length - 1];
}

function buildSandbox() {
  const store = {};
  const elements = {};
  const makeEl = (id) => {
    const classes = new Set();
    const attrs = {};
    const el = {
      id,
      value: '',
      textContent: '',
      innerHTML: '',
      title: '',
      className: '',
      style: {},
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => {
          if (force === true) classes.add(c);
          else if (force === false) classes.delete(c);
          else if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        },
        contains: (c) => classes.has(c)
      },
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: (k) => attrs[k] || null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      scrollIntoView: () => {}
    };
    elements[id] = el;
    return el;
  };

  [
    'patientsContainer', 'patientListCount', 'patientSearchInput', 'clearPatientSearch',
    'evosFeedContainer', 'evoFilterPatient', 'evoFilterMonth', 'evoSort',
    'entryList', 'emptyState', 'metricRecebido', 'metricPendente', 'statSessoes',
    'statPacientes', 'statTotal', 'statTicket', 'finTicketNote', 'finRealVal', 'finRealSub',
    'finScheduledVal', 'finScheduledSub', 'finPossibleVal', 'finPossibleSub', 'patientFilter',
    'calMonthLabel', 'calGrid', 'calDayDetails',
    'agendaViewBtnMonth', 'agendaViewBtnWeek', 'agendaViewBtnDay', 'agendaWeekStartBtn',
    'agendaToggleScopeBtn', 'agendaMonthLabel', 'agendaCalPeriodTitle', 'agendaFilterPatient',
    'agendaFilterStatus', 'agendaKpiTotal', 'agendaKpiTotalLabel', 'agendaKpiPending',
    'agendaKpiDone', 'agendaKpiVacation', 'agendaCalSummary', 'agendaCalendarGrid',
    'agendaDayHeader', 'agendaDayList', 'agendaBirthdayBanner', 'agendaHolidayBanner',
    'agendaShowNotifsBtn', 'agendaBirthdayTabBadge', 'agendaKpiCardTotal', 'agendaKpiCardPending',
    'agendaKpiCardDone', 'agendaKpiCardVacation'
  ].forEach(makeEl);

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    URLSearchParams, URL,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
    navigator: { onLine: false },
    location: { href: 'http://localhost/', search: '', hash: '' },
    history: { pushState: () => {}, replaceState: () => {} },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document: {
      getElementById: (id) => elements[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: { classList: { add: () => {}, remove: () => {} } }
    },
    window: { addEventListener: () => {}, innerWidth: 420, location: { href: 'http://localhost/', search: '', hash: '' }, matchMedia: () => ({ matches: false }) }
  };
  ctx.self = ctx;
  ctx.globalThis = ctx;

  const mainScript = extractMainScript(htmlSource);
  assert.doesNotThrow(() => new vm.Script(mainScript), 'Sintaxe JS deve ser válida');

  const safeScript = mainScript
    .replace(/window\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/document\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/\b(initApp|boot|init|verificarModoDev)\s*\(\s*\)\s*;/g, '')
    .replace(/\bcontabilizarAcesso\s*\([^)]*\)\s*;/g, '');
  vm.createContext(ctx);
  vm.runInContext(safeScript, ctx);

  ctx.updateGCalBannerUI = () => {};
  ctx.updateCheckinTabVisibility = () => {};
  ctx.verificarConexaoGCalSilenciosa = () => {};
  ctx.populateAgendaFilters = () => {};
  ctx.renderAgendaBirthdayNotification = () => {};
  ctx.renderPendingEvolutionsBanner = () => {};
  ctx.reconcileSchedulesWithEntries = () => {};
  ctx.rebuildFinancialDupIndex = () => {};
  ctx.renderDepartureFromHomeCard = () => '';
  ctx.renderTransitionCardBetweenSchedules = () => '';
  ctx.requestRoutesCalculation = () => {};
  ctx.isFinancialsHidden = () => false;
  ctx.updateEyeButtonUI = () => {};
  ctx.updateWorkedHoursCard = () => {};
  ctx.showToast = () => {};
  ctx.scriptUrl = () => 'demo';
  return { ctx, store, elements };
}

describe('Cores personalizadas por paciente em todas as abas e calendários', () => {
  it('valida, normaliza e converte cores hex com segurança', () => {
    const { ctx } = buildSandbox();
    assert.equal(ctx.normalizePatientColor('#9333ea'), '#9333EA');
    assert.equal(ctx.normalizePatientColor('#abc'), '#AABBCC');
    assert.equal(ctx.normalizePatientColor('red;background:url(x)'), '');
    assert.equal(ctx.normalizePatientColor(''), '');
    assert.equal(ctx.hexToRgba('#2563EB', 0.16), 'rgba(37,99,235,0.16)');
  });

  it('atribui cor ao paciente e propaga para Pacientes, Agenda (Mês/Semana/Dia), Evoluções e Finanças/Calendário', async () => {
    const { ctx, store, elements } = buildSandbox();
    ctx.patients = [
      { id: 'p1', nome: 'Maria das Graças', nomeFantasia: 'Dona Maria', valorPadrao: '120', arquivado: 'Não', cor: '' },
      { id: 'p2', nome: 'João Carlos', nomeFantasia: 'Seu João', valorPadrao: '130', arquivado: 'Não', cor: '' }
    ];
    ctx.schedules = [
      { id: 's1', pacienteId: 'p1', pacienteNome: 'Maria das Graças', data: '2026-12-10', hora: '09:00', status: 'Agendado', valor: 120 },
      { id: 's2', pacienteId: 'p2', pacienteNome: 'João Carlos', data: '2026-12-10', hora: '10:30', status: 'Realizado', valor: 130 }
    ];
    ctx.entries = [
      { id: 'e1', nome: 'Maria das Graças', data: '2026-12-10', hora: '14:00', valor: 120, status: 'Pendente' }
    ];
    ctx.evolutions = [
      { id: 'ev1', pacienteId: 'p1', pacienteNome: 'Maria das Graças', data: '2026-12-10', hora: '09:00', estadoClinico: 'Boa disposição', condutas: 'Treino de marcha' }
    ];

    ctx.currentMonth = new Date(2026, 11, 1);
    ctx.calMonth = new Date(2026, 11, 1);
    ctx.calSelectedDay = '2026-12-10';
    ctx.agendaMonth = new Date(2026, 11, 1);
    ctx.agendaAnchorDate = '2026-12-10';
    ctx.agendaSelectedDay = '2026-12-10';

    await ctx.setPatientColor('p1', '#9333EA', true);
    await ctx.setPatientColor('p2', '#2563EB', true);

    assert.equal(ctx.getPatientColor('p1'), '#9333EA');
    assert.equal(store[ctx.PATIENT_COLOR_KEY_PREFIX + 'p1'], '#9333EA');

    const avHtml = ctx.renderPatientAvatar(ctx.patients[0]);
    assert.ok(avHtml.includes('#9333EA'));
    assert.ok(avHtml.includes('rgba(147,51,234,0.16)'));

    ctx.renderPatientsTab();
    assert.ok(elements.patientsContainer.innerHTML.includes('#9333EA'));
    assert.ok(elements.patientsContainer.innerHTML.includes('#2563EB'));
    assert.ok(!elements.patientsContainer.innerHTML.includes('border-left:4px solid #9333EA'));
    assert.ok(!elements.patientsContainer.innerHTML.includes('border-left:4px solid #2563EB'));
    assert.ok(elements.patientsContainer.innerHTML.includes('Paleta de cores'));

    ctx.setAgendaViewMode('month');
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-pat-dot'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#9333EA'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#2563EB'));

    ctx.agendaSelectedDay = '2026-12-10';
    ctx.setAgendaViewMode('week');
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#9333EA'));
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('#2563EB'));
    assert.ok(!elements.agendaCalendarGrid.innerHTML.includes('border-left:3.5px solid #9333EA'));
    assert.ok(!elements.agendaCalendarGrid.innerHTML.includes('border-left:3.5px solid #2563EB'));

    ctx.agendaAnchorDate = '2026-12-10';
    ctx.setAgendaViewMode('day');
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('cal-pat-dot'));
    assert.ok(elements.agendaDayList.innerHTML.includes('#9333EA'));
    assert.ok(elements.agendaDayList.innerHTML.includes('#2563EB'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('border-left:4px solid #9333EA'));
    assert.ok(!elements.agendaDayList.innerHTML.includes('border-left:4px solid #2563EB'));

    ctx.renderEvolutionsTab();
    assert.ok(elements.evosFeedContainer.innerHTML.includes('#9333EA'));
    assert.ok(!elements.evosFeedContainer.innerHTML.includes('border-left:4px solid #9333EA'));
    assert.ok(elements.evosFeedContainer.innerHTML.includes('patient-color-dot'));

    ctx.renderList();
    assert.ok(elements.entryList.innerHTML.includes('#9333EA'));
    assert.ok(!elements.entryList.innerHTML.includes('border-left:4px solid #9333EA'));
    ctx.renderWorkCalendar();
    assert.ok(elements.calGrid.innerHTML.includes('cal-pat-dot'));
    assert.ok(elements.calGrid.innerHTML.includes('#9333EA'));
    assert.ok(elements.calDayDetails.innerHTML.includes('#9333EA'));
    assert.ok(!elements.calDayDetails.innerHTML.includes('border-left:3.5px solid #9333EA'));

    assert.equal(ctx.PATIENT_COLOR_PALETTE.length, 24);
    let modalHtml = '';
    ctx.openModal = (h) => { modalHtml = h; };
    ctx.openPatientColorModal('p1');
    assert.ok(modalHtml.includes('Paleta de cores'));
    assert.ok(modalHtml.includes('Cor selecionada: Roxo'));
    assert.ok(modalHtml.includes('pcolor-swatch'));
    assert.ok(!modalHtml.includes('type="color"'));
    assert.ok(!modalHtml.includes('Cor ativa: #'));

    ctx.openPatientForm('p1');
    assert.ok(modalHtml.includes('id="pFormCor"'));
    assert.ok(modalHtml.includes('Paleta de cores'));
    assert.ok(!modalHtml.includes('type="color"'));

    await ctx.setPatientColor('p1', '', true);
    assert.equal(ctx.getPatientColor('p1'), '');
    assert.equal(store[ctx.PATIENT_COLOR_KEY_PREFIX + 'p1'], undefined);
  });

  it('sincroniza cores entre dispositivos via save_config (CoresPacientes) e coluna Cor da planilha', async () => {
    const { ctx, store } = buildSandbox();
    const posted = [];
    ctx.scriptUrl = () => 'https://script.google.com/macros/s/fake/exec';
    ctx.postAction = async (payload) => { posted.push(payload); return { success: true }; };
    ctx.patients = [
      { id: 'p1', nome: 'Dona Maria', arquivado: 'Não', cor: '' },
      { id: 'p2', nome: 'Seu João', arquivado: 'Não', cor: '' }
    ];

    await ctx.setPatientColor('p1', '#9333EA', true);
    const cfgPost = posted.find((p) => p.action === 'save_config' && p.config && p.config.CoresPacientes);
    assert.ok(cfgPost, 'Deve enviar save_config com CoresPacientes para sincronizar entre dispositivos');
    assert.deepEqual(JSON.parse(cfgPost.config.CoresPacientes), { p1: '#9333EA' });
    const patPost = posted.find((p) => p.action === 'update_patient' && p.id === 'p1');
    assert.equal(patPost.cor, '#9333EA');

    assert.equal(ctx.hydratePatientColorsFromConfig([{ Chave: 'CoresPacientes', Valor: cfgPost.config.CoresPacientes }]), true);
    assert.equal(ctx.resolveSyncedPatientColor('p1', { ID: 'p1' }, {}), '#9333EA');
    assert.equal(ctx.resolveSyncedPatientColor('p2', { ID: 'p2' }, {}), '');

    assert.equal(ctx.hydratePatientColorsFromConfig({ CoresPacientes: JSON.stringify({ p2: '#2563EB' }) }), true);
    assert.equal(ctx.resolveSyncedPatientColor('p1', { ID: 'p1' }, { cor: '#9333EA' }), '');
    assert.equal(store[ctx.PATIENT_COLOR_KEY_PREFIX + 'p1'], undefined);
    assert.equal(ctx.resolveSyncedPatientColor('p2', { ID: 'p2' }, {}), '#2563EB');

    const codeGs = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
    assert.ok(codeGs.includes("'BirthdayEventId', 'Cor'"));
    assert.ok(codeGs.includes("cor: 'Cor'"));
  });

  it('atualiza o modal de Paleta de cores no local sem reabrir o modal (sem piscar)', async () => {
    const { ctx, elements } = buildSandbox();
    const makeBtn = (hex) => {
      const cls = new Set();
      return {
        textContent: '',
        getAttribute: (k) => (k === 'data-color' ? hex : null),
        classList: {
          toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
          contains: (c) => cls.has(c)
        }
      };
    };
    const btnBlue = makeBtn('#2563EB');
    const btnPurple = makeBtn('#9333EA');
    const clearCls = new Set();
    elements.pColorModalPreview = { innerHTML: '' };
    elements.pColorModalSelectedName = { innerHTML: '' };
    elements.pColorModalPalette = { querySelectorAll: () => [btnBlue, btnPurple] };
    elements.pColorModalClearBtn = {
      classList: {
        toggle: (c, f) => (f ? clearCls.add(c) : clearCls.delete(c)),
        contains: (c) => clearCls.has(c)
      }
    };

    let openModalCalls = 0;
    ctx.openModal = () => { openModalCalls += 1; };
    ctx.patients = [{ id: 'p1', nome: 'Dona Maria', arquivado: 'Não', cor: '' }];

    await ctx.setPatientColor('p1', '#2563EB', true);
    assert.equal(openModalCalls, 0, 'Não deve chamar openModal() ao selecionar cor (evita piscar)');
    assert.ok(elements.pColorModalPreview.innerHTML.includes('#2563EB'));
    assert.ok(elements.pColorModalSelectedName.innerHTML.includes('Azul'));
    assert.equal(btnBlue.classList.contains('active'), true);
    assert.equal(btnBlue.textContent, '✓');
    assert.equal(btnPurple.classList.contains('active'), false);
    assert.equal(clearCls.has('active'), false);

    await ctx.setPatientColor('p1', '', true);
    assert.equal(openModalCalls, 0, 'Não deve chamar openModal() ao remover cor');
    assert.equal(btnBlue.classList.contains('active'), false);
    assert.equal(clearCls.has('active'), true);
    assert.ok(elements.pColorModalSelectedName.innerHTML.includes('Nenhuma cor selecionada'));
  });
});
