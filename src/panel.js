/* =========================================================
   PAINEL FLUTUANTE
   ========================================================= */

import { CLIPBOARD_SOURCE, PANEL_ID, STORAGE_KEY, UI_CLASS } from './config'
import { appState, controls } from './state'
import { log } from './utils'
import { getCodesFromStorage, getDepositoState, getItemsFromStorage, getMetadataFromStorage, getPedidoProgress, getProgress, getSaidaCodesFromStorage, getSaidaItemsFromStorage, getSaidaProgress, getStorageData, loadActiveTab, loadPanelState, parseClipboardPayload, saveActiveTab, saveClipboardPayload, savePanelPosition, savePanelState, setProgressListener } from './storage'
import { readClipboardText, writeClipboardText } from './clipboard'
import { isAppSheetHost, isPedidoPage, isTransferenciaPage } from './pages'
import {
    applyFabricacaoProducaoNaTransferencia,
    computeFabricacaoProducao,
    ensureFabricacaoCatalogo,
    ensureFabricacaoDraft,
    ensureFabricacaoProducao,
    fabricacaoDeleteProduto,
    fabricacaoDraftNovo,
    fabricacaoDraftSaveProduct,
    fabricacaoDraftSetInsumos,
    fabricacaoDraftStart,
    fabricacaoBuscaTermo,
    fabricacaoExportarCatalogoJson,
    fabricacaoImportarCatalogoJson,
    fabricacaoProducaoAdicionarSelecionados,
    fabricacaoProducaoLimpar,
    fabricacaoProducaoRemoveLine,
    fabricacaoProducaoSetQuantity,
    fabricacaoProducaoSetSubTab,
    fabricacaoProducaoSubTab,
    fabricacaoRestaurarPadrao,
    roundFabricacaoQuantity,
    formatFabricacaoQuantity,
    getFabricacaoInsumos,
    getFabricacaoProdutos,
    getInsumoName
} from './fabricacao'

export function getPanel() {
    return document.getElementById(PANEL_ID);
}


/**
 * HTML do painel expandido.
 *
 * Compartilhado entre a criacao inicial e a expansao
 * apos ser minimizado.
 */
const PANEL_HTML = `

        <div
            class="mc-panel-header"
            data-drag-handle="true"
        >

            <div class="mc-panel-title">
                ⚡ Automação Mais Controle
            </div>

            <div class="mc-panel-header-actions">

                <button
                    type="button"
                    class="mc-panel-minimize"
                    title="Minimizar"
                >
                    −
                </button>

            </div>

        </div>


        <div class="mc-panel-status">
            Status:
            <strong>Pronto</strong>
        </div>


        <nav class="mc-panel-tabs" role="tablist">

            <button
                type="button"
                class="mc-tab-button"
                data-mc-tab="transferencia"
                role="tab"
            >
                📦 Transferência
            </button>

            <button
                type="button"
                class="mc-tab-button"
                data-mc-tab="deposito"
                role="tab"
            >
                🏦 Depósito
            </button>

            <button
                type="button"
                class="mc-tab-button"
                data-mc-tab="fabricacao"
                role="tab"
            >
                🏭 Fabricação
            </button>

        </nav>


        <div class="mc-panel-body">

            <section
                class="mc-tab-panel"
                data-tab-panel="transferencia"
                role="tabpanel"
            >

                <div class="mc-panel-line">
                    Itens:
                    <strong class="mc-progress">
                        0 / 0
                    </strong>
                </div>


                <div class="mc-panel-line">
                    Atual:
                    <strong class="mc-current">
                        -
                    </strong>
                </div>


                <div class="mc-panel-line">
                    Encontrados:
                    <strong class="mc-found">
                        0
                    </strong>
                </div>


                <div class="mc-panel-items"></div>


                <div class="mc-panel-notfound">
                    Não encontrados:
                    <strong>-</strong>
                </div>


                <div class="mc-panel-message">
                    Pronto para iniciar.
                </div>


                <div class="mc-panel-actions"></div>


                <div class="mc-panel-log"></div>


                <button
                    type="button"
                    class="mc-btn mc-log-copy"
                    data-mc-log-target=".mc-panel-log"
                >
                    📋 COPIAR LOG
                </button>


                <div class="mc-panel-buttons">

                    <button
                        type="button"
                        class="mc-btn mc-play"
                    >
                        ▶️ PLAY
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-pause"
                    >
                        ⏸️ PAUSAR
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-cancel"
                    >
                        ⛔ CANCELAR
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-restart"
                    >
                        🔄 REINICIAR
                    </button>

                </div>

            </section>


            <section
                class="mc-tab-panel"
                data-tab-panel="deposito"
                role="tabpanel"
                hidden
            >

                <div class="mc-deposito-hint">
                    1) Na tela do depósito, clique em ADICIONAR INSUMO.
                    2) ▶️ ADICIONAR TUDO marca os itens (10 em 10, clicando em "Carregar mais") e confirma os lotes, sem repetir itens já adicionados.
                    3) Escolha a % e clique 🧮 PREENCHER BAIXA: a quantidade = estoque × % (arredondado para baixo, nunca zera). O botão DAR SAÍDA é clicado por você.
                </div>


                <label class="mc-deposito-label">
                    Baixa sobre o estoque
                </label>


                <div class="mc-pct-row">

                    <button
                        type="button"
                        class="mc-btn mc-pct"
                        data-mc-pct="10"
                    >
                        10%
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-pct"
                        data-mc-pct="25"
                    >
                        25%
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-pct"
                        data-mc-pct="50"
                    >
                        50%
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-pct"
                        data-mc-pct="75"
                    >
                        75%
                    </button>

                </div>


                <div class="mc-panel-line">
                    Adicionados:
                    <strong class="mc-deposito-added">
                        0
                    </strong>
                </div>


                <div class="mc-panel-line">
                    Lotes:
                    <strong class="mc-deposito-batches">
                        0
                    </strong>
                </div>


                <div class="mc-panel-line">
                    Preenchidas:
                    <strong class="mc-deposito-filled">
                        0
                    </strong>
                </div>


                <div class="mc-panel-items mc-deposito-items"></div>


                <div class="mc-panel-message mc-deposito-message">
                    Abra a tela do depósito para começar a baixa.
                </div>


                <div class="mc-panel-log mc-deposito-log"></div>


                <button
                    type="button"
                    class="mc-btn mc-log-copy"
                    data-mc-log-target=".mc-deposito-log"
                >
                    📋 COPIAR LOG
                </button>


                <div class="mc-panel-buttons mc-deposito-buttons">

                    <button
                        type="button"
                        class="mc-btn mc-deposito-play"
                    >
                        ▶️ ADICIONAR TUDO
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-deposito-fill"
                    >
                        🧮 PREENCHER BAIXA
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-deposito-pause"
                    >
                        ⏸️ PAUSAR
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-deposito-cancel"
                    >
                        ⛔ CANCELAR
                    </button>


                    <button
                        type="button"
                        class="mc-btn mc-deposito-restart"
                    >
                        🔄 REINICIAR
                    </button>

                </div>

            </section>


            <section
                class="mc-tab-panel"
                data-tab-panel="fabricacao"
                role="tabpanel"
                hidden
            >

                <div class="mc-fab-subnav">

                    <button
                        type="button"
                        class="mc-fab-subtab"
                        data-fab-subtab="producao"
                    >
                        🏭 Produção
                    </button>

                    <button
                        type="button"
                        class="mc-fab-subtab"
                        data-fab-subtab="cadastro"
                    >
                        📘 Cadastro
                    </button>

                </div>


                <div data-fab-view="producao" hidden>

                    <div class="mc-fab-section-title">
                        🚚 Mandar insumos para a oficina
                    </div>


                    <div class="mc-fab-actions">

                        <button
                            type="button"
                            class="mc-btn mc-fab-producao-add"
                        >
                            ➕ ADICIONAR PRODUTO
                        </button>

                    </div>


                    <div class="mc-fab-modal" data-fab-modal="producao" hidden>

                        <div class="mc-fab-modal-title">
                            🛠️ Selecionar itens
                        </div>


                        <input
                            class="mc-fab-modal-search"
                            spellcheck="false"
                            placeholder="🔎 Filtrar por nome..."
                        >


                        <div class="mc-fab-modal-list"></div>


                        <div class="mc-fab-actions">

                            <button
                                type="button"
                                class="mc-btn mc-fab-modal-ok"
                            >
                                ✔️ ADICIONAR
                            </button>


                            <button
                                type="button"
                                class="mc-btn mc-fab-modal-cancel"
                            >
                                ✖ CANCELAR
                            </button>

                        </div>

                    </div>


                    <div class="mc-fab-cart"></div>


                    <div class="mc-fab-actions">

                        <button
                            type="button"
                            class="mc-btn mc-fab-buscar"
                        >
                            ⚡ BUSCAR INSUMOS
                        </button>


                        <button
                            type="button"
                            class="mc-btn mc-fab-clear"
                        >
                            🗑️ LIMPAR PRODUÇÃO
                        </button>

                    </div>


                    <div class="mc-fab-result" hidden></div>

                </div>


                <div data-fab-view="cadastro" hidden>

                    <div class="mc-fab-section-title">
                        📘 Itens produzidos
                    </div>


                    <input
                        class="mc-fab-search"
                        spellcheck="false"
                        placeholder="🔎 Pesquisar item..."
                    >


                    <div class="mc-fab-items"></div>


                    <div class="mc-fab-actions">

                        <button
                            type="button"
                            class="mc-btn mc-fab-newitem"
                        >
                            ➕ ADICIONAR NOVO ITEM
                        </button>

                    </div>


                    <div class="mc-fab-modal" data-fab-modal="cadastro" hidden>

                        <div class="mc-fab-modal-title">
                            ➕ Novo item
                        </div>


                        <input
                            class="mc-fab-cad-nome"
                            spellcheck="false"
                            placeholder="Nome do item produzido (ex.: Chafariz)"
                        >


                        <div class="mc-fab-cad-list"></div>


                        <div class="mc-fab-actions">

                            <button
                                type="button"
                                class="mc-btn mc-fab-cad-addrow"
                            >
                                ➕ INSUMO
                            </button>


                            <button
                                type="button"
                                class="mc-btn mc-fab-cad-save"
                            >
                                💾 SALVAR
                            </button>


                            <button
                                type="button"
                                class="mc-btn mc-fab-cad-cancel"
                            >
                                ✖ CANCELAR
                            </button>

                        </div>

                    </div>


                    <div class="mc-marg-top mc-panel-line">
                        Itens:
                        <strong class="mc-fab-count">
                            0
                        </strong>
                    </div>


                    <div class="mc-fab-section-title">
                        📄 Backup do catálogo (JSON)
                    </div>


                    <textarea
                        id="mc-fab-json"
                        class="mc-fab-json"
                        spellcheck="false"
                        placeholder="Cole aqui um JSON do catálogo para importar"
                    ></textarea>


                    <div class="mc-fab-actions">

                        <button
                            type="button"
                            class="mc-btn mc-fab-export"
                        >
                            📤 EXPORTAR
                        </button>


                        <button
                            type="button"
                            class="mc-btn mc-fab-import"
                        >
                            📥 IMPORTAR (SUBSTITUIR)
                        </button>


                        <button
                            type="button"
                            class="mc-btn mc-fab-reset"
                        >
                            🔄 RESTAURAR PADRÃO
                        </button>

                    </div>

                </div>


                <div class="mc-marg-top mc-panel-message mc-fab-message">
                    Escolha a sub-aba: Produção para mandar insumos à oficina, Cadastro para o catálogo.
                </div>


                <div class="mc-panel-log mc-fab-log"></div>


                <button
                    type="button"
                    class="mc-btn mc-log-copy"
                    data-mc-log-target=".mc-fab-log"
                >
                    📋 COPIAR LOG
                </button>

            </section>

        </div>
    `;

