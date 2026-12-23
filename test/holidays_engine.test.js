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

function buildHolidaySandbox(options = {}) {
  const store = { ...(options.storageInit || {}) };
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
      scrollIntoView: () => {}
    };
    elements[id] = el;
    return el;
  };

  [
    'agendaViewBtnMonth', 'agendaViewBtnWeek', 'agendaViewBtnDay',
    'agendaWeekStartBtn', 'agendaToggleScopeBtn', 'agendaMonthLabel',
    'agendaCalPeriodTitle', 'agendaFilterPatient', 'agendaFilterStatus',
    'agendaKpiTotal', 'agendaKpiTotalLabel', 'agendaKpiPending',
    'agendaKpiDone', 'agendaKpiVacation', 'agendaCalSummary',
    'agendaCalendarGrid', 'agendaDayHeader', 'agendaDayList',
    'agendaBirthdayBanner', 'agendaHolidayBanner', 'agendaShowNotifsBtn',
    'agendaBirthdayTabBadge', 'holidaysManagerModalBody',
    'agendaKpiCardTotal', 'agendaKpiCardPending', 'agendaKpiCardDone', 'agendaKpiCardVacation'
  ].forEach(makeEl);

  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    URLSearchParams,
    URL,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    fetch: options.fetchImpl || (() => Promise.reject(new Error('offline-test'))),
    navigator: { onLine: options.onLine === true },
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
  assert.doesNotThrow(() => new vm.Script(mainScript), 'Sintaxe JS de atendimentos.html deve ser válida');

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
  ctx.reconcileSchedulesWithEntries = () => {};
  ctx.rebuildFinancialDupIndex = () => {};
  ctx.renderDepartureFromHomeCard = () => '';
  ctx.renderTransitionCardBetweenSchedules = () => '';
  ctx.requestRoutesCalculation = () => {};
  ctx.isFinancialsHidden = () => false;
  ctx.showToast = () => {};
  return { ctx, store, elements };
}

