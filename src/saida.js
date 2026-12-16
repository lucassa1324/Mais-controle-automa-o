import { BATCH_SIZE, ERP } from './config'
import { appState, registerControls } from './state'
import { addSaidaLog, setSaidaMessage, showToast, updatePanel } from './panel'
import { clearSaidaData, getSaidaCodesFromStorage, getSaidaItemsFromStorage, getSaidaProgress, getSaidaState, parseClipboardPayload, resetSaidaAdded, resetSaidaProgress, saveSaidaItems, saveSaidaProgress, saveSaidaState } from './storage'
import { controlledSleep } from './control'
import { cleanText, normalizeMatCode, parseQuantity } from './utils'
import { getAdicionarButton, getAdicionarInsumoButton, getAdicionarInsumoModal, getAdicionarInsumoSearchInput, isAdicionarInsumoPage, isElementEnabled, isReallyVisible, isTransferenciaPage } from './pages'
import { setInputValue } from './preencher'


export const SAIDA_SELECTORS = {

    batchSize: 10,

    dialog: [
        '[role="dialog"]',
        '[aria-modal="true"]',
        '.MuiDialog-paper',
        '.MuiDialog-container',
        '.modal',
        '.modal-dialog',
        '.modal-content',
        '.modal-body',
        '.popup',
        '.drawer'
    ],

    searchInput: [
        'input#keyword',
        'input[name="keyword"]',
        'input[type="search"]',
        'input[placeholder*="Buscar"]',
        'input[placeholder*="buscar"]',
        'input[placeholder*="Código"]',
        'input[placeholder*="codigo"]',
        'input[placeholder*="Insumo"]',
        'input[placeholder*="insumo"]'
    ],

    openButtonSelectors: [
        'button',
        'a',
        '[role="button"]',
        'input[type="button"]'
    ],

    openTexts: [
        'saída mensal',
        'saida mensal',
        'saída de insumos',
        'saida de insumos',
        'dar baixa',
        'baixa de estoque',
        'baixa mensal',
        'saída',
        'saida'
    ],

    rowSelector: 'table tr, [role="row"]',

    checkboxSelector: 'input[type="checkbox"], [role="checkbox"], .MuiCheckbox-root input',

    checkboxSelectors: [
        'input[type="checkbox"]',
        '[role="checkbox"]',
        '.MuiCheckbox-root input'
    ],

    quantityInput: [
        'input[name*="quant"]',
        'input[id*="quant"]',
        'input[placeholder*="Quantidade"]',
        'input[placeholder*="quantidade"]',
        'input[aria-label*="Quantidade"]',
        'input[aria-label*="quantidade"]',
        'input[name*="qtd"]',
        'input[id*="qtd"]',
        'input[name*="quantity"]',
        'input[id*="quantity"]'
    ],

    confirmButtonSelectors: [
        'button',
        '[role="button"]',
        'input[type="button"]',
        'input[type="submit"]'
    ],

    confirmTexts: [
        'adicionar',
        'confirmar',
        'salvar',
        'dar baixa',
        'baixa',
        'registrar',
        'lançar',
        'lancar',
        'finalizar'
    ],

    carregarMaisTexts: [
        'carregar mais',
        'carregar\u00a0mais',
        'mostrar mais',
        'ver mais',
        'load more'
    ],

    fillInputSelector: [
        'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="search"])',
        'textarea'
    ]
};


export function configureSaidaSelectors(overrides) {

    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides))
        return SAIDA_SELECTORS;

    Object.keys(overrides).forEach(key => {

        const value = overrides[key];

        if (value === undefined)
            return;

        if (Array.isArray(value)) {
            SAIDA_SELECTORS[key] = value.slice();
            return;
        }

        if (value && typeof value === 'object') {
            SAIDA_SELECTORS[key] = {
                ...(SAIDA_SELECTORS[key] || {}),
                ...value
            };
            return;
        }

        SAIDA_SELECTORS[key] = value;
    });

    return SAIDA_SELECTORS;
}


if (typeof window !== 'undefined') {
    window.MC_SAIDA_SELECTORS = SAIDA_SELECTORS;
    window.configureSaidaSelectors = configureSaidaSelectors;
}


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


function normalizeSaidaCode(value) {

    const mat = normalizeMatCode(value);

    if (mat)
        return mat;

    const cleaned = cleanText(value).toUpperCase();

    if (!cleaned)
        return null;

    return /^[A-Z0-9][A-Z0-9._\/-]{2,}$/.test(cleaned)
        ? cleaned
        : null;
}


function extractFirstCode(text) {

    const mat = normalizeMatCode(text);

    if (mat)
        return mat;

    const match = String(text || '')
        .toUpperCase()
        .match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/);

    return match
        ? normalizeSaidaCode(match[0])
        : null;
}