const PANEL_ACTIONS = [
    {
        selector: '.mc-paste-panel',
        className: 'mc-paste-panel',
        text: '📥 CARREGAR / COLAR INSUMOS',
        title: 'Carregar os insumos copiados do AppSheet via Área de Transferência'
    },
    {
        selector: '.mc-copy-panel',
        className: 'mc-copy-panel',
        text: '📋 COPIAR INSUMOS DO APPSHEET',
        title: 'Copiar os insumos exibidos no AppSheet'
    },
    {
        selector: '.mc-copy-pedido',
        className: 'mc-copy-pedido',
        text: '📋 COPIAR INSUMOS DO PEDIDO',
        title: 'Copiar os itens da solicitação/pedido atual'
    },
    {
        selector: '.mc-pedido-panel',
        className: 'mc-pedido-panel',
        text: '⚡ ADICIONAR ITENS NO PEDIDO',
        title: 'Abrir a modal, buscar e marcar os itens do pedido'
    },
    {
        selector: '.mc-fill-panel',
        className: 'mc-fill-panel',
        text: '⚡ PREENCHER QUANTIDADES',
        title: 'Preencher as quantidades copiadas na Transferência'
    }
];


function ensurePanelActions(panel) {

    let container =
        panel.querySelector(
            '[data-tab-panel="transferencia"] .mc-panel-actions'
        ) ||
        panel.querySelector('.mc-panel-actions');

    if (!container) {

        container =
            document.createElement('div');

        container.className =
            'mc-panel-actions';

        const host =
            panel.querySelector(
                '[data-tab-panel="transferencia"]'
            ) || panel;

        host.appendChild(container);
    }


    for (const action of PANEL_ACTIONS) {

        if (panel.querySelector(action.selector))
            continue;


        const button =
            document.createElement('button');

        button.type = 'button';

        button.className =
            `mc-btn ${action.className}`;

        button.textContent =
            action.text;

        button.title =
            action.title;

        button.hidden = true;

        container.appendChild(button);
    }


    return container;
}


let activeTab = null;

let panelSizeHandler = null;


function normalizeTab(tab) {
    return tab === 'deposito'
        ? 'deposito'
        : tab === 'fabricacao'
            ? 'fabricacao'
            : 'transferencia';
}


function clampNumber(value, min, max) {
    return Math.min(Math.max(value, min), max);
}


function applyPanelGeometry(panel, state) {

    if (!panel) return;

    const viewportWidth = Number(window.innerWidth) || 1440;
    const viewportHeight = Number(window.innerHeight) || 900;

    const minWidth = 320;
    const minHeight = 480;

    const maxWidth = Math.max(minWidth, viewportWidth - 10);
    const maxHeight = Math.max(minHeight, viewportHeight - 10);

    const width = Number(state?.width);
    const height = Number(state?.height);

    if (Number.isFinite(width) && width > 0) {
        panel.style.width =
            `${clampNumber(width, minWidth, maxWidth)}px`;
    }

    if (Number.isFinite(height) && height > 0) {
        panel.style.height =
            `${clampNumber(height, minHeight, maxHeight)}px`;
    }

    const left = Number(state?.left);
    const top = Number(state?.top);

    if (!Number.isFinite(left) || !Number.isFinite(top))
        return;

    const effectiveWidth =
        clampNumber(
            Number.isFinite(width) && width > 0 ? width : (panel.offsetWidth || 380),
            minWidth,
            maxWidth
        );

    const effectiveHeight =
        clampNumber(
            Number.isFinite(height) && height > 0 ? height : (panel.offsetHeight || 620),
            minHeight,
            maxHeight
        );

    panel.style.left =
        `${clampNumber(left, 5, Math.max(5, viewportWidth - effectiveWidth - 5))}px`;

    panel.style.top =
        `${clampNumber(top, 5, Math.max(5, viewportHeight - effectiveHeight - 5))}px`;

    panel.style.right = 'auto';
}


function applyActiveTab(panel, tab) {

    if (!panel) return;

    const current = normalizeTab(tab);

    for (const button of panel.querySelectorAll('.mc-tab-button')) {

        const selected =
            button.dataset.mcTab === current;

        button.classList.toggle('mc-tab-active', selected);
        button.setAttribute('aria-selected', selected ? 'true' : 'false');
    }

    for (const section of panel.querySelectorAll('[data-tab-panel]')) {
        section.hidden =
            section.dataset.tabPanel !== current;
    }
}


export function getActivePanelTab() {
    return normalizeTab(activeTab || loadActiveTab());
}


export function setActivePanelTab(tab) {

    activeTab = normalizeTab(tab);

    const panel = getPanel();

    if (panel && !panel.classList.contains('mc-collapsed')) {
        applyActiveTab(panel, activeTab);
    }

    saveActiveTab(activeTab);

    if (panel) updatePanel();
}


function clearPanelBox(box) {

    if (!box) return;

    while (box.firstChild)
        box.removeChild(box.firstChild);
}


/**
 * Evita reconstruir regiões com campo em edição:
 * substituir o <input> enquanto ele tem foco mata
 * a digitação do usuario no navegador.
 */
function isEditingInside(box) {

    if (!box) return false;

    const active =
        typeof document !== 'undefined'
            ? document.activeElement
            : null;

    if (!active) return false;

    const tag = (active.tagName || '').toUpperCase();

    if (
        tag !== 'INPUT' &&
        tag !== 'TEXTAREA' &&
        tag !== 'SELECT'
    ) {
        return false;
    }

    return active === box || box.contains?.(active);
}


function setupPanelSizeTracking(panel) {

    if (!panel) return;

    if (panel._mcResizeObserver) {
        panel._mcResizeObserver.disconnect();
        panel._mcResizeObserver = null;
    }

    if (typeof ResizeObserver !== 'undefined') {

        panel._mcResizeObserver =
            new ResizeObserver(() => {

                if (panel.classList.contains('mc-collapsed'))
                    return;

                clearTimeout(panel._mcResizeTimer);

                panel._mcResizeTimer =
                    setTimeout(() => savePanelPosition(panel), 300);
            });

        panel._mcResizeObserver.observe(panel);
    }

    if (panelSizeHandler) {
        panel.removeEventListener('pointerup', panelSizeHandler);
        panel.removeEventListener('mouseup', panelSizeHandler);
    }

    panelSizeHandler = () => {

        if (panel.classList.contains('mc-collapsed'))
            return;

        if (isEditingInside(panel))
            return;

        savePanelPosition(panel);
    };

    panel.addEventListener('pointerup', panelSizeHandler);
    panel.addEventListener('mouseup', panelSizeHandler);
}


