import assert from 'node:assert';
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { el, makeSandbox } from './mock-dom.mjs';

const BASE = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
    .replace(/\\/g, '/');
const TMP = path.join(os.tmpdir(), 'mais-controle-saida');

fs.mkdirSync(TMP, { recursive: true });

const ENTRY = path.join(TMP, 'saida-entry.js');

fs.writeFileSync(ENTRY, `
import { parseSaidaText, configureSaidaSelectors, findSaidaRow, selectSaidaRow, findSaidaConfirmButton, getSaidaScope, getSaidaDialog, findSaidaSearchInput, markSaidaRowsInScope, markSaidaRow, extractSaidaRowCode, normalizeSaidaRowCode, findSaidaCarregarMaisButton, runSaidaBatch } from ${JSON.stringify(`${BASE}/src/saida.js`)};
import { saveSaidaItems, getSaidaCodesFromStorage, getSaidaItemsFromStorage, getSaidaProgress, saveSaidaProgress, clearSaidaData, saveSaidaState, getSaidaState, resetSaidaAdded } from ${JSON.stringify(`${BASE}/src/storage.js`)};
export { parseSaidaText, configureSaidaSelectors, findSaidaRow, selectSaidaRow, findSaidaConfirmButton, getSaidaScope, getSaidaDialog, findSaidaSearchInput, markSaidaRowsInScope, markSaidaRow, extractSaidaRowCode, normalizeSaidaRowCode, findSaidaCarregarMaisButton, runSaidaBatch, saveSaidaItems, getSaidaCodesFromStorage, getSaidaItemsFromStorage, getSaidaProgress, saveSaidaProgress, clearSaidaData, saveSaidaState, getSaidaState, resetSaidaAdded };
`, 'utf8');

const OUT = path.join(TMP, 'b-saida.js');

await esbuild.build({
    bundle: true, format: 'iife', globalName: '__EXPORTS',
    target: ['chrome100'], charset: 'utf8', legalComments: 'none', logLevel: 'error',
    entryPoints: [ENTRY], outfile: OUT
});

function buildSaidaDom() {

    const body = el('body');

    const overlay = el('div', undefined, 'modal-overlay');
    overlay.style.display = 'block';

    const dialog = el('div', undefined, 'modal-content');
    dialog.setAttribute('role', 'dialog');

    const header = el('h2', 'Saída Mensal', 'MuiDialogTitle-root');
    dialog.appendChild(header);

    const search = el('input');
    search.id = 'keyword';
    search.setAttribute('name', 'keyword');
    search.setAttribute('placeholder', 'Buscar insumo');
    dialog.appendChild(search);

    const table = el('table');
    const tbody = el('tbody');

    const row = el('tr');
    row.appendChild(el('td', 'MAT777 Parafuso'));
    const qtyCell = el('td');
    const qty = el('input');
    qty.setAttribute('name', 'quantidade');
    qtyCell.appendChild(qty);
    row.appendChild(qtyCell);
    const checkCell = el('td');
    const checkbox = el('input');
    checkbox.type = 'checkbox';
    checkbox.setAttribute('type', 'checkbox');
    checkbox.onClick = () => { checkbox.checked = !checkbox.checked; };
    checkCell.appendChild(checkbox);
    row.appendChild(checkCell);
    tbody.appendChild(row);

    table.appendChild(tbody);
    dialog.appendChild(table);

    const confirm = el('button', 'Confirmar', 'btn btn-success');
    dialog.appendChild(confirm);

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Saída mensal de insumos';

    return { body, dialog, search, row, checkbox, confirm };
}

function run() {

    const dom = buildSaidaDom();

    const sb = makeSandbox(dom);

    vm.runInContext(fs.readFileSync(OUT, 'utf8'), sb, { filename: 'b-saida.js' });

    return { T: sb.__EXPORTS, dom, sb };
}

function runInFreshSandbox(builder) {

    const dom = builder();

    const sb = makeSandbox(dom);

    vm.runInContext(fs.readFileSync(OUT, 'utf8'), sb, { filename: 'b-saida.js' });

    return { T: sb.__EXPORTS, dom, sb };
}

const { T, dom, sb } = run();

const parsed = T.parseSaidaText(`
MAT001; 5
MAT002 2,5
mat-003 x 10
ABC-100; 7
# comentario
linha invalida
`);

assert.deepEqual(Object.keys(parsed.items).sort(), ['ABC-100', 'MAT001', 'MAT002', 'MAT003']);
assert.equal(parsed.items.MAT001.quantity, '5');
assert.equal(parsed.items.MAT002.quantity, '2.5');
assert.equal(parsed.items.MAT003.quantity, '10');
assert.equal(parsed.items['ABC-100'].quantity, '7');
assert.equal(parsed.ignored, 1);

