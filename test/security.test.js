const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../atendimentos.html'), 'utf-8');

function extrairBlocoAnexos() {
  const inicio = html.indexOf('function escapeJsAttr(s)');
  const fimFn = html.indexOf('function patientFileDataUrlSafe_', inicio);
  assert.ok(inicio >= 0 && fimFn > inicio, 'helpers de anexo devem existir');
  const prox = html.indexOf('\nfunction ', fimFn + 'function patientFileDataUrlSafe_'.length);
  return html.slice(inicio, prox < 0 ? html.length : prox);
}

test('anexos de paciente só aceitam PDF/PNG/JPEG/WebP', () => {
  assert.ok(html.includes('accept="application/pdf,image/png,image/jpeg,image/webp"'));
  assert.ok(!html.includes('accept="application/pdf,image/*"'), 'não deve aceitar image/*');
  assert.ok(!html.includes('accept="image/*"'), 'não deve aceitar image/*');
});

test('upload e abertura de anexo usam validação de tipo', () => {
  assert.ok(html.includes('patientFileDataUrlSafe_(base64)'));
  assert.ok(html.includes('patientFileDataUrlSafe_(f.dataUrl)') || html.includes('validatePatientBlob_'));
  assert.ok(html.includes('PATIENT_FILE_MAX_BYTES') || html.includes('MAX_PATIENT_FILE_BYTES'));
});

test('validação de anexo rejeita SVG/HTML e aceita PDF/PNG', () => {
  const bloco = extrairBlocoAnexos();
  const safe = new Function(`${bloco}\nreturn patientFileDataUrlSafe_;`)();

  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  const svgComoPng = 'data:image/png;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
  const htmlComoPng = 'data:image/png;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
  const htmlPuro = 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');

  assert.equal(safe(png), true);
  assert.equal(safe(pdf), true);
  assert.equal(safe(svg), false);
  assert.equal(safe(svgComoPng), false);
  assert.equal(safe(htmlComoPng), false);
  assert.equal(safe(htmlPuro), false);
});

const vm = require('node:vm');
const crypto = require('node:crypto');
const codeGs = fs.readFileSync(path.join(__dirname, '../Code.gs'), 'utf-8');
const swJs = fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf-8');
const indexHtml = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf-8');
const mktSiteHtml = fs.readFileSync(path.join(__dirname, '../marketing-lancamento/site/index.html'), 'utf-8');
const mktVidHtml = fs.readFileSync(path.join(__dirname, '../marketing-lancamento/videos/preview-storyboard.html'), 'utf-8');