export function createPanel(force = false) {

    if (!appState.extensionEnabled && !force) return null;

    let panel = getPanel();

    if (panel) {

        ensurePanelActions(panel);
        updatePanel();

        return panel;
    }


    panel = document.createElement('div');

    panel.id = PANEL_ID;

    panel.className = UI_CLASS;


    panel.innerHTML = PANEL_HTML;

    ensurePanelActions(panel);


    document.body.appendChild(panel);


    activeTab = loadActiveTab();

    applyPanelGeometry(panel, loadPanelState());
    applyActiveTab(panel, activeTab);

    setupPanelEvents(panel);
    setupPanelSizeTracking(panel);

    renderPanelLogHistory();

    updatePanel();

    return panel;
}


function copyFromAppSheet() {

    if (typeof controls.copyAppSheet === 'function') {
        controls.copyAppSheet();
        return;
    }

    setPanelMessage(
        'A cópia do AppSheet não está disponível nesta tela.'
    );
}


function readSharedPayloadFallback() {

    const raw = getStorageData(STORAGE_KEY, null);

    if (!raw)
        return null;

    const direct = parseClipboardPayload(raw);

    if (direct)
        return direct;

    const items = getItemsFromStorage();
    const metadata = getMetadataFromStorage();

    if (!Object.keys(items).length)
        return null;

    return {
        source: CLIPBOARD_SOURCE,
        timestamp: Date.now(),
        metadata,
        items
    };
}


export async function pasteInsumosFromClipboard() {

    const text = await readClipboardText();

    let payload = parseClipboardPayload(text);
    let origin = 'Clipboard';

    if (!payload && !text) {

        payload = readSharedPayloadFallback();

        if (payload)
            origin = 'memória compartilhada';
    }


    if (!payload) {

        const message =
            'Nenhum dado válido do AppSheet encontrado na Área de Transferência.';

        addLog(`⚠️ ${message}`);
        setPanelMessage(message);
        showToast(message, 'warning');
        updatePanel();

        return false;
    }


    const count = saveClipboardPayload(payload);

    if (!count) {

        const message =
            'O conteúdo colado não possui insumos válidos.';

        addLog(`⚠️ ${message}`);
        setPanelMessage(message);
        showToast(message, 'warning');
        updatePanel();

        return false;
    }


    appState.copySummary = null;

    controls.sortTables?.(true);

    addLog(
        origin === 'Clipboard'
            ? '✅ Insumos colados e carregados com sucesso do Clipboard!'
            : `✅ ${count} insumos recuperados da memória compartilhada!`
    );

    setPanelMessage(
        `✅ ${count} insumos carregados. Vá para a Transferência e clique PLAY.`
    );

    showToast(
        `${count} insumos carregados do ${origin}.`,
        'success'
    );

    updatePanel();

    return true;
}


let autoClipboardCheck = false;

async function autoPasteFromClipboard() {

    if (autoClipboardCheck || isAppSheetHost())
        return;

    if (!getPanel())
        return;

    if (getCodesFromStorage().length)
        return;

    autoClipboardCheck = true;

    try {

        const text = await readClipboardText(false);

        const payload = parseClipboardPayload(text);

        if (!payload)
            return;

        const count = saveClipboardPayload(payload);

        if (!count)
            return;

        appState.copySummary = null;

        controls.sortTables?.(true);

        addLog(
            '✅ Insumos carregados automaticamente do Clipboard!'
        );

        setPanelMessage(
            `✅ ${count} insumos carregados do Clipboard. Vá para a Transferência e clique PLAY.`
        );

        updatePanel();

    } finally {
        autoClipboardCheck = false;
    }
}


export function handlePanelPlay() {

    if (isAppSheetHost()) {
        copyFromAppSheet();
        return;
    }

    controls.play?.();
}


export function setupPanelEvents(panel) {

    const minimize =
        panel.querySelector(
            '.mc-panel-minimize'
        );

    const play =
        panel.querySelector('.mc-play');

    const pause =
        panel.querySelector('.mc-pause');

    const cancel =
        panel.querySelector('.mc-cancel');

    const restart =
        panel.querySelector('.mc-restart');

    const pastePanel =
        panel.querySelector('.mc-paste-panel');

    const logCopies =
        Array.from(
            panel.querySelectorAll('.mc-log-copy')
        );

    const copyPanel =
        panel.querySelector('.mc-copy-panel');

    const copyPedido =
        panel.querySelector('.mc-copy-pedido');

    const addPedido =
        panel.querySelector('.mc-pedido-panel');

    const fillPanel =
        panel.querySelector('.mc-fill-panel');

    const depositoPlay =
        panel.querySelector('.mc-deposito-play');

    const depositoFill =
        panel.querySelector('.mc-deposito-fill');

    const depositoPause =
        panel.querySelector('.mc-deposito-pause');

    const depositoCancel =
        panel.querySelector('.mc-deposito-cancel');

    const depositoRestart =
        panel.querySelector('.mc-deposito-restart');

    const depositoPcts =
        Array.from(
            panel.querySelectorAll('.mc-pct')
        );


    for (const button of panel.querySelectorAll('.mc-tab-button')) {

        button.addEventListener(
            'click',
            () => setActivePanelTab(button.dataset.mcTab)
        );
    }


    pastePanel?.addEventListener(
        'click',
        () => pasteInsumosFromClipboard()
    );

    for (const logCopy of logCopies) {

        logCopy.addEventListener(
            'click',
            () => copyPanelLog(logCopy)
        );
    }

    copyPanel?.addEventListener(
        'click',
        copyFromAppSheet
    );

    copyPedido?.addEventListener(
        'click',
        () => controls.copyPedido?.()
    );

    addPedido?.addEventListener(
        'click',
        () => controls.play?.()
    );

    fillPanel?.addEventListener(
        'click',
        () => controls.fillTransfer?.()
    );


    depositoPcts.forEach(button => {

        button.addEventListener(
            'click',
            () => {
                controls.setDepositoPercent?.(
                    Number(button.dataset.mcPct)
                );
                updatePanel();
            }
        );
    });


    depositoPlay?.addEventListener(
        'click',
        () => controls.playDeposito?.()
    );


    depositoFill?.addEventListener(
        'click',
        () => controls.fillDeposito?.()
    );


    depositoPause?.addEventListener(
        'click',
        () => controls.pauseDeposito?.()
    );


    depositoCancel?.addEventListener(
        'click',
        () => controls.cancelDeposito?.()
    );


    depositoRestart?.addEventListener(
        'click',
        () => controls.restartDeposito?.()
    );


    minimize?.addEventListener(
        'click',
        e => {

            e.stopPropagation();

            setPanelCollapsed(
                panel,
                true
            );
        }
    );


    play?.addEventListener(
        'click',
        handlePanelPlay
    );


    pause?.addEventListener(
        'click',
        () => controls.pause?.()
    );


    cancel?.addEventListener(
        'click',
        () => controls.cancel?.()
    );


    restart?.addEventListener(
        'click',
        () => controls.restart?.()
    );


    setupFabricacaoEvents(panel);


    makeDraggable(
        panel,
        panel.querySelector(
            '.mc-panel-header'
        )
    );
}


export function setPanelCollapsed(
    panel,
    collapsed
) {

    if (!panel) return;

    if (!collapsed) {
        recreateExpandedPanel(panel);
        return;
    }

    if (panel.classList.contains('mc-collapsed'))
        return;

    savePanelPosition(panel);

    if (panel._mcResizeObserver) {
        panel._mcResizeObserver.disconnect();
        panel._mcResizeObserver = null;
    }

    panel.classList.add('mc-collapsed');

    panel.style.width = '';
    panel.style.height = '';

    panel.innerHTML = `

        <div
            class="mc-collapsed-bar"
            title="Abrir painel"
        >

            <span>
                ⚡ MC
            </span>

            <button
                type="button"
                class="mc-panel-open"
            >
                ＋
            </button>

        </div>
    `;


    panel
        .querySelector('.mc-panel-open')
        .addEventListener(
            'click',
            e => {

                e.stopPropagation();

                recreateExpandedPanel(
                    panel
                );
            }
        );


    makeDraggable(
        panel,
        panel.querySelector(
            '.mc-collapsed-bar'
        )
    );
}


export function recreateExpandedPanel(panel) {

    const rect =
        panel.getBoundingClientRect();

    const state =
        loadPanelState();


    panel.classList.remove(
        'mc-collapsed'
    );

    panel.innerHTML = PANEL_HTML;

    ensurePanelActions(panel);


    activeTab =
        normalizeTab(activeTab || state.activeTab);

    applyPanelGeometry(panel, state);
    applyActiveTab(panel, activeTab);

    panel.style.left =
        `${Math.max(5, rect.left)}px`;

    panel.style.top =
        `${Math.max(5, rect.top)}px`;

    panel.style.right = 'auto';


    setupPanelEvents(panel);
    setupPanelSizeTracking(panel);

    renderPanelLogHistory();

    savePanelPosition(panel);

    updatePanel();
}