function extractCodesFromText(text) {

    const codes = [];

    const mat = normalizeMatCode(text);

    if (mat)
        codes.push(mat);

    const matches = String(text || '')
        .toUpperCase()
        .match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/g) || [];

    for (const match of matches) {

        const code = normalizeSaidaCode(match);

        if (code && !codes.includes(code))
            codes.push(code);
    }

    return codes;
}


function getVisibleSearchInput(root) {

    return queryAll(SAIDA_SELECTORS.searchInput, root)
        .filter(isReallyVisible)
        .filter(isElementEnabled)[0] || null;
}


function getVisibleDialogs() {

    const dialogs = [];

    for (const element of queryAll(SAIDA_SELECTORS.dialog)) {

        if (
            typeof document !== 'undefined' &&
            (element === document.body || element === document.documentElement)
        ) {
            continue;
        }

        if (!isReallyVisible(element))
            continue;

        if (!dialogs.includes(element))
            dialogs.push(element);
    }

    return dialogs;
}


export function getSaidaDialog() {

    const dialogs = getVisibleDialogs();

    for (let i = dialogs.length - 1; i >= 0; i--) {

        if (getVisibleSearchInput(dialogs[i]))
            return dialogs[i];
    }

    return null;
}


export function getSaidaScope() {

    const dialog = getSaidaDialog();

    if (dialog)
        return dialog;

    if (isTransferenciaPage())
        return null;

    if (getVisibleSearchInput(document))
        return document;

    return null;
}


export function findSaidaSearchInput() {

    const dialog = getSaidaDialog();

    if (dialog)
        return getVisibleSearchInput(dialog);

    return getVisibleSearchInput(document);
}


function isOwnUiElement(element) {

    try {
        return !!element?.closest?.('.mc-automation-ui');
    } catch (e) {
        return false;
    }
}


export function findSaidaOpenButton(scope) {

    const root = scope || document;

    const candidates = queryAll(SAIDA_SELECTORS.openButtonSelectors, root)
        .filter(isReallyVisible)
        .filter(isElementEnabled)
        .filter(el => !isOwnUiElement(el));

    return candidates.find(element => {

        const text = getButtonText(element);

        if (!text)
            return false;

        return SAIDA_SELECTORS.openTexts.some(term =>
            text === term ||
            text.startsWith(`${term} `) ||
            text.includes(term)
        );
    }) || null;
}


function clickElement(element) {

    if (!element)
        return false;

    try {

        appState.suppressHooks = true;

        element.click();

        return true;

    } catch (e) {

        return false;

    } finally {

        appState.suppressHooks = false;
    }
}


async function waitForSaidaModalOpen(timeout = ERP.timeouts.modalOpen) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(200);

        if (state !== 'ok')
            return state;

        if (getSaidaScope() || (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput()))
            return 'ok';
    }

    return (
        getSaidaScope() || (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
    )
        ? 'ok'
        : 'fail';
}


function clickOpenButton(button, label) {

    if (!button)
        return false;

    const clicked = clickElement(button);

    if (clicked) {
        addSaidaLog(
            `➕ Abrindo a modal de insumos para a saída (${label || getButtonText(button) || 'botão'}).`
        );
    }

    return clicked;
}


export async function ensureSaidaSearchArea() {

    if (getSaidaScope() || (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput()))
        return 'ok';

    if (isTransferenciaPage() &&
        !(findSaidaOpenButton() || getAdicionarInsumoButton())) {
        return 'fail';
    }

    const start = Date.now();

    let clicks = 0;

    while (Date.now() - start < ERP.timeouts.modalOpen) {

        if (appState.stopRequested)
            return 'cancel';

        if (appState.pauseRequested || appState.automationState === 'paused')
            return 'pause';

        if (getSaidaScope() || (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput()))
            return 'ok';

        let button = findSaidaOpenButton();

        if (button &&
            getAdicionarInsumoModal()?.contains?.(button)) {
            button = null;
        }

        if (!button)
            button = getAdicionarInsumoButton();

        if (!button) {

            const st = await controlledSleep(250);

            if (st !== 'ok')
                return st;

            continue;
        }

        if (!isElementEnabled(button)) {

            const st = await controlledSleep(250);

            if (st !== 'ok')
                return st;

            continue;
        }

        clicks++;

        if (!clickOpenButton(button, getButtonText(button)))
            return 'fail';

        const opened = await waitForSaidaModalOpen(
            Math.max(1500, ERP.timeouts.modalOpen - (Date.now() - start))
        );

        if (opened === 'pause' || opened === 'cancel')
            return opened;

        if (opened === 'ok')
            return 'ok';
    }

    addSaidaLog(
        '⚠️ Não foi possível abrir a modal de insumos para a saída.'
    );

    return getSaidaScope()
        ? 'ok'
        : 'fail';
}


