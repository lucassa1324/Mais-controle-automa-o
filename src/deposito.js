/* =========================================================
   BAIXA POR DEPOSITO (marcar tudo + calcular % do estoque)
   ========================================================= */

import { BATCH_SIZE, ERP } from './config'
import { appState, registerControls } from './state'
import { addDepositoLog, setDepositoMessage, showToast, updatePanel } from './panel'
import { addDepositoAddedCode, getDepositoState, resetDepositoAdded, saveDepositoState } from './storage'
import { controlledSleep } from './control'
import { cleanText, normalizeMatCode, parseQuantity, sleep } from './utils'
import { fillReactInput } from './erp'
import { setInputValue } from './preencher'
import {
    getAdicionarButton,
    getAdicionarInsumoButton,
    getAdicionarInsumoModal,
    getAdicionarInsumoSearchInput,
    isAdicionarInsumoPage,
    isElementEnabled,
    isInsideDialogContainer,
    isReallyVisible
} from './pages'


export const DEPOSITO_SELECTORS = {

    batchSize: 10,

    buttonSelector: [
        'button',
        'a',
        '[role="button"]',
        'input[type="button"]',
        'input[type="submit"]'
    ],

    carregarMaisTexts: [
        'carregar mais',
        'carregar\u00a0mais',
        'carregar +',
        'carregar+',
        'carregue mais',
        'carregue\u00a0mais',
        'carregue +',
        'carregue+',
        'carregue + itens',
        'mostrar mais',
        'ver mais',
        'load more'
    ],

    /*
     * O ERP tambem renderiza "Carregar [+]" com o "+" como
     * ICONE SVG (AddIcon): o texto visivel do botao fica
     * apenas "carregar". Match EXATO — "Carregar arquivo"
     * e afins nao podem casar.
     */
    carregarMaisExactTexts: [
        'carregar',
        'carregue',
        'carrega'
    ],

    rowSelector: 'table tr, [role="row"]',

    checkboxSelector: [
        'input[type="checkbox"]',
        '[role="checkbox"]',
        '.MuiCheckbox-root input'
    ],

    quantityInput: [
        'input[name*="qtde"]',
        'input[id*="qtde"]',
        'input[placeholder*="qtde"]',
        'input[aria-label*="qtde"]',
        'input[name*="Qtde"]',
        'input[id*="Qtde"]',
        'input[placeholder*="Qtde"]',
        'input[aria-label*="Qtde"]',
        'input[name*="qtd"]',
        'input[id*="qtd"]',
        'input[placeholder*="qtd"]',
        'input[aria-label*="qtd"]',
        'input[name*="quant"]',
        'input[id*="quant"]',
        'input[placeholder*="quant"]',
        'input[aria-label*="quant"]',
        'input[name*="quantity"]',
        'input[id*="quantity"]',
        'input[placeholder*="quantity"]',
        'input[aria-label*="quantity"]'
    ],

    fillInputSelector: [
        'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="search"])',
        'textarea'
    ],

    stockCellSelectors: [
        '[data-mc-stock]',
        '[data-mc-estoque]'
    ],

    stockHeaderPattern: 'estoque|saldo|dispon'
};


export function configureDepositoSelectors(overrides) {

    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))
        return DEPOSITO_SELECTORS;

    Object.keys(overrides).forEach(key => {

        const value = overrides[key];

        if (value === undefined)
            return;

        if (Array.isArray(value)) {
            DEPOSITO_SELECTORS[key] = value.slice();
            return;
        }

        if (value && typeof value === 'object') {
            DEPOSITO_SELECTORS[key] = {
                ...(DEPOSITO_SELECTORS[key] || {}),
                ...value
            };
            return;
        }

        DEPOSITO_SELECTORS[key] = value;
    });

    return DEPOSITO_SELECTORS;
}


if (typeof window !== 'undefined') {
    window.MC_DEPOSITO_SELECTORS = DEPOSITO_SELECTORS;
    window.configureDepositoSelectors = configureDepositoSelectors;
}


const DEPOSITO_PERCENTS = [10, 25, 50, 75];

const MAX_SESSIONS = 500;

const MAX_LOAD_CLICKS = 400;

const MAX_SCAN_ROUNDS = 300;

/*
 * Ritmo (o ERP demora para acompanhar):
 */
const ROUND_GAP_MS = 400;

const CARREGAR_SETTLE_MS = 700;

const LIST_LOAD_GAP_MS = 600;

const MAX_LIST_LOAD_CLICKS = 100;


function queryAll(selectorOrList, root) {

    const scope = root || document;

    if (!scope || typeof scope.querySelectorAll !== 'function')
        return [];

    const selectors = Array.isArray(selectorOrList)
        ? selectorOrList
        : [selectorOrList];

    const result = [];

    for (const selector of selectors) {

        let found = [];

        try {
            found = Array.from(scope.querySelectorAll(selector));
        } catch (e) {
            found = [];
        }

        for (const element of found) {
            if (!result.includes(element))
                result.push(element);
        }
    }

    return result;
}


function getButtonText(element) {
    return cleanText(
        element?.innerText ||
        element?.textContent ||
        element?.value ||
        ''
    ).toLowerCase();
}


function isOwnUiElement(element) {

    try {
        return !!element?.closest?.('.mc-automation-ui');
    } catch (e) {
        return false;
    }
}


function fmtNumber(value) {
    return String(value ?? '').replace('.', ',');
}


export function normalizeDepositoCode(value) {

    const mat = normalizeMatCode(value);

    if (mat)
        return mat;

    const cleaned = cleanText(value).toUpperCase();

    if (!cleaned)
        return null;

    if (/\s/.test(cleaned))
        return null;

    if (cleaned.length < 4 || cleaned.length > 40)
        return null;

    if (!/\d/.test(cleaned))
        return null;

    if (!/^[A-Z0-9][A-Z0-9._\/-]*$/.test(cleaned))
        return null;

    return cleaned;
}


export function extractDepositoRowCode(row) {

    if (!row)
        return null;

    for (const cell of Array.from(row.children || [])) {

        const code = normalizeDepositoCode(
            cell?.innerText || cell?.textContent || ''
        );

        if (code)
            return code;
    }

    const match = String(
        row.innerText || row.textContent || ''
    )
        .toUpperCase()
        .match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/);

    return match ? normalizeDepositoCode(match[0]) : null;
}


/**
 * Quantidade de baixa: piso de (estoque x percentual).
 *
 * Ex.: estoque 11 com 50% -> 5 (nunca 6).
 * Float-safe: multiplica por 1e6 antes.
 */