export function makeDraggable(
    element,
    handle
) {

    if (!element || !handle) return;

    if (
        handle.dataset.dragReady === 'true'
    ) {
        return;
    }

    handle.dataset.dragReady = 'true';


    let dragging = false;

    let startX = 0;
    let startY = 0;

    let startLeft = 0;
    let startTop = 0;


    handle.addEventListener(
        'pointerdown',
        e => {

            if (
                e.target.closest('button')
            ) {
                return;
            }


            const rect =
                element.getBoundingClientRect();


            dragging = true;

            startX = e.clientX;
            startY = e.clientY;

            startLeft = rect.left;
            startTop = rect.top;


            element.style.left =
                `${startLeft}px`;

            element.style.top =
                `${startTop}px`;

            element.style.right =
                'auto';

            element.style.bottom =
                'auto';


            handle.setPointerCapture?.(
                e.pointerId
            );

            e.preventDefault();
        }
    );


    handle.addEventListener(
        'pointermove',
        e => {

            if (!dragging) return;


            const dx =
                e.clientX - startX;

            const dy =
                e.clientY - startY;


            const width =
                element.offsetWidth;

            const height =
                element.offsetHeight;


            const left =
                Math.min(
                    Math.max(
                        5,
                        startLeft + dx
                    ),
                    Math.max(
                        5,
                        window.innerWidth -
                        width -
                        5
                    )
                );


            const top =
                Math.min(
                    Math.max(
                        5,
                        startTop + dy
                    ),
                    Math.max(
                        5,
                        window.innerHeight -
                        height -
                        5
                    )
                );


            element.style.left =
                `${left}px`;

            element.style.top =
                `${top}px`;
        }
    );


    const stop = () => {

        if (!dragging) return;

        dragging = false;

        savePanelPosition(
            element
        );
    };


    handle.addEventListener(
        'pointerup',
        stop
    );

    handle.addEventListener(
        'pointercancel',
        stop
    );
}


/*
 * Historico de log EM MEMORIA:
 *
 * - o limite era 80 linhas na tela e os primeiros
 *   logs eram apagados conforme o fluxo avancava;
 *
 * - minizar/reabrir o painel reconstroi o HTML e
 *   antes APAGAVA o log junto.
 *
 * Agora cada aba guarda ate LOG_LIMIT linhas em
 * memoria e as re-renderiza quando o painel volta.
 */
const LOG_LIMIT = 400;

const logBuffers = new Map();

/*
 * O historico também vai para o sessionStorage da ABA:
 * recarregar a página não apaga mais o log (apenas
 * fechar a aba/janela mesmo).
 */
const LOG_STORAGE_PREFIX = 'mc_log_history';

function persistLogBuffer(selector, lines) {

    try {

        if (typeof sessionStorage === 'undefined')
            return;

        sessionStorage.setItem(
            `${LOG_STORAGE_PREFIX}:${selector}`,
            JSON.stringify(lines.slice(-LOG_LIMIT))
        );

    } catch (e) { }
}

function loadPersistedLogBuffer(selector) {

    try {

        if (typeof sessionStorage === 'undefined')
            return null;

        const raw =
            sessionStorage.getItem(
                `${LOG_STORAGE_PREFIX}:${selector}`
            );

        if (!raw)
            return null;

        const parsed =
            JSON.parse(raw);

        return Array.isArray(parsed)
            ? parsed
            : null;

    } catch (e) {
        return null;
    }
}

function getLogBuffer(selector) {

    let lines = logBuffers.get(selector);

    if (!lines) {

        lines =
            loadPersistedLogBuffer(selector) || [];

        logBuffers.set(selector, lines);
    }

    return lines;
}


function appendPanelLog(selector, message) {

    const panel = getPanel();

    const stamped =
        `${new Date().toLocaleTimeString(
            'pt-BR'
        )} - ${message}`;

    const buffer =
        getLogBuffer(selector);

    buffer.push(stamped);

    while (buffer.length > LOG_LIMIT)
        buffer.shift();

    persistLogBuffer(selector, buffer);

    if (!panel) return;


    const box =
        panel.querySelector(selector);

    if (!box) return;


    const line =
        document.createElement('div');

    line.textContent = stamped;

    box.appendChild(line);


    while (
        box.children.length > LOG_LIMIT
    ) {
        box.removeChild(
            box.firstChild
        );
    }


    box.scrollTop =
        box.scrollHeight;
}


const LOG_SELECTORS = [
    '.mc-panel-log',
    '.mc-deposito-log',
    '.mc-fab-log'
];

function renderPanelLogHistory() {

    const panel = getPanel();

    if (!panel) return;

    for (const selector of LOG_SELECTORS) {

        const lines =
            getLogBuffer(selector);

        const box =
            panel.querySelector(selector);

        if (!box) continue;

        clearPanelBox(box);

        for (const value of lines) {

            const line =
                document.createElement('div');

            line.textContent = value;

            box.appendChild(line);
        }

        box.scrollTop =
            box.scrollHeight;
    }
}


export function addLog(message) {
    appendPanelLog('.mc-panel-log', message);
}


export function addSaidaLog(message) {
    appendPanelLog('.mc-saida-log', message);
}


export function addDepositoLog(message) {
    appendPanelLog('.mc-deposito-log', message);
}


/*
 * Copia a mensagem atual + todas as linhas do log da
 * aba ativa para a área de transferência (o usuário
 * não consegue selecionar o texto do log na tela).
 */
async function copyPanelLog(button) {

    const panel = getPanel();

    if (!panel) return;

    const section =
        button.closest('[data-tab-panel]') || panel;

    const messageEl =
        section.querySelector('.mc-panel-message');

    const logEl =
        panel.querySelector(button.dataset.mcLogTarget);

    const lines = [];

    const push = value => {

        const text = String(value || '').trim();

        if (text)
            lines.push(text);
    };

    if (messageEl)
        push(messageEl.textContent);

    if (logEl) {

        push(`=== LOG (${logEl.children.length} linha(s)) ===`);

        for (const line of logEl.children)
            push(line.textContent);
    }

    const payload =
        lines.join('\n');

    if (!payload) {

        showToast(
            'Nada para copiar ainda — o log está vazio.',
            'fail'
        );

        return;
    }

    const copied =
        await writeClipboardText(payload, true);

    showToast(
        copied
            ? '📋 Log copiado! Agora é só colar no chat.'
            : '⚠️ Não foi possível copiar o log.',
        copied ? 'success' : 'fail'
    );
}


export function setPanelMessage(message) {

    const panel = getPanel();

    const el =
        panel?.querySelector(
            '[data-tab-panel="transferencia"] .mc-panel-message'
        ) ||
        panel?.querySelector('.mc-panel-message');

    if (el) {
        el.textContent = message;
    }
}


export function setSaidaMessage(message) {

    const panel = getPanel();

    const el =
        panel?.querySelector(
            '.mc-saida-message'
        );

    if (el) {
        el.textContent = message;
    }
}


let depositoRuntimeMessage = '';

export function setDepositoMessage(message) {

    depositoRuntimeMessage =
        String(message ?? '');

    const panel = getPanel();

    const el =
        panel?.querySelector(
            '.mc-deposito-message'
        );

    if (el) {
        el.textContent =
            depositoRuntimeMessage;
    }
}

function depositoMessageForPhase(state) {

    if (depositoRuntimeMessage)
        return depositoRuntimeMessage;

    if (
        appState.activeFlow === 'deposito' &&
        appState.automationState === 'running'
    ) {
        return 'Depósito: processando...';
    }

    if (state.phase === 'added')
        return 'Itens adicionados. Escolha a % e clique PREENCHER BAIXA.';

    if (state.phase === 'filled')
        return 'Baixas calculadas. Revise e clique em DAR SAÍDA manualmente.';

    if (state.phase === 'adding')
        return 'Marcando e adicionando os itens...';

    if (state.added.length)
        return 'Itens já registrados no controle. Clique ADICIONAR TUDO para continuar.';

    return 'Abra a tela do depósito e clique ADICIONAR INSUMO para começar.';
}


export function setPanelStatus(status) {

    const panel = getPanel();

    const el =
        panel?.querySelector(
            '.mc-panel-status'
        );

    if (el) {

        el.innerHTML =
            `Status: <strong>${status}</strong>`;
    }
}