const clipboard = T.parseSaidaText(JSON.stringify({
    source: 'APPSHEET_MAIS_CONTROLE',
    timestamp: Date.now(),
    metadata: { orderNumber: '#1', description: 'teste' },
    items: {
        MAT010: { code: 'MAT010', quantity: '2' }
    }
}));

assert.deepEqual(Object.keys(clipboard.items), ['MAT010']);
assert.equal(clipboard.items.MAT010.quantity, '2');

const genericJson = T.parseSaidaText(JSON.stringify({
    MAT020: 4,
    'MAT021': { quantity: '6' }
}));

assert.equal(genericJson.items.MAT020.quantity, '4');
assert.equal(genericJson.items.MAT021.quantity, '6');

assert.equal(T.saveSaidaItems({
    MAT010: { code: 'MAT010', quantity: '2' },
    MAT020: { code: 'MAT020', quantity: '3' }
}), 2);

assert.deepEqual(T.getSaidaCodesFromStorage(), ['MAT010', 'MAT020']);
assert.deepEqual(T.getSaidaItemsFromStorage().MAT020, { code: 'MAT020', quantity: '3' });

let progress = T.getSaidaProgress(2);
assert.deepEqual(progress, { nextIndex: 0, total: 2, paused: false, notFound: [] });

T.saveSaidaProgress(1, 2, true, ['MAT020']);
progress = T.getSaidaProgress(2);
assert.equal(progress.nextIndex, 1);
assert.equal(progress.paused, true);
assert.deepEqual(progress.notFound, ['MAT020']);

assert.ok(T.findSaidaRow('MAT777'));
assert.equal(T.findSaidaRow('MAT999'), null);

assert.equal(T.selectSaidaRow(dom.row, 'MAT777'), true);
assert.equal(dom.checkbox.checked, true);

const confirm = T.findSaidaConfirmButton();
assert.ok(confirm);
assert.equal(confirm.innerText, 'Confirmar');

const before = sb.window.MC_SAIDA_SELECTORS.batchSize;
T.configureSaidaSelectors({ batchSize: 3 });
assert.equal(sb.window.MC_SAIDA_SELECTORS.batchSize, 3);
T.configureSaidaSelectors({ batchSize: before });
assert.equal(sb.window.MC_SAIDA_SELECTORS.batchSize, before);

T.clearSaidaData();
assert.deepEqual(T.getSaidaCodesFromStorage(), []);
assert.deepEqual(T.getSaidaItemsFromStorage(), {});

console.log('OK   saida: parser, storage, progresso e DOM');


/* ---------- estado adicionado (lotes + retomada) ---------- */

const T2 = runInFreshSandbox(() => ({ body: el('body') }));

assert.deepEqual(T2.T.getSaidaState(), { added: [], batches: 0 });

T2.T.saveSaidaState({ added: ['MAT010'], batches: 1 });
assert.deepEqual(T2.T.getSaidaState().added, ['MAT010']);
assert.equal(T2.T.getSaidaState().batches, 1);

T2.T.saveSaidaState({ added: ['MAT010', 'ORS-4840'] });
assert.deepEqual(T2.T.getSaidaState().added, ['MAT010', 'ORS-4840']);

T2.T.resetSaidaAdded();
assert.deepEqual(T2.T.getSaidaState(), { added: [], batches: 0 });

console.log('OK   saida: estado de códigos adicionados persistido');


/* ---------- extração de código e marcação no escopo ---------- */

function buildModalSaidaDom() {

    const body = el('body');

    const overlay = el('div', undefined, 'modal-overlay');
    overlay.style.display = 'block';

    const dialog = el('div', undefined, 'modal-content');
    dialog.setAttribute('role', 'dialog');

    dialog.appendChild(el('h2', 'Adicionar Insumo'));

    const search = el('input');
    search.id = 'keyword';
    search.setAttribute('name', 'keyword');
    search.setAttribute('type', 'text');
    dialog.appendChild(search);

    const table = el('table');
    const tbody = el('tbody');

    const rows = [];

    const makeRow = codeText => {

        const row = el('tr');

        const checkCell = el('td');
        const box = el('input');
        box.setAttribute('type', 'checkbox');
        box.onClick = () => {
            if (!box.disabled) box.checked = !box.checked;
        };
        checkCell.appendChild(box);
        row.appendChild(checkCell);

        row.appendChild(el('td', codeText));
        row.appendChild(el('td', `Item ${codeText}`));

        tbody.appendChild(row);
        rows.push({ row, box });

        return rows[rows.length - 1];
    };

    makeRow('MAT300');
    makeRow('ORS-4840');
    const blocked = makeRow('MAT302');
    blocked.box.disabled = true;
    blocked.box.setAttribute('disabled', 'disabled');
    const alreadyBought = makeRow('MAT303');
    alreadyBought.box.checked = true;

    table.appendChild(tbody);
    dialog.appendChild(table);

    const carregar = el('button', 'Carregar mais');
    dialog.appendChild(carregar);

    const selfButton = el('button', 'Carregar mais', 'mc-automation-ui');
    dialog.appendChild(selfButton);

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Saída mensal de insumos';

    return { body, dialog, rows, carregar, selfButton };
}