export function computeDepositoQuantity(stock, percent) {

    const stockNumber = Number(stock);
    const percentNumber = Number(percent);

    if (
        !Number.isFinite(stockNumber) ||
        !Number.isFinite(percentNumber) ||
        stockNumber <= 0 ||
        percentNumber <= 0
    ) {
        return null;
    }

    const quantized =
        Math.round(stockNumber * 1e6);

    return Math.floor(
        (quantized * percentNumber) / 1e8
    );
}


function buildStockHeaderPattern() {

    try {
        return new RegExp(
            String(DEPOSITO_SELECTORS.stockHeaderPattern || ''),
            'i'
        );
    } catch (e) {
        return /estoque|saldo|dispon/i;
    }
}


export function findStockColumnIndex(table) {

    if (!table || typeof table.querySelectorAll !== 'function')
        return -1;

    const headers = Array.from(
        table.querySelectorAll('thead th')
    );

    if (!headers.length)
        return -1;

    const pattern = buildStockHeaderPattern();

    for (let i = 0; i < headers.length; i++) {

        const text = cleanText(
            headers[i]?.innerText || headers[i]?.textContent || ''
        );

        if (text && pattern.test(text))
            return i;
    }

    return -1;
}


function findStockCellFallback(row) {

    if (!row || !row.children)
        return null;

    const cells = Array.from(row.children);

    const numeric = [];

    let inputIndex = -1;

    cells.forEach((cell, index) => {

        if (
            inputIndex < 0 &&
            typeof cell.querySelector === 'function' &&
            cell.querySelector('input:not([type="checkbox"]):not([type="hidden"]), textarea')
        ) {
            inputIndex = index;
        }

        const text = cleanText(
            cell?.innerText || cell?.textContent || ''
        ).replace(/\s/g, '');

        if (!text)
            return;

        if (/[A-Za-z%$]/.test(text))
            return;

        if (!/^[+-]?\d[\d.,]*$/.test(text))
            return;

        numeric.push({ cell, index });
    });

    if (!numeric.length)
        return null;

    const before =
        inputIndex >= 0
            ? numeric.filter(entry => entry.index < inputIndex)
            : numeric;

    const pool =
        before.length
            ? before
            : numeric;

    return pool[pool.length - 1].cell;
}


function toStockNumber(value) {

    const parsed = parseQuantity(value);

    if (parsed === null || parsed === undefined)
        return null;

    const number = Number(parsed);

    return Number.isFinite(number) && number >= 0
        ? number
        : null;
}


export function readStockFromRow(row) {

    if (!row)
        return null;

    try {

        const hook = row?.dataset?.mcStockQuantity;

        if (hook !== undefined && hook !== null && String(hook) !== '') {

            const hooked =
                toStockNumber(hook);

            if (hooked !== null)
                return hooked;
        }

    } catch (e) { }

    for (const selector of DEPOSITO_SELECTORS.stockCellSelectors) {

        try {

            const cell = row.querySelector?.(selector);

            if (!cell)
                continue;

            const value = toStockNumber(cell.innerText || cell.textContent || '');

            if (value !== null)
                return value;

        } catch (e) { }
    }

    const table = row.closest?.('table');

    if (table) {

        const index = findStockColumnIndex(table);

        if (index >= 0) {

            const cells = Array.from(row.children || []);

            const value = toStockNumber(
                cells[index]?.innerText || cells[index]?.textContent || ''
            );

            if (value !== null)
                return value;
        }
    }

    try {

        const text = row?.innerText || row?.textContent || '';

        const match = String(text)
            .match(/(?:estoque|saldo|dispon)[^0-9-]{0,16}([+-]?\d+(?:[.,]\d+)?)/i);

        if (match) {

            const value = toStockNumber(match[1]);

            if (value !== null)
                return value;
        }

    } catch (e) { }

    const cell = findStockCellFallback(row);

    if (cell) {

        const value = toStockNumber(
            cell.innerText || cell.textContent || ''
        );

        if (value !== null)
            return value;
    }

    return null;
}


/*
 * Cobre "Carregar mais", "Carregar +", "Carregue+",
 * "Carregar mais itens", o botao cujo "+" e um ICONE SVG
 * (texto visivel fica so "carregar") e variantes afins.
 */
const CARREGAR_MAIS_TERMS =
    /carreg\w{0,5}\s*(?:mais|itens|\+)/i;

function matchesCarregarMais(element, text) {

    if (!text)
        return false;

    if (CARREGAR_MAIS_TERMS.test(text))
        return true;

    if (DEPOSITO_SELECTORS.carregarMaisTexts.some(term =>
        text === term ||
        text.includes(term)
    ))
        return true;

    if (DEPOSITO_SELECTORS.carregarMaisExactTexts.includes(text))
        return true;

    return Boolean(
        /^carreg/.test(text) &&
        element?.querySelector?.('svg[data-testid="AddIcon"]')
    );
}

export function findCarregarMaisButton(scope, excludeDialogs = false) {

    const root = scope || document;

    const candidates = queryAll(DEPOSITO_SELECTORS.buttonSelector, root)
        .filter(isReallyVisible)
        .filter(isElementEnabled)
        .filter(el => !isOwnUiElement(el))
        .filter(el => !excludeDialogs || !isInsideDialogContainer(el));

    return candidates.find(element =>
        matchesCarregarMais(element, getButtonText(element))
    ) || null;
}


/**
 * Estado do botao de carga da LISTA PRINCIPAL
 * (a de baixa, fora da modal "ADICIONAR INSUMO").
 *
 * Devolve { button, enabled } — inclusive quando o
 * botao existe mas ESTA DESABILITADO: no Mais Controle
 * isso significa "a lista inteira ja esta na tela".
 *
 * Filtrar desabilitado como "nao existe" (comportamento
 * antigo) fazia o preenchimento rodar sobre a primeira
 * pagina: o resto virava "linha nao encontrada".
 */
function getExitListLoadButtonState() {

    const modal =
        getAdicionarInsumoModal();

    const candidates = queryAll(DEPOSITO_SELECTORS.buttonSelector, document)
        .filter(isReallyVisible)
        .filter(el => !isOwnUiElement(el))
        .filter(el => !modal || !modal.contains(el))
        .filter(element =>
            matchesCarregarMais(element, getButtonText(element))
        );

    const outsideDialogs = candidates
        .filter(el => !isInsideDialogContainer(el));

    const pool =
        outsideDialogs.length
            ? outsideDialogs
            : candidates;

    const button = pool[0] || null;

    if (!button)
        return { button: null, enabled: false };

    return {
        button,
        enabled: isElementEnabled(button)
    };
}