export function findSaidaRow(code, scope) {

    const target = normalizeSaidaCode(code);

    if (!target)
        return null;

    const currentScope = scope || getSaidaScope();

    if (!currentScope)
        return null;

    const rows = queryAll(SAIDA_SELECTORS.rowSelector, currentScope)
        .filter(row => row.children && row.children.length > 1);

    for (const row of rows) {

        const codes = extractCodesFromText(
            row.innerText || row.textContent || ''
        );

        if (codes.includes(target))
            return row;
    }

    return null;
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
const SAIDA_SETTLE_MS = 100;

const SAIDA_MARK_VERIFY_MS = 1500;

async function waitSaidaCheckbox(checkbox, timeout) {

    const deadline = Date.now() + timeout;

    while (Date.now() < deadline) {

        await controlledSleep(SAIDA_SETTLE_MS);

        if (checkboxChecked(checkbox))
            return true;
    }

    return checkboxChecked(checkbox);
}


export async function markSaidaRow(row, code, quantity) {

    if (!row)
        return false;

    const checkbox = queryAll(SAIDA_SELECTORS.checkboxSelectors, row)[0];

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

    const confirmed =
        checkboxChecked(checkbox) ||
        await waitSaidaCheckbox(checkbox, SAIDA_MARK_VERIFY_MS);

    if (!confirmed)
        return false;

    if (quantity !== undefined && quantity !== null && String(quantity) !== '') {

        try {

            const input =
                findSaidaQuantityInput(null, row);

            if (input) {

                setInputValue(input, quantity);

                addSaidaLog(
                    `✍️ ${code}: quantidade ${quantity}.`
                );
            }

        } catch (e) { }
    }

    return true;
}


export function selectSaidaRow(row, code) {

    if (!row)
        return false;

    const checkbox = row.querySelector(SAIDA_SELECTORS.checkboxSelector);

    if (!checkbox)
        return false;

    const checked =
        typeof checkbox.checked === 'boolean'
            ? checkbox.checked
            : checkbox.getAttribute?.('aria-checked') === 'true';

    if (!checked) {

        checkbox.click();

        try {

            checkbox.dispatchEvent(
                new Event('change', { bubbles: true })
            );

        } catch (e) { }
    }

    return true;
}


/* =========================================================
   MOTOR DE MARCACAO (lotes + "Carregar mais")
   ========================================================= */

const MAX_SESSIONS = 500;

const MAX_LOAD_CLICKS = 400;

const MAX_SCAN_ROUNDS = 300;


export function normalizeSaidaRowCode(value) {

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


export function extractSaidaRowCode(row) {

    if (!row)
        return null;

    for (const cell of Array.from(row.children || [])) {

        if (isOwnUiElement(cell))
            continue;

        const code = normalizeSaidaRowCode(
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

    return match ? normalizeSaidaCode(match[0]) : null;
}


export function findSaidaCarregarMaisButton(scope) {

    const root = scope || document;

    const candidates = queryAll(SAIDA_SELECTORS.openButtonSelectors, root)
        .filter(isReallyVisible)
        .filter(isElementEnabled)
        .filter(el => !isOwnUiElement(el));

    return candidates.find(element => {

        const text = getButtonText(element);

        if (!text)
            return false;

        return SAIDA_SELECTORS.carregarMaisTexts.some(term =>
            text === term ||
            text.includes(term)
        );
    }) || null;
}


function countSaidaModalRows(modal) {

    return queryAll(SAIDA_SELECTORS.rowSelector, modal)
        .filter(row => row.children && row.children.length > 1)
        .length;
}


async function waitForSaidaRowsGrowth(modal, previousCount, timeout = 4000) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(250);

        if (state !== 'ok')
            return state;

        if (countSaidaModalRows(modal) > previousCount)
            return 'ok';
    }

    return countSaidaModalRows(modal) > previousCount
        ? 'ok'
        : 'fail';
}


/**
 * Marca na modal ate `limit` itens da lista pendente.
 *
 * - So marca codigos presentes no conjunto pendente.
 * - Ignora codigos ja confirmados (estado salvo) e ja
 *   marcados na sessao atual.
 * - Reaproveita linhas JA marcadas na modal (retomada
 *   apos pausa, sem clicar de novo).
 * - Clique enviado sem confirmação do ERP = "pending":
 *   re-confere na próxima rodada, sem re-clicar já.
 */
const SAIDA_MAX_MARK_ATTEMPTS = 2;

export async function markSaidaRowsInScope(scope, limit, marker, pendingSet) {

    const result = {
        marked: 0,
        disabled: 0,
        pending: 0,
        skipped: 0
    };

    if (!scope || !(limit > 0) || !marker)
        return result;

    if (!pendingSet || !pendingSet.size)
        return result;

    if (!marker.attempts)
        marker.attempts = new Map();

    if (!marker.warned)
        marker.warned = new Set();

    const rows = queryAll(SAIDA_SELECTORS.rowSelector, scope)
        .filter(row => row.children && row.children.length > 1);

    for (const row of rows) {

        if (result.marked >= limit)
            break;

        const checkbox = queryAll(SAIDA_SELECTORS.checkboxSelectors, row)[0];

        if (!checkbox)
            continue;

        const code = extractSaidaRowCode(row);

        if (!code)
            continue;

        if (!pendingSet.has(code) || marker.sessionMarked.has(code))
            continue;

        if (checkboxChecked(checkbox)) {

            marker.attempts.delete(code);
            marker.sessionMarked.add(code);

            result.marked++;

            addSaidaLog(
                `✅ ${code} já estava marcado nesta seleção — reaproveitado.`
            );

            updatePanel();

            continue;
        }

        if (!isElementEnabled(checkbox)) {

            result.disabled++;

            addSaidaLog(
                `⏭️ ${code} indisponível para marcação (linha desabilitada).`
            );

            continue;
        }

        const attempts = marker.attempts.get(code) || 0;

        if (attempts >= SAIDA_MAX_MARK_ATTEMPTS) {

            result.skipped++;

            if (!marker.warned.has(code)) {

                marker.warned.add(code);

                addSaidaLog(
                    `⚠️ ${code}: não foi possível marcar após ${attempts} tentativa(s).`
                );
            }

            continue;
        }

        marker.attempts.set(code, attempts + 1);

        const quantity =
            marker.items?.[code]?.quantity;

        if (await markSaidaRow(row, code, quantity)) {

            marker.attempts.delete(code);
            marker.sessionMarked.add(code);

            result.marked++;

            addSaidaLog(
                `✅ ${code} marcado (lote: ${marker.sessionMarked.size}${quantity ? `, qtd. ${quantity}` : ''}).`
            );

            updatePanel();

            continue;
        }

        result.pending++;

        addSaidaLog(
            `🖱️ ${code}: clique enviado — o ERP ainda não confirmou a marcação (re-confere na próxima rodada).`
        );
    }

    return result;
}


function findSaidaQuantityInput(scope, row) {

    const roots = [row, scope].filter(Boolean);

    for (const root of roots) {

        for (const input of queryAll(SAIDA_SELECTORS.quantityInput, root)) {

            if (!isReallyVisible(input) || !isElementEnabled(input))
                continue;

            return input;
        }
    }

    return null;
}


export function findSaidaConfirmButton(scope) {

    const currentScope = scope || getSaidaScope();

    if (!currentScope)
        return null;

    const buttons = queryAll(SAIDA_SELECTORS.confirmButtonSelectors, currentScope)
        .filter(isReallyVisible)
        .filter(isElementEnabled)
        .filter(element => {

            const text = getButtonText(element);

            return SAIDA_SELECTORS.confirmTexts.some(term =>
                text === term ||
                text.startsWith(`${term} `) ||
                text.startsWith(`${term}(`) ||
                text.startsWith(`${term} (`)
            );
        });

    return buttons[buttons.length - 1] || null;
}


function getSaidaConfirmButton(modal) {

    const counted =
        getAdicionarButton();

    if (counted && (!modal || modal.contains?.(counted)))
        return counted;

    const candidates = queryAll(SAIDA_SELECTORS.confirmButtonSelectors, modal)
        .filter(isReallyVisible)
        .filter(isElementEnabled)
        .filter(el => !isOwnUiElement(el))
        .filter(element => {

            const text = getButtonText(element);

            return SAIDA_SELECTORS.confirmTexts.some(term =>
                text === term ||
                text.startsWith(`${term} `) ||
                text.startsWith(`${term}(`) ||
                text.startsWith(`${term} (`)
            );
        });

    return candidates[candidates.length - 1] || null;
}


/**
 * No ERP real, ao clicar em ADICIONAR a modal FECHA
 * sozinha. O proximo lote sempre comeca reabrindo a
 * modal.
 */
async function waitForSaidaModalClose(
    timeout = ERP.timeouts.modalClose
) {

    const start = Date.now();

    while (Date.now() - start < timeout) {

        const state = await controlledSleep(250);

        if (state !== 'ok')
            return state;

        if (!isAdicionarInsumoPage() && !getSaidaDialog())
            return 'ok';
    }

    return (!isAdicionarInsumoPage() && !getSaidaDialog())
        ? 'ok'
        : 'fail';
}


/**
 * Confirma o lote clicando no botao de confirmacao da
 * modal ("ADICIONAR (n)").
 *
 * Os codigos marcados so entram no "ja adicionados" do
 * estado DEPOIS da confirmacao com sucesso (assim uma
 * queda de fluxo re-marca o que ficou de fora).
 */
async function commitSaidaBatch(codes) {

    if (!codes.length)
        return 'ok';

    const modal =
        getAdicionarInsumoModal() || getSaidaDialog();

    if (!modal) {

        addSaidaLog(
            '⚠️ A modal não está aberta para confirmar o lote da saída.'
        );

        return 'fail';
    }

    const button =
        getSaidaConfirmButton(modal);

    if (!button) {

        addSaidaLog(
            '⚠️ Botão de confirmação ("Adicionar"/"Confirmar") não encontrado para o lote da saída.'
        );

        return 'fail';
    }

    const label = getButtonText(button);

    const clicked = clickElement(button);

    if (!clicked) {

        addSaidaLog(
            '⚠️ Não foi possível clicar no botão de confirmação da saída.'
        );

        return 'fail';
    }

    addSaidaLog(
        `✅ Confirmando o lote da saída com ${codes.length} item(ns)${label ? ` (${label})` : ''}.`
    );

    const closed = await waitForSaidaModalClose();

    if (closed === 'pause' || closed === 'cancel')
        return closed;

    if (closed !== 'ok') {

        addSaidaLog(
            '⚠️ A modal não fechou após a confirmação. Confirme manualmente e clique INICIAR SAÍDA para continuar.'
        );

        return 'fail';
    }

    const state = getSaidaState();

    saveSaidaState({
        added: [
            ...state.added,
            ...codes.filter(code => !state.added.includes(code))
        ],
        batches: state.batches + 1
    });

    updatePanel();

    return 'ok';
}


/**
 * Sessao = ciclo de modal: marcar itens da lista que
 * aparecem nas paginas da modal (lotes de BATCH_SIZE)
 * clicando em "Carregar mais" quando acabar a pagina.
 *
 * Retorna { status: 'ok'|'pause'|'cancel'|'fail', codes: [...], more }.
 */
async function processSaidaSession(pendingSet, batchSize) {

    const modal =
        getAdicionarInsumoModal() || getSaidaDialog();

    if (!modal) {

        addSaidaLog(
            '⚠️ Modal de insumos não está aberta para marcar o lote da saída.'
        );

        return { status: 'fail', codes: [], more: false };
    }

    const marker = {
        sessionMarked: new Set(),
        items: getSaidaItemsFromStorage(),
        attempts: new Map(),
        warned: new Set()
    };

    let loadClicks = 0;

    addSaidaLog(
        `🔁 Saída: marcando o lote (0/${batchSize}) — ${pendingSet.size} item(ns) pendente(s).`
    );

    updatePanel();


    for (let round = 0; round < MAX_SCAN_ROUNDS; round++) {

        if (appState.stopRequested)
            return { status: 'cancel', codes: [], more: false };

        if (appState.pauseRequested || appState.automationState === 'paused')
            return { status: 'pause', codes: [], more: false };

        const scan = await markSaidaRowsInScope(
            modal,
            batchSize - marker.sessionMarked.size,
            marker,
            pendingSet
        );

        if (marker.sessionMarked.size >= batchSize) {

            /*
             * Lote completo. "Carregar mais" ativo aqui
             * significa que ainda existem itens depois
             * desta remessa (abrimos a modal de novo
             * para o proximo ciclo).
             */
            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: !!findSaidaCarregarMaisButton(modal)
            };
        }

        if (scan.pending > 0) {

            /*
             * Há cliques ainda não confirmados pelo ERP.
             * NÃO avançar a página agora: re-varre na
             * próxima rodada.
             */
            await controlledSleep(300);
            continue;
        }

        const loadButton =
            findSaidaCarregarMaisButton(modal);

        if (!loadButton) {

            if (
                marker.sessionMarked.size === 0 &&
                round === 0
            ) {
                addSaidaLog(
                    'ℹ️ Nenhum item pendente marcável nesta página da modal de saída.'
                );
            }

            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: false
            };
        }

        if (loadClicks >= MAX_LOAD_CLICKS) {

            addSaidaLog(
                '⚠️ Limite de cliques em "Carregar mais" atingido. Encerrando a sessão.'
            );

            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: false
            };
        }

        const previousCount =
            countSaidaModalRows(modal);

        loadClicks++;

        addSaidaLog(
            `⤵️ Clicando em "Carregar mais" para buscar mais itens (${loadClicks}).`
        );

        try {

            appState.suppressHooks = true;

            loadButton.click();

        } catch (e) {

            addSaidaLog('⚠️ Não foi possível clicar em "Carregar mais".');

        } finally {

            appState.suppressHooks = false;
        }

        const grown = await waitForSaidaRowsGrowth(
            modal,
            previousCount
        );

        if (grown === 'pause' || grown === 'cancel')
            return { status: grown, codes: [], more: false };

        if (grown !== 'ok') {

            addSaidaLog(
                '⚠️ "Carregar mais" não trouxe novas linhas — fechando o lote com o que já foi marcado.'
            );

            return {
                status: 'ok',
                codes: Array.from(marker.sessionMarked),
                more: !!findSaidaCarregarMaisButton(modal)
            };
        }
    }

    return {
        status: 'ok',
        codes: Array.from(marker.sessionMarked),
        more: !!findSaidaCarregarMaisButton(modal)
    };
}