describe('Engine de Feriados Nacionais (2027 e anos subsequentes)', () => {
  it('calcula corretamente feriados fixos e móveis para 2027, 2028, 2029 e anos futuros (e ignora <= 2026)', () => {
    const { ctx } = buildHolidaySandbox();

    assert.equal(ctx.MIN_HOLIDAY_YEAR, 2027);
    assert.deepEqual(Array.from(ctx.getHolidaysForYear(2026)), []);

    const h2027 = Array.from(ctx.getHolidaysForYear(2027));
    assert.equal(h2027.length, 13);
    const byDate2027 = Object.fromEntries(h2027.map((h) => [h.date, h.name]));
    assert.equal(byDate2027['2027-01-01'], 'Confraternização Universal');
    assert.equal(byDate2027['2027-02-09'], 'Carnaval');
    assert.equal(byDate2027['2027-03-26'], 'Sexta-feira Santa');
    assert.equal(byDate2027['2027-03-28'], 'Páscoa');
    assert.equal(byDate2027['2027-04-21'], 'Tiradentes');
    assert.equal(byDate2027['2027-05-27'], 'Corpus Christi');
    assert.equal(byDate2027['2027-11-20'], 'Dia Nacional de Zumbi e da Consciência Negra');
    assert.equal(byDate2027['2027-12-25'], 'Natal');

    const h2028 = Array.from(ctx.getHolidaysForYear(2028));
    assert.equal(h2028.length, 13);
    const byDate2028 = Object.fromEntries(h2028.map((h) => [h.date, h.name]));
    assert.equal(byDate2028['2028-02-29'], 'Carnaval');
    assert.equal(byDate2028['2028-04-14'], 'Sexta-feira Santa');
    assert.equal(byDate2028['2028-04-16'], 'Páscoa');
    assert.equal(byDate2028['2028-06-15'], 'Corpus Christi');

    const byDate2029 = Object.fromEntries(Array.from(ctx.getHolidaysForYear(2029)).map((h) => [h.date, h.name]));
    assert.equal(byDate2029['2029-02-13'], 'Carnaval');
    assert.equal(byDate2029['2029-04-01'], 'Páscoa');
    assert.equal(byDate2029['2029-05-31'], 'Corpus Christi');

    const h2035 = Array.from(ctx.getHolidaysForYear(2035));
    assert.equal(h2035.length, 13);
    assert.ok(h2035.some((h) => h.date === '2035-04-21' && h.name === 'Tiradentes'));
  });

  it('sincroniza feriados remotos via BrasilAPI com cache por ano e fallback offline', async () => {
    const fetchCalls = [];
    const { ctx, store } = buildHolidaySandbox({
      onLine: true,
      fetchImpl: async (url) => {
        fetchCalls.push(url);
        if (url.endsWith('/2028')) {
          return {
            ok: true,
            json: async () => ([
              { date: '2028-04-21', name: 'Tiradentes', type: 'national' },
              { date: '2028-08-15', name: 'Feriado Extra Oficial', type: 'national' }
            ])
          };
        }
        throw new Error('network down');
      }
    });

    const synced2028 = Array.from(await ctx.syncHolidaysForYear(2028, true));
    assert.ok(fetchCalls.some((u) => u.includes('brasilapi.com.br/api/feriados/v1/2028')));
    assert.ok(synced2028.some((h) => h.date === '2028-08-15' && h.name === 'Feriado Extra Oficial'));
    assert.ok(synced2028.some((h) => h.date === '2028-02-29' && h.name === 'Carnaval'));
    assert.equal(ctx.getHolidayYearSourceMeta(2028).source, 'brasilapi');
    assert.ok(store[ctx.HOLIDAY_CACHE_KEY].includes('Feriado Extra Oficial'));

    const fallback2029 = Array.from(await ctx.syncHolidaysForYear(2029, true));
    assert.equal(fallback2029.length, 13);
    assert.equal(ctx.getHolidayYearSourceMeta(2029).source, 'engine');
  });

  it('marca feriados de 2027+ como folga por padrão, exibe notificação mensal perguntando se vai trabalhar e permite alternar', () => {
    const { ctx, elements, store } = buildHolidaySandbox();
    ctx.patients = [];
    ctx.entries = [];
    ctx.schedules = [];

    ctx.agendaMonth = new Date(2027, 3, 1);
    ctx.agendaAnchorDate = '2027-04-10';
    ctx.agendaSelectedDay = null;
    ctx.setAgendaViewMode('month');

    assert.equal(ctx.isHolidayMarkedAsOff('2027-04-21'), true);
    assert.equal(ctx.getHolidayWorkDecision('2027-04-21'), null);
    assert.equal(elements.agendaKpiVacation.textContent, 1);
    assert.ok(elements.agendaCalendarGrid.innerHTML.includes('Tiradentes'));
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('holiday-notif-card'));
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Você vai trabalhar'));
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Tiradentes'));
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Manter folga'));
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Vou trabalhar'));

    ctx.setHolidayWorkStatus('2027-04-21', 'work');
    assert.equal(ctx.isHolidayMarkedAsOff('2027-04-21'), false);
    assert.equal(ctx.getHolidayWorkDecision('2027-04-21'), 'work');
    assert.equal(elements.agendaKpiVacation.textContent, 0);
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Dia de trabalho'));
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Voltar p/ folga'));
    assert.ok(store[ctx.HOLIDAY_PREFS_KEY].includes('"2027-04-21":"work"'));

    ctx.selectAgendaDay('2027-04-21');
    assert.equal(ctx.getAgendaViewMode(), 'month');
    assert.ok(elements.agendaDayList.innerHTML.includes('holiday-work-day-card'));
    assert.ok(elements.agendaDayList.innerHTML.includes('Mudar para folga'));

    ctx.setHolidayWorkStatus('2027-04-21', 'off');
    assert.equal(ctx.isHolidayMarkedAsOff('2027-04-21'), true);
    assert.equal(ctx.getHolidayWorkDecision('2027-04-21'), 'off');
    assert.equal(elements.agendaKpiVacation.textContent, 1);
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Folga confirmada'));
    assert.ok(elements.agendaDayList.innerHTML.includes('Vou trabalhar'));

    ctx.dismissBirthdayNotification('holiday-month:2027-04');
    assert.equal(elements.agendaHolidayBanner.innerHTML, '');
    ctx.restoreBirthdayNotification('holiday-month:2027-04');
    assert.ok(elements.agendaHolidayBanner.innerHTML.includes('Tiradentes'));
  });

  it('modal gerenciador navega por 2027, 2028, 2029+ e permite alterar todos os feriados do ano', () => {
    const { ctx, elements } = buildHolidaySandbox();
    let capturedModal = '';
    ctx.openModal = (h) => { capturedModal = h; };

    ctx.openHolidaysManagerModal(2027);
    assert.ok(capturedModal.includes('Feriados Nacionais (2027+)'));
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('2027'));
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('13 folgas'));

    ctx.shiftHolidaysManagerYear(1);
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('2028'));
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('29/02/2028'));

    ctx.setAllYearHolidaysStatus(2028, 'work');
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('0 folgas'));
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('13 trabalho'));
    assert.equal(ctx.isHolidayMarkedAsOff('2028-12-25'), false);

    ctx.setAllYearHolidaysStatus(2028, 'off');
    assert.ok(elements.holidaysManagerModalBody.innerHTML.includes('13 folgas'));
    assert.equal(ctx.isHolidayMarkedAsOff('2028-12-25'), true);
  });
});