function countExitListRows() {

    const modal =
        getAdicionarInsumoModal();

    return queryAll(DEPOSITO_SELECTORS.rowSelector, document)
        .filter(row => row.children && row.children.length > 1)
        .filter(row => !modal || !modal.contains(row))
        .length;
}


/**
 * Codigos JA PRESENTES na lista de baixa do ERP
 * (linhas fora da modal, com campo de quantidade).
 *
 * O ADICIONAR INSUMO mostra os itens que ja foram
 * adicionados — sem esse filtro, um NOVO fluxo
 * (ex.: depois do REINICIAR) marca e re-adiciona
 * os mesmos insumos, duplicando a baixa.
 */
function collectExitListCodes() {

    const modal =
        getAdicionarInsumoModal();

    const codes = new Set();

    for (const row of queryAll(DEPOSITO_SELECTORS.rowSelector, document)
        .filter(row => row.children && row.children.length > 1)
        .filter(isReallyVisible)
        .filter(row => !modal || !modal.contains(row))) {

        if (!findDepositoQuantityInput(row))
            continue;

        const code =
            extractDepositoRowCode(row);

        if (code)
            codes.add(code);
    }

    return codes;
}


async function waitForExitListGrowth(previousCount, timeout = 8000) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(300);

        if (state !== 'ok')
            return state;

        if (countExitListRows() > previousCount)
            return 'ok';
    }

    return countExitListRows() > previousCount
        ? 'ok'
        : 'fail';
}


function isExitListLoadBlocked() {

    const { button, enabled } =
        getExitListLoadButtonState();

    return button && !enabled;
}


async function clickExitListLoadButton(index) {

    const { button } =
        getExitListLoadButtonState();

    try {

        appState.suppressHooks = true;

        button.click();

    } catch (e) {

        addDepositoLog(
            '⚠️ Não foi possível clicar em "Carregar +" na lista.'
        );

        return 'fail';

    } finally {

        appState.suppressHooks = false;
    }

    if (index)
        addDepositoLog(
            `⤵️ Carregando mais itens da lista (${index})...`
        );

    return 'ok';
}


/**
 * Carrega a lista principal por completo antes de
 * preencher as quantidades (opção 1): clica em
 * "Carregar +" enquanto o botão estiver habilitado.
 *
 * Habilitado = ainda existem itens carregando em
 * lote; DESABILITADO (ou ausente) = a lista inteira
 * já está na tela (opção 2).
 */
async function ensureExitListLoaded() {

    let staleClicks = 0;

    for (let i = 0; i < MAX_LIST_LOAD_CLICKS; i++) {

        if (appState.stopRequested)
            return 'cancel';

        if (appState.pauseRequested || appState.automationState === 'paused')
            return 'pause';

        if (isExitListLoadBlocked()) {

            addDepositoLog(
                '🧾 Botão "Carregar +" desabilitado — a lista inteira está na tela.'
            );

            return 'ok';
        }

        const { button } =
            getExitListLoadButtonState();

        if (!button) {

            addDepositoLog(
                '🧾 Nenhum botão "Carregar +" na lista — a lista inteira já está na tela.'
            );

            return 'ok';
        }

        const previousCount =
            countExitListRows();

        const clicked =
            await clickExitListLoadButton(i + 1);

        if (clicked !== 'ok')
            return 'ok';

        const grown =
            await waitForExitListGrowth(previousCount);

        if (grown === 'pause' || grown === 'cancel')
            return grown;

        if (grown !== 'ok') {

            /*
             * Sem crescimento visível na contagem de
             * linhas: pode ser re-render do ERP. O sinal
             * confiável continua sendo o botão — se ficou
             * desabilitado, o fim da lista chegou.
             */
            if (isExitListLoadBlocked()) {

                addDepositoLog(
                    '🧾 Botão "Carregar +" desabilitado — lista completa carregada.'
                );

                return 'ok';
            }

            staleClicks++;

            addDepositoLog(
                `⚠️ "Carregar +" não trouxe linhas novas (${staleClicks}).`
            );

            if (staleClicks >= 3) {

                addDepositoLog(
                    '⚠️ Vários cliques sem novas linhas — seguindo com o que está na tela.'
                );

                return 'ok';
            }

            continue;
        }

        staleClicks = 0;

        await controlledSleep(LIST_LOAD_GAP_MS);
    }

    addDepositoLog(
        '⚠️ Limite de carregamentos da lista atingido.'
    );

    return 'ok';
}


function checkboxChecked(checkbox) {

    if (typeof checkbox?.checked === 'boolean')
        return checkbox.checked;

    return checkbox?.getAttribute?.('aria-checked') === 'true';
}


/*
 * O ERP (React) atualiza o checkbox com atraso: o clique
 * funciona, mas o estado so aparece depois de um instante.
 * Sem esperar, o lote e descartado como "falha" e o fluxo
 * acaba deixando itens para tras.
 */
const ROW_SETTLE_MS = 100;

const MARK_VERIFY_MS = 1500;

async function waitCheckbox(checkbox, timeout) {

    const deadline = Date.now() + timeout;

    while (Date.now() < deadline) {

        await controlledSleep(ROW_SETTLE_MS);

        if (checkboxChecked(checkbox))
            return true;
    }

    return checkboxChecked(checkbox);
}


export async function markDepositoRow(row, code) {

    if (!row)
        return false;

    const checkbox = queryAll(DEPOSITO_SELECTORS.checkboxSelector, row)[0];

    if (!checkbox)
        return false;

    if (checkboxChecked(checkbox))
        return true;

    if (!isElementEnabled(checkbox))
        return false;

    try {

        appState.suppressHooks = true;

        checkbox.click();

    } catch (e) {

        return false;

    } finally {

        appState.suppressHooks = false;
    }

    try {
        checkbox.dispatchEvent(
            new Event('change', { bubbles: true })
        );
    } catch (e) { }

    if (checkboxChecked(checkbox))
        return true;

    return waitCheckbox(checkbox, MARK_VERIFY_MS);
}


/**
 * Marca ate `limit` itens novos no escopo da modal.
 *
 * - Ignora codigos ja confirmados (estado salvo).
 * - Reaproveita linhas JA marcadas na modal atual
 *   (retomada apos pausa, sem clicar de novo).
 * - Clique enviado sem confirmação do ERP = "pending":
 *   re-confere na próxima rodada, sem re-clicar já.
 *   Só re-clique após esgotar as tentativas do código.
 *
 * marker: { sessionMarked, attempts: Map, warned: Set }
 */
const MAX_MARK_ATTEMPTS = 2;