const T3 = runInFreshSandbox(buildModalSaidaDom);

assert.equal(T3.T.extractSaidaRowCode(T3.dom.rows[0].row), 'MAT300');
assert.equal(T3.T.extractSaidaRowCode(T3.dom.rows[1].row), 'ORS-4840');
assert.ok(T3.T.findSaidaCarregarMaisButton(T3.dom.dialog));
assert.equal(T3.T.findSaidaCarregarMaisButton(T3.dom.dialog) === T3.dom.selfButton, false);

const pendingSet = new Set(['MAT300', 'ORS-4840', 'MAT302', 'MAT303', 'MAT999']);
const sessionMarker = { sessionMarked: new Set() };
const marked = await T3.T.markSaidaRowsInScope(T3.dom.dialog, 4, sessionMarker, pendingSet);

assert.deepEqual(Array.from(sessionMarker.sessionMarked).sort(), ['MAT300', 'MAT303', 'ORS-4840']);
assert.equal(marked.marked, 3);
assert.equal(marked.disabled, 1);

const boxOf = code => T3.dom.rows.find(entry => entry.row.children[1].innerText === code).box;
assert.equal(boxOf('MAT300').checked, true);
assert.equal(boxOf('ORS-4840').checked, true);
assert.equal(boxOf('MAT303').checked, true);
assert.equal(boxOf('MAT302').checked, false);

const markedAgain = await T3.T.markSaidaRowsInScope(T3.dom.dialog, 4, sessionMarker, pendingSet);
assert.equal(markedAgain.marked, 0);

console.log('OK   saida: marcação por lista pendente (dedupe, desabilitadas, reaproveitadas)');


/* ---------- fluxo completo: lote -> adicionar -> carregar mais -> próximo lote ---------- */

function buildCycleSaidaDom() {

    const body = el('body');

    const insumoBtn = el('button', 'ADICIONAR INSUMO');
    body.appendChild(insumoBtn);

    const overlay = el('div', undefined, 'modal-overlay');
    overlay.style.display = 'block';

    const dialog = el('div', undefined, 'modal-content');
    dialog.setAttribute('role', 'dialog');

    const header = el('div', undefined, 'modal-header');
    header.appendChild(el('h2', 'Adicionar Insumo'));
    dialog.appendChild(header);

    const modalBody = el('div', undefined, 'modal-body');

    const search = el('input');
    search.id = 'keyword';
    search.setAttribute('name', 'keyword');
    search.setAttribute('type', 'text');
    modalBody.appendChild(search);

    const table = el('table');
    const tbody = el('tbody');
    table.appendChild(tbody);
    modalBody.appendChild(table);
    dialog.appendChild(modalBody);

    const addRow = code => {

        const row = el('tr');

        const cell = el('td');
        const box = el('input');
        box.setAttribute('type', 'checkbox');
        box.onClick = () => {
            box.checked = !box.checked;
        };
        cell.appendChild(box);
        row.appendChild(cell);

        row.appendChild(el('td', code));

        tbody.appendChild(row);
    };

    for (let i = 0; i < 10; i++)
        addRow(`MAT2${String(i).padStart(2, '0')}`);

    const clicks = { carregar: 0, commit: 0, reopen: 0 };

    const carregar = el('button', 'Carregar mais');

    carregar.onClick = () => {

        clicks.carregar++;

        if (clicks.carregar === 1) {

            for (let i = 10; i < 20; i++)
                addRow(`MAT2${String(i).padStart(2, '0')}`);

            return;
        }

        carregar.disabled = true;
        carregar.setAttribute('disabled', 'disabled');
        carregar.classList.add('Mui-disabled');
    };

    dialog.appendChild(carregar);

    const footer = el('div', undefined, 'modal-footer');
    const commit = el('button', 'ADICIONAR (10)');

    commit.onClick = () => {

        const checked = Array.from(
            tbody.querySelectorAll('input[type="checkbox"]')
        ).some(box => box.checked);

        if (!checked)
            return;

        clicks.commit++;

        tbody.querySelectorAll('input[type="checkbox"]')
            .forEach(box => {
                box.checked = false;
            });

        /* no ERP real a modal fecha sozinha após ADICIONAR */
        overlay.style.display = 'none';
    };

    footer.appendChild(commit);
    dialog.appendChild(footer);

    /* reabrir a modal pelo botão ADICIONAR INSUMO */
    insumoBtn.onClick = () => {
        clicks.reopen++;
        overlay.style.display = 'block';
    };

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Saída mensal de insumos';

    return {
        body,
        overlay,
        dialog,
        commit,
        carregar,
        insumoBtn,
        clicks
    };
}