function interruptSaida(kind, message) {

    appState.activeFlow = 'saida';

    const total =
        getSaidaCodesFromStorage().length;

    const added =
        getSaidaState().added.length;

    if (kind === 'pause') {

        appState.automationState = 'paused';
        saveSaidaProgress(Math.min(total, added), total, true, []);

        const finalMessage =
            message ||
            'Saída pausada. Clique INICIAR SAÍDA para continuar.';

        setSaidaMessage(finalMessage);
        addSaidaLog(`⏸️ ${finalMessage}`);
        updatePanel();

        return;
    }

    if (kind === 'cancel') {

        appState.automationState = 'cancelled';
        saveSaidaProgress(Math.min(total, added), total, true, []);

        const finalMessage =
            message ||
            'Saída cancelada. O progresso foi mantido.';

        setSaidaMessage(finalMessage);
        addSaidaLog(`⛔ ${finalMessage}`);
        updatePanel();

        return;
    }

    appState.automationState = 'paused';
    saveSaidaProgress(Math.min(total, added), total, true, []);

    const finalMessage =
        message || 'Saída mensal pausada por falha.';

    setSaidaMessage(finalMessage);
    addSaidaLog(`⚠️ ${finalMessage}`);
    updatePanel();
}


function finishSaida(notFound) {

    const codes =
        getSaidaCodesFromStorage();

    const total = codes.length;

    const state =
        getSaidaState();

    const addedSet = new Set(state.added);

    const added =
        codes.filter(code => addedSet.has(code)).length;

    appState.automationState = 'completed';

    saveSaidaProgress(total, total, true, notFound);

    const message =
        notFound.length
            ? `Saída: ${added} item(ns) adicionado(s). ${notFound.length} não encontrado(s): ${notFound.join(', ')}.`
            : `Saída concluída! ${added} item(ns) adicionado(s).`;

    setSaidaMessage(message);
    addSaidaLog(`🏁 ${message}`);
    updatePanel();

    showToast(
        message,
        notFound.length ? 'warning' : 'success'
    );
}