export function updatePanel() {

    const panel = getPanel();

    if (!panel) return;

    if (
        panel.classList.contains(
            'mc-collapsed'
        )
    ) {
        return;
    }


    if (!activeTab) {

        activeTab =
            normalizeTab(loadActiveTab());

        applyActiveTab(panel, activeTab);
    }


    const codes =
        getCodesFromStorage();


    const total =
        codes.length;


    const progress =
        appState.activeFlow === 'pedido'
            ? getPedidoProgress(total)
            : getProgress(total);


    const onAppSheet =
        isAppSheetHost();

    panel.classList.toggle(
        'mc-appsheet',
        onAppSheet
    );

    const onPedido =
        !onAppSheet &&
        isPedidoPage();

    const onTransfer =
        !onAppSheet &&
        isTransferenciaPage();

    const summary =
        onAppSheet
            ? appState.copySummary
            : null;

    const copiedNow =
        summary &&
        summary.count > 0
            ? summary.count
            : 0;


    /*
     * Encontrados = processados menos
     * os que foram registrados como não encontrados.
     */

    const found =
        copiedNow ||
        Math.max(
            0,
            progress.nextIndex -
            progress.notFound.length
        );


    const current =
        copiedNow || progress.nextIndex >= total
            ? '-'
            : codes[progress.nextIndex];


    const copies = [
        ['.mc-paste-panel', !onAppSheet],
        ['.mc-copy-panel', onAppSheet],
        ['.mc-copy-pedido', onPedido],
        ['.mc-pedido-panel', onPedido],
        ['.mc-fill-panel', onTransfer]
    ];


    for (const [selector, visible] of copies) {

        const button =
            panel.querySelector(selector);

        if (button) {
            button.hidden = !visible;
        }
    }


    const actions =
        panel.querySelector('.mc-panel-actions');

    if (actions) {
        actions.hidden =
            !onAppSheet &&
            !onPedido &&
            !onTransfer;
    }


    const controlsVisibility = [
        ['.mc-pause', !onAppSheet],
        ['.mc-cancel', !onAppSheet],
        ['.mc-restart', !onAppSheet]
    ];

    for (const [selector, visible] of controlsVisibility) {

        const button =
            panel.querySelector(selector);

        if (button) {
            button.hidden = !visible;
        }
    }


    const playButton =
        panel.querySelector('.mc-play');

    if (playButton) {

        playButton.textContent =
            onPedido
                ? '▶️ CONTINUAR PEDIDO'
                : onTransfer
                    ? '▶️ BUSCAR E SELECIONAR'
                    : '▶️ PLAY';
    }


    const progressEl =
        panel.querySelector(
            '.mc-progress'
        );


    const currentEl =
        panel.querySelector(
            '.mc-current'
        );


    const foundEl =
        panel.querySelector(
            '.mc-found'
        );


    const notFoundEl =
        panel.querySelector(
            '.mc-panel-notfound strong'
        );


    if (progressEl) {

        progressEl.textContent =
            `${copiedNow || progress.nextIndex} / ${total}`;
    }


    if (currentEl) {
        currentEl.textContent =
            current;
    }


    if (foundEl) {
        foundEl.textContent =
            String(found);
    }


    if (notFoundEl) {

        notFoundEl.textContent =
            !copiedNow &&
            progress.notFound.length
                ? progress.notFound.join(', ')
                : '-';
    }


    const itemsEl =
        panel.querySelector(
            '[data-tab-panel="transferencia"] .mc-panel-items'
        );

    if (itemsEl) {

        while (itemsEl.firstChild)
            itemsEl.removeChild(itemsEl.firstChild);

        const storedItems = getItemsFromStorage();
        const storedCodes = Object.keys(storedItems);

        if (!storedCodes.length) {

            itemsEl.textContent =
                'Nenhum insumo carregado.';

        } else {

            itemsEl.textContent = '';

            const title =
                document.createElement('div');

            title.className =
                'mc-panel-items-title';

            title.textContent =
                `Itens carregados (${storedCodes.length})`;

            itemsEl.appendChild(title);

            for (const code of storedCodes) {

                const line =
                    document.createElement('div');

                line.textContent =
                    `${code} × ${storedItems[code]?.quantity ?? ''}`;

                itemsEl.appendChild(line);
            }
        }
    }


    let status = 'Pronto';


    if (
        appState.automationState === 'running'
    ) {
        status = 'Rodando';

    } else if (
        appState.automationState === 'paused'
    ) {
        status = 'Pausado';

    } else if (
        appState.automationState === 'waitingAdd'
    ) {
        status = 'Aguardando ADICIONAR';

    } else if (
        appState.automationState === 'cancelled'
    ) {
        status = 'Cancelado';

    } else if (
        appState.automationState === 'completed'
    ) {
        status = 'Concluído';
    }


    setPanelStatus(status);
    updateSaidaPanel();
    updateDepositoPanel();
    updateFabricacaoPanel();
}


export function updateDepositoPanel() {

    const panel = getPanel();

    if (!panel) return;

    if (
        panel.classList.contains('mc-collapsed')
    ) {
        return;
    }


    const state =
        getDepositoState();

    const codes =
        Array.isArray(state.added)
            ? state.added
            : [];

    const fills =
        state.fills || {};

    const filledCount =
        Object.keys(fills).length;


    const addedEl =
        panel.querySelector('.mc-deposito-added');

    if (addedEl) {
        addedEl.textContent = String(codes.length);
    }


    const batchesEl =
        panel.querySelector('.mc-deposito-batches');

    if (batchesEl) {
        batchesEl.textContent = String(state.batches || 0);
    }


    const filledEl =
        panel.querySelector('.mc-deposito-filled');

    if (filledEl) {
        filledEl.textContent = String(filledCount);
    }


    for (const button of panel.querySelectorAll('.mc-pct')) {

        const selected =
            Number(button.dataset.mcPct) === Number(state.percent);

        button.classList.toggle('mc-pct-active', selected);
    }


    const playButton =
        panel.querySelector('.mc-deposito-play');

    if (playButton) {

        playButton.textContent =
            appState.activeFlow === 'deposito' &&
            appState.automationState === 'paused'
                ? '▶️ CONTINUAR'
                : '▶️ ADICIONAR TUDO';
    }


    const messageEl =
        panel.querySelector('.mc-deposito-message');

    if (messageEl) {
        messageEl.textContent =
            depositoMessageForPhase(state);
    }


    const itemsEl =
        panel.querySelector(
            '[data-tab-panel="deposito"] .mc-deposito-items'
        );

    if (!itemsEl) return;


    while (itemsEl.firstChild)
        itemsEl.removeChild(itemsEl.firstChild);


    if (!codes.length) {

        itemsEl.textContent =
            'Nenhum item adicionado ainda.';

        return;
    }


    itemsEl.textContent = '';

    const title =
        document.createElement('div');

    title.className =
        'mc-panel-items-title';

    title.textContent =
        `Itens do depósito (${codes.length} a ${state.percent}%)`;

    itemsEl.appendChild(title);


    for (const code of codes) {

        const line =
            document.createElement('div');

        const ffill = fills[code];

        line.textContent = ffill
            ? `${ffill.code || code} — estoque ${ffill.stock} × ${ffill.percent}% → baixa ${ffill.quantity}`
            : `${code} ✓ adicionado`;

        itemsEl.appendChild(line);
    }
}


export function updateSaidaPanel() {

    const panel = getPanel();

    if (!panel) return;

    if (
        panel.classList.contains('mc-collapsed')
    ) {
        return;
    }


    const codes =
        getSaidaCodesFromStorage();

    const items =
        getSaidaItemsFromStorage();

    const total =
        codes.length;

    const progress =
        getSaidaProgress(total);

    const found =
        Math.max(
            0,
            progress.nextIndex -
            progress.notFound.length
        );


    const progressEl =
        panel.querySelector('.mc-saida-progress');

    if (progressEl) {
        progressEl.textContent =
            `${progress.nextIndex} / ${total}`;
    }


    const foundEl =
        panel.querySelector('.mc-saida-found');

    if (foundEl) {
        foundEl.textContent = String(found);
    }


    const notFoundEl =
        panel.querySelector(
            '.mc-saida-notfound strong'
        );

    if (notFoundEl) {

        notFoundEl.textContent =
            progress.notFound.length
                ? progress.notFound.join(', ')
                : '-';
    }


    const playButton =
        panel.querySelector('.mc-saida-play');

    if (playButton) {

        playButton.textContent =
            appState.activeFlow === 'saida' &&
            appState.automationState === 'paused'
                ? '▶️ CONTINUAR SAÍDA'
                : '▶️ INICIAR SAÍDA';
    }


    const itemsEl =
        panel.querySelector(
            '[data-tab-panel="saida"] .mc-saida-items'
        );

    if (!itemsEl) return;


    while (itemsEl.firstChild)
        itemsEl.removeChild(itemsEl.firstChild);


    if (!codes.length) {

        itemsEl.textContent =
            'Nenhum item carregado para saída.';

        return;
    }


    itemsEl.textContent = '';

    const title =
        document.createElement('div');

    title.className =
        'mc-panel-items-title';

    title.textContent =
        `Itens carregados (${codes.length})`;

    itemsEl.appendChild(title);


    for (const code of codes) {

        const line =
            document.createElement('div');

        line.textContent =
            `${code} × ${items[code]?.quantity ?? ''}`;

        itemsEl.appendChild(line);
    }
}


/* =========================================================
    FABRICACAO (aba do painel)
    ========================================================= */

export function addFabricacaoLog(message) {
    appendPanelLog('.mc-fab-log', message);
}


export function setFabricacaoMessage(message) {

    const panel = getPanel();

    const el =
        panel?.querySelector(
            '.mc-fab-message'
        );

    if (el) {
        el.textContent = message;
    }
}


