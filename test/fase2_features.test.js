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
  assert.ok(scripts.length > 0);
  return scripts[scripts.length - 1];
}

function buildSandbox() {
  const store = {};
  const elements = {};
  const savedPdfs = [];
  const postedActions = [];
  const openedUrls = [];

  class FakeJsPDF {
    constructor() {
      this.calls = [];
      this.numPages = 1;
      this.curPage = 1;
    }
    addPage() { this.numPages++; this.curPage = this.numPages; this.calls.push({ m: 'addPage' }); }
    setPage(p) { this.curPage = p; this.calls.push({ m: 'setPage', p }); }
    getNumberOfPages() { return this.numPages; }
    setFont(n, s) { this.calls.push({ m: 'setFont', n, s }); }
    setFontSize(sz) { this.calls.push({ m: 'setFontSize', sz }); }
    setTextColor(...args) { this.calls.push({ m: 'setTextColor', args }); }
    setFillColor(...args) { this.calls.push({ m: 'setFillColor', args }); }
    setDrawColor(...args) { this.calls.push({ m: 'setDrawColor', args }); }
    setLineWidth(w) { this.calls.push({ m: 'setLineWidth', w }); }
    rect(x, y, w, h, st) { this.calls.push({ m: 'rect', p: this.curPage, x, y, w, h, st }); }
    line(x1, y1, x2, y2) { this.calls.push({ m: 'line', p: this.curPage, x1, y1, x2, y2 }); }
    circle(x, y, r, st) { this.calls.push({ m: 'circle', p: this.curPage, x, y, r, st }); }
    addImage(img, fmt, x, y, w, h) { this.calls.push({ m: 'addImage', p: this.curPage, img, fmt, x, y, w, h }); }
    splitTextToSize(txt) { return String(txt || '').split('\n'); }
    text(txt, x, y, opts) { this.calls.push({ m: 'text', p: this.curPage, txt, x, y, opts }); }
    textWithLink(txt, x, y, opts) { this.calls.push({ m: 'textWithLink', p: this.curPage, txt, x, y, opts }); }
    save(name) { savedPdfs.push({ name, calls: this.calls.slice() }); }
  }

  function makeEl(id, tag = 'div') {
    const children = [];
    let _innerHTML = '';
    const el = {
      id,
      tagName: tag.toUpperCase(),
      value: '',
      checked: true,
      disabled: false,
      textContent: '',
      className: '',
      style: {},
      classList: {
        add: () => {},
        remove: () => {},
        toggle: () => {},
        contains: () => false
      },
      appendChild: (c) => { children.push(c); if (c && c.id) elements[c.id] = c; },
      remove: () => { delete elements[id]; },
      set innerHTML(v) {
        _innerHTML = String(v);
        const rxId = /id="([^"]+)"/g;
        let m;
        while ((m = rxId.exec(_innerHTML)) !== null) {
          if (!elements[m[1]]) makeEl(m[1]);
        }
        const taMatch = _innerHTML.match(/<textarea[^>]*id="waTplPreview"[^>]*>([\s\S]*?)<\/textarea>/);
        if (taMatch && elements.waTplPreview) elements.waTplPreview.value = taMatch[1];
      },
      get innerHTML() { return _innerHTML; },
      getAttribute: () => null,
      setAttribute: () => {}
    };
    if (id) elements[id] = el;
    return el;
  }

  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    URLSearchParams, URL,
    setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
    addEventListener: () => {},
    navigator: {},
    location: { href: 'http://localhost/', search: '', hash: '' },
    history: { pushState: () => {}, replaceState: () => {} },
    open: (url) => { openedUrls.push(url); },
    confirm: () => true,
    fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, handled: true }) }),
    jspdf: { jsPDF: FakeJsPDF },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: (tag) => makeEl('', tag),
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: {
        classList: { add: () => {}, remove: () => {} },
        appendChild: (c) => { if (c && c.id) elements[c.id] = c; }
      }
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  const safeScript = extractMainScript(htmlSource)
    .replace(/window\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/document\.addEventListener\s*\(/g, '(function(){})(')
    .replace(/\b(initApp|boot|init|verificarModoDev)\s*\(\s*\)\s*;/g, '')
    .replace(/\bcontabilizarAcesso\s*\([^)]*\)\s*;/g, '');
  vm.createContext(ctx);
  vm.runInContext(safeScript, ctx);
  ctx.showToast = () => {};
  ctx.showError = () => {};
  ctx.postAction = async (payload) => {
    postedActions.push(payload);
    return { success: true, handled: true };
  };
  ctx.loadData = async () => {};
  ctx.renderPatientsTab = () => {};
  return { ctx, store, elements, savedPdfs, postedActions, openedUrls };
}