export async function markVisibleRowsInScope(scope, limit, marker) {

    const added = new Set(getDepositoState().added);

    /*
     * Codigos JA presentes na lista de baixa do ERP (fora
     * da modal, com campo de quantidade). Sem isso, um fluxo
     * novo depois do REINICIAR marcaria e re-adicionaria os
     * mesmos insumos, duplicando a baixa.
     */
    const exitCodes = collectExitListCodes();

    const result = {
        marked: 0,
        disabled: 0,
        pending: 0,
        skipped: 0
    };

    if (!scope || !(limit > 0) || !marker)
        return result;

    if (!marker.attempts)
        marker.attempts = new Map();

    if (!marker.warned)
        marker.warned = new Set();

    const rows = queryAll(DEPOSITO_SELECTORS.rowSelector, scope)
        .filter(row => row.children && row.children.length > 1);

    for (const row of rows) {

        if (result.marked >= limit)
            break;

        const checkbox = queryAll(DEPOSITO_SELECTORS.checkboxSelector, row)[0];

        if (!checkbox)
            continue;

        const code = extractDepositoRowCode(row);

        if (!code)
            continue;

        if (added.has(code) || (marker && marker.sessionMarked.has(code)))
            continue;

        if (exitCodes.has(code)) {

            if (!marker.exitSeen)
                marker.exitSeen = new Set();

            if (!marker.exitSeen.has(code)) {

                marker.exitSeen.add(code);

                addDepositoLog(
                    `↩️ ${code} já está na lista de baixa — não marcado para não repetir.`
                );

                updatePanel();
            }

            continue;
        }

        if (checkboxChecked(checkbox)) {

            marker.attempts.delete(code);
            marker.sessionMarked.add(code);

            result.marked++;

            addDepositoLog(
                `✅ ${code} já estava marcado nesta seleção — reaproveitado.`
            );

            updatePanel();

            continue;
        }

        if (!isElementEnabled(checkbox)) {

            result.disabled++;

            addDepositoLog(
                `⏭️ ${code} indisponível para marcação (linha desabilitada).`
            );

            continue;
        }

        const attempts = marker.attempts.get(code) || 0;

        if (attempts >= MAX_MARK_ATTEMPTS) {

            result.skipped++;

            if (!marker.warned.has(code)) {

                marker.warned.add(code);

                addDepositoLog(
                    `⚠️ ${code}: não foi possível marcar após ${attempts} tentativa(s).`
                );
            }

            continue;
        }

        marker.attempts.set(code, attempts + 1);

        if (await markDepositoRow(row, code)) {

            marker.attempts.delete(code);
            marker.sessionMarked.add(code);

            result.marked++;

            addDepositoLog(
                `✅ ${code} marcado (${marker.sessionMarked.size} no lote atual).`
            );

            updatePanel();

            continue;
        }

        result.pending++;

        addDepositoLog(
            `🖱️ ${code}: clique enviado — o ERP ainda não confirmou a marcação (re-confere na próxima rodada).`
        );
    }

    return result;
}


function countModalRows(modal) {
    return queryAll(DEPOSITO_SELECTORS.rowSelector, modal)
        .filter(row => row.children && row.children.length > 1)
        .length;
}


async function waitForRowsGrowth(modal, previousCount, timeout = 8000) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(300);

        if (state !== 'ok')
            return state;

        if (countModalRows(modal) > previousCount)
            return 'ok';
    }

    return countModalRows(modal) > previousCount
        ? 'ok'
        : 'fail';
}


/**
 * Sessao = ciclo de modal: marcar itens novos (lotes de
 * BATCH_SIZE) clicando em "Carregar mais" quando acabar a pagina.
 *
 * Retorna { status: 'ok'|'pause'|'cancel'|'fail', codes: [...] }.
 */
async function processDepositoSession(batchSize, sessionNumber) {

    const modal = getAdicionarInsumoModal();

    if (!modal) {

        addDepositoLog(
            '⚠️ Modal de insumos não está aberta para marcar o lote.'
        );

        return { status: 'fail', codes: [] };
    }

    const marker = {
        sessionMarked: new Set(),
        attempts: new Map(),
        warned: new Set()
    };

    let loadClicks = 0;

    /*
     * A modal recem-aberta pode ainda nao ter renderizado
     * as linhas (log 08:35:18: encerrou "lista completa"
     * com 0 marcas e o usuario teve que rodar de novo).
     */
    let emptyRounds = 0;

    addDepositoLog(
        `🔁 Depósito: sessão ${sessionNumber} — marcando o lote (0/${batchSize}).`
    );

    updatePanel();


    for (let round = 0; round < MAX_SCAN_ROUNDS; round++) {

        if (appState.stopRequested)
            return { status: 'cancel', codes: [], more: false };

        if (appState.pauseRequested || appState.automationState === 'paused')
            return { status: 'pause', codes: [], more: false };

        if (round > 0)
            await controlledSleep(ROUND_GAP_MS);

        const scan = await markVisibleRowsInScope(
            modal,
            batchSize - marker.sessionMarked.size,
            marker
        );

        if (marker.sessionMarked.size >= batchSize) {

            /*
             * Remessa completa. "Carregar mais" ativo aqui
             * significa que ainda existem itens depois
             * desta remessa (o usuário reabre a modal
             * para o próximo ciclo; inativo = última remessa).
             */
            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: !!findCarregarMaisButton(modal)
            };
        }

        if (scan.pending > 0) {

            /*
             * Há cliques ainda não confirmados pelo ERP.
             * NÃO avançar a página ("Carregar mais") agora:
             * re-varre na próxima rodada — os cliques viram
             * "já marcado" ou, se falharam de verdade, os
             * limites de tentativa fecham o fluxo.
             */
            continue;
        }

        const loadButton =
            findCarregarMaisButton(modal);

        if (!loadButton) {

            if (marker.sessionMarked.size === 0) {

                /*
                 * Nada marcavel e nenhum "Carregar mais":
                 * pode ser a modal ainda renderizando.
                 * Espera e re-varre UMA vez antes de
                 * declarar fim.
                 */
                if (emptyRounds === 0) {

                    emptyRounds++;

                    addDepositoLog(
                        'ℹ️ Nenhum item marcável ainda — aguardando a modal renderizar (re-confere).'
                    );

                    await controlledSleep(1500);

                    continue;
                }

                addDepositoLog(
                    'ℹ️ Nenhum item novo marcável nesta página da modal.'
                );
            }

            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: false
            };
        }

        if (loadClicks >= MAX_LOAD_CLICKS) {

            addDepositoLog(
                '⚠️ Limite de cliques em "Carregar mais" atingido. Encerrando a sessão.'
            );

            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: false
            };
        }

        const previousCount =
            countModalRows(modal);

        loadClicks++;

        addDepositoLog(
            `⤵️ Clicando em "Carregar mais" para buscar mais itens (${loadClicks}).`
        );

        try {

            appState.suppressHooks = true;

            loadButton.click();

        } catch (e) {

            addDepositoLog('⚠️ Não foi possível clicar em "Carregar mais".');

        } finally {

            appState.suppressHooks = false;
        }

        const grown = await waitForRowsGrowth(
            modal,
            previousCount
        );

        if (grown === 'pause' || grown === 'cancel')
            return { status: grown, codes: [], more: false };

        if (grown !== 'ok') {

            addDepositoLog(
                '⚠️ "Carregar mais" não trouxe novas linhas — fechando o lote com o que já foi marcado.'
            );

            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: !!findCarregarMaisButton(modal)
            };
        }

        /*
         * O ERP leva par segundos para terminar de
         * renderizar; marcar na sequência de imediato
         * pode pegar linhas em recarga.
         */
        await controlledSleep(CARREGAR_SETTLE_MS);
    }

    return {
        status: 'ok',
        codes: Array.from(marker.sessionMarked),
        more: !!findCarregarMaisButton(modal)
    };
}


