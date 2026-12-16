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
const TMP = path.join(os.tmpdir(), 'mais-controle-deposito');

fs.mkdirSync(TMP, { recursive: true });

const ENTRY = path.join(TMP, 'deposito-entry.js');

fs.writeFileSync(ENTRY, `
import {
    configureDepositoSelectors,
    normalizeDepositoCode,
    extractDepositoRowCode,
    computeDepositoQuantity,
    findStockColumnIndex,
    getQuantityColumnIndex,
    readStockFromRow,
    findCarregarMaisButton,
    markVisibleRowsInScope,
    findDepositoRow,
    findDepositoQuantityInput,
    fillDepositoQuantities,
    setDepositoPercent,
    pauseDepositoAutomation,
    cancelDepositoAutomation,
    restartDepositoAutomation,
    runDepositoAddAll
} from ${JSON.stringify(`${BASE}/src/deposito.js`)};
import {
    getDepositoState,
    saveDepositoState,
    addDepositoAddedCode,
    resetDepositoAdded,
    clearDepositoState,
    saveActiveTab,
    loadActiveTab
} from ${JSON.stringify(`${BASE}/src/storage.js`)};

export {
    configureDepositoSelectors,
    normalizeDepositoCode,
    extractDepositoRowCode,
    computeDepositoQuantity,
    findStockColumnIndex,
    getQuantityColumnIndex,
    readStockFromRow,
    findCarregarMaisButton,
    markVisibleRowsInScope,
    findDepositoRow,
    findDepositoQuantityInput,
    fillDepositoQuantities,
    setDepositoPercent,
    pauseDepositoAutomation,
    cancelDepositoAutomation,
    restartDepositoAutomation,
    runDepositoAddAll,
    getDepositoState,
    saveDepositoState,
    addDepositoAddedCode,
    resetDepositoAdded,
    clearDepositoState,
    saveActiveTab,
    loadActiveTab
};
`, 'utf8');

const OUT = path.join(TMP, 'b-deposito.js');

await esbuild.build({
    bundle: true, format: 'iife', globalName: '__EXPORTS',
    target: ['chrome100'], charset: 'utf8', legalComments: 'none', logLevel: 'error',
    entryPoints: [ENTRY], outfile: OUT
});


function runInFreshSandbox(builder) {

    const dom = builder();

    const sb = makeSandbox(dom);

    vm.runInContext(fs.readFileSync(OUT, 'utf8'), sb, { filename: 'b-deposito.js' });

    return { T: sb.__EXPORTS, dom, sb };
}


/* ---------- cálculo da baixa (piso) ---------- */

const T0 = runInFreshSandbox(() => ({ body: el('body') })).T;

assert.equal(T0.computeDepositoQuantity(398, 50), 199);
assert.equal(T0.computeDepositoQuantity(11, 50), 5);
assert.equal(T0.computeDepositoQuantity(3, 25), 0);
assert.equal(T0.computeDepositoQuantity(2, 75), 1);
assert.equal(T0.computeDepositoQuantity(2.5, 50), 1);
assert.equal(T0.computeDepositoQuantity(398, 10), 39);
assert.equal(T0.computeDepositoQuantity(7, 25), 1);
assert.equal(T0.computeDepositoQuantity(0, 50), null);
assert.equal(T0.computeDepositoQuantity(null, 50), null);
assert.equal(T0.computeDepositoQuantity(10, 0), null);

console.log('OK   depósito: arredondamento para baixo (11x50% = 5, 2,5x50% = 1)');


/* ---------- códigos ---------- */

assert.equal(T0.normalizeDepositoCode('MAT389'), 'MAT389');
assert.equal(T0.normalizeDepositoCode('mat 389'), 'MAT389');
const sin = T0.normalizeDepositoCode('SIN-00000414');
assert.ok(sin === 'SIN-00000414' || sin === 'SIN00000414');
assert.equal(T0.normalizeDepositoCode('UN'), null);
assert.equal(T0.normalizeDepositoCode('100 UN'), null);
assert.equal(T0.normalizeDepositoCode('R$ 26,25'), null);
assert.equal(T0.normalizeDepositoCode(''), null);