function renderFabricacaoResult(result) {

    const panel = getPanel();

    if (!panel) return;


    const box =
        panel.querySelector('.mc-fab-result');

    if (!box) return;


    clearPanelBox(box);


    if (
        !result ||
        (!result.order.length && !result.produtos.length)
    ) {
        box.hidden = true;
        return;
    }


    box.hidden = false;


    const catalogo = ensureFabricacaoCatalogo();


    if (result.order.length) {

        const title =
            document.createElement('div');

        title.className =
            'mc-panel-items-title';

        title.textContent =
            `Insumos calculados (${result.order.length})`;

        box.appendChild(title);


        for (const code of result.order) {

            const item = result.items[code];

            const line =
                document.createElement('div');

            line.textContent =
                `${code} × ${formatFabricacaoQuantity(item.quantity)} — ${getInsumoName(catalogo, code)}`;

            box.appendChild(line);
        }
    }


    if (result.produtos.length) {

        const title =
            document.createElement('div');

        title.className =
            'mc-panel-items-title';

        title.textContent =
            `Produtos servidos (${result.produtos.length})`;

        box.appendChild(title);


        for (const produto of result.produtos) {

            const line =
                document.createElement('div');

            line.textContent =
                `${produto.name} × ${formatFabricacaoQuantity(produto.quantity)}`;

            box.appendChild(line);
        }
    }


    for (const name of result.missing) {

        const line =
            document.createElement('div');

        line.className =
            'mc-fab-result-missing';

        line.textContent =
            `⚠️ Produto não cadastrado: ${name}`;

        box.appendChild(line);
    }
}


function renderFabricacaoProducao() {

    const panel = getPanel();

    if (!panel) return;


    const pro = ensureFabricacaoProducao();


    const cart = panel.querySelector('.mc-fab-cart');

    /* campo do carrinho concentrado: nao destrua as linhas */
    const editando =
        cart && isEditingInside(cart);

    if (cart && !editando) {

        clearPanelBox(cart);


        if (!pro.lines.length) {

            cart.textContent =
                'Lista vazia. Clique em ADICIONAR PRODUTO para selecionar itens do catálogo.';

        } else {

            const title =
                document.createElement('div');

            title.className =
                'mc-panel-items-title';

            title.textContent =
                `Produção (${pro.lines.length} produto(s))`;

            cart.appendChild(title);


            pro.lines.forEach((line, index) => {

                const row =
                    document.createElement('div');

                row.className =
                    'mc-fab-cart-row';


                const dec =
                    document.createElement('button');

                dec.type = 'button';

                dec.className =
                    'mc-fab-cart-step';

                dec.dataset.index =
                    String(index);

                dec.dataset.delta = '-1';

                dec.title =
                    'Reduzir 1';

                dec.textContent = '➖';


                const qty =
                    document.createElement('input');

                qty.type = 'text';

                qty.className =
                    'mc-fab-cart-qty';

                qty.dataset.index =
                    String(index);

                qty.value =
                    String(line.quantity);

                qty.spellcheck = false;


                const inc =
                    document.createElement('button');

                inc.type = 'button';

                inc.className =
                    'mc-fab-cart-step';

                inc.dataset.index =
                    String(index);

                inc.dataset.delta = '1';

                inc.title =
                    'Aumentar 1';

                inc.textContent = '➕';


                const name =
                    document.createElement('span');

                name.className =
                    'mc-fab-cart-name';

                name.textContent =
                    line.name || line.id;


                const del =
                    document.createElement('button');

                del.type = 'button';

                del.className =
                    'mc-fab-cart-del';

                del.dataset.index =
                    String(index);

                del.title =
                    'Remover da produção';

                del.textContent =
                    '✖';


                row.appendChild(dec);

                row.appendChild(qty);

                row.appendChild(inc);

                row.appendChild(name);

                row.appendChild(del);

                cart.appendChild(row);
            });
        }
    }


    renderFabricacaoResult(
        computeFabricacaoProducao(pro)
    );
}


let producaoModalOpen = false;

let cadastroModalState = {
    open: false,
    mode: 'novo'
};

/* Ultimo JSON gerado automaticamente (para saber se o usuario
 * colou algo proprio que nao deve ser sobrescrito). */
let fabricacaoJsonGerado = '';


function syncFabricacaoJsonBox(panel) {

    const jsonArea =
        panel.querySelector('.mc-fab-json');

    if (!jsonArea)
        return;


    const ativo =
        typeof document !== 'undefined'
            ? document.activeElement
            : null;

    if (ativo === jsonArea)
        return;


    const atual =
        String(jsonArea.value ?? '');


    if (!atual.trim() || atual === fabricacaoJsonGerado) {

        fabricacaoJsonGerado =
            fabricacaoExportarCatalogoJson();

        if (atual !== fabricacaoJsonGerado)
            jsonArea.value = fabricacaoJsonGerado;
    }
}


function filterFabricacaoItens(
    produtos,
    texto
) {

    const term =
        fabricacaoBuscaTermo(texto);

    if (!term)
        return produtos;

    return produtos.filter(produto =>
        fabricacaoBuscaTermo(produto.name).includes(term) ||
        produto.id.includes(term));
}


function renderProducaoModalList(panel) {

    const list =
        panel.querySelector('.mc-fab-modal-list');

    if (!list) return;


    const marcados = new Set(
        Array.from(
            list.querySelectorAll('input[type="checkbox"]')
        )
            .filter(box => box.checked)
            .map(box => box.dataset.productId)
            .filter(Boolean)
    );

    clearPanelBox(list);


    const catalogo =
        ensureFabricacaoCatalogo();

    const produtos =
        getFabricacaoProdutos(catalogo);

    const searchEl =
        panel.querySelector('.mc-fab-modal-search');


    const visiveis =
        filterFabricacaoItens(
            produtos,
            searchEl?.value ?? ''
        );


    if (!visiveis.length) {

        list.textContent =
            produtos.length
                ? 'Nenhum item para o filtro informado.'
                : 'Nenhum item produzido cadastrado ainda. Cadastre-o na sub-aba Cadastro.';

        return;
    }


    for (const produto of visiveis) {

        const row =
            document.createElement('label');

        row.className =
            'mc-fab-row';


        const box =
            document.createElement('input');

        box.type = 'checkbox';

        box.className =
            'mc-fab-row-check';

        box.dataset.productId =
            produto.id;

        box.checked =
            marcados.has(produto.id);


        const nome =
            document.createElement('span');

        nome.className =
            'mc-fab-row-name';

        nome.textContent =
            `${produto.name} (${produto.insumosCount} insumo(s))`;


        row.appendChild(box);

        row.appendChild(nome);

        list.appendChild(row);
    }
}


function buildFabricacaoCadRow(row, catalogo) {

    const el =
        document.createElement('div');

    el.className =
        'mc-fab-cad-row';


    const id =
        document.createElement('input');

    id.type = 'text';

    id.className =
        'mc-fab-cad-id';

    id.spellcheck = false;

    id.placeholder =
        'ID (MAT003)';

    if (row?.code)
        id.value = String(row.code);


    const qty =
        document.createElement('input');

    qty.type = 'text';

    qty.className =
        'mc-fab-cad-qty';

    qty.spellcheck = false;

    qty.placeholder =
        'Qtd';

    if (row?.quantity !== undefined && row?.quantity !== null)
        qty.value = String(row.quantity);


    const nome =
        document.createElement('input');

    nome.type = 'text';

    nome.className =
        'mc-fab-cad-name';

    nome.spellcheck = false;

    nome.placeholder =
        'Nome do insumo';

    if (row?.name) {

        nome.value = String(row.name);

    } else if (row?.code) {

        const conhecido =
            getInsumoName(catalogo, row.code);

        if (conhecido)
            nome.value = conhecido;
    }


    const del =
        document.createElement('button');

    del.type = 'button';

    del.className =
        'mc-fab-cad-del';

    del.title =
        'Remover insumo da receita';

    del.textContent =
        '✖';


    el.appendChild(id);

    el.appendChild(qty);

    el.appendChild(nome);

    el.appendChild(del);


    return el;
}


function renderFabricacaoCadastroRows(panel, rows) {

    const list =
        panel.querySelector('.mc-fab-cad-list');

    if (!list) return;


    clearPanelBox(list);


    const catalogo =
        ensureFabricacaoCatalogo();


    const linhas =
        Array.isArray(rows) && rows.length
            ? rows
            : [{ code: '', quantity: '', name: '' }];

    for (const row of linhas)
        list.appendChild(
            buildFabricacaoCadRow(row, catalogo)
        );
}


function applyFabricacaoModalsState(panel) {

    const producaoModal =
        panel.querySelector('.mc-fab-modal[data-fab-modal="producao"]');

    if (producaoModal) {

        producaoModal.hidden = !producaoModalOpen;

        if (producaoModalOpen && !producaoModal.querySelector('.mc-fab-row'))
            renderProducaoModalList(panel);
    }


    const cadastroModal =
        panel.querySelector('.mc-fab-modal[data-fab-modal="cadastro"]');

    if (cadastroModal) {

        cadastroModal.hidden = !cadastroModalState.open;

        if (cadastroModalState.open) {

            const title =
                cadastroModal.querySelector('.mc-fab-modal-title');

            if (title) {

                const draft =
                    ensureFabricacaoDraft();

                title.textContent =
                    cadastroModalState.mode === 'editar' && draft.productId
                        ? `✏️ Editar "${draft.name}"`
                        : '➕ Novo item';

            }
        }
    }
}