function getDepositoConfirmButton(modal) {

    const counted =
        getAdicionarButton(modal);

    if (counted)
        return counted;

    const candidates = queryAll(DEPOSITO_SELECTORS.buttonSelector, modal)
        .filter(isReallyVisible)
        .filter(isElementEnabled)
        .filter(el => !isOwnUiElement(el))
        .filter(el => getButtonText(el) === 'adicionar');

    return candidates[candidates.length - 1] || null;
}


/**
 * No depósito real, ao clicar em ADICIONAR (n) a modal
 * FECHA sozinha. O próximo lote sempre começa reabrindo
 * a modal com um novo clique em ADICIONAR INSUMO.
 */
async function waitForDepositoModalClose(
    timeout = ERP.timeouts.modalClose
) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(250);

        if (state !== 'ok')
            return state;

        if (!isAdicionarInsumoPage())
            return 'ok';
    }

    return isAdicionarInsumoPage()
        ? 'fail'
        : 'ok';
}


/**
 * Confirma o lote clicando em "ADICIONAR (n)".
 *
 * Os codigos marcados so entram no "ja adicionados"
 * do estado DEPOIS da confirmacao com sucesso (assim
 * uma queda de fluxo re-marca o que ficou de fora).
 */
async function commitDepositoBatch(codes) {

    if (!codes.length)
        return 'ok';

    if (!isAdicionarInsumoPage()) {

        addDepositoLog(
            '⚠️ A modal não está aberta para confirmar o lote do depósito.'
        );

        return 'fail';
    }

    const modal =
        getAdicionarInsumoModal();

    const button =
        getDepositoConfirmButton(modal);

    if (!button) {

        addDepositoLog(
            '⚠️ Botão "ADICIONAR (n)" não encontrado para confirmar o lote.'
        );

        return 'fail';
    }

    const label = cleanText(
        button.innerText || button.textContent || ''
    );

    try {

        appState.suppressHooks = true;

        button.click();

    } catch (e) {

        addDepositoLog(
            '⚠️ Não foi possível clicar em ADICIONAR para confirmar o lote.'
        );

        return 'fail';

    } finally {

        appState.suppressHooks = false;
    }

    addDepositoLog(
        `✅ Confirmando o lote do depósito com ${codes.length} item(ns)${label ? ` (${label})` : ''}.`
    );

    const closed = await waitForDepositoModalClose();

    if (closed === 'pause' || closed === 'cancel')
        return closed;

    if (closed !== 'ok') {

        addDepositoLog(
            '⚠️ A modal não fechou após ADICIONAR. Confirme manualmente e clique ADICIONAR TUDO para continuar.'
        );

        return 'fail';
    }

    const state = getDepositoState();

    saveDepositoState({
        added: [
            ...state.added,
            ...codes.filter(code => !state.added.includes(code))
        ],
        batches: state.batches + 1,
        phase: 'adding'
    });

    updatePanel();

    /*
     * O ERP continua processando o lote depois que a
     * modal fecha (loading salvo). Reabrir a ADICIONAR
     * INSUMO correndo quebra o ciclo — respira aqui.
     */
    const settle = await controlledSleep(900);

    if (settle === 'pause' || settle === 'cancel')
        return settle;

    return 'ok';
}


async function ensureDepositoModalSession() {

    if (isAdicionarInsumoPage()) {

        const input =
            getAdicionarInsumoSearchInput();

        if (input)
            return 'ok';
    }

    if (!getAdicionarInsumoButton())
        return 'fail';

    const start = Date.now();

    let clicks = 0;

    let lastClickAt = 0;

    while (Date.now() - start < ERP.timeouts.modalOpen) {

        if (appState.stopRequested)
            return 'cancel';

        if (appState.pauseRequested || appState.automationState === 'paused')
            return 'pause';

        if (isAdicionarInsumoPage()) {

            if (getAdicionarInsumoSearchInput())
                return 'ok';

            await sleep(200);
            continue;
        }

        const button = getAdicionarInsumoButton();

        if (!button)
            return 'fail';

        if (!isElementEnabled(button)) {

            await sleep(250);
            continue;
        }

        if (Date.now() - lastClickAt < 1000) {

            await sleep(250);
            continue;
        }

        lastClickAt = Date.now();

        clicks++;

        try {

            appState.suppressHooks = true;

            button.click();

        } catch (e) {

            addDepositoLog(
                '⚠️ Não foi possível clicar em ADICIONAR INSUMO.'
            );

            return 'fail';

        } finally {

            appState.suppressHooks = false;
        }

        addDepositoLog(
            `➕ Clicado em ADICIONAR INSUMO (tentativa ${clicks}).`
        );

        const opened = await waitForDepositoModalOpen(
            Math.max(1500, ERP.timeouts.modalOpen - (Date.now() - start))
        );

        if (opened === 'pause' || opened === 'cancel')
            return opened;

        if (opened === 'ok')
            return 'ok';
    }

    addDepositoLog(
        '⚠️ A modal de insumos não abriu. Verifique se está na tela do depósito com o botão ADICIONAR INSUMO.'
    );

    return 'fail';
}


async function waitForDepositoModalOpen(
    timeout = ERP.timeouts.modalOpen
) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(200);

        if (state !== 'ok')
            return state;

        if (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
            return 'ok';
    }

    return isAdicionarInsumoPage() && getAdicionarInsumoSearchInput()
        ? 'ok'
        : 'fail';
}