const T4 = runInFreshSandbox(buildCycleSaidaDom);

const cycleItems = {};

for (let i = 0; i < 20; i++) {
    cycleItems[`MAT2${String(i).padStart(2, '0')}`] = {
        code: `MAT2${String(i).padStart(2, '0')}`,
        quantity: '2'
    };
}

assert.equal(T4.T.saveSaidaItems(cycleItems), 20);

await T4.T.runSaidaBatch();

const state4 = T4.T.getSaidaState();

assert.equal(state4.batches, 2);
assert.equal(state4.added.length, 20);
assert.equal(new Set(state4.added).size, 20);
assert.equal(T4.dom.clicks.commit, 2);
assert.equal(T4.dom.clicks.carregar, 1);
assert.equal(T4.dom.clicks.reopen, 1);

const progress4 = T4.T.getSaidaProgress(20);
assert.equal(progress4.nextIndex, 20);
assert.deepEqual(progress4.notFound, []);

console.log('OK   saída: ciclo marcar/carregar mais/adicionar até a lista acabar');


/* ---------- item ausente na modal vira "não encontrado" ---------- */

function buildMissingDom() {

    const body = el('body');

    const insumoBtn = el('button', 'ADICIONAR INSUMO');
    body.appendChild(insumoBtn);

    const overlay = el('div', undefined, 'modal-overlay');
    overlay.style.display = 'block';

    const dialog = el('div', undefined, 'modal-content');
    dialog.setAttribute('role', 'dialog');

    const header = el('div', undefined, 'modal-header');
    header.appendChild(el('h2', 'Adicionar Insumo'));
    dialog.appendChild(header);

    const search = el('input');
    search.id = 'keyword';
    search.setAttribute('type', 'text');
    dialog.appendChild(search);

    const table = el('table');
    const tbody = el('tbody');

    addMissingRow(tbody, 'MAT300');
    addMissingRow(tbody, 'MAT301');
    addMissingRow(tbody, 'MAT888');

    table.appendChild(tbody);
    dialog.appendChild(table);

    const footer = el('div');
    const commit = el('button', 'ADICIONAR (2)');

    commit.onClick = () => overlay.style.display = 'none';
    footer.appendChild(commit);
    dialog.appendChild(footer);

    insumoBtn.onClick = () => {
        overlay.style.display = 'block';
    };

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Saída mensal de insumos';

    return { body, overlay, dialog, commit, insumoBtn, tbody };
}

function addMissingRow(tbody, code) {

    const row = el('tr');

    const cell = el('td');
    const box = el('input');
    box.setAttribute('type', 'checkbox');
    box.onClick = () => {
        box.checked = !box.checked;
    };
    cell.appendChild(box);
    row.appendChild(cell);

    row.appendChild(el('td', code));
    tbody.appendChild(row);
}


const T5 = runInFreshSandbox(buildMissingDom);

assert.equal(T5.T.saveSaidaItems({
    MAT300: { code: 'MAT300', quantity: '4' },
    MAT301: { code: 'MAT301', quantity: '1' },
    MAT999: { code: 'MAT999', quantity: '7' }
}), 3);

await T5.T.runSaidaBatch();

const state5 = T5.T.getSaidaState();

assert.deepEqual(state5.added, ['MAT300', 'MAT301']);
assert.equal(state5.batches, 1);

const progress5 = T5.T.getSaidaProgress(3);
assert.equal(progress5.nextIndex, 3);
assert.deepEqual(progress5.notFound, ['MAT999']);

console.log('OK   saída: item ausente na modal é reportado como não encontrado');


console.log('OK   saida: todos os testes de saída passaram');