export async function runSaidaBatch() {

    const codes = getSaidaCodesFromStorage();
    const total = codes.length;

    if (!total) {

        setSaidaMessage('Nenhum item carregado para saída.');

        updatePanel();

        return;
    }

    const batchSize =
        Number(SAIDA_SELECTORS.batchSize) || Number(BATCH_SIZE) || 10;

    setSaidaMessage(
        'Saída: marcando e adicionando os itens carregados em lotes...'
    );

    addSaidaLog(
        `▶️ Saída: iniciando a marcação da lista (${total} item(ns), lotes de ${batchSize}).`
    );

    updatePanel();

    for (let session = 1; session <= MAX_SESSIONS; session++) {

        if (appState.stopRequested) {
            interruptSaida('cancel');
            return;
        }

        if (
            appState.pauseRequested ||
            appState.automationState === 'paused'
        ) {
            interruptSaida('pause');
            return;
        }

        const state = getSaidaState();

        const addedSet = new Set(state.added);

        const pending =
            codes.filter(code => !addedSet.has(code));

        if (!pending.length) {

            finishSaida([]);

            return;
        }

        saveSaidaProgress(
            Math.min(total, state.added.length),
            total,
            false,
            []
        );

        const ensured = await ensureSaidaSearchArea();

        if (ensured === 'pause') {
            interruptSaida('pause');
            return;
        }

        if (ensured === 'cancel') {
            interruptSaida('cancel');
            return;
        }

        if (ensured !== 'ok') {

            interruptSaida(
                'fail',
                'Não foi possível abrir a modal de insumos da saída. Abra a tela e clique INICIAR SAÍDA para continuar.'
            );

            return;
        }

        const result =
            await processSaidaSession(new Set(pending), batchSize);

        if (result.status === 'pause') {
            interruptSaida('pause');
            return;
        }

        if (result.status === 'cancel') {
            interruptSaida('cancel');
            return;
        }

        if (result.status === 'fail') {

            interruptSaida(
                'fail',
                'Falha ao marcar itens na modal da saída. Automação pausada.'
            );

            return;
        }

        /*
         * Nada marcado E a modal nao tem mais paginas:
         * a varredura acabou. O que sobrou da lista
         * nao existe na modal.
         */
        if (!result.codes.length && !result.more) {

            finishSaida(pending);

            return;
        }

        if (!result.codes.length) {

            /*
             * Sem marcacao nesta rodsada, mas ainda
             * ha paginas ("Carregar mais" falhou em
             * crescer): tenta de novo na proxima sessao.
             */
            const settle = await controlledSleep(500);

            if (settle !== 'ok') {
                interruptSaida(settle);
                return;
            }

            continue;
        }

        const committed =
            await commitSaidaBatch(result.codes);

        if (committed === 'pause') {
            interruptSaida('pause');
            return;
        }

        if (committed === 'cancel') {
            interruptSaida('cancel');
            return;
        }

        if (committed !== 'ok') {

            interruptSaida(
                'fail',
                'Falha ao confirmar o lote da saída. Confira a tela e clique INICIAR SAÍDA para continuar.'
            );

            return;
        }

        const overall =
            getSaidaState().added.length;

        setSaidaMessage(
            `Lote confirmado (${result.codes.length} item(ns), ${overall}/${total} no total). Preparando o próximo lote...`
        );

        addSaidaLog(
            `⏭️ Lote de saída confirmado com ${result.codes.length} item(ns) — ${overall}/${total} adicionado(s).`
        );

        updatePanel();

        if (result.more) {

            const settle = await controlledSleep(500);

            if (settle === 'pause' || settle === 'cancel') {
                interruptSaida(settle);
                return;
            }
        }
    }

    interruptSaida(
        'fail',
        'Limite de sessões da saída atingido. Confira a tela e clique INICIAR SAÍDA para continuar.'
    );
}