function interruptDeposito(kind, message) {

    appState.activeFlow = 'deposito';

    if (kind === 'pause') {

        appState.automationState = 'paused';
        saveDepositoState({ phase: 'adding' });

        const final =
            message ||
            'Pausado. A modal atual segue com os itens marcados; clique ADICIONAR TUDO para continuar.';

        setDepositoMessage(final);
        addDepositoLog(`⏸️ ${final}`);
        updatePanel();
        return;
    }

    if (kind === 'cancel') {

        appState.automationState = 'cancelled';

        const final =
            message ||
            'Cancelado. Os itens já confirmados continuam adicionados; REINICIAR zera o controle.';

        setDepositoMessage(final);
        addDepositoLog(`⛔ ${final}`);
        updatePanel();
        return;
    }

    appState.automationState = 'paused';

    const final =
        message || 'Depósito: automação pausada por falha.';

    setDepositoMessage(final);
    addDepositoLog(`⚠️ ${final}`);
    updatePanel();
}


export async function runDepositoAddAll() {

    const batchSize =
        Number(BATCH_SIZE) || Number(DEPOSITO_SELECTORS.batchSize) || 10;

    saveDepositoState({ phase: 'adding' });

    setDepositoMessage(
        'Depósito: marcando e adicionando todos os itens em lotes...'
    );

    addDepositoLog(
        `▶️ Depósito: iniciando a marcação completa (lotes de ${batchSize}).`
    );

    updatePanel();

    for (let session = 1; session <= MAX_SESSIONS; session++) {

        if (appState.stopRequested) {
            interruptDeposito('cancel');
            return;
        }

        if (appState.pauseRequested || appState.automationState === 'paused') {
            interruptDeposito('pause');
            return;
        }

        const ensured =
            await ensureDepositoModalSession();

        if (ensured === 'pause') {
            interruptDeposito('pause');
            return;
        }

        if (ensured === 'cancel') {
            interruptDeposito('cancel');
            return;
        }

        if (ensured !== 'ok') {

            interruptDeposito(
                'fail',
                'Não foi possível abrir a modal de insumos. Abra a tela de baixa do depósito e clique ADICIONAR TUDO para continuar.'
            );

            return;
        }

        const result =
            await processDepositoSession(batchSize, session);

        if (result.status === 'pause') {
            interruptDeposito('pause');
            return;
        }

        if (result.status === 'cancel') {
            interruptDeposito('cancel');
            return;
        }

        if (result.status === 'fail') {

            interruptDeposito(
                'fail',
                'Falha ao marcar itens na modal do depósito. Automação pausada.'
            );

            return;
        }

        if (!result.codes.length) {

            const state = getDepositoState();

            appState.automationState = 'completed';
            saveDepositoState({ phase: 'added' });

            const message = state.added.length
                ? `Depósito: ${state.added.length} item(ns) adicionados em ${state.batches} lote(s). Escolha a % no painel e clique PREENCHER BAIXA — o DAR SAÍDA fica com você.`
                : 'Depósito: nenhum item novo para adicionar. A lista já está completa.';

            setDepositoMessage(message);
            addDepositoLog(`🏁 ${message}`);
            updatePanel();

            showToast(message, 'success');

            return;
        }

        /*
         * Sempre confirma o lote que ficou marcado —
         * inclusive o último, quando "Carregar mais"
         * está desabilitado (na última remessa é só
         * clicar em ADICIONAR mesmo).
         */
        const committed =
            await commitDepositoBatch(result.codes);

        if (committed === 'pause') {
            interruptDeposito('pause');
            return;
        }

        if (committed === 'cancel') {
            interruptDeposito('cancel');
            return;
        }

        if (committed !== 'ok') {

            interruptDeposito(
                'fail',
                'Falha ao confirmar o lote do depósito. Verifique a tela e clique ADICIONAR TUDO para continuar.'
            );

            return;
        }

        const total =
            getDepositoState().added.length;

        setDepositoMessage(
            `Lote confirmado (${result.codes.length} item(ns), ${total} no total). Preparando o próximo lote...`
        );

        addDepositoLog(
            `⏭️ Lote confirmado com ${result.codes.length} item(ns) — ${total} adicionado(s).`
        );

        updatePanel();

        if (result.more === false) {

            /*
             * Lote final confirmado: acabaram os insumos.
             */
            const finalState = getDepositoState();

            appState.automationState = 'completed';
            saveDepositoState({ phase: 'added' });

            const finalMessage =
                `Depósito: ${finalState.added.length} item(ns) adicionados em ${finalState.batches} lote(s) — itens esgotados. Escolha a % no painel e clique PREENCHER BAIXA.`;

            setDepositoMessage(finalMessage);
            addDepositoLog(`🏁 ${finalMessage}`);
            updatePanel();

            showToast(finalMessage, 'success');

            return;
        }

        const settle = await controlledSleep(1300);

        if (settle === 'pause' || settle === 'cancel') {
            interruptDeposito(settle);
            return;
        }
    }

    interruptDeposito(
        'fail',
        'Limite de sessões atingido. Confira a tela e clique ADICIONAR TUDO para continuar.'
    );
}


/*
 * O Set de marcados da sessao vem em result.codes
 * (Array) e result.more indica se o botão "Carregar
 * mais" seguiu ativo (ainda existem itens depois da
 * remessa confirmada).
 */


const MAX_ROW_LOAD_CLICKS_PER_ITEM = 200;

/**
 * Procura a linha do codigo na lista de baixa e, se
 * nao estiver na tela, clica em "Carregar +" ate ela
 * aparecer ou o botão ficar desabilitado (opção 2):
 * desabilitado = não existe mais item na lista.
 */
async function findDepositoRowWithLoading(code) {

    const target =
        normalizeDepositoCode(code);

    if (!target)
        return { status: 'fail', row: null };

    let row =
        findDepositoRow(target);

    if (row)
        return { status: 'ok', row };

    let staleClicks = 0;

    for (let i = 0; i < MAX_ROW_LOAD_CLICKS_PER_ITEM; i++) {

        if (appState.stopRequested)
            return { status: 'cancel', row: null };

        if (appState.pauseRequested || appState.automationState === 'paused')
            return { status: 'pause', row: null };

        const { button, enabled } =
            getExitListLoadButtonState();

        if (!button || !enabled)
            return { status: 'fail', row: null };

        const previousCount =
            countExitListRows();

        const clicked =
            await clickExitListLoadButton(0);

        if (clicked !== 'ok')
            return { status: 'fail', row: null };

        addDepositoLog(
            `⤵️ ${target}: fora da tela — "Carregar +" para buscar mais itens (${i + 1}).`
        );

        let grown =
            await waitForExitListGrowth(previousCount);

        if (grown === 'pause' || grown === 'cancel')
            return { status: grown, row: null };

        row = findDepositoRow(target);

        if (row)
            return { status: 'ok', row };

        if (grown !== 'ok') {

            if (isExitListLoadBlocked())
                return { status: 'fail', row: null };

            staleClicks++;

            if (staleClicks >= 3) {

                addDepositoLog(
                    `⚠️ ${target}: "Carregar +" não trouxe mais linhas — item não está na lista.`
                );

                return { status: 'fail', row: null };
            }

            continue;
        }

        staleClicks = 0;

        await controlledSleep(LIST_LOAD_GAP_MS);
    }

    return { status: 'fail', row: null };
}