function createSecCodeGsSandbox(opts = {}) {
  const spreadsheets = new Map();
  const driveFiles = new Map();
  const driveFolders = new Map();
  const cacheMap = new Map();
  const scriptProps = new Map([['FISIOFLOW_PIN_KDF_ITERATIONS', '1000']]);
  const sentEmails = [];
  const consoleErrors = [];
  let seq = 1;

  function makeSheet(name) {
    const rows = [];
    return {
      _name: name,
      _rows: rows,
      getName: () => name,
      getLastRow: () => rows.length,
      getMaxColumns: () => Math.max(26, rows[0] ? rows[0].length : 0),
      insertColumnsAfter: () => {},
      setFrozenRows: () => {},
      appendRow: (arr) => { rows.push(arr.slice()); },
      deleteRow: (idx) => { rows.splice(idx - 1, 1); },
      getDataRange: () => ({ getValues: () => (rows.length ? rows.map((r) => r.slice()) : [['']]) }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        setFontWeight: () => {},
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = rows[r - 1 + i] || [];
            const sl = [];
            for (let j = 0; j < nc; j++) sl.push(row[c - 1 + j]);
            out.push(sl);
          }
          return out;
        },
        setValue: (v) => {
          while (rows.length < r) rows.push([]);
          while (rows[r - 1].length < c) rows[r - 1].push('');
          rows[r - 1][c - 1] = v;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            const ri = r - 1 + i;
            while (rows.length <= ri) rows.push([]);
            for (let j = 0; j < vals[i].length; j++) {
              const ci = c - 1 + j;
              while (rows[ri].length <= ci) rows[ri].push('');
              rows[ri][ci] = vals[i][j];
            }
          }
        }
      })
    };
  }

  function makeSpreadsheet(title, customId = null) {
    const id = customId || ('ss_' + (seq++));
    const sheets = [makeSheet('Página1')];
    const ss = {
      _id: id,
      _sheets: sheets,
      getId: () => id,
      getName: () => title,
      getUrl: () => 'https://docs.google.com/spreadsheets/d/' + id + '/edit',
      getSpreadsheetTimeZone: () => 'America/Sao_Paulo',
      getSheets: () => sheets.slice(),
      getSheetByName: (n) => sheets.find((s) => s._name === n) || null,
      insertSheet: (n) => { const sh = makeSheet(n); sheets.push(sh); return sh; },
      deleteSheet: (sh) => { const i = sheets.indexOf(sh); if (i > -1) sheets.splice(i, 1); }
    };
    spreadsheets.set(id, ss);
    driveFiles.set(id, { _id: id, _trashed: false, isTrashed: () => false, addEditor: () => {}, moveTo: () => {}, setTrashed: () => {} });
    return ss;
  }

  const masterSs = makeSpreadsheet('Master', 'ss_master');
  const rootFolder = {
    _id: 'fld_root',
    isTrashed: () => false,
    getId: () => 'fld_root',
    getName: () => 'Root',
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
    createFolder: (n) => ({ _id: 'fld_sub', getId: () => 'fld_sub', getName: () => n, isTrashed: () => false })
  };
  driveFolders.set('fld_root', rootFolder);

  const sandbox = {
    console: { warn: () => {}, log: () => {}, error: (m) => consoleErrors.push(String(m)) },
    Logger: { log: () => {} },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => masterSs,
      openById: (id) => spreadsheets.get(id),
      create: (t) => makeSpreadsheet(t),
      flush: () => {}
    },
    DriveApp: {
      getFileById: (id) => driveFiles.get(id),
      getFolderById: (id) => driveFolders.get(id) || rootFolder,
      getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
      createFolder: () => rootFolder
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptProps.has(k) ? scriptProps.get(k) : null),
        setProperty: (k, v) => { scriptProps.set(k, String(v)); }
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheMap.has(k) ? cacheMap.get(k) : null),
        put: (k, v) => { cacheMap.set(k, String(v)); },
        remove: (k) => { cacheMap.delete(k); }
      })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest(), (b) => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: (v, k) => {
        const toBuf = (x) => (typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(Array.from(x).map((b) => (b < 0 ? b + 256 : b))));
        return Array.from(crypto.createHmac('sha256', toBuf(k)).update(toBuf(v)).digest(), (b) => (b > 127 ? b - 256 : b));
      },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d) => d.toISOString().slice(0, 10)
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'conta-interna@example.com' }) },
    CalendarApp: {
      getDefaultCalendar: () => ({ getId: () => 'cal_default', getName: () => 'Agenda Principal' }),
      getCalendarById: () => null,
      getAllCalendars: () => []
    },
    Maps: {
      DirectionFinder: { Mode: { DRIVING: 'DRIVING' } },
      newDirectionFinder: () => {
        const api = {
          setLanguage: () => api,
          setOrigin: () => api,
          setDestination: () => api,
          setMode: () => api,
          getDirections: () => {
            if (opts.mapThrows) throw new Error('MAPS_QUOTA_SECRET_ERROR');
            return { routes: [{ legs: [{ distance: { value: 5000, text: '5 km' }, duration: { value: 600, text: '10 min' }, start_address: 'Rua A', end_address: 'Rua B' }] }] };
          }
        };
        return api;
      }
    },
    MailApp: {
      sendEmail: (m) => {
        if (opts.mailThrows) throw new Error('MAILAPP_INTERNAL_STACK');
        sentEmails.push(m);
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json', ICAL: 'text/calendar' },
      createTextOutput: (txt) => ({ _content: txt, setMimeType() { return this; }, getContent() { return this._content; } })
    },
    Date, Math, JSON, String, Number, Boolean, Array, Object, RegExp, Error
  };
  vm.createContext(sandbox);
  vm.runInContext(codeGs, sandbox);
  return { sandbox, masterSs, spreadsheets, cacheMap, sentEmails, consoleErrors };
}