export async function playSaidaAutomation() {

    if (!appState.extensionEnabled)
        return;

    if (appState.currentRunPromise) {

        showToast(
            'Já existe uma automação em execução. Aguarde ou cancele antes de iniciar outra.',
            'warning'
        );

        return;
    }

    const codes = getSaidaCodesFromStorage();
    const total = codes.length;

    if (!total) {

        const message =
            'Nenhum item carregado para saída. Cole ou carregue a lista primeiro.';

        setSaidaMessage(message);
        showToast(message, 'warning');
        updatePanel();

        return;
    }

    if (appState.stopRequested)
        appState.stopRequested = false;

    if (appState.pauseRequested)
        appState.pauseRequested = false;

    appState.activeFlow = 'saida';
    appState.automationState = 'running';

    const added =
        getSaidaState().added.length;

    saveSaidaProgress(
        Math.min(total, added),
        total,
        false,
        []
    );

    setSaidaMessage(
        added > 0
            ? `Iniciando saída no item ${added + 1} de ${total} (retomando o que já foi adicionado)...`
            : `Iniciando saída mensal (${total} item(ns))...`
    );

    addSaidaLog(
        `▶️ Saída: iniciando — ${total} item(ns) na lista, ${added} já adicionado(s).`
    );

    updatePanel();

    appState.currentRunPromise = runSaidaBatch();

    try {
        await appState.currentRunPromise;
    } finally {
        appState.currentRunPromise = null;
    }
}