export function findDepositoRow(code) {

    const target = normalizeDepositoCode(code);

    if (!target)
        return null;

    const modal =
        getAdicionarInsumoModal();

    let fallback = null;

    const rows = queryAll(DEPOSITO_SELECTORS.rowSelector, document)
        .filter(row => row.children && row.children.length > 1)
        .filter(isReallyVisible)
        .filter(row => !modal || !modal.contains(row));

    for (const row of rows) {

        const rowCode = extractDepositoRowCode(row);

        if (rowCode !== target)
            continue;

        if (findDepositoQuantityInput(row))
            return row;

        if (!fallback)
            fallback = row;
    }

    return fallback;
}


/**
 * Indice da coluna cujo cabecalho e a quantidade
 * ("Qtde", "Qtd", "Quantidade", "Qty").
 *
 * "Etapa Apropriada" nunca conta como quantidade.
 */
const QUANTITY_HEADER_PATTERN = /^(qtde|qtd|quantidade|quant\.?|qty)\b/i;

export function getQuantityColumnIndex(table) {

    if (!table || typeof table.querySelector !== 'function')
        return -1;

    const headerRow =
        table.querySelector('thead tr') ||
        table.querySelector('tr');

    if (!headerRow)
        return -1;

    const headers = Array.from(headerRow.children || []);

    return headers.findIndex(cell => {

        const text = cleanText(
            cell?.innerText || cell?.textContent || ''
        ).toLowerCase();

        if (!text)
            return false;

        if (/etapa/i.test(text))
            return false;

        return QUANTITY_HEADER_PATTERN.test(text);
    });
}


function findEditableInputIn(cell) {

    if (!cell)
        return null;

    return queryAll(DEPOSITO_SELECTORS.fillInputSelector, cell)
        .filter(isReallyVisible)
        .filter(isElementEnabled)[0] || null;
}


function isEtapaInput(input) {

    const hint = cleanText([
        input?.getAttribute?.('aria-label'),
        input?.getAttribute?.('placeholder'),
        input?.getAttribute?.('name'),
        input?.id || ''
    ].join(' ')).toLowerCase();

    return /etapa/i.test(hint);
}


export function findDepositoQuantityInput(row) {

    if (!row)
        return null;

    /*
     * 1) PELA COLUNA: achou a coluna Qtde no
     *    cabecalho, use o campo dela.
     */
    const table = row.closest?.('table') || null;

    const columnIndex = getQuantityColumnIndex(table);

    if (columnIndex >= 0) {

        const cell = row.children?.[columnIndex];

        const input = findEditableInputIn(cell);

        if (input)
            return input;
    }

    /*
     * 2) Pelas pistas do campo (name/placeholder/aria-label).
     */
    const priority = queryAll(DEPOSITO_SELECTORS.quantityInput, row)
        .filter(isReallyVisible)
        .filter(isElementEnabled);

    if (priority.length)
        return priority[0];

    /*
     * 3) Generico da linha, mas "Etapa Apropriada" da linha
     *    nunca vale uma quantidade.
     */
    const generic = queryAll(DEPOSITO_SELECTORS.fillInputSelector, row)
        .filter(isReallyVisible)
        .filter(isElementEnabled);

    const quantityLike =
        generic.filter(input => !isEtapaInput(input));

    if (quantityLike.length)
        return quantityLike[0];

    return generic[0] || null;
}


