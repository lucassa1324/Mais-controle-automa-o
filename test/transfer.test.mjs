/*
 * Teste da tela de TRANSFERENCIA nova (rota por hash):
 * https://acessar.maiscontroleerp.com.br/#/app/inventories/transfer/new
 *
 * O que e garantido aqui:
 *  - a rota hash /app/inventories/transfer e detectada;
 *  - o botao "Ordenar por Nome (A-Z)" aparece na tabela
 *    de itens MESMO quando as linhas nao tem codigo MAT;
 *  - ordenar A-Z / Z-A funciona e o indice (1,2,3...)
 *    e regravado por posicao (nao viaja com o material);
 *  - tabelas com MAT continuam ordenando pelo nome
 *    depois do codigo;
 *  - a tela de SAIDA (#/app/inventories/exit) continua
 *    sem nenhum chrome.
 */
import esbuild from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import { el, makeSandbox } from './mock-dom.mjs';

const BASE = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
    .replace(/\\/g, '/');
const TMP = path.join(os.tmpdir(), 'mais-controle-transfer');

fs.mkdirSync(TMP, { recursive: true });

/* ================= entrada ================= */
const ENTRY = path.join(TMP, 'transfer-entry.js');
fs.writeFileSync(ENTRY, `
import { isTransferenciaScreen, isTransferenciaPage, isDepositoExitScreen } from ${JSON.stringify(`${BASE}/src/pages.js`)};
import { getRelevantTables, getBodyRows, getNameForRow, sortTable, setupSortingAndIndexes, addSortButton } from ${JSON.stringify(`${BASE}/src/tables.js`)};
import { appState } from ${JSON.stringify(`${BASE}/src/state.js`)};
export { isTransferenciaScreen, isTransferenciaPage, isDepositoExitScreen, getRelevantTables, getBodyRows, getNameForRow, sortTable, setupSortingAndIndexes, addSortButton, appState };
`, 'utf8');

const OUT = path.join(TMP, 'b-transfer.js');
await esbuild.build({
    bundle: true, format: 'iife', globalName: '__EXPORTS',
    target: ['chrome100'], charset: 'utf8', legalComments: 'none', logLevel: 'error',
    entryPoints: [ENTRY], outfile: OUT
});

/* ================= DOM ================= */

/*
 * Tabela de itens SEM codigo MAT, como pode acontecer
 * na tela /app/inventories/transfer/new.
 */