test('Item 6: calc_routes_batch e test_calendar exigem usuarioId autorizado em _Usuarios e não expõem effectiveUser', () => {
  const { sandbox } = createSecCodeGsSandbox();
  const unauthRoutes = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'calc_routes_batch', pairs: [{ key: 'k1', origin: 'A', destination: 'B' }] }) }
  }).getContent());
  assert.equal(unauthRoutes.success, false);
  assert.equal(unauthRoutes.code, 'AUTH_REQUIRED');

  const unauthCal = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'test_calendar', calendarId: 'x@example.com' }) }
  }).getContent());
  assert.equal(unauthCal.success, false);
  assert.equal(unauthCal.code, 'AUTH_REQUIRED');

  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'register_user', usuarioId: 'usr_auth_ok', email: 'auth.ok@example.com', pin: '123456', nome: 'Dra. Auth' }) }
  }).getContent());
  assert.equal(reg.success, true);

  const authCal = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'test_calendar', usuarioId: 'usr_auth_ok', calendarId: 'auth.ok@example.com' }) }
  }).getContent());
  assert.equal(authCal.success, true);
  assert.equal(authCal.effectiveUser, undefined);
  assert.ok(!String(authCal.message || '').includes('conta-interna@example.com'));
});

test('Item 10: novos hashes PBKDF2 usam sal aleatório (4 partes) mantendo compatibilidade com 3 partes e SHA-256', () => {
  const { sandbox } = createSecCodeGsSandbox();
  const h1 = sandbox.hashAccessPin_('123456', 'usr_salted');
  const h2 = sandbox.hashAccessPin_('123456', 'usr_salted');
  assert.match(h1, /^pbkdf2_sha256\$\d+\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.notEqual(h1, h2);
  assert.equal(sandbox.verifyAccessPin_('123456', 'usr_salted', h1), true);
  assert.equal(sandbox.verifyAccessPin_('654321', 'usr_salted', h1), false);

  const legacy3Part = 'pbkdf2_sha256$1000$' + sandbox._pbkdf2Sha256Hex_('123456', 'ff_pin_v2:usr_salted', 1000);
  assert.equal(sandbox.verifyAccessPin_('123456', 'usr_salted', legacy3Part), true);
});

test('Itens 1, 7, 8, 13, 14: sanitização, stripProto_, allowlist config, Valor/Status, e-mail, escape HTML no MailApp e falhas genéricas', () => {
  const env = createSecCodeGsSandbox();
  const { sandbox, spreadsheets, sentEmails } = env;

  assert.equal(sandbox.sanitizeSpreadsheetCell_('+1+IMPORTXML("http://x","//a")'), "'+1+IMPORTXML(\"http://x\",\"//a\")");
  assert.equal(sandbox.sanitizeSpreadsheetCell_('-1*2'), "'-1*2");
  assert.equal(sandbox.sanitizeSpreadsheetCell_('+5516999990000'), '+5516999990000');
  assert.ok(!codeGs.includes('matheusrodrigues1917@usp.br'));

  const reg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'register_user', usuarioId: 'usr_sec_ff', email: 'sec.ff@example.com',
      pin: '123456', nome: 'Dra. <img src=x onerror=alert(1)>'
    }) }
  }).getContent());
  assert.equal(reg.success, true);

  // bulk_import sanitiza fórmulas no fisioflow
  const imp = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'bulk_import', usuarioId: 'usr_sec_ff',
      pacientes: [{ id: 'p_f', nome: '+1+IMPORTXML("http://evil","//a")' }]
    }) }
  }).getContent());
  assert.equal(imp.success, true);
  const pacRows = spreadsheets.get(reg.spreadsheetId).getSheetByName('Pacientes')._rows;
  assert.equal(String(pacRows[1][1]).charAt(0), "'");

  // save_config allowlist
  const cfgRes = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({
      action: 'save_config', usuarioId: 'usr_sec_ff',
      config: { NomeProfissional: '=CMD()', ChaveProibida: 'hack' }
    }) }
  }).getContent());
  assert.equal(cfgRes.config.ChaveProibida, undefined);
  assert.equal(cfgRes.config.NomeProfissional, "'=CMD()");

  // Valor negativo e Status inválido rejeitados
  assert.equal(JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'create', usuarioId: 'usr_sec_ff', id: 'e1', nome: 'Maria', data: '2026-12-01', valor: -10 }) }
  }).getContent()).success, false);
  assert.equal(JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'update_status', usuarioId: 'usr_sec_ff', id: 'e1', status: '=BAD' }) }
  }).getContent()).success, false);

  // Escape HTML no e-mail MailApp
  const rst = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'request_pin_reset', email: 'sec.ff@example.com' }) }
  }).getContent());
  assert.equal(rst.success, true);
  assert.ok(!sentEmails[0].htmlBody.includes('<img src=x'));
  assert.ok(sentEmails[0].htmlBody.includes('&lt;img src=x'));

  // Maps e MailApp em falha retornam mensagens genéricas
  const errEnv = createSecCodeGsSandbox({ mapThrows: true, mailThrows: true });
  errEnv.sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'register_user', usuarioId: 'usr_err', email: 'err@example.com', pin: '123456', nome: 'Err' }) } });
  const mapFail = JSON.parse(errEnv.sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'calc_routes_batch', usuarioId: 'usr_err', pairs: [{ key: 'k1', origin: 'A', destination: 'B' }] }) }
  }).getContent());
  assert.equal(mapFail.routes.k1.ok, false);
  assert.ok(!mapFail.routes.k1.error.includes('MAPS_QUOTA_SECRET_ERROR'));

  const mailFail = JSON.parse(errEnv.sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'request_pin_reset', email: 'err@example.com' }) }
  }).getContent());
  assert.equal(mailFail.success, false);
  assert.ok(!mailFail.error.includes('MAILAPP_INTERNAL_STACK'));
});