export async function fillDepositoQuantities() {

    if (appState.currentRunPromise) {

        showToast(
            'Espere o ADICIONAR TUDO terminar antes de preencher.',
            'warning'
        );

        return false;
    }

    const state = getDepositoState();

    const codes = state.added;

    if (!codes.length) {

        const message =
            'Nenhum item adicionado ainda. Use ADICIONAR TUDO primeiro.';

        setDepositoMessage(message);
        showToast(message, 'warning');
        updatePanel();

        return false;
    }

    const percent = state.percent;

    appState.activeFlow = 'deposito';
    appState.automationState = 'running';

    setDepositoMessage(
        `Depósito: carregando a lista completa antes de preencher (${codes.length} item(ns))...`
    );

    addDepositoLog(
        `📄 Depósito: carregando a lista completa antes de preencher (${codes.length} item(ns))...`
    );

    updatePanel();

    const loaded =
        await ensureExitListLoaded();

    if (loaded === 'pause') {

        appState.automationState = 'paused';
        setDepositoMessage(
            'Preenchimento pausado durante o carregamento da lista. Clique PREENCHER BAIXA para continuar.'
        );
        addDepositoLog('⏸️ Preenchimento pausado no carregamento da lista.');
        updatePanel();
        return false;
    }

    if (loaded === 'cancel') {

        appState.automationState = 'cancelled';
        setDepositoMessage(
            'Preenchimento cancelado durante o carregamento da lista.'
        );
        addDepositoLog('⛔ Preenchimento cancelado no carregamento da lista.');
        updatePanel();
        return false;
    }

    setDepositoMessage(
        `Depósito: calculando baixa de ${codes.length} item(ns) a ${percent}% do estoque...`
    );

    addDepositoLog(
        `🧮 Depósito: preenchendo baixa de ${codes.length} item(ns) a ${percent}% do estoque.`
    );

    updatePanel();

    let filled = 0;
    let skipped = 0;

    const fillsUpdate = {};
    const missingRow = [];
    const missingStock = [];
    const missingInput = [];

    const interruptFill = kind => {

        saveDepositoState({
            phase: 'filled',
            fills: { ...state.fills, ...fillsUpdate }
        });

        if (kind === 'pause') {

            appState.automationState = 'paused';

            setDepositoMessage(
                'Preenchimento pausado. Clique PREENCHER BAIXA para continuar (os campos preenchidos são recalculados).'
            );

            addDepositoLog(
                `⏸️ Preenchimento interrompido no ${filled}/${codes.length}.`
            );

        } else {

            appState.automationState = 'cancelled';

            setDepositoMessage(
                'Preenchimento cancelado. Os campos já preenchidos continuam na tela.'
            );

            addDepositoLog(
                `⛔ Preenchimento interrompido no ${filled}/${codes.length}.`
            );
        }

        updatePanel();
    };

    for (const code of codes) {

        const stop =
            appState.stopRequested
                ? 'cancel'
                : appState.pauseRequested
                    ? 'pause'
                    : await controlledSleep(250);

        if (stop === 'pause' || stop === 'cancel') {

            interruptFill(stop);

            return false;
        }

        const rowResult =
            await findDepositoRowWithLoading(code);

        if (rowResult.status === 'pause' || rowResult.status === 'cancel') {

            interruptFill(rowResult.status);

            return false;
        }

        const row =
            rowResult.row;

        if (!row) {

            missingRow.push(code);
            addDepositoLog(
                `⚠️ ${code}: não está na lista de baixa mesmo com a lista completa — verifique se o item foi adicionado.`
            );
            continue;
        }

        const stock =
            readStockFromRow(row);

        if (stock === null || !Number.isFinite(stock)) {

            missingStock.push(code);
            addDepositoLog(
                `⚠️ ${code}: quantidade em estoque não identificada na linha (envie o HTML para ajustarmos a leitura).`
            );
            continue;
        }

        const quantity =
            computeDepositoQuantity(stock, percent);

        if (!(quantity >= 1)) {

            skipped++;
            addDepositoLog(
                `↪️ ${code}: estoque ${fmtNumber(stock)} × ${percent}% < 1 — sem baixa (nunca zera).`
            );
            continue;
        }

        const input =
            findDepositoQuantityInput(row);

        if (!input) {

            missingInput.push(code);
            addDepositoLog(
                `⚠️ ${code}: campo de quantidade não encontrado na linha.`
            );
            continue;
        }

        setInputValue(input, String(quantity));

        fillsUpdate[code] = {
            stock: fmtNumber(stock),
            quantity,
            percent
        };

        filled++;

        addDepositoLog(
            `✍️ ${code}: estoque ${fmtNumber(stock)} × ${percent}% → baixa ${fmtNumber(quantity)}.`
        );

        setDepositoMessage(
            `Depósito: ${filled + skipped + missingRow.length + missingStock.length + missingInput.length}/${codes.length} calculado(s).`
        );

        updatePanel();
    }

    const finalState = getDepositoState();

    saveDepositoState({
        phase: 'filled',
        fills: { ...finalState.fills, ...fillsUpdate }
    });

    appState.automationState = 'completed';

    const warnings = [];

    if (missingRow.length)
        warnings.push(`${missingRow.length} sem linha`);

    if (missingStock.length)
        warnings.push(`${missingStock.length} sem estoque identificado`);

    if (missingInput.length)
        warnings.push(`${missingInput.length} sem campo de quantidade`);

    const message = warnings.length
        ? `Depósito: ${filled} baixa(s) preenchida(s), ${skipped} pulada(s) (<1) — ${warnings.join(', ')}. Confira e clique em DAR SAÍDA manualmente.`
        : `Depósito: ${filled} baixa(s) preenchida(s) a ${percent}% (${skipped} pulada(s) por < 1). Revise e clique em DAR SAÍDA manualmente.`;

    setDepositoMessage(message);
    addDepositoLog(`🏁 ${message}`);
    updatePanel();

    showToast(message, warnings.length ? 'warning' : 'success');

    return true;
}


export function setDepositoPercent(percent) {

    const pct = Number(percent);

    if (!DEPOSITO_PERCENTS.includes(pct))
        return getDepositoState().percent;

    saveDepositoState({ percent: pct });

    setDepositoMessage(
        `Baixa do depósito configurada em ${pct}% do estoque.`
    );

    addDepositoLog(
        `🎚️ Baixa definida em ${pct}% do estoque.`
    );

    updatePanel();

    return pct;
}


export async function playDepositoAutomation() {

    if (!appState.extensionEnabled)
        return;

    if (appState.currentRunPromise) {

        showToast(
            'Já existe uma automação em execução. Aguarde ou cancele antes de iniciar outra.',
            'warning'
        );

        return;
    }

    if (!(isAdicionarInsumoPage() || getAdicionarInsumoButton())) {

        const message =
            'Abra a tela do depósito (com o botão ADICIONAR INSUMO) antes de iniciar a baixa.';

        setDepositoMessage(message);
        showToast(message, 'warning');
        updatePanel();

        return;
    }

    if (appState.stopRequested)
        appState.stopRequested = false;

    if (appState.pauseRequested)
        appState.pauseRequested = false;

    appState.activeFlow = 'deposito';
    appState.automationState = 'running';

    setDepositoMessage('Iniciando a baixa por depósito...');
    addDepositoLog('▶️ Depósito: fluxo iniciado.');

    updatePanel();

    appState.currentRunPromise = runDepositoAddAll();

    try {
        await appState.currentRunPromise;
    } finally {
        appState.currentRunPromise = null;
    }
}


export function pauseDepositoAutomation() {

    if (appState.activeFlow !== 'deposito')
        return;

    if (appState.automationState === 'running') {

        appState.pauseRequested = true;

        setDepositoMessage('Pausando após o item atual...');
        addDepositoLog('⏸️ Solicitação de pausa do depósito recebida.');

        updatePanel();

        return;
    }

    if (appState.automationState === 'paused') {

        setDepositoMessage(
            'Depósito pausado. Clique ADICIONAR TUDO para continuar.'
        );

        updatePanel();
    }
}


export function cancelDepositoAutomation() {

    appState.activeFlow = 'deposito';
    appState.stopRequested = true;
    appState.pauseRequested = false;

    appState.automationState = 'cancelled';

    const message =
        'Baixa do depósito cancelada. Itens já confirmados continuam no controle.';

    setDepositoMessage(message);
    addDepositoLog(`⛔ ${message}`);

    updatePanel();
}


export function restartDepositoAutomation() {

    appState.activeFlow = 'deposito';

    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.currentRunPromise = null;

    resetDepositoAdded();

    appState.automationState = 'idle';

    const state = getDepositoState();

    const message =
        `Controle do depósito zerado (${state.added.length} item(ns)). A % em ${state.percent}% foi mantida.`;

    setDepositoMessage(message);
    addDepositoLog(`🔄 ${message}`);

    updatePanel();
}


registerControls({
    playDeposito: playDepositoAutomation,
    fillDeposito: fillDepositoQuantities,
    pauseDeposito: pauseDepositoAutomation,
    cancelDeposito: cancelDepositoAutomation,
    restartDeposito: restartDepositoAutomation,
    setDepositoPercent
});