const rowEl = el('tr');
rowEl.appendChild(el('td', ''));
const checkCell = el('td');
const markBox = el('input');
markBox.setAttribute('type', 'checkbox');
markBox.onClick = () => { markBox.checked = !markBox.checked; };
checkCell.appendChild(markBox);
rowEl.appendChild(checkCell);
rowEl.appendChild(el('td', 'SIN-00000414'));
rowEl.appendChild(el('td', 'ABRACADEIRA DE NYLON ...'));

assert.equal(T0.extractDepositoRowCode(rowEl), 'SIN-00000414');

console.log('OK   depósito: extração de código de linha (MAT/SIN)');


/* ---------- percentual no estado ---------- */

const T1 = runInFreshSandbox(() => ({ body: el('body') }));

assert.equal(T1.T.getDepositoState().percent, 50);
assert.equal(T1.T.setDepositoPercent(75), 75);
assert.equal(T1.T.getDepositoState().percent, 75);
assert.equal(T1.T.setDepositoPercent(37), 75);
assert.equal(T1.T.getDepositoState().percent, 75);

assert.equal(T1.T.saveActiveTab('deposito'), undefined);
assert.equal(T1.T.loadActiveTab(), 'deposito');

T1.T.saveDepositoState({ phase: 'added', batches: 2 });
assert.equal(T1.T.getDepositoState().phase, 'added');
assert.equal(T1.T.getDepositoState().batches, 2);
assert.equal(T1.T.getDepositoState().percent, 75);

T1.T.resetDepositoAdded();
assert.deepEqual(T1.T.getDepositoState(), {
    percent: 75,
    phase: 'idle',
    added: [],
    fills: {},
    batches: 0
});

T1.T.clearDepositoState();
assert.equal(T1.T.getDepositoState().percent, 50);

console.log('OK   depósito: persistência do % e da aba');


/* ---------- marcação na modal ---------- */

function buildModalDom() {

    const body = el('body');

    const overlay = el('div', undefined, 'modal-overlay');
    overlay.style.display = 'block';

    const dialog = el('div', undefined, 'modal-content');
    dialog.setAttribute('role', 'dialog');

    const search = el('input');
    search.id = 'keyword';
    dialog.appendChild(search);

    const table = el('table');
    const tbody = el('tbody');

    const rows = [];

    const makeRow = codeText => {

        const row = el('tr');

        row.appendChild(el('td', ''));

        const cell = el('td');
        const box = el('input');
        box.setAttribute('type', 'checkbox');
        box.onClick = () => {
            if (!box.disabled) box.checked = !box.checked;
        };
        cell.appendChild(box);
        row.appendChild(cell);

        row.appendChild(el('td', codeText));
        row.appendChild(el('td', `Item ${codeText}`));

        tbody.appendChild(row);
        rows.push(row);

        return { row, box };
    };

    const addedRow = makeRow('MAT000');
    const rowA = makeRow('MAT001');
    const rowB = makeRow('ORS-4840');
    const disabledRow = makeRow('MAT003');
    disabledRow.box.disabled = true;
    disabledRow.box.setAttribute('disabled', 'disabled');

    table.appendChild(tbody);
    dialog.appendChild(table);


    const carregar = el('button', 'Carregar mais');
    carregar.onClick = () => {

        const row = el('tr');
        row.appendChild(el('td', ''));
        const cell = el('td');
        const box = el('input');
        box.setAttribute('type', 'checkbox');
        box.onClick = () => { box.checked = !box.checked; };
        cell.appendChild(box);
        row.appendChild(cell);
        row.appendChild(el('td', 'MAT050'));
        tbody.appendChild(row);
        newRows.push(row);
    };

    const newRows = [];

    dialog.appendChild(carregar);


    const selfButton = el('button', 'Carregar mais', 'mc-automation-ui');
    dialog.appendChild(selfButton);

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Depósito de insumos';

    return { body, dialog, table, tbody, rows, carregar, newRows, selfButton };
}


const T2 = runInFreshSandbox(buildModalDom);