export function pauseSaidaAutomation() {

    if (appState.activeFlow !== 'saida')
        return;

    if (appState.automationState === 'running') {

        appState.pauseRequested = true;

        setSaidaMessage('Pausando após o item atual...');
        addSaidaLog('⏸️ Solicitação de pausa da saída recebida.');

        updatePanel();

        return;
    }

    if (appState.automationState === 'paused') {

        setSaidaMessage(
            'Saída pausada. Clique INICIAR SAÍDA para continuar.'
        );

        updatePanel();
    }
}


export function cancelSaidaAutomation() {

    appState.activeFlow = 'saida';

    appState.stopRequested = true;
    appState.pauseRequested = false;

    const total =
        getSaidaCodesFromStorage().length;

    const progress =
        getSaidaProgress(total);

    saveSaidaProgress(
        progress.nextIndex,
        total,
        true,
        progress.notFound
    );

    appState.automationState = 'cancelled';

    const message =
        'Saída cancelada. O progresso foi mantido.';

    setSaidaMessage(message);
    addSaidaLog(`⛔ ${message}`);

    updatePanel();
}


export function restartSaidaAutomation() {

    appState.activeFlow = 'saida';

    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.currentRunPromise = null;

    const total =
        getSaidaCodesFromStorage().length;

    resetSaidaProgress(total);
    resetSaidaAdded();

    appState.automationState = 'idle';

    const message =
        `Controle da saída zerado (${total} item(ns)). Clique INICIAR SAÍDA para começar novamente.`;

    setSaidaMessage(message);
    addSaidaLog(`🔄 ${message}`);

    updatePanel();
}