function renderFabricacaoCatalog() {

    const panel = getPanel();

    if (!panel) return;


    const catalogo =
        ensureFabricacaoCatalogo();

    const produtos =
        getFabricacaoProdutos(catalogo);

    const insumos =
        getFabricacaoInsumos(catalogo);


    const searchEl =
        panel.querySelector('.mc-fab-search');


    const visiveis =
        filterFabricacaoItens(
            produtos,
            searchEl?.value ?? ''
        );


    const listEl =
        panel.querySelector('.mc-fab-items');

    if (listEl) {

        clearPanelBox(listEl);


        if (!produtos.length) {

            listEl.textContent =
                'Nenhum item produzido cadastrado ainda.';

        } else if (!visiveis.length) {

            listEl.textContent =
                'Nenhum item para o filtro informado.';

        } else {

            for (const produto of visiveis) {

                const row =
                    document.createElement('div');

                row.className =
                    'mc-fab-item-row';


                const nome =
                    document.createElement('span');

                nome.className =
                    'mc-fab-item-name';

                nome.textContent =
                    `${produto.name} (${produto.insumosCount} insumo(s))`;

                row.appendChild(nome);


                const edit =
                    document.createElement('button');

                edit.type = 'button';

                edit.className =
                    'mc-fab-item-edit';

                edit.dataset.productId =
                    produto.id;

                edit.title =
                    'Editar item';

                edit.textContent =
                    '✏️';

                row.appendChild(edit);


                const del =
                    document.createElement('button');

                del.type = 'button';

                del.className =
                    'mc-fab-item-del';

                del.dataset.productId =
                    produto.id;

                del.title =
                    'Apagar item';

                del.textContent =
                    '🗑️';

                row.appendChild(del);


                listEl.appendChild(row);
            }
        }
    }


    const countEl =
        panel.querySelector('.mc-fab-count');

    if (countEl) {
        countEl.textContent =
            `${produtos.length} item(ns), ${insumos.length} insumo(s)`;
    }


    syncFabricacaoJsonBox(panel);
}


export function updateFabricacaoPanel() {

    const panel = getPanel();

    if (!panel) return;

    if (
        panel.classList.contains('mc-collapsed')
    ) {
        return;
    }


    const subTab = fabricacaoProducaoSubTab();


    for (const button of panel.querySelectorAll('.mc-fab-subtab')) {

        button.classList.toggle(
            'mc-fab-subtab-active',
            button.dataset.fabSubtab === subTab
        );
    }


    for (const view of panel.querySelectorAll('[data-fab-view]')) {

        view.hidden =
            view.dataset.fabView !== subTab;
    }


    applyFabricacaoModalsState(panel);

    renderFabricacaoProducao();

    renderFabricacaoCatalog();
}