T2.T.addDepositoAddedCode('MAT000');

const marker = { sessionMarked: new Set() };
const scan = await T2.T.markVisibleRowsInScope(T2.dom.dialog, 3, marker);

assert.deepEqual(Array.from(marker.sessionMarked).sort(), ['MAT001', 'ORS-4840']);
assert.equal(scan.marked, 2);
assert.equal(scan.disabled, 1);
assert.equal(T2.dom.rows.find(r => r.children[2].innerText === 'MAT001').children[1].children[0].checked, true);

const scanAgain = await T2.T.markVisibleRowsInScope(T2.dom.dialog, 3, marker);
assert.equal(scanAgain.marked, 0);
assert.deepEqual(Array.from(marker.sessionMarked).sort(), ['MAT001', 'ORS-4840']);

assert.ok(T2.T.findCarregarMaisButton(T2.dom.dialog));
assert.equal(T2.T.findCarregarMaisButton(T2.dom.dialog) === T2.dom.selfButton, false);

T2.T.restartDepositoAutomation();
assert.deepEqual(T2.T.getDepositoState().added, []);

console.log('OK   depósito: marcação, dedupe e botão Carregar mais');



/* ---------- fluxo completo: lote -> adicionar -> carregar mais -> lote ---------- */

function buildCycleDom() {

    const body = el('body');

    const insumoBtn = el('button', 'ADICIONAR INSUMO');
    body.appendChild(insumoBtn);

    const overlay = el('div', undefined, 'modal-overlay');
    /* no ERP real a modal começa FECHADA: a 1ª sessão também
       precisa clicar em ADICIONAR INSUMO para abri-la */
    overlay.style.display = 'none';

    const dialog = el('div', undefined, 'modal-content');
    dialog.setAttribute('role', 'dialog');

    const header = el('div', undefined, 'modal-header');
    header.appendChild(el('h5', 'ADICIONAR INSUMO'));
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

    const batchName = i => `MAT2${String(i).padStart(2, '0')}`;

    for (let i = 0; i < 10; i++)
        addRow(batchName(i));

    const clicks = { carregar: 0, commit: 0, reopen: 0 };

    const carregar = el('button', 'Carregar mais');

    carregar.onClick = () => {

        clicks.carregar++;

        if (clicks.carregar === 1) {

            for (let i = 10; i < 20; i++)
                addRow(batchName(i));

            /*
             * Os itens 10-19 são os ÚLTIMOS da lista: no ERP
             * real o "Carregar mais" desabilita ao esgotar
             * as páginas. Sem isso o fluxo faria uma sessão
             * extra só para confirmar o fim.
             */
            carregar.disabled = true;
            carregar.setAttribute('disabled', 'disabled');
            carregar.classList.add('Mui-disabled');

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
    body.innerText = 'Depósito de insumos';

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


const T5 = runInFreshSandbox(buildCycleDom);

await T5.T.runDepositoAddAll();

const state5 = T5.T.getDepositoState();

assert.equal(state5.batches, 2);
assert.deepEqual(
    state5.added.slice(0, 10),
    ['MAT200', 'MAT201', 'MAT202', 'MAT203', 'MAT204', 'MAT205', 'MAT206', 'MAT207', 'MAT208', 'MAT209']
);
assert.deepEqual(
    state5.added.slice(10, 20),
    ['MAT210', 'MAT211', 'MAT212', 'MAT213', 'MAT214', 'MAT215', 'MAT216', 'MAT217', 'MAT218', 'MAT219']
);
assert.equal(state5.added.length, 20);
assert.equal(new Set(state5.added).size, 20);
assert.equal(state5.phase, 'added');
assert.equal(T5.dom.clicks.commit, 2);
assert.ok(T5.dom.carregar.disabled);
assert.equal(T5.dom.clicks.reopen, 2);

console.log('OK   depósito: ciclo adicionar/fechar modal/reabrir/carregar mais sem duplicar item');


/*
 * Última remessa PARCIAL: 12 itens >>> lote 1 (10) e
 * lote 2 (2) com "Carregar mais" desabilitado — o 2º
 * lote TEM que ser confirmado antes de encerrar.
 */
function buildPartialDom() {

    const body = el('body');

    const insumoBtn = el('button', 'ADICIONAR INSUMO');
    body.appendChild(insumoBtn);

    const overlay = el('div', undefined, 'modal-overlay');
    /* no ERP real a modal começa FECHADA */
    overlay.style.display = 'none';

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
        addRow(`MAT3${String(i).padStart(2, '0')}`);

    const clicks = { carregar: 0, commit: 0, reopen: 0 };

    const carregar = el('button', 'Carregar mais');

    carregar.onClick = () => {

        clicks.carregar++;

        if (clicks.carregar === 1) {

            addRow('MAT310');
            addRow('MAT311');

            carregar.disabled = true;
            carregar.setAttribute('disabled', 'disabled');
            carregar.classList.add('Mui-disabled');

            return;
        }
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

        overlay.style.display = 'none';
    };

    footer.appendChild(commit);
    dialog.appendChild(footer);

    insumoBtn.onClick = () => {
        clicks.reopen++;
        overlay.style.display = 'block';
    };

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Depósito de insumos';

    return { body, overlay, dialog, commit, carregar, insumoBtn, clicks };
}


const T7 = runInFreshSandbox(buildPartialDom);

await T7.T.runDepositoAddAll();

const state7 = T7.T.getDepositoState();

assert.equal(state7.added.length, 12);
assert.equal(state7.batches, 2);
assert.equal(T7.dom.clicks.commit, 2);
assert.equal(T7.dom.clicks.carregar, 1);
assert.ok(T7.dom.carregar.disabled);
assert.equal(state7.phase, 'added');

console.log('OK   depósito: última remessa parcial é confirmada antes de encerrar');


/*
 * REGRESSÃO: no ERP, o checkbox do item é atualizado com
 * ATRASO (React). Marcava-se a linha, a verificação sincrona
 * dava "não foi possível marcar", o fluxo clicava "Carregar
 * mais" à toa e — no fim da lista — ENCERRAVA com itens
 * esquecidos (log: MAT285/MAT167, 50 de 52).
 */
function buildAsyncMarkDom(rowCodes, options = {}) {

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

    const limit = options.batchSize || 10;

    const addRow = code => {

        const row = el('tr');

        const cell = el('td');
        const box = el('input');
        box.setAttribute('type', 'checkbox');
        box.onClick = () => {
            /* ERP reflete a marcação só depois de um instante */
            setTimeout(() => { box.checked = true; }, options.flipDelay ?? 250);
        };
        cell.appendChild(box);
        row.appendChild(cell);

        row.appendChild(el('td', code));

        tbody.appendChild(row);
    };

    rowCodes
        .slice(0, limit)
        .forEach(addRow);

    const clicks = { carregar: 0, commit: 0, reopen: 0 };

    let carregar = null;

    if (options.carregar) {

        carregar = el('button', 'Carregar mais');

        carregar.onClick = () => {

            clicks.carregar++;

            rowCodes.slice(limit).forEach(addRow);
        };

        dialog.appendChild(carregar);
    }

    const footer = el('div', undefined, 'modal-footer');
    const commit = el('button', `ADICIONAR (${rowCodes.length})`);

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

        if (options.disableCarregarOnCommit && carregar) {
            carregar.disabled = true;
            carregar.setAttribute('disabled', 'disabled');
            carregar.classList.add('Mui-disabled');
        }

        /* no ERP real a modal fecha sozinha após ADICIONAR */
        overlay.style.display = 'none';
    };

    footer.appendChild(commit);
    dialog.appendChild(footer);

    insumoBtn.onClick = () => {
        clicks.reopen++;
        overlay.style.display = 'block';
    };

    overlay.appendChild(dialog);
    body.appendChild(overlay);
    body.innerText = 'Depósito de insumos';

    return { body, overlay, dialog, commit, carregar, insumoBtn, clicks };
}


/* T8a — o scanner marca checkbox com atualização atrasada e NÃO conta como falha */

const T8A = runInFreshSandbox(() => buildAsyncMarkDom(['MAT900', 'MAT901', 'MAT902']));

const marker8 = { sessionMarked: new Set() };

const scan8 = await T8A.T.markVisibleRowsInScope(T8A.dom.dialog, 3, marker8);

assert.equal(scan8.marked, 3);
assert.equal(scan8.pending, 0);
assert.deepEqual(
    Array.from(marker8.sessionMarked).sort(),
    ['MAT900', 'MAT901', 'MAT902']
);
assert.ok(
    T8A.dom.dialog.querySelectorAll('input[type="checkbox"]').every(box => box.checked)
);

const scan8Again = await T8A.T.markVisibleRowsInScope(T8A.dom.dialog, 3, marker8);
assert.equal(scan8Again.marked, 0);

console.log('OK   depósito: marcação confirma clique mesmo com checkbox atrasado (sem falha falsa)');


/* T8b — reproduz o log: 2 itens no fim (MAT285/MAT167), SEM "Carregar mais".
 * Antes, o lote saía vazio e o fluxo encerrava deixando os itens para trás. */

const T8B = runInFreshSandbox(() => buildAsyncMarkDom(['MAT285', 'MAT167']));

await T8B.T.runDepositoAddAll();

const state8b = T8B.T.getDepositoState();

assert.equal(state8b.added.length, 2);
assert.deepEqual(state8b.added.slice().sort(), ['MAT167', 'MAT285']);
assert.equal(state8b.batches, 1);
assert.equal(state8b.phase, 'added');
assert.equal(T8B.dom.clicks.commit, 1);

console.log('OK   depósito: fim da lista (sem "Carregar mais") não abandona os últimos itens');


/* T8c — 10 itens com checkbox atrasado: o lote fecha na página 1,
 * SEM o clique desnecessário em "Carregar mais" (log: sessões duplas). */

const T8C = runInFreshSandbox(() => buildAsyncMarkDom(
    ['MAT400', 'MAT401', 'MAT402', 'MAT403', 'MAT404', 'MAT405', 'MAT406', 'MAT407', 'MAT408', 'MAT409'],
    { carregar: true, disableCarregarOnCommit: true }
));

await T8C.T.runDepositoAddAll();

const state8c = T8C.T.getDepositoState();

assert.equal(state8c.added.length, 10);
assert.equal(state8c.batches, 1);
assert.equal(state8c.phase, 'added');
assert.equal(T8C.dom.clicks.commit, 1);
assert.equal(T8C.dom.clicks.carregar, 0);

console.log('OK   depósito: lote completo na página 1 não clica "Carregar mais" à toa');


/* ---------- leitura de estoque + preenchimento ---------- */

function buildFillDom() {

    const body = el('body');

    const table = el('table');

    const thead = el('thead');
    const headRow = el('tr');
    ['Código', 'Descrição', 'Estoque', 'Qtde', 'Etapa Apropriada'].forEach(text => {
        headRow.appendChild(el('th', text));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');

    const makeSplitRow = (code, stockText) => {

        const row = el('tr');

        row.appendChild(el('td', code));
        row.appendChild(el('td', `Item ${code}`));
        row.appendChild(el('td', stockText));

        const qtyCell = el('td');
        const input = el('input');
        input.setAttribute('name', 'quantidade');
        input.value = '';
        qtyCell.appendChild(input);
        row.appendChild(qtyCell);

        const etapaCell = el('td');
        const etapaInput = el('input');
        etapaInput.setAttribute('aria-label', 'Etapa Apropriada');
        etapaInput.value = '';
        etapaCell.appendChild(etapaInput);
        row.appendChild(etapaCell);

        tbody.appendChild(row);

        return { row, input, etapaInput };
    };

    const mat389 = makeSplitRow('MAT389', '398');
    const ors = makeSplitRow('ORS-4840', '2,5');
    const zero = makeSplitRow('SIN-00000414', '1');

    table.appendChild(tbody);
    body.appendChild(table);
    body.innerText = 'Depósito — itens da baixa';

    return { body, table, mat389, ors, zero };
}


const T3 = runInFreshSandbox(buildFillDom);

assert.equal(T3.T.findStockColumnIndex(T3.dom.table), 2);
assert.equal(T3.T.getQuantityColumnIndex(T3.dom.table), 3);
assert.ok(T3.T.findDepositoQuantityInput(T3.dom.mat389.row) === T3.dom.mat389.input);
assert.equal(T3.T.readStockFromRow(T3.dom.mat389.row), 398);
assert.equal(T3.T.readStockFromRow(T3.dom.ors.row), 2.5);

T3.T.setDepositoPercent(50);

T3.T.resetDepositoAdded();
T3.T.addDepositoAddedCode('MAT389');
T3.T.addDepositoAddedCode('ORS-4840');
T3.T.addDepositoAddedCode('SIN-00000414');

await T3.T.fillDepositoQuantities();

assert.equal(T3.dom.mat389.input.value, '199');
assert.equal(T3.dom.ors.input.value, '1');
assert.equal(T3.dom.zero.input.value, '');
assert.equal(T3.dom.mat389.etapaInput.value, '');
assert.equal(T3.dom.ors.etapaInput.value, '');

const state3 = T3.T.getDepositoState();
assert.equal(state3.phase, 'filled');
assert.equal(state3.fills.MAT389.quantity, 199);
assert.equal(state3.fills.MAT389.stock, '398');
assert.equal(state3.fills['ORS-4840'].quantity, 1);
assert.equal(state3.fills.MAT389.percent, 50);

console.log('OK   depósito: preenchimento das baixas por % do estoque');


/* ---------- qtde identificada pela COLUNA do cabecalho ---------- */

function buildColumnDom() {

    const body = el('body');

    const table = el('table');

    const thead = el('thead');
    const headRow = el('tr');
    ['Código', 'Descrição', 'Estoque', 'Etapa Apropriada', 'Qtde'].forEach(text => {
        headRow.appendChild(el('th', text));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');

    const row = el('tr');

    row.appendChild(el('td', 'MAT389'));
    row.appendChild(el('td', 'Item MAT389'));
    row.appendChild(el('td', '100'));

    const etapaCell = el('td');
    const etapaInput = el('input');
    etapaInput.id = 'field_etapa_prompt';
    etapaInput.value = '';
    etapaCell.appendChild(etapaInput);
    row.appendChild(etapaCell);

    const qtyCell = el('td');
    const qtyInput = el('input');
    qtyInput.id = 'field_digits_qtdx';
    qtyInput.setAttribute('name', 'digits_apropriada');
    qtyInput.value = '';
    qtyCell.appendChild(qtyInput);
    row.appendChild(qtyCell);

    tbody.appendChild(row);
    table.appendChild(tbody);
    body.appendChild(table);
    body.innerText = 'Depósito — itens da baixa';

    return { body, table, row, etapaInput, qtyInput };
}


const T6 = runInFreshSandbox(buildColumnDom);

assert.equal(T6.T.getQuantityColumnIndex(T6.dom.table), 4);
assert.ok(T6.T.findDepositoQuantityInput(T6.dom.row) === T6.dom.qtyInput);

T6.T.setDepositoPercent(10);
T6.T.addDepositoAddedCode('MAT389');

await T6.T.fillDepositoQuantities();

assert.equal(T6.dom.qtyInput.value, '10');
assert.equal(T6.dom.etapaInput.value, '');

console.log('OK   depósito: campo da coluna Qtde usado mesmo sem pista no campo');


/* ---------- fallback de estoque (sem thead) ---------- */

function buildFallbackDom() {

    const body = el('body');

    const table = el('table');
    const tbody = el('tbody');

    const row = el('tr');
    row.appendChild(el('td', 'MAT777'));
    row.appendChild(el('td', 'Item MAT777'));
    row.appendChild(el('td', 'Saldo: 12'));
    const qtyCell = el('td');
    const input = el('input');
    input.setAttribute('name', 'quantidade');
    qtyCell.appendChild(input);
    row.appendChild(qtyCell);

    tbody.appendChild(row);
    table.appendChild(tbody);
    body.appendChild(table);
    body.innerText = 'Depósito';

    return { body, table, row, input };
}


const T4 = runInFreshSandbox(buildFallbackDom);

assert.equal(T4.T.findStockColumnIndex(T4.dom.table), -1);
assert.equal(T4.T.readStockFromRow(T4.dom.row), 12);
assert.equal(T4.T.normalizeDepositoCode('MAT777'), 'MAT777');
assert.equal(T4.T.findDepositoRow('MAT777'), T4.dom.row);

console.log('OK   depósito: fallback de estoque por texto da linha');


/* ---------- botão "Carregar +" em variantes reais ---------- */

/* o ERP renderiza "Carregue+"/"Carregar +" — o detector antigo
 * (carreg[ae]r\s*(mais|itens|\+)) não achava nada e o fluxo
 * desistia de carregar sem avisar. */
const T10 = runInFreshSandbox(() => {

    const body = el('body');

    const carreguePlus = el('button', 'Carregue+');
    body.appendChild(carreguePlus);

    const carregarEspaco = el('a', 'Carregar +');
    body.appendChild(carregarEspaco);

    const botAleatorio = el('button', 'Confirmar saída');
    body.appendChild(botAleatorio);

    return { body, carreguePlus, carregarEspaco, botAleatorio };
});

assert.ok(T10.T.findCarregarMaisButton(T10.dom.body));
assert.equal(T10.T.findCarregarMaisButton(T10.dom.body), T10.dom.carreguePlus);

console.log('OK   depósito: "Carregue+"/"Carregar +" são reconhecidos pelos seletores');


/* ---------- PREENCHER BAIXA com a lista paginada (Carregar +) ---------- */

/*
 * O Mais Controle NÃO carrega todos os insumos de uma vez:
 * a lista de baixa vem em páginas de 10, com "Carregar +"
 * que vai desabilitando quando tudo já está na tela.
 *
 * Antes, o preenchimento rodava só sobre a 1ª página:
 * o resto ficava "linha não encontrada".
 */
function buildFillPaginationDom(options = {}) {

    const body = el('body');

    const overlay = el('div', undefined, 'drawer-content');
    overlay.setAttribute('role', 'dialog');
    overlay.style.display = 'block';

    const table = el('table');

    const thead = el('thead');
    const headRow = el('tr');
    ['Código', 'Descrição', 'Estoque', 'Qtde'].forEach(text => {
        headRow.appendChild(el('th', text));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');
    table.appendChild(tbody);

    const addFillRow = code => {

        const row = el('tr');

        row.appendChild(el('td', code));
        row.appendChild(el('td', `Item ${code}`));
        row.appendChild(el('td', '100'));

        const qtyCell = el('td');
        const input = el('input');
        input.setAttribute('name', 'quantidade');
        input.value = '';
        qtyCell.appendChild(input);
        row.appendChild(qtyCell);

        tbody.appendChild(row);

        return { row, input };
    };

    const inputs = {};

    const addPageRows = page => {

        for (let i = page * 10; i < (page + 1) * 10; i++) {

            const code = `MAT2${String(i).padStart(2, '0')}`;

            if (inputs[code])
                continue;

            inputs[code] = addFillRow(code).input;
        }
    };

    const clicks = { carregar: 0 };

    const carregar = el('button', 'Carregar mais');

    const totalPages = options.totalPages ?? 3;

    carregar.onClick = () => {

        clicks.carregar++;

        addPageRows(clicks.carregar);

        if (clicks.carregar >= totalPages - 1) {

            carregar.disabled = true;
            carregar.setAttribute('disabled', 'disabled');
            carregar.classList.add('Mui-disabled');
        }
    };

    addPageRows(0);

    overlay.appendChild(carregar);
    overlay.appendChild(table);
    body.appendChild(overlay);
    body.innerText = 'Depósito — itens da baixa';

    return { body, overlay, table, carregar, inputs, clicks };
}


const T11 = runInFreshSandbox(buildFillPaginationDom);

T11.T.setDepositoPercent(50);
T11.T.resetDepositoAdded();

for (let i = 0; i < 30; i++)
    T11.T.addDepositoAddedCode(`MAT2${String(i).padStart(2, '0')}`);

await T11.T.fillDepositoQuantities();

for (const [code, input] of Object.entries(T11.dom.inputs)) {

    assert.equal(
        input.value,
        '50',
        `${code} deveria ter sido preenchido com 50 (100 × 50%)`
    );
}

assert.equal(
    Object.keys(T11.T.getDepositoState().fills).length,
    30
);

console.log('OK   depósito: PREENCHER BAIXA carrega página por página (Carregar +) antes de preencher');


/* ---------- fim da lista DESABILITADO não trava o preenchimento ---------- */

const T12 = runInFreshSandbox(buildFillPaginationDom);

T12.dom.carregar.disabled = true;
T12.dom.carregar.setAttribute('disabled', 'disabled');
T12.dom.carregar.classList.add('Mui-disabled');

T12.T.setDepositoPercent(50);
T12.T.resetDepositoAdded();

Object.keys(T12.dom.inputs).forEach(code => T12.T.addDepositoAddedCode(code));

/* código que o usuário diz que "some" da lista */
T12.T.addDepositoAddedCode('MAT999');

await T12.T.fillDepositoQuantities();

for (const [code, input] of Object.entries(T12.dom.inputs))
    assert.equal(input.value, '50');

assert.equal(T12.dom.clicks.carregar, 0);

const state12 = T12.T.getDepositoState();

assert.equal(Object.keys(state12.fills).length, 10);
assert.equal(state12.fills.MAT999, undefined);

console.log('OK   depósito: botão "Carregar +" desabilitado encerra a busca (sem travar) e reporta o item ausente');


/* ---------- botão "Carregar [+]" com o + como ÍCONE SVG ---------- */

/*
 * No ERP real, o botão da LISTA DE BAIXA é
 * "Carregar <svg data-testid="AddIcon">": o "+" é um
 * ÍCONE, não texto — o texto visível fica só "carregar".
 * O detector antigo exigia "mais"/"+" em TEXTO e nunca o
 * achava: o preenchimento rodava só sobre a 1ª página
 * (log 08:36, 18× "não está na lista mesmo com a lista
 * completa").
 */
const T13 = runInFreshSandbox(() => {

    const body = el('body');

    const iconPlus = el('button', 'Carregar ');

    const icon = el('svg');
    icon.setAttribute('data-testid', 'AddIcon');
    iconPlus.appendChild(icon);

    body.appendChild(iconPlus);

    const carregarArquivo = el('button', 'Carregar arquivo');
    body.appendChild(carregarArquivo);

    return { body, iconPlus, carregarArquivo };
});

assert.ok(T13.T.findCarregarMaisButton(T13.dom.body));
assert.equal(T13.T.findCarregarMaisButton(T13.dom.body), T13.dom.iconPlus);

console.log('OK   depósito: "Carregar [+ícone AddIcon]" é reconhecido e "Carregar arquivo" não');


/* ---------- PREENCHER BAIXA com o botão REAL "Carregar [+ícone]" ---------- */

const T14 = runInFreshSandbox(buildFillPaginationDom);

/* versão real do ERP: texto "Carregar" + o "+" como SVG AddIcon */
T14.dom.carregar.innerText = 'Carregar';
const addIcon14 = el('svg');
addIcon14.setAttribute('data-testid', 'AddIcon');
T14.dom.carregar.appendChild(addIcon14);

T14.T.setDepositoPercent(50);
T14.T.resetDepositoAdded();

for (let i = 0; i < 30; i++)
    T14.T.addDepositoAddedCode(`MAT2${String(i).padStart(2, '0')}`);

await T14.T.fillDepositoQuantities();

for (const [code, input] of Object.entries(T14.dom.inputs))
    assert.equal(
        input.value,
        '50',
        `${code} deveria ter sido preenchido com o botão de ícone real`
    );

assert.equal(Object.keys(T14.T.getDepositoState().fills).length, 30);

console.log('OK   depósito: PREENCHER BAIXA reconhece o "Carregar [+ícone]" real e carrega todas as páginas');


console.log('OK   depósito: todos os testes de baixa por % passaram');