export function clearSaidaAutomation() {

    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.automationState = 'idle';
    appState.activeFlow = 'saida';

    clearSaidaData();
    resetSaidaAdded();

    const message =
        'Lista de saída limpa.';

    setSaidaMessage(message);
    addSaidaLog(`🗑️ ${message}`);

    updatePanel();
}


export function parseSaidaText(text) {

    const raw = String(text ?? '').trim();

    if (!raw)
        return { items: {}, ignored: 0 };


    const payload = parseClipboardPayload(raw);

    if (payload)
        return { items: payload.items, ignored: 0 };


    if (/^[\[{]/.test(raw)) {

        try {

            const parsed = JSON.parse(raw);

            if (
                parsed &&
                typeof parsed === 'object' &&
                !Array.isArray(parsed)
            ) {

                const source =
                    parsed.items &&
                    typeof parsed.items === 'object' &&
                    !Array.isArray(parsed.items)
                        ? parsed.items
                        : parsed;

                const items = {};

                Object.keys(source).forEach(key => {

                    if (
                        key === 'metadata' ||
                        key === 'source' ||
                        key === 'timestamp'
                    ) {
                        return;
                    }

                    const value = source[key];

                    const code = normalizeSaidaCode(
                        value && typeof value === 'object'
                            ? value.code || key
                            : key
                    );

                    const rawQuantity =
                        value && typeof value === 'object'
                            ? value.quantity ?? ''
                            : value ?? '';

                    const quantity =
                        parseQuantity(rawQuantity) ||
                        cleanText(rawQuantity);

                    if (!code || !quantity)
                        return;

                    items[code] = { code, quantity };
                });

                return { items, ignored: 0 };
            }

        } catch (e) { }
    }


    const items = {};
    let ignored = 0;

    for (const rawLine of raw.split(/\r?\n/)) {

        const line = rawLine.trim();

        if (
            !line ||
            line.startsWith('#') ||
            line.startsWith('//')
        ) {
            continue;
        }

        const code = extractFirstCode(line);

        if (!code) {
            ignored++;
            continue;
        }

        const match =
            line.match(/\bMAT\s*[-_]?\s*\d+\b/i) ||
            line.match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/i);

        const remainder = match
            ? line.slice(match.index + match[0].length)
            : line;

        const quantity = parseQuantity(remainder);

        if (!quantity) {
            ignored++;
            continue;
        }

        items[code] = { code, quantity };
    }

    return { items, ignored };
}


export function loadSaidaItemsFromText(text) {

    if (appState.currentRunPromise) {

        const message =
            'Pare a automação atual antes de carregar uma nova lista de saída.';

        setSaidaMessage(message);
        showToast(message, 'warning');

        return 0;
    }

    const { items, ignored } = parseSaidaText(text);

    const count = saveSaidaItems(items);

    if (!count) {

        const message =
            'Nenhum item válido encontrado. Use linhas como "MAT001; 5".';

        setSaidaMessage(message);
        addSaidaLog(`⚠️ ${message}`);
        showToast(message, 'warning');
        updatePanel();

        return 0;
    }

    resetSaidaAdded();

    appState.activeFlow = 'saida';
    appState.automationState = 'idle';
    appState.stopRequested = false;
    appState.pauseRequested = false;

    const message =
        ignored > 0
            ? `${count} item(ns) carregado(s) para saída — ${ignored} linha(s) ignorada(s).`
            : `${count} item(ns) carregado(s) para saída.`;

    setSaidaMessage(message);
    addSaidaLog(`✅ ${message}`);
    showToast(message, 'success');
    updatePanel();

    return count;
}


registerControls({
    loadSaida: loadSaidaItemsFromText,
    clearSaida: clearSaidaAutomation,
    playSaida: playSaidaAutomation,
    pauseSaida: pauseSaidaAutomation,
    cancelSaida: cancelSaidaAutomation,
    restartSaida: restartSaidaAutomation
});