describe('Fase 2.1 — Templates de WhatsApp em 1 toque', () => {
  it('normaliza telefones brasileiros e gera URL wa.me válida', () => {
    const { ctx } = buildSandbox();
    assert.equal(ctx.normalizeBrWhatsAppPhone('(11) 99999-1234'), '5511999991234');
    assert.equal(ctx.normalizeBrWhatsAppPhone('+55 16 98888-7777'), '5516988887777');
    assert.equal(ctx.normalizeBrWhatsAppPhone('12345'), '');

    const url = ctx.buildWhatsAppTemplateUrl('(11) 99999-1234', 'Olá Maria!');
    assert.equal(url, 'https://wa.me/5511999991234?text=Ol%C3%A1%20Maria!');
    assert.equal(ctx.buildWhatsAppTemplateUrl('(11) 99999-1234', ''), 'https://wa.me/5511999991234');
  });

  it('renderiza mensagens contextuais para lembrete, a caminho, cobrança, remarcação e pós-sessão', () => {
    const { ctx } = buildSandbox();
    const msgCtx = { patientName: 'Maria Oliveira', data: '2026-12-22', hora: '14:30', valor: 180 };

    const lembrete = ctx.renderWhatsAppTemplateMessage('lembrete', msgCtx);
    assert.ok(lembrete.includes('Olá Maria!'));
    assert.ok(lembrete.includes('22/12/2026'));
    assert.ok(lembrete.includes('14:30'));

    const aCaminho = ctx.renderWhatsAppTemplateMessage('a_caminho', msgCtx);
    assert.ok(aCaminho.includes('Já estou saindo'));
    assert.ok(aCaminho.includes('14:30'));

    const cobranca = ctx.renderWhatsAppTemplateMessage('cobranca', msgCtx);
    assert.ok(cobranca.includes('22/12/2026'));
    assert.ok(cobranca.includes('180,00'));

    const remarcar = ctx.renderWhatsAppTemplateMessage('remarcar', msgCtx);
    assert.ok(remarcar.includes('ajustar o horário'));

    assert.equal(ctx.renderWhatsAppTemplateMessage('livre', msgCtx), '');
  });

  it('abre modal contextual de WhatsApp, troca modelo e abre wa.me ao enviar', () => {
    const { ctx, elements, openedUrls } = buildSandbox();
    ctx.patients = [{ id: 'p1', nome: 'Maria Oliveira', telefone: '(11) 99999-1234', valorPadrao: 180 }];
    ctx.schedules = [{ id: 's1', pacienteId: 'p1', pacienteNome: 'Maria Oliveira', data: '2026-12-22', hora: '09:00', valor: 180 }];

    ctx.openWhatsAppTemplateModal({ patientId: 'p1', scheduleId: 's1', defaultTemplate: 'lembrete' });
    assert.ok(elements.waTemplateOverlay);
    assert.ok(elements.waTplPreview.value.includes('22/12/2026'));

    ctx.selectWhatsAppTemplateKey('a_caminho');
    assert.ok(elements.waTplPreview.value.includes('Já estou saindo'));

    ctx.sendWhatsAppTemplateFromModal();
    assert.equal(openedUrls.length, 1);
    assert.ok(openedUrls[0].startsWith('https://wa.me/5511999991234?text='));
  });

  it('expõe gatilhos de WhatsApp na Agenda, Pacientes e Financeiro', () => {
    assert.ok(htmlSource.includes("openWhatsAppTemplateModal({ patientId:"));
    assert.ok(htmlSource.includes("openWhatsAppTemplateModal({ entryId:"));
    assert.ok(htmlSource.includes("defaultTemplate: \\'lembrete\\'"));
    assert.ok(htmlSource.includes("defaultTemplate: \\'cobranca\\'"));
  });
});