function setupFabricacaoEvents(panel) {

    const producaoAdd =
        panel.querySelector('.mc-fab-producao-add');

    const producaoModal =
        panel.querySelector('.mc-fab-modal[data-fab-modal="producao"]');

    const producaoSearch =
        panel.querySelector('.mc-fab-modal-search');

    const producaoOk =
        panel.querySelector('.mc-fab-modal-ok');

    const producaoCancel =
        panel.querySelector('.mc-fab-modal-cancel');

    const cart =
        panel.querySelector('.mc-fab-cart');

    const buscarButton =
        panel.querySelector('.mc-fab-buscar');

    const clearButton =
        panel.querySelector('.mc-fab-clear');

    const searchInput =
        panel.querySelector('.mc-fab-search');

    const itemsList =
        panel.querySelector('.mc-fab-items');

    const newItemButton =
        panel.querySelector('.mc-fab-newitem');

    const cadastroModal =
        panel.querySelector('.mc-fab-modal[data-fab-modal="cadastro"]');

    const cadNome =
        panel.querySelector('.mc-fab-cad-nome');

    const cadList =
        panel.querySelector('.mc-fab-cad-list');

    const cadAddRow =
        panel.querySelector('.mc-fab-cad-addrow');

    const cadSave =
        panel.querySelector('.mc-fab-cad-save');

    const cadCancel =
        panel.querySelector('.mc-fab-cad-cancel');

    const jsonArea =
        panel.querySelector('.mc-fab-json');

    const exportButton =
        panel.querySelector('.mc-fab-export');

    const importButton =
        panel.querySelector('.mc-fab-import');

    const resetButton =
        panel.querySelector('.mc-fab-reset');


    /* ----- alternar sub-abas ----- */

    panel.querySelector('.mc-fab-subnav')?.addEventListener(
        'click',
        e => {

            const button =
                e.target?.closest?.('.mc-fab-subtab');

            if (!button) return;


            fabricacaoProducaoSetSubTab(
                button.dataset.fabSubtab
            );

            updateFabricacaoPanel();

            updatePanel();
        }
    );


    producaoAdd?.addEventListener(
        'click',
        () => {

            producaoModalOpen = true;


            if (producaoModal)
                producaoModal.hidden = false;


            renderProducaoModalList(panel);


            setFabricacaoMessage(
                'Selecione os itens e clique em ADICIONAR (quantidade inicial 1).'
            );

            updatePanel();
        }
    );


    producaoSearch?.addEventListener(
        'input',
        () => {

            if (producaoModalOpen)
                renderProducaoModalList(panel);
        }
    );


    producaoOk?.addEventListener(
        'click',
        () => {

            const ids =
                Array.from(
                    (producaoModal
                        ? producaoModal.querySelectorAll('input[type="checkbox"]')
                        : [])
                )
                    .filter(box => box.checked)
                    .map(box => box.dataset.productId)
                    .filter(Boolean);


            if (!ids.length) {

                setFabricacaoMessage(
                    '⚠️ Selecione ao menos um item na lista.'
                );

                updatePanel();
                return;
            }


            const outcome =
                fabricacaoProducaoAdicionarSelecionados(ids);


            setFabricacaoMessage(
                `${outcome.ok ? '➕' : '⚠️'} ${outcome.message}`
            );

            addFabricacaoLog(outcome.message);


            producaoModalOpen = false;

            if (producaoModal)
                producaoModal.hidden = true;


            renderFabricacaoProducao();

            updatePanel();
        }
    );


    producaoCancel?.addEventListener(
        'click',
        () => {

            producaoModalOpen = false;

            if (producaoModal)
                producaoModal.hidden = true;

            renderFabricacaoProducao();

            updatePanel();
        }
    );


    cart?.addEventListener(
        'click',
        e => {

            const step =
                e.target?.closest?.('.mc-fab-cart-step');

            if (step) {

                const proNow =
                    ensureFabricacaoProducao();

                const atual =
                    proNow.lines[Number(step.dataset.index)]?.quantity ?? 1;

                const alvo =
                    roundFabricacaoQuantity(
                        atual + Number(step.dataset.delta)
                    );


                let outcome;

                if (alvo <= 0) {

                    outcome =
                        fabricacaoProducaoRemoveLine(
                            Number(step.dataset.index)
                        );

                } else {

                    outcome =
                        fabricacaoProducaoSetQuantity(
                            Number(step.dataset.index),
                            String(alvo)
                        );
                }


                setFabricacaoMessage(
                    `${outcome.ok ? '✏️' : '⚠️'} ${outcome.message}`
                );

                addFabricacaoLog(outcome.message);

                renderFabricacaoProducao();

                updatePanel();
                return;
            }


            const del =
                e.target?.closest?.('.mc-fab-cart-del');

            if (!del) return;


            const outcome =
                fabricacaoProducaoRemoveLine(
                    Number(del.dataset.index)
                );


            setFabricacaoMessage(
                `${outcome.ok ? '➖' : '⚠️'} ${outcome.message}`
            );

            addFabricacaoLog(outcome.message);

            renderFabricacaoProducao();

            updatePanel();
        }
    );


    /* grava a quantidade a cada tecla:
       sem rebuild das linhas (o campo em edição não perde o valor) */
    cart?.addEventListener(
        'input',
        e => {

            const qtyInput =
                e.target?.closest?.('.mc-fab-cart-qty');

            if (!qtyInput) return;


            const outcome =
                fabricacaoProducaoSetQuantity(
                    Number(qtyInput.dataset.index),
                    qtyInput.value
                );


            if (outcome.ok) {

                renderFabricacaoResult(
                    computeFabricacaoProducao(outcome.producao)
                );
            }
        }
    );


    cart?.addEventListener(
        'change',
        e => {

            const qtyInput =
                e.target?.closest?.('.mc-fab-cart-qty');

            if (!qtyInput) return;


            const outcome =
                fabricacaoProducaoSetQuantity(
                    Number(qtyInput.dataset.index),
                    qtyInput.value
                );


            if (outcome.ok) {

                setFabricacaoMessage(
                    `✏️ Quantidade atualizada.`
                );

            } else {

                setFabricacaoMessage(
                    `⚠️ ${outcome.message}`
                );

                addFabricacaoLog(outcome.message);
            }


            renderFabricacaoProducao();

            updatePanel();
        }
    );


    buscarButton?.addEventListener(
        'click',
        () => {

            const outcome =
                applyFabricacaoProducaoNaTransferencia();


            if (!outcome.ok) {

                setFabricacaoMessage(
                    `⚠️ ${outcome.message}`
                );

                addFabricacaoLog(
                    `⚠️ ${outcome.message}`
                );

                showToast(
                    outcome.message,
                    'warning'
                );

                updatePanel();

                return;
            }


            addFabricacaoLog(
                `⚡ ${outcome.message}`
            );

            setFabricacaoMessage(
                `⚡ ${outcome.message} A aba Transferência foi aberta e a busca está rodando.`
            );

            showToast(
                outcome.message,
                'success'
            );

            setActivePanelTab('transferencia');


            if (!isAppSheetHost())
                controls.play?.();

            updatePanel();
        }
    );


    clearButton?.addEventListener(
        'click',
        () => {

            const outcome =
                fabricacaoProducaoLimpar();


            setFabricacaoMessage(
                `🗑️ ${outcome.message}`
            );

            addFabricacaoLog(outcome.message);

            renderFabricacaoProducao();

            updatePanel();
        }
    );


    searchInput?.addEventListener(
        'input',
        () => renderFabricacaoCatalog()
    );


    itemsList?.addEventListener(
        'click',
        e => {

            const editButton =
                e.target?.closest?.('.mc-fab-item-edit');

            if (editButton) {

                const draft =
                    fabricacaoDraftStart(
                        editButton.dataset.productId
                    );

                if (draft.productId) {

                    cadastroModalState = {
                        open: true,
                        mode: 'editar'
                    };

                    if (cadastroModal)
                        cadastroModal.hidden = false;

                    if (cadNome)
                        cadNome.value = draft.name;

                    renderFabricacaoCadastroRows(
                        panel,
                        draft.insumos
                    );

                    setFabricacaoMessage(
                        `✏️ Editando "${draft.name}". Ajuste a receita e salve.`
                    );
                }

                updatePanel();
                return;
            }


            const delButton =
                e.target?.closest?.('.mc-fab-item-del');

            if (delButton) {

                const outcome =
                    fabricacaoDeleteProduto(
                        delButton.dataset.productId
                    );

                setFabricacaoMessage(
                    `${outcome.ok ? '🗑️' : '⚠️'} ${outcome.message}`
                );

                addFabricacaoLog(outcome.message);

                if (outcome.ok)
                    showToast(outcome.message, 'success');

                renderFabricacaoCatalog();

                updatePanel();
            }
        }
    );


    newItemButton?.addEventListener(
        'click',
        () => {

            cadastroModalState = {
                open: true,
                mode: 'novo'
            };

            fabricacaoDraftNovo();


            if (cadastroModal) {

                cadastroModal.hidden = false;

                if (cadNome)
                    cadNome.value = '';
            }


            renderFabricacaoCadastroRows(panel, []);

            setFabricacaoMessage(
                '🆕 Informe o nome do item e os insumos da receita.'
            );

            updatePanel();
        }
    );


    cadAddRow?.addEventListener(
        'click',
        () => {

            const list =
                cadList || panel.querySelector('.mc-fab-cad-list');

            if (!list) return;


            list.appendChild(
                buildFabricacaoCadRow(
                    { code: '', quantity: '', name: '' },
                    ensureFabricacaoCatalogo()
                )
            );

            updatePanel();
        }
    );


    cadList?.addEventListener(
        'click',
        e => {

            const delButton =
                e.target?.closest?.('.mc-fab-cad-del');

            if (!delButton) return;


            delButton.parentElement?.remove();

            updatePanel();
        }
    );


    cadSave?.addEventListener(
        'click',
        () => {

            const rows =
                Array.from(
                    (cadList || panel.querySelector('.mc-fab-cad-list'))
                        ?.querySelectorAll('.mc-fab-cad-row')
                        ?? []
                )
                    .map(row => ({
                        code:
                            row.querySelector('.mc-fab-cad-id')?.value ?? '',

                        quantity:
                            row.querySelector('.mc-fab-cad-qty')?.value ?? '',

                        name:
                            row.querySelector('.mc-fab-cad-name')?.value ?? ''
                    }));


            const setOutcome =
                fabricacaoDraftSetInsumos(rows);

            if (!setOutcome.ok) {

                setFabricacaoMessage(
                    `⚠️ ${setOutcome.message}`
                );

                addFabricacaoLog(setOutcome.message);

                updatePanel();
                return;
            }


            const outcome =
                fabricacaoDraftSaveProduct(
                    cadNome?.value ?? ''
                );

            setFabricacaoMessage(
                `${outcome.ok ? '✅' : '⚠️'} ${outcome.message}`
            );

            addFabricacaoLog(outcome.message);


            if (outcome.ok) {

                showToast(outcome.message, 'success');

                cadastroModalState = {
                    open: false,
                    mode: 'novo'
                };

                if (cadastroModal)
                    cadastroModal.hidden = true;

                renderFabricacaoCatalog();
            }

            updatePanel();
        }
    );


    cadCancel?.addEventListener(
        'click',
        () => {

            cadastroModalState = {
                open: false,
                mode: 'novo'
            };

            if (cadastroModal)
                cadastroModal.hidden = true;

            fabricacaoDraftNovo();

            renderFabricacaoCatalog();

            setFabricacaoMessage(
                'Modal fechada sem salvar.'
            );

            updatePanel();
        }
    );


    exportButton?.addEventListener(
        'click',
        () => {

            if (jsonArea) {

                jsonArea.value =
                    fabricacaoExportarCatalogoJson();

                fabricacaoJsonGerado = jsonArea.value;
            }

            setFabricacaoMessage(
                '📤 JSON do catálogo gerado. Copie o conteúdo para guardar ou transferir.'
            );

            addFabricacaoLog(
                '📤 Catálogo exportado para a caixa de texto.'
            );

            updatePanel();
        }
    );


    importButton?.addEventListener(
        'click',
        () => {

            const outcome =
                fabricacaoImportarCatalogoJson(
                    jsonArea?.value ?? '',
                    true
                );

            setFabricacaoMessage(
                `${outcome.ok ? '✅' : '⚠️'} ${outcome.message}`
            );

            addFabricacaoLog(outcome.message);

            if (outcome.ok) {

                showToast(
                    outcome.message,
                    'success'
                );

                if (jsonArea) {

                    jsonArea.value =
                        fabricacaoExportarCatalogoJson();

                    fabricacaoJsonGerado = jsonArea.value;
                }

                renderFabricacaoCatalog();
            }

            updatePanel();
        }
    );


    resetButton?.addEventListener(
        'click',
        () => {

            fabricacaoRestaurarPadrao();

            if (jsonArea) {

                jsonArea.value =
                    fabricacaoExportarCatalogoJson();

                fabricacaoJsonGerado = jsonArea.value;
            }

            renderFabricacaoCatalog();

            setFabricacaoMessage(
                '🔄 Catálogo padrão restaurado (exemplos Chafariz e Cavalete).'
            );

            addFabricacaoLog(
                '🔄 Catálogo padrão restaurado.'
            );

            showToast(
                'Catálogo padrão restaurado.',
                'success'
            );

            updatePanel();
        }
    );
}


export function showToast(
    message,
    type = 'info'
) {

    if (!appState.extensionEnabled) return;


    let toast =
        document.getElementById(
            'mc-automation-toast'
        );


    if (!toast) {

        toast =
            document.createElement(
                'div'
            );

        toast.id =
            'mc-automation-toast';

        toast.className =
            UI_CLASS;

        document.body.appendChild(
            toast
        );
    }


    toast.textContent =
        message;

    toast.dataset.type =
        type;

    toast.style.display =
        'block';


    clearTimeout(
        showToast.timer
    );


    showToast.timer =
        setTimeout(
            () => {

                toast.style.display =
                    'none';

            },
            4000
        );
}


export function removeExtensionUI() {

    document
        .querySelectorAll(
            `.${UI_CLASS}`
        )
        .forEach(
            el => el.remove()
        );
}


/**
 * Rele o storage compartilhado (GM_*) e redesenha as metricas.
 *
 * Chamado quando o usuario volta para a aba do Mais Controle
 * depois de copiar os insumos no AppSheet.
 */
export function refreshPanelState() {
    updatePanel();
    autoPasteFromClipboard();
}


function setupStorageSync() {

    if (
        typeof window !== 'undefined' &&
        typeof window.addEventListener === 'function'
    ) {
        window.addEventListener(
            'focus',
            refreshPanelState
        );
    }

    if (
        typeof document !== 'undefined' &&
        typeof document.addEventListener === 'function'
    ) {
        document.addEventListener(
            'visibilitychange',
            () => {

                if (document.visibilityState === 'visible')
                    refreshPanelState();
            }
        );
    }
}


setupStorageSync();


/*
 * O painel reage a cada gravacao de progresso.
 */
setProgressListener(updatePanel);