function buildTabelaSemMat(body) {
    const card = el('div', undefined, 'card');
    card.appendChild(el('h2', 'Itens para transferir'));

    const table = el('table');
    const thead = el('thead');
    const htr = el('tr');
    htr.appendChild(el('th', 'Item'));
    htr.appendChild(el('th', 'Qtde a Transferir'));
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = el('tbody');
    [
        ['Zinco Branco', '5'],
        ['Abraçadeira Nylon', '2'],
        ['Parafuso 10mm', '10']
    ].forEach(([nome, qtd]) => {
        const tr = el('tr');
        tr.appendChild(el('td', nome));
        tr.appendChild(el('td', qtd));
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    card.appendChild(table);
    body.appendChild(card);
    return table;
}

/* Tabela COM codigo MAT (formato classico). */
function buildTabelaComMat(body) {
    const card = el('div', undefined, 'card');
    const table = el('table');
    const thead = el('thead');
    const htr = el('tr');
    htr.appendChild(el('th', 'Item'));
    htr.appendChild(el('th', 'Qtde a Transferir'));
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = el('tbody');
    [
        ['MAT376 Manilha Media', '4'],
        ['MAT010 Parafuso 10mm', '3'],
        ['MAT301 Arruela', '7']
    ].forEach(([nome, qtd]) => {
        const tr = el('tr');
        tr.appendChild(el('td', nome));
        tr.appendChild(el('td', qtd));
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    card.appendChild(table);
    body.appendChild(card);
    return table;
}

function load(dom, options = {}) {
    const sb = makeSandbox(dom, options);
    vm.runInContext(fs.readFileSync(OUT, 'utf8'), sb, { filename: 'b-transfer.js' });
    return { T: sb.__EXPORTS, dom, sb };
}

const ordemNomes = (T, table) =>
    T.getBodyRows(table).map(row => row.children[1].innerText);

const ordemIndices = (T, table) =>
    T.getBodyRows(table).map(row => row.children[0].innerText);

/* ================= verificacoes ================= */
const checks = [];

function check(name, actual, expected) {
    checks.push({
        name,
        same: JSON.stringify(actual) === JSON.stringify(expected),
        actual,
        expected
    });
}

/* ---------- 1) DETECCAO DA ROTA HASH ---------- */
{
    const body = el('body');
    body.innerText = 'Transferencia';
    const { T } = load({ body }, { hash: '#/app/inventories/transfer/new' });

    check('Rota hash: isTransferenciaScreen() = true', T.isTransferenciaScreen(), true);
    check('Rota hash: isTransferenciaPage() = true (so pela URL)',
        T.isTransferenciaPage(), true);
}

{
    const body = el('body');
    body.innerText = 'Transferencia';
    const { T } = load({ body });

    check('Sem rota hash: isTransferenciaScreen() = false', T.isTransferenciaScreen(), false);
    check('Sem rota hash: isTransferenciaPage() = false', T.isTransferenciaPage(), false);
}

{
    const body = el('body');
    body.innerText = 'Saida de estoque';
    const { T } = load({ body }, { hash: '#/app/inventories/exit/new' });

    check('Rota exit: isTransferenciaScreen() = false', T.isTransferenciaScreen(), false);
    check('Rota exit: isDepositoExitScreen() = true', T.isDepositoExitScreen(), true);
}

/* ---------- 2) BOTAO DE ORDENAR SEM CODIGO MAT ---------- */
{
    const body = el('body');
    const table = buildTabelaSemMat(body);
    const { T } = load({ body }, { hash: '#/app/inventories/transfer/new' });

    T.appState.extensionEnabled = true;

    check('Sem MAT: tabela relevante pela rota de transferencia',
        T.getRelevantTables().includes(table), true);
    check('Sem MAT: linhas reconhecidas', T.getBodyRows(table).length, 3);

    T.setupSortingAndIndexes();

    const wrapper = table.previousElementSibling;
    const button = wrapper?.querySelector('.mc-sort-button');

    check('Sem MAT: botao de ordenar foi criado', !!button, true);
    check('Sem MAT: texto inicial A-Z',
        button?.innerText, '⇅ Ordenar por Nome (A-Z)');

    button?.click();

    check('Sem MAT: ordem alfabetica A-Z',
        ordemNomes(T, table),
        ['Abraçadeira Nylon', 'Parafuso 10mm', 'Zinco Branco']);
    check('Sem MAT: indice regravado por posicao', ordemIndices(T, table), ['1', '2', '3']);
    check('Sem MAT: botao alterna para Z-A',
        button?.innerText, '⇅ Ordenar por Nome (Z-A)');

    button?.click();

    check('Sem MAT: ordem alfabetica Z-A',
        ordemNomes(T, table),
        ['Zinco Branco', 'Parafuso 10mm', 'Abraçadeira Nylon']);
    check('Sem MAT: indice continua por posicao', ordemIndices(T, table), ['1', '2', '3']);
}

/* ---------- 3) REGRESSAO: TABELA COM MAT ---------- */
{
    const body = el('body');
    const table = buildTabelaComMat(body);
    const { T } = load({ body }, { hash: '#/app/inventories/transfer/new' });

    T.appState.extensionEnabled = true;
    T.setupSortingAndIndexes();

    T.sortTable(table, true);

    check('Com MAT: ordena pelo nome depois do codigo',
        ordemNomes(T, table),
        ['MAT301 Arruela', 'MAT376 Manilha Media', 'MAT010 Parafuso 10mm']);
    check('Com MAT: indice por posicao', ordemIndices(T, table), ['1', '2', '3']);
}

/* ---------- 3b) ESTRUTURA REAL DO ERP (MUI) ---------- */
{
    /*
     * Copia fiel do HTML capturado no dev tools da tela
     * #/app/inventories/transfer/new:
     *  - colunas: Codigo | Materiais/Outros | Saldo atual |
     *    Qtde a transferir (input) | Custo medio | Custo total | excluir
     *  - codigo e nome em CELULAS SEPARADAS;
     *  - linhas em ordem NAO alfabetica no DOM.
     */
    const body = el('body');

    const container = el('div', undefined, 'MuiTableContainer-root');
    const table = el('table', undefined, 'MuiTable-root MuiTable-stickyHeader');
    const thead = el('thead', undefined, 'MuiTableHead-root');
    const htr = el('tr', undefined, 'MuiTableRow-root MuiTableRow-head');
    ['Código', 'Materiais/Outros', 'Saldo atual', 'Qtde a transferir', 'Custo médio', 'Custo total']
        .forEach(h => htr.appendChild(el('th', h, 'MuiTableCell-root MuiTableCell-head')));
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = el('tbody', undefined, 'MuiTableBody-root');

    const LINHAS = [
        ['MAT049', "Caixa dágua 10.000 L (RESERVATORIO EM POLIESTER, 10000 LITROS, COM TAMPA) - UN", '28', 'R$ 3.237,76', 'R$ 0,00'],
        ['MAT012', 'Arame farpado 500m (ARAME FARPADO GALVANIZADO, 16 BWG (1,65 MM), CLASSE 250) - M', '31.548', 'R$ 0,57', 'R$ 0,00'],
        ['MAT051', "Caixa dágua 5.000 L (RESERVATORIO EM POLIESTER, 5000 LITROS, COM TAMPA) - UN", '27', 'R$ 1.775,50', 'R$ 0,00'],
        ['MAT015', 'Argamassa(ARGAMASSA COLANTE AC II) - UN', '85', 'R$ 11,96', 'R$ 0,00'],
        ['MAT013', 'Arame galvanizado (ARAME GALVANIZADO 18 BWG, D = 1,24 MM) - KG', '170', 'R$ 9,44', 'R$ 0,00']
    ];

    LINHAS.forEach(([code, nome, saldo, medio, total]) => {
        const tr = el('tr', undefined, 'MuiTableRow-root');

        tr.appendChild(el('td', code, 'MuiTableCell-root MuiTableCell-body'));
        tr.appendChild(el('td', nome, 'MuiTableCell-root MuiTableCell-body'));
        tr.appendChild(el('td', saldo, 'MuiTableCell-root MuiTableCell-body'));

        const tdInput = el('td', undefined, 'MuiTableCell-root MuiTableCell-body');
        const form = el('div', undefined, 'MuiFormControl-root MuiTextField-root');
        const base = el('div', undefined, 'MuiInputBase-root MuiOutlinedInput-root');
        const input = el('input');
        input.setAttribute('type', 'text');
        input.value = '0';
        base.appendChild(input);
        form.appendChild(base);
        tdInput.appendChild(form);
        tr.appendChild(tdInput);

        tr.appendChild(el('td', medio, 'MuiTableCell-root MuiTableCell-body'));
        tr.appendChild(el('td', total, 'MuiTableCell-root MuiTableCell-body'));

        const tdDelete = el('td', undefined, 'MuiTableCell-root MuiTableCell-body');
        const del = el('button', undefined, 'MuiButtonBase-root MuiIconButton-root');
        tdDelete.appendChild(del);
        tr.appendChild(tdDelete);

        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    container.appendChild(table);
    body.appendChild(container);

    const codigosNaTela = T => T.getBodyRows(table)
        .map(row => (row.innerText.match(/MAT\d+/) || [null])[0]);

    const { T } = load({ body }, { hash: '#/app/inventories/transfer/new' });

    T.appState.extensionEnabled = true;

    check('ERP real: tabela encontrada', T.getRelevantTables().includes(table), true);
    check('ERP real: 5 linhas', T.getBodyRows(table).length, 5);

    T.setupSortingAndIndexes();

    /* tabela vive dentro do container MUI: o botao
       fica ANTES do container (fora do re-render) */
    const wrapper = container.previousElementSibling;
    const button = wrapper?.querySelector('.mc-sort-button');

    check('ERP real: botao de ordenar criado', !!button, true);
    check('ERP real: botao fora do container MUI',
        wrapper && !container.contains(wrapper), true);

    button?.click();

    check('ERP real: ordem alfabetica pelo nome (A-Z)',
        codigosNaTela(T),
        ['MAT012', 'MAT013', 'MAT015', 'MAT049', 'MAT051']);
    check('ERP real: indice por posicao', ordemIndices(T, table), ['1', '2', '3', '4', '5']);

    button?.click();

    check('ERP real: ordem Z-A',
        codigosNaTela(T),
        ['MAT051', 'MAT049', 'MAT015', 'MAT013', 'MAT012']);

    /* auto-reparo: React remove o wrapper num re-render,
       a flag mcSortButtonAdded continua no <table> */
    wrapper.remove();

    T.setupSortingAndIndexes();

    const healed = container.previousElementSibling?.querySelector('.mc-sort-button');

    check('ERP real: botao recriado apos o React remover (auto-reparo)',
        !!healed, true);
}

/* ---------- 3c) TELA INTEIRA COMO DIALOG MUI ---------- */
{
    /*
     * Na rota #/app/inventories/transfer/new a tela inteira
     * e um dialog MUI full-screen — a tabela de itens vive
     * DENTRO de um dialog sem ser a modal de busca.
     * O chrome precisa ser permitido ali.
     */
    const body = el('body');

    const overlay = el('div', undefined, 'MuiDialog-root');
    overlay.style.position = 'fixed';

    const dialogContainer = el('div', undefined, 'MuiDialog-container');
    const paper = el('div', undefined, 'MuiPaper-root MuiDialog-paper');
    paper.setAttribute('role', 'dialog');

    paper.appendChild(el('h2', 'Nova transferência', 'MuiDialogTitle-root'));

    const pageCard = el('div', undefined, 'card');
    const table = buildTabelaComMat(pageCard);
    paper.appendChild(pageCard);

    dialogContainer.appendChild(paper);
    overlay.appendChild(dialogContainer);
    body.appendChild(overlay);

    const { T } = load({ body }, { hash: '#/app/inventories/transfer/new' });

    T.appState.extensionEnabled = true;
    T.setupSortingAndIndexes();

    const wrapper = table.previousElementSibling;
    const button = wrapper?.querySelector('.mc-sort-button');

    check('Dialog full-screen: botao criado na tela de transferencia', !!button, true);

    button?.click();

    check('Dialog full-screen: ordena A-Z',
        T.getBodyRows(table).map(row => row.children[1].innerText),
        ['MAT301 Arruela', 'MAT376 Manilha Media', 'MAT010 Parafuso 10mm']);
}

/* ---------- 3d) MODAL "ADICIONAR INSUMO" CONTINUA BLOQUEADA ---------- */
{
    const body = el('body');

    const overlay = el('div', undefined, 'MuiModal-root MuiDialog-root');
    overlay.style.position = 'fixed';

    const paper = el('div', undefined, 'MuiPaper-root MuiDialog-paper');
    paper.setAttribute('role', 'dialog');

    const title = el('h2', undefined, 'MuiDialogTitle-root');
    title.id = 'supplies-dialog';
    title.appendChild(el('span', 'Adicionar Insumo'));
    paper.appendChild(title);

    const search = el('input');
    search.id = 'keyword';
    search.setAttribute('name', 'keyword');
    paper.appendChild(search);

    const table = buildTabelaComMat(body);
    paper.appendChild(table);

    overlay.appendChild(paper);
    body.appendChild(overlay);

    const { T } = load({ body }, { hash: '#/app/inventories/transfer/new' });

    T.appState.extensionEnabled = true;
    T.setupSortingAndIndexes();

    const wrapper = table.previousElementSibling;

    check('Modal Adicionar Insumo: SEM botao de ordenar',
        !!(wrapper?.querySelector?.('.mc-sort-button')), false);
    check('Modal Adicionar Insumo: tabela sem coluna de indice',
        !table.querySelector('.mc-index-header'), true);
}

/* ---------- 3e) DIALOG FORA DA TRANSFERENCIA CONTINUA BLOQUEADO ---------- */
{
    const body = el('body');

    const overlay = el('div', undefined, 'MuiDialog-root');
    overlay.style.position = 'fixed';

    const paper = el('div', undefined, 'MuiPaper-root MuiDialog-paper');
    paper.setAttribute('role', 'dialog');
    paper.appendChild(el('h2', 'Adicionar item'));

    const pageCard = el('div', undefined, 'card');
    const table = buildTabelaComMat(pageCard);
    paper.appendChild(pageCard);

    overlay.appendChild(paper);
    body.appendChild(overlay);

    const { T } = load({ body });

    T.appState.extensionEnabled = true;
    T.setupSortingAndIndexes();

    const wrapper = table.previousElementSibling;

    check('Dialog sem rota transfer: SEM botao de ordenar',
        !!(wrapper?.querySelector?.('.mc-sort-button')), false);
}

/* ---------- 4) ROTA EXIT CONTINUA SEM CHROME ---------- */
{
    const body = el('body');
    const table = buildTabelaComMat(body);
    const { T } = load({ body }, { hash: '#/app/inventories/exit/new' });

    T.appState.extensionEnabled = true;
    T.setupSortingAndIndexes();

    const wrapper = table.previousElementSibling;
    check('Rota exit: sem botao de ordenar',
        !!(wrapper?.querySelector?.('.mc-sort-button')), false);
}

/* ================= resultado ================= */
let fail = 0;
for (const c of checks) {
    if (!c.same) fail++;
    console.log(`${c.same ? 'OK   ' : 'FALHA'} ${c.name}`);
    if (!c.same) {
        console.log('   esperado:', JSON.stringify(c.expected));
        console.log('   obtido  :', JSON.stringify(c.actual));
    }
}
console.log(`\n${checks.length - fail}/${checks.length} verificacoes de transferencia OK`);
process.exit(fail ? 1 : 0);