describe('Fase 2.2 — Assinatura Digital nos PDFs', () => {
  const FAKE_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  it('salva, recupera e estampa assinatura digital automaticamente em PDFs diretos', () => {
    const { ctx, savedPdfs, postedActions } = buildSandbox();
    ctx.config = { scriptUrl: 'demo', providerName: 'Dra. Ana Costa', providerDoc: 'CREFITO-3/99999-F' };

    assert.equal(ctx.saveSignatureDataUrl(FAKE_PNG), true);
    assert.equal(ctx.getSavedSignatureDataUrl(), FAKE_PNG);
    assert.ok(postedActions.some((a) => a.action === 'save_config' && a.config && a.config.AssinaturaDigital === FAKE_PNG));

    const doc = ctx.createAppPdfDoc();
    doc.setFontSize(12);
    doc.text('Prontuário de Teste', 15, 40);
    doc.save('prontuario_assinado.pdf');

    assert.equal(savedPdfs.length, 1);
    const imgCalls = savedPdfs[0].calls.filter((c) => c.m === 'addImage');
    assert.equal(imgCalls.length, 1);
    assert.equal(imgCalls[0].img, FAKE_PNG);
    const textCalls = savedPdfs[0].calls.filter((c) => c.m === 'text').map((c) => c.txt);
    assert.ok(textCalls.includes('Dra. Ana Costa'));
    assert.ok(textCalls.includes('CREFITO-3/99999-F'));
  });

  it('permite ativar/desativar assinatura digital no Editor de PDF', () => {
    const { ctx, elements, savedPdfs } = buildSandbox();
    ctx.config = { scriptUrl: 'demo', providerName: 'Dra. Ana Costa', providerDoc: 'CREFITO-3/99999-F' };
    ctx.saveSignatureDataUrl(FAKE_PNG);

    ctx.runWithPdfPreviewEditor(() => {
      const doc = ctx.createAppPdfDoc();
      doc.text('Recibo com assinatura', 15, 40);
      doc.save('recibo_sig.pdf');
    });

    assert.ok(elements.pdfEdShowSignature);
    assert.ok(elements.pdfEdPreviewCanvas.innerHTML.includes('Assinatura digital'));

    // Desativa assinatura e baixa
    ctx._activePdfEditorSession.showSignature = false;
    ctx.downloadEditedPdfFromModal();
    assert.equal(savedPdfs.length, 1);
    const imgCalls = savedPdfs[0].calls.filter((c) => c.m === 'addImage');
    assert.equal(imgCalls.length, 0);
  });
});

describe('Fase 2.3 — Importador Visual de Planilha CSV/Excel', () => {
  it('detecta delimitador e faz parse completo de CSV brasileiro (ponto-e-vírgula, BOM e aspas)', () => {
    const { ctx } = buildSandbox();
    const csv = '\uFEFFNome Completo;WhatsApp;Valor Sessão;Endereço;Bairro;Data Nascimento\n' +
      '"Maria, da Silva";(11) 99999-1111;"R$ 180,50";"Rua A, 10";Centro;15/05/1962\n' +
      'João Santos;(11) 98888-2222;160;Av. B, 20;Jardins;1955-10-22\n';

    assert.equal(ctx.detectCsvDelimiter(csv), ';');
    const rows = ctx.parseCsvText(csv);
    assert.equal(rows.length, 3);
    assert.equal(rows[1][0], 'Maria, da Silva');
    assert.equal(rows[1][2], 'R$ 180,50');
  });

  it('mapeia colunas automaticamente, normaliza datas/valores e detecta duplicados', async () => {
    const { ctx, postedActions } = buildSandbox();
    ctx.patients = [{ id: 'p_exist', nome: 'João Santos' }];

    const headers = ['Nome Completo', 'WhatsApp', 'Valor Sessão', 'Endereço', 'Bairro', 'CPF', 'Data Nascimento'];
    const mapped = ctx.autoMapPatientColumns(headers);
    assert.deepEqual(mapped, ['nome', 'telefone', 'valorPadrao', 'endereco', 'bairro', 'documento', 'dataNascimento']);

    const dataRows = [
      ['Maria Oliveira', '(11) 99999-1111', 'R$ 180,50', 'Rua das Flores, 12', 'Centro', '123.456.789-00', '15/05/1962'],
      ['João Santos', '(11) 98888-2222', '160,00', 'Av. Brasil, 45', 'Jardins', '987.654.321-11', '22/10/1955'],
      ['Maria Oliveira', '(11) 99999-1111', '180,50', '', '', '', '']
    ];

    const preview = ctx.buildImportedPatientsPreview(headers, dataRows, mapped, ctx.patients, true);
    assert.equal(preview.length, 3);
    assert.equal(preview[0].isDuplicate, false);
    assert.equal(preview[0].willImport, true);
    assert.equal(preview[0].patient.valorPadrao, 180.5);
    assert.equal(preview[0].patient.dataNascimento, '1962-05-15');
    assert.equal(preview[1].isDuplicate, true);
    assert.equal(preview[1].willImport, false);
    assert.equal(preview[2].isDuplicate, true);
    assert.equal(preview[2].willImport, false);

    // Simula fluxo completo de submissão
    ctx.openPatientSpreadsheetImportModal();
    ctx.loadParsedSpreadsheetIntoImportModal([headers, ...dataRows], 'pacientes.csv');
    await ctx.submitImportedPatients();

    const impCall = postedActions.find((a) => a.action === 'bulk_import');
    assert.ok(impCall);
    assert.equal(impCall.pacientes.length, 1);
    assert.equal(impCall.pacientes[0].nome, 'Maria Oliveira');
  });
});