test('Itens 15, 16, 18, 19, 20: bloqueio SVG na assinatura, CSP/frame-busting/SRI/SW e backoff Dev', () => {
  assert.ok(html.includes('isSafeSignatureDataUrl_'));
  assert.ok(html.includes('validatePatientBlob_'));
  assert.ok(html.includes('escapeHtml(dataUrl)'));
  assert.ok(html.includes('upgrade-insecure-requests;'));
  assert.ok(html.includes('window.top !== window.self'));
  assert.ok(html.includes('https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js'));
  assert.ok(html.includes('integrity="sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3"'));
  assert.ok(html.includes('crossorigin="anonymous"'));
  assert.ok(indexHtml.includes('Content-Security-Policy') && indexHtml.includes('strict-origin-when-cross-origin'));
  assert.ok(mktSiteHtml.includes('Content-Security-Policy') && mktSiteHtml.includes('strict-origin-when-cross-origin'));
  assert.ok(mktVidHtml.includes('Content-Security-Policy') && mktVidHtml.includes('strict-origin-when-cross-origin'));
  assert.ok(swJs.includes("fisioflow-v96"));
  assert.ok(html.includes('submitDevAuth') && html.includes('DEV_AUTH_FAIL_KEY'));

  // Testa runtime de isSafeSignatureDataUrl_ rejeitando SVG e aceitando PNG
  const sigStart = html.indexOf('function isSafeSignatureDataUrl_(dataUrl){');
  const sigEnd = html.indexOf('function clearSavedSignatureDataUrl(');
  const sigBlock = html.slice(sigStart, sigEnd);
  const ctx = {
    config: {},
    CONFIG_KEY: 'cfg',
    SIGNATURE_STORAGE_KEY: 'sig',
    escapeHtml: (s) => String(s),
    patientFileDataUrlSafe_: (s) => s.startsWith('data:image/png;base64,iVBOR'),
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: { getElementById: () => null },
    String, RegExp
  };
  vm.createContext(ctx);
  vm.runInContext(sigBlock, ctx);
  assert.equal(ctx.saveSignatureDataUrl('data:image/svg+xml;base64,PHN2Zy8+'), false);
  assert.equal(ctx.saveSignatureDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), true);
});
