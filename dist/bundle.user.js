// ==UserScript==
// @name         Mais_Controle_Automação_de_Transferência
// @namespace    http://tampermonkey.net/
// @version      2026-11-17-v26
// @description  Automação de transferência com atalho, painel flutuante, lotes de 10, índices, ordenação A-Z e ponte Clipboard (ERP Mais Controle + AppSheet)
// @updateURL    https://raw.githubusercontent.com/lucassa1324/Mais-controle-automa-o/main/dist/bundle.user.js
// @downloadURL  https://raw.githubusercontent.com/lucassa1324/Mais-controle-automa-o/main/dist/bundle.user.js
// @match        https://acessar.maiscontroleerp.com.br/*
// @match        https://www.appsheet.com/*
// @match        https://appsheet.com/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_setClipboard
// ==/UserScript==


(() => {
  // src/config.js
  var HOTKEY = {
    ctrl: true,
    alt: true,
    shift: false,
    meta: false,
    key: "Z"
  };
  var STORAGE_KEY = "insumos_transferencia_copiados";
  var CLIPBOARD_SOURCE = "APPSHEET_MAIS_CONTROLE";
  var PROGRESS_KEY = "insumos_transferencia_progresso";
  var PEDIDO_PROGRESS_KEY = "insumos_pedido_progresso";
  var POSITION_KEY = "mc_automation_panel_position";
  var PANEL_STATE_KEY = "mc_automation_panel_state";
  var SAIDA_STORAGE_KEY = "insumos_saida_mensal";
  var SAIDA_PROGRESS_KEY = "insumos_saida_progresso";
  var SAIDA_STATE_KEY = "saida_mensal_estado";
  var DEPOSITO_STATE_KEY = "deposito_baixa_estado";
  var FABRICACAO_CATALOGO_KEY = "mc_fabricacao_catalogo";
  var FABRICACAO_DRAFT_KEY = "mc_fabricacao_draft";
  var FABRICACAO_PRODUCAO_KEY = "mc_fabricacao_producao";
  var BATCH_SIZE = 10;
  var OBSERVER_DELAY = 700;
  var PANEL_ID = "mc-automation-panel";
  var UI_CLASS = "mc-automation-ui";
  var ERP = {
    keywordId: "keyword",
    modalSelectors: [
      ".modal",
      ".modal-dialog",
      ".modal-content",
      ".modal-body",
      '[role="dialog"]',
      '[aria-modal="true"]',
      ".popup",
      ".drawer",
      '[class*="modal"]',
      '[class*="Modal"]',
      '[class*="dialog"]',
      '[class*="Dialog"]'
    ],
    adicionarInsumoText: "adicionar insumo",
    adicionarText: "adicionar",
    observacoesLabels: [
      "observações",
      "observacao",
      "observação"
    ],
    timeouts: {
      modalOpen: 1e4,
      modalClose: 2e4,
      materialRow: 6e3
    }
  };

  // src/state.js
  var appState = {
    // SEMPRE comeca desligada quando a pagina e atualizada.
    extensionEnabled: false,
    // idle | running | paused | waitingAdd | cancelled | completed
    automationState: "idle",
    // transfer | pedido | saida | deposito
    activeFlow: "transfer",
    // Resumo da ultima copia (usado pelo painel no AppSheet)
    copySummary: null,
    sortAscending: true,
    stopRequested: false,
    pauseRequested: false,
    setupRunning: false,
    observerTimer: null,
    observacoesTimer: null,
    currentRunPromise: null,
    suppressHooks: false
  };
  var controls = {
    play: null,
    pause: null,
    cancel: null,
    restart: null,
    copyAppSheet: null,
    loadSaida: null,
    clearSaida: null,
    playSaida: null,
    pauseSaida: null,
    cancelSaida: null,
    restartSaida: null,
    playDeposito: null,
    fillDeposito: null,
    pauseDeposito: null,
    cancelDeposito: null,
    restartDeposito: null,
    setDepositoPercent: null
  };
  function registerControls(next) {
    Object.assign(controls, next);
  }

  // src/utils.js
  var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function log(...args) {
    console.log("[Mais Controle]", ...args);
  }
  function bodyText() {
    return document.body?.innerText?.toLowerCase() || "";
  }
  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }
  function extractMatCode(text) {
    if (!text) return null;
    const match = String(text).match(/\bMAT\s*[-_]?\s*(\d+)\b/i);
    return match ? `MAT${match[1]}`.toUpperCase() : null;
  }
  function normalizeMatCode(code) {
    if (!code) return null;
    const match = String(code).match(/\bMAT\s*[-_]?\s*(\d+)\b/i);
    return match ? `MAT${match[1]}`.toUpperCase() : null;
  }
  function getSearchNumber(code) {
    if (!code) return "";
    const match = String(code).match(/MAT\s*[-_]?\s*(\d+)/i);
    return match ? match[1] : String(code).trim();
  }
  function parseQuantity(text) {
    const value = cleanText(text);
    if (!value)
      return null;
    const match = value.match(
      /-?\d+(?:[.,]\d+)?/
    );
    if (!match)
      return null;
    return match[0].replace(",", ".");
  }

  // src/pages.js
  var MODAL_SELECTOR = ERP.modalSelectors.join(", ");
  var FIELD_SELECTOR = 'button, a, [role="button"], input[type="button"], input[type="submit"], div[role="button"]';
  var CONFIRM_BUTTON_PATTERN = /^adicionar\s*\(\s*\d+\s*\)$/;
  function isElementVisible(el) {
    if (!el)
      return false;
    if (el.hidden)
      return false;
    if (typeof el.getClientRects === "function") {
      const rects = el.getClientRects();
      if (!rects || !rects.length)
        return false;
    }
    if (typeof window !== "undefined") {
      const style = window.getComputedStyle?.(el);
      if (style) {
        if (style.display === "none")
          return false;
        if (style.visibility === "hidden")
          return false;
      }
    }
    return true;
  }
  function isElementEnabled(el) {
    if (!el)
      return false;
    if (el.disabled)
      return false;
    const disabledAttribute = el.getAttribute?.("disabled");
    if (disabledAttribute !== null && disabledAttribute !== void 0)
      return false;
    if (el.getAttribute?.("aria-disabled") === "true")
      return false;
    if (/(^|\s)Mui-disabled(\s|$)/.test(String(el.className || "")))
      return false;
    return true;
  }
  function isReallyVisible(el) {
    if (!el)
      return false;
    if (el.hidden)
      return false;
    if (typeof el.getClientRects === "function") {
      const rects = el.getClientRects();
      if (!rects || !rects.length)
        return false;
    }
    let node = el;
    while (node) {
      if (node.hidden)
        return false;
      if (typeof node.getAttribute === "function" && node.getAttribute("aria-hidden") === "true") {
        return false;
      }
      if (typeof window !== "undefined") {
        const style = window.getComputedStyle?.(node);
        if (style) {
          if (style.display === "none")
            return false;
          if (style.visibility === "hidden" || style.visibility === "collapse") {
            return false;
          }
          const opacity = parseFloat(style.opacity);
          if (Number.isFinite(opacity) && opacity <= 0.01)
            return false;
        }
      }
      node = node.parentElement || null;
    }
    return true;
  }
  function getModalContainers() {
    return Array.from(document.querySelectorAll(MODAL_SELECTOR));
  }
  function getVisibleTables() {
    return Array.from(document.querySelectorAll("table")).filter((table) => isElementVisible(table)).filter((table) => table.querySelectorAll("tr").length > 0);
  }
  function getSearchInputs() {
    return Array.from(document.querySelectorAll(
      `input#${ERP.keywordId}, input[name="${ERP.keywordId}"]`
    ));
  }
  function getSearchHint(input) {
    if (!input)
      return "";
    const parts = [
      input.getAttribute?.("placeholder"),
      input.getAttribute?.("aria-label"),
      input.getAttribute?.("title"),
      input.getAttribute?.("name")
    ];
    const labelledBy = input.getAttribute?.("aria-labelledby");
    if (labelledBy && typeof document !== "undefined") {
      for (const id of String(labelledBy).split(/\s+/).filter(Boolean)) {
        const label = document.getElementById?.(id);
        if (label)
          parts.push(label.innerText || label.textContent || "");
      }
    }
    let node = input.parentElement;
    for (let i = 0; i < 2 && node; i++) {
      const label = Array.from(node.children || []).find(
        (child) => String(child.tagName || "").toUpperCase() === "LABEL"
      );
      if (label) {
        parts.push(label.innerText || label.textContent || "");
        break;
      }
      node = node.parentElement;
    }
    return cleanText(parts.filter(Boolean).join(" ")).toLowerCase();
  }
  function getSearchInputHint(input) {
    return getSearchHint(input);
  }
  function isAddedItemsFilter(input) {
    const hint = getSearchHint(input);
    return hint.includes("adicionad") || hint.includes("incluíd") || hint.includes("incluid") || hint.includes("salvos");
  }
  function isAdicionarInsumoSearchHint(input) {
    const hint = getSearchHint(input);
    if (!hint || isAddedItemsFilter(input))
      return false;
    return hint.includes("um insumo") || hint.includes("buscar insumo") || hint.includes("procurar insumo") || hint.includes("pesquisar insumo") || hint.includes("adicionar insumo");
  }
  var ADICIONAR_INSUMO_TITLE = /adicionar\s+insumo/i;
  function hasAdicionarInsumoTitle(container) {
    if (!container || typeof container.querySelectorAll !== "function")
      return false;
    const attributes = [
      container.getAttribute?.("aria-label"),
      container.getAttribute?.("title")
    ];
    if (attributes.some(
      (value) => ADICIONAR_INSUMO_TITLE.test(cleanText(value).toLowerCase())
    )) {
      return true;
    }
    const headings = Array.from(container.querySelectorAll(
      'h1, h2, h3, h4, h5, h6, [role="heading"], .MuiDialogTitle-root, [id*="supplies"]'
    )).filter(isReallyVisible);
    return headings.some(
      (heading) => ADICIONAR_INSUMO_TITLE.test(
        cleanText(heading.innerText || heading.textContent || "").toLowerCase()
      )
    );
  }
  function isInsideAdicionarInsumoModal(el) {
    if (!el || typeof el.closest !== "function")
      return false;
    const dialog = getDialogAncestor(el) || el;
    return hasAdicionarInsumoTitle(dialog);
  }
  function pickSearchInput(inputs) {
    if (!inputs || !inputs.length)
      return null;
    const strong = inputs.find(isAdicionarInsumoSearchHint);
    if (strong)
      return strong;
    const insumo = inputs.find((input) => {
      const hint = getSearchHint(input);
      return hint.includes("insumo") && !isAddedItemsFilter(input);
    });
    if (insumo)
      return insumo;
    const remaining = inputs.filter((input) => !isAddedItemsFilter(input));
    if (!remaining.length)
      return null;
    if (remaining.length === 1)
      return remaining[0];
    const plain = remaining.filter(
      (input) => !String(input.className || "").includes("AdornedEnd")
    );
    if (plain.length === 1)
      return plain[0];
    return remaining[0];
  }
  var DIALOG_ANCESTOR_SELECTOR = '[role="dialog"], [aria-modal="true"], .MuiDialog-paper, .MuiDialog-container, .modal, .modal-dialog, .modal-content, .modal-body, .popup, .drawer';
  function getDialogAncestor(input) {
    if (!input || typeof input.closest !== "function")
      return null;
    try {
      return input.closest(DIALOG_ANCESTOR_SELECTOR);
    } catch (e) {
      return null;
    }
  }
  function isInsideDialog(input) {
    return !!getDialogAncestor(input);
  }
  function findSearchInputIn(container) {
    if (!container)
      return null;
    const keywords = Array.from(container.querySelectorAll(`input#${ERP.keywordId}`)).filter(isReallyVisible).filter(isInsideDialog);
    return pickSearchInput(keywords);
  }
  function isDialogLike(container) {
    if (!container)
      return false;
    if (typeof container.matches === "function") {
      try {
        if (container.matches(
          '[role="dialog"], [aria-modal="true"], .modal, .modal-dialog, .modal-content, .modal-body, .popup, .drawer'
        )) {
          return true;
        }
      } catch (e) {
      }
    }
    const className = String(container.className || "");
    if (/(^|[\s_-])(modal|popup|drawer|overlay|backdrop|dialog)/i.test(className))
      return true;
    if (typeof window !== "undefined") {
      const style = window.getComputedStyle?.(container);
      if (style && (style.position === "fixed" || style.position === "absolute"))
        return true;
    }
    return false;
  }
  function findConfirmButtonIn(container) {
    if (!container || typeof container.querySelectorAll !== "function")
      return null;
    const candidates = Array.from(container.querySelectorAll(FIELD_SELECTOR)).filter((el) => isReallyVisible(el)).filter((el) => CONFIRM_BUTTON_PATTERN.test(getButtonText(el)));
    if (!candidates.length)
      return null;
    return candidates[candidates.length - 1];
  }
  function findConfirmButton() {
    return findConfirmButtonIn(typeof document !== "undefined" ? document : null);
  }
  function getAdicionarInsumoModal() {
    const containers = getModalContainers();
    for (let i = containers.length - 1; i >= 0; i--) {
      const container = containers[i];
      if (typeof document !== "undefined" && (container === document.body || container === document.documentElement)) {
        continue;
      }
      if (!isReallyVisible(container))
        continue;
      const titled = hasAdicionarInsumoTitle(container);
      if (!isDialogLike(container) && !titled)
        continue;
      const input = findSearchInputIn(container);
      if (!input)
        continue;
      if (!titled && !findConfirmButtonIn(container)) {
        continue;
      }
      return container;
    }
    const inputs = getSearchInputs().filter(isReallyVisible).filter(isInsideDialog);
    if (findConfirmButton()) {
      const picked = pickSearchInput(inputs);
      if (picked)
        return getDialogAncestor(picked) || picked;
    }
    return null;
  }
  function getAdicionarInsumoSearchInput() {
    const modal = getAdicionarInsumoModal();
    if (!modal)
      return null;
    if (String(modal.tagName || "").toUpperCase() === "INPUT")
      return isReallyVisible(modal) ? modal : null;
    const input = findSearchInputIn(modal);
    if (input)
      return input;
    return null;
  }
  function getButtonText(el) {
    return cleanText(el?.innerText || el?.textContent || el?.value || "").toLowerCase();
  }
  function getAdicionarInsumoButton() {
    const modal = getAdicionarInsumoModal();
    const candidates = Array.from(document.querySelectorAll(FIELD_SELECTOR)).filter((el) => isReallyVisible(el)).filter((el) => !modal || !modal.contains?.(el));
    const exact = candidates.find((el) => getButtonText(el) === ERP.adicionarInsumoText);
    if (exact)
      return exact;
    const partial = candidates.filter((el) => getButtonText(el).includes(ERP.adicionarInsumoText)).sort((a, b) => getButtonText(a).length - getButtonText(b).length);
    return partial[0] || null;
  }
  function getAdicionarButton() {
    const modal = getAdicionarInsumoModal();
    const candidates = Array.from(document.querySelectorAll(FIELD_SELECTOR)).filter((el) => isReallyVisible(el));
    const withCount = candidates.filter((el) => CONFIRM_BUTTON_PATTERN.test(getButtonText(el)));
    if (withCount.length) {
      if (!modal)
        return withCount[withCount.length - 1];
      const inside = withCount.filter((el) => modal.contains?.(el));
      return inside[inside.length - 1] || null;
    }
    const exact = candidates.filter((el) => getButtonText(el) === ERP.adicionarText);
    if (exact.length) {
      if (!modal)
        return exact[exact.length - 1];
      const inside = exact.filter((el) => modal.contains?.(el));
      return inside[inside.length - 1] || null;
    }
    return null;
  }
  function isAdicionarInsumoPage() {
    return !!getAdicionarInsumoModal();
  }
  function isDepositoExitScreen() {
    const hash = String(
      typeof window !== "undefined" && window.location?.hash || ""
    );
    return /app\/inventories\/exit/i.test(hash);
  }
  function isTransferenciaScreen() {
    const hash = String(
      typeof window !== "undefined" && window.location?.hash || ""
    );
    return /app\/inventories\/transfer/i.test(hash);
  }
  function isInsideDialogContainer(el) {
    if (!el || typeof el.closest !== "function")
      return false;
    try {
      return !!el.closest(
        DIALOG_ANCESTOR_SELECTOR + ", .MuiBackdrop-root, .MuiModal-root"
      );
    } catch (e) {
      return false;
    }
  }
  function isPedidoPath() {
    const pathname = String(
      typeof window !== "undefined" && window.location?.pathname || ""
    );
    if (/\/compras\/(?:solicitac|pedid)/i.test(pathname))
      return true;
    return /\/solicitac(?:ao|oes|ões)|\/pedidos?\//i.test(pathname);
  }
  function isPedidoPage() {
    if (isPedidoPath())
      return true;
    const text = bodyText();
    return (text.includes("solicitação") || text.includes("solicitacao") || text.includes("adicionar item")) && (text.includes("qtde solicitada") || text.includes("quantidade solicitada") || text.includes("itens"));
  }
  function isTransferenciaPage() {
    if (isAdicionarInsumoPage())
      return false;
    const pathname = String(
      typeof window !== "undefined" && window.location?.pathname || ""
    );
    if (/transferenc/i.test(pathname))
      return true;
    if (isTransferenciaScreen())
      return true;
    const text = bodyText();
    if (/qtde\s+a\s+transfer/.test(text))
      return true;
    return !!getAdicionarInsumoButton();
  }
  function isAppSheetHost() {
    if (typeof window === "undefined")
      return false;
    const host = String(
      window.location?.hostname || ""
    ).toLowerCase();
    return host === "appsheet.com" || host.endsWith(".appsheet.com");
  }

  // src/styles.js
  function installStyles() {
    if (document.getElementById(
      "mc-automation-styles"
    )) {
      return;
    }
    const style = document.createElement("style");
    style.id = "mc-automation-styles";
    style.className = UI_CLASS;
    style.textContent = `

        /* =================================================
           PAINEL FLUTUANTE
           ================================================= */

        #${PANEL_ID} {

            position: fixed;

            top: 90px;
            right: 20px;

            width: 380px;
            height: 620px;

            min-width: 320px;
            min-height: 480px;

            max-width:
                calc(100vw - 10px);

            max-height:
                calc(100vh - 10px);

            z-index: 2147483646;

            background: #fff;

            border:
                1px solid #d9d9d9;

            border-radius: 14px;

            box-shadow:
                0 12px 35px
                rgba(0,0,0,.24);

            overflow: auto;

            resize: both;

            display: flex;

            flex-direction: column;

            font-family:
                Arial,
                Helvetica,
                sans-serif;

            color: #444;
        }


        .mc-panel-header {

            user-select: none;
        }


        #${PANEL_ID} input,
        #${PANEL_ID} textarea,
        #${PANEL_ID} select {

            user-select: text !important;

            -webkit-user-select: text !important;

            pointer-events: auto !important;
        }


        #${PANEL_ID}.mc-collapsed {

            width: 100px !important;
            height: auto !important;

            min-width: 0 !important;
            min-height: 0 !important;

            max-height: none;

            border-radius: 10px;

            overflow: hidden;

            resize: none;
        }


        .mc-panel-header {

            flex: 0 0 auto;

            height: 48px;

            background: #1976d2;

            color: #fff;

            display: flex;

            align-items: center;

            justify-content:
                space-between;

            padding:
                0 14px;

            cursor: move;
        }


        .mc-panel-title {

            font-size: 16px;

            font-weight: 700;
        }


        .mc-panel-header-actions button,
        .mc-collapsed-bar button {

            border: 0;

            background:
                rgba(255,255,255,.18);

            color: #fff;

            border-radius: 6px;

            width: 30px;

            height: 30px;

            font-size: 20px;

            cursor: pointer;
        }


        .mc-panel-status {

            flex: 0 0 auto;

            font-size: 15px;

            padding: 10px 12px 0;
        }


        .mc-panel-tabs {

            flex: 0 0 auto;

            display: flex;

            gap: 6px;

            padding: 8px 12px 0;
        }


        .mc-tab-button {

            flex: 1 1 0;

            min-width: 0;

            border:
                1px solid #d9d9d9;

            border-bottom: 0;

            border-radius:
                8px 8px 0 0;

            background: #f4f5f7;

            color: #555;

            padding: 9px 6px;

            font-size: 12px;

            font-weight: 700;

            cursor: pointer;

            white-space: nowrap;

            overflow: hidden;

            text-overflow: ellipsis;
        }


        .mc-tab-button.mc-tab-active {

            background: #fff;

            color: #1976d2;

            border-color: #1976d2;

            box-shadow:
                inset 0 2px 0 #1976d2;
        }


        .mc-panel-body {

            flex: 1 1 auto;

            min-height: 0;

            padding: 10px 12px 12px;

            display: flex;

            flex-direction: column;

            overflow: hidden;
        }


        .mc-tab-panel {

            flex: 1 1 auto;

            min-height: 0;

            display: flex;

            flex-direction: column;

            gap: 0;

            overflow-y: auto;

            padding-right: 2px;
        }


        .mc-tab-panel[hidden] {

            display: none;
        }


        .mc-panel-line {

            flex: 0 0 auto;

            font-size: 13px;

            margin: 5px 0;
        }


        .mc-panel-items {

            flex: 0 1 100px;

            min-height: 40px;

            max-height: 30%;

            overflow-y: auto;

            background: #fafafa;

            border: 1px solid #e0e0e0;

            border-radius: 8px;

            padding: 7px;

            margin: 8px 0;

            font-size: 11px;

            line-height: 1.45;
        }

        .mc-panel-items-title {

            font-weight: 700;

            margin-bottom: 4px;
        }


        .mc-panel-notfound {

            flex: 0 0 auto;

            color: #e53935;

            font-size: 14px;

            line-height: 1.45;

            margin: 10px 0;

            overflow-wrap:
                anywhere;
        }


        .mc-panel-message {

            flex: 0 0 auto;

            background: #f4f5f7;

            border-radius: 8px;

            padding: 8px;

            font-size: 12px;

            line-height: 1.35;

            margin: 8px 0;
        }


        .mc-panel-log {

            flex: 1 1 90px;

            min-height: 70px;

            max-height: 260px;

            overflow-y: auto;

            background: #fafafa;

            border:
                1px solid #eee;

            border-radius: 8px;

            padding: 6px;

            font-size: 10px;

            line-height: 1.3;

            margin-bottom: 8px;
        }


        .mc-log-copy {

            flex: 0 0 auto;

            width: 100%;

            margin-bottom: 8px;

            font-size: 10px;
        }


        .mc-panel-actions {

            flex: 0 0 auto;

            display: grid;

            grid-template-columns:
                repeat(auto-fit, minmax(140px, 1fr));

            gap: 6px;

            margin-bottom: 8px;
        }


        .mc-panel-actions .mc-btn {

            width: 100%;

            padding: 8px 5px;

            font-size: 10px;

            line-height: 1.25;
        }


        .mc-panel-buttons {

            flex: 0 0 auto;

            display: grid;

            grid-template-columns:
                repeat(auto-fit, minmax(120px, 1fr));

            gap: 6px;
        }


        .mc-deposito-hint {

            flex: 0 0 auto;

            color: #777;

            font-size: 10px;

            line-height: 1.35;

            margin: 4px 0 6px;
        }


        .mc-deposito-label {

            flex: 0 0 auto;

            display: block;

            font-size: 13px;

            font-weight: 700;

            margin: 4px 0 6px;
        }


        .mc-pct-row {

            flex: 0 0 auto;

            display: grid;

            grid-template-columns:
                repeat(4, 1fr);

            gap: 6px;

            margin: 0 0 8px;
        }


        .mc-pct {

            border:
                1px solid #d0d7de;

            background: #f4f5f7;

            color: #555;

            padding: 8px 4px;

            font-size: 11px;
        }


        .mc-pct.mc-pct-active {

            border-color: #1976d2;

            background: #1976d2;

            color: #fff;
        }


        .mc-deposito-play {

            background: #28a745;

            color: #fff;
        }


        .mc-deposito-fill {

            background: #d67b00;

            color: #fff;
        }


        .mc-deposito-pause {

            background: #ffc107;

            color: #111;
        }


        .mc-deposito-cancel {

            background: #dc3545;

            color: #fff;
        }


        .mc-deposito-restart {

            background: #6c757d;

            color: #fff;
        }


        .mc-fab-section-title {

            flex: 0 0 auto;

            font-size: 12px;

            font-weight: 700;

            color: #1976d2;

            margin: 10px 0 6px;
        }


        .mc-fab-section-title:first-child {

            margin-top: 0;
        }


        .mc-fab-json {

            flex: 0 0 auto;

            width: 100%;

            min-height: 64px;
            max-height: 140px;

            resize: vertical;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 8px;

            padding: 7px;

            font:
                12px/1.4 Consolas,
                'Courier New',
                monospace;

            color: #333;

            background: #fff;
        }


        .mc-fab-json {

            min-height: 80px;
        }


        .mc-fab-hint {

            flex: 0 0 auto;

            color: #777;

            font-size: 10px;

            line-height: 1.35;

            margin: 6px 0;
        }


        .mc-fab-subnav {

            flex: 0 0 auto;

            display: flex;

            gap: 4px;

            margin: 0 0 8px;
        }


        .mc-fab-subtab {

            flex: 1;

            border:
                1px solid #1976d2;

            border-radius: 8px;

            background: #fff;

            color: #1976d2;

            padding: 6px 4px;

            font-size: 11px;

            font-weight: 700;

            cursor: pointer;
        }


        .mc-fab-subtab-active {

            background: #1976d2;

            color: #fff;
        }


        .mc-fab-addrow {

            flex: 0 0 auto;

            display: flex;

            gap: 6px;

            margin: 0 0 6px;
        }


        .mc-fab-addrow select {

            flex: 1;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 8px;

            background: #fff;

            color: #333;

            padding: 7px;

            font-size: 12px;
        }


        .mc-fab-addrow .mc-btn {

            padding: 7px 12px;

            font-size: 12px;

            background: #1976d2;

            color: #fff;
        }


        .mc-fab-cart {

            flex: 0 1 120px;

            min-height: 32px;

            max-height: 26%;

            overflow-y: auto;

            background: #fafafa;

            border:
                1px solid #ffe0b2;

            border-radius: 8px;

            padding: 7px;

            margin: 0 0 6px;

            font-size: 11px;

            line-height: 1.5;
        }


        .mc-fab-cart-row {

            display: flex;

            align-items: center;

            gap: 6px;
        }


        .mc-fab-cart-qty {

            width: 46px;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 6px;

            padding: 3px 4px;

            font-size: 11px;

            text-align: center;
        }


        .mc-fab-cart-step {

            border: none;

            background: none;

            color: #1976d2;

            font-size: 12px;

            cursor: pointer;

            padding: 2px 2px;

            flex: 0 0 auto;
        }


        .mc-fab-cart-name {

            flex: 1;

            overflow: hidden;

            text-overflow: ellipsis;

            white-space: nowrap;
        }


        .mc-fab-cart-del {

            border: none;

            background: none;

            color: #e53935;

            font-size: 12px;

            cursor: pointer;

            padding: 2px 4px;
        }


        .mc-fab-actions {

            flex: 0 0 auto;

            display: grid;

            grid-template-columns:
                repeat(auto-fit, minmax(120px, 1fr));

            gap: 6px;

            margin: 8px 0;
        }


        .mc-fab-actions .mc-btn {

            width: 100%;

            padding: 7px 4px;

            font-size: 10px;

            line-height: 1.25;
        }


        .mc-fab-buscar {

            background: #1976d2;

            color: #fff;
        }


        .mc-fab-clear {

            background: #6c757d;

            color: #fff;
        }


        .mc-fab-save {

            background: #28a745;

            color: #fff;
        }


        .mc-fab-delete {

            background: #dc3545;

            color: #fff;
        }


        .mc-fab-new {

            background: #6c757d;

            color: #fff;
        }


        .mc-fab-export {

            background: #1976d2;

            color: #fff;
        }


        .mc-fab-import {

            background: #d67b00;

            color: #fff;
        }


        .mc-fab-reset {

            background: #6c757d;

            color: #fff;
        }


        .mc-fab-result {

            flex: 0 1 130px;

            min-height: 32px;

            max-height: 30%;

            overflow-y: auto;

            background: #fafafa;

            border:
                1px solid #c8e6c9;

            border-radius: 8px;

            padding: 7px;

            margin: 0 0 6px;

            font-size: 11px;

            line-height: 1.45;
        }


        .mc-fab-result[hidden] {

            display: none;
        }


        .mc-fab-result-missing {

            color: #e53935;

            margin-top: 4px;
        }


        .mc-fab-search,
        .mc-fab-modal-search,
        .mc-fab-cad-nome {

            flex: 0 0 auto;

            width: 100%;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 8px;

            background: #fff;

            color: #333;

            padding: 7px;

            font-size: 12px;

            margin: 0 0 6px;
        }


        .mc-fab-nome {

            flex: 0 0 auto;

            width: 100%;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 8px;

            background: #fff;

            color: #333;

            padding: 7px;

            font-size: 12px;

            margin: 0 0 6px;
        }


        .mc-fab-modal {

            flex: 0 0 auto;

            border:
                1px solid #1976d2;

            border-radius: 8px;

            background: #f4faff;

            padding: 8px;

            margin: 0 0 6px;
        }


        .mc-fab-modal[hidden],
        .mc-fab-items[hidden] {

            display: none;
        }


        .mc-fab-modal-title {

            font-size: 11px;

            font-weight: 700;

            color: #1976d2;

            margin: 0 0 6px;
        }


        .mc-fab-modal-list {

            flex: 0 0 auto;

            display: flex;

            flex-direction: column;

            gap: 2px;

            max-height: 180px;

            overflow-y: auto;

            margin: 6px 0;
        }


        .mc-fab-row,
        .mc-fab-item-row {

            display: flex;

            align-items: center;

            gap: 6px;

            padding: 3px 2px;

            border-bottom:
                1px solid #eef4fb;
        }


        .mc-fab-row:last-child,
        .mc-fab-item-row:last-child {

            border-bottom: none;
        }


        .mc-fab-row-check {

            flex: 0 0 auto;

            margin: 0;
        }


        .mc-fab-row-name,
        .mc-fab-item-name {

            flex: 1;

            min-width: 0;

            font-size: 11px;

            color: #333;

            overflow: hidden;

            text-overflow: ellipsis;

            white-space: nowrap;
        }


        .mc-fab-items {

            flex: 0 1 150px;

            min-height: 32px;

            max-height: 26%;

            overflow-y: auto;

            background: #fafafa;

            border:
                1px solid #e3f2fd;

            border-radius: 8px;

            padding: 7px;

            margin: 0 0 6px;

            font-size: 11px;

            line-height: 1.4;
        }


        .mc-fab-item-edit,
        .mc-fab-item-del,
        .mc-fab-cad-del {

            flex: 0 0 auto;

            border: none;

            background: none;

            cursor: pointer;

            padding: 2px 4px;

            font-size: 13px;
        }


        .mc-fab-item-edit {

            color: #1976d2;
        }


        .mc-fab-item-del,
        .mc-fab-cad-del {

            color: #e53935;
        }


        .mc-fab-cad-row {

            display: flex;

            align-items: center;

            gap: 4px;

            margin: 0 0 4px;
        }


        .mc-fab-cad-id,
        .mc-fab-cad-qty,
        .mc-fab-cad-name {

            flex: 1 1 auto;

            min-width: 0;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 6px;

            background: #fff;

            color: #333;

            padding: 5px;

            font-size: 11px;
        }


        .mc-fab-cad-qty {

            flex: 0 1 44px;

            text-align: center;
        }


        .mc-fab-bomlist {

            flex: 0 1 110px;

            min-height: 32px;

            max-height: 28%;

            overflow-y: auto;

            background: #fafafa;

            border:
                1px solid #e0e0e0;

            border-radius: 8px;

            padding: 7px;

            margin: 0 0 6px;

            font-size: 11px;

            line-height: 1.45;
        }


        .mc-fab-bom-entry {

            display: flex;

            align-items: center;

            gap: 6px;
        }


        .mc-fab-bom-del {

            flex: 0 0 auto;

            border:
                1px solid #f1b0b7;

            border-radius: 6px;

            background: #fff0f1;

            color: #dc3545;

            padding: 1px 6px;

            font-size: 10px;

            cursor: pointer;
        }


        .mc-fab-bomrow {

            flex: 0 0 auto;

            display: grid;

            grid-template-columns:
                1.4fr 0.6fr 1fr auto;

            gap: 4px;

            margin: 0 0 8px;
        }


        .mc-fab-bomrow input {

            width: 100%;

            box-sizing: border-box;

            border:
                1px solid #d0d7de;

            border-radius: 6px;

            background: #fff;

            color: #333;

            padding: 6px;

            font-size: 11px;
        }


        .mc-fab-bomrow .mc-btn {

            padding: 6px 10px;
        }


        .mc-fab-insumos {

            flex: 0 1 110px;

            min-height: 32px;

            max-height: 28%;

            overflow-y: auto;

            background: #fafafa;

            border:
                1px solid #e0e0e0;

            border-radius: 8px;

            padding: 7px;

            margin-bottom: 6px;

            font-size: 11px;

            line-height: 1.45;
        }


        #${PANEL_ID}.mc-appsheet .mc-panel-actions {

            grid-template-columns: 1fr;
        }


        #${PANEL_ID}.mc-appsheet .mc-play {

            grid-column: 1 / -1;
        }


        .mc-btn {

            border: 0;

            border-radius: 7px;

            padding: 8px 5px;

            font-size: 11px;

            font-weight: 700;

            line-height: 1.25;

            cursor: pointer;
        }


        .mc-copy-panel,
        .mc-copy-pedido {

            background: #1976d2;

            color: #fff;
        }


        .mc-pedido-panel,
        .mc-fill-panel {

            background: #28a745;

            color: #fff;
        }


        .mc-play {

            background: #28a745;

            color: #fff;
        }


        .mc-pause {

            background: #ffc107;

            color: #111;
        }


        .mc-cancel {

            background: #dc3545;

            color: #fff;
        }


        .mc-restart {

            background: #6c757d;

            color: #fff;
        }


        .mc-btn:hover {

            filter:
                brightness(.95);
        }


        .mc-collapsed-bar {

            height: 44px;

            padding:
                0 8px 0 12px;

            display: flex;

            align-items: center;

            justify-content:
                space-between;

            background: #1976d2;

            color: #fff;

            font-weight: 700;

            cursor: move;
        }


        /* =================================================
           TOAST
           ================================================= */

        #mc-automation-toast {

            position: fixed;

            right: 20px;

            bottom: 20px;

            z-index: 2147483647;

            background: #333;

            color: #fff;

            padding:
                11px 15px;

            border-radius: 8px;

            box-shadow:
                0 5px 18px
                rgba(0,0,0,.25);

            font:
                14px Arial,
                sans-serif;

            max-width: 420px;
        }


        #mc-automation-toast[data-type="success"] {

            background: #198754;
        }


        #mc-automation-toast[data-type="error"] {

            background: #dc3545;
        }


        #mc-automation-toast[data-type="warning"] {

            background: #ffc107;

            color: #111;
        }


        /* =================================================
           BOTÃO DE ORDENAR
           ================================================= */

        .mc-sort-button {

            margin:
                8px 0 8px auto !important;

            display: block !important;

            background:
                #087ff5 !important;

            color:
                #fff !important;

            border:
                0 !important;

            border-radius:
                7px !important;

            padding:
                10px 14px !important;

            font-weight:
                700 !important;

            cursor:
                pointer !important;

            box-shadow:
                0 2px 7px
                rgba(0,0,0,.15) !important;
        }


        /* =================================================
           BOTÕES PRINCIPAIS
           ================================================= */

        .mc-floating-actions {

            position: fixed !important;

            top: 30px !important;

            right: 28px !important;

            z-index: 2147483645 !important;

            display: flex !important;

            flex-direction: row !important;

            flex-wrap: wrap !important;

            justify-content:
                flex-end !important;

            align-items: center !important;

            gap: 8px !important;

            max-width:
                calc(100vw - 56px) !important;

            pointer-events: none !important;
        }


        .mc-floating-actions > * {

            pointer-events: auto !important;
        }


        .mc-copy-button,
        .mc-auto-button,
        .mc-fill-button,
        .mc-pedido-auto-button {

            position: static !important;

            top: auto !important;

            right: auto !important;

            left: auto !important;

            bottom: auto !important;

            border: 0 !important;

            border-radius:
                8px !important;

            padding:
                12px 17px !important;

            background:
                #1976d2 !important;

            color:
                #fff !important;

            font-weight:
                700 !important;

            font-size:
                14px !important;

            cursor:
                pointer !important;

            box-shadow:
                0 4px 12px
                rgba(0,0,0,.2) !important;
        }


        .mc-auto-button,
        .mc-pedido-auto-button {

            background:
                #28a745 !important;
        }


        .mc-fill-button {

            background:
                #1976d2 !important;
        }


        /* =================================================
           ÍNDICES
           ================================================= */

        .mc-index-cell {

            width: 60px;

            text-align:
                center !important;

            font-weight:
                700 !important;
        }

    `;
    document.head.appendChild(
      style
    );
  }

  // src/storage.js
  function saveStorageData(key, data) {
    const jsonValue = JSON.stringify(data);
    try {
      if (typeof GM_setValue !== "undefined")
        GM_setValue(key, jsonValue);
    } catch (err) {
      console.error(`[Storage] Erro ao salvar via GM em ${key}:`, err);
    }
    try {
      localStorage.setItem(key, jsonValue);
    } catch (err) {
      console.error(`[Storage] Erro ao salvar ${key}:`, err);
    }
  }
  function getStorageData(key, defaultValue = null) {
    try {
      let raw = null;
      if (typeof GM_getValue !== "undefined")
        raw = GM_getValue(key, null);
      if (raw === null || raw === void 0 || raw === "") {
        try {
          raw = localStorage.getItem(key);
        } catch (e) {
          raw = null;
        }
      }
      if (raw === null || raw === void 0 || raw === "")
        return defaultValue;
      if (typeof raw !== "string")
        return raw;
      return JSON.parse(raw);
    } catch (err) {
      console.error(`[Storage] Erro ao ler chave ${key}:`, err);
      return defaultValue;
    }
  }
  function removeStorageData(key) {
    try {
      if (typeof GM_deleteValue !== "undefined")
        GM_deleteValue(key);
      else if (typeof GM_setValue !== "undefined")
        GM_setValue(key, "");
    } catch (err) {
      console.error(`[Storage] Erro ao remover via GM ${key}:`, err);
    }
    try {
      localStorage.removeItem(key);
    } catch (err) {
      console.error(`[Storage] Erro ao remover ${key}:`, err);
    }
  }
  function emptyMetadata() {
    return {
      orderNumber: "",
      description: ""
    };
  }
  function normalizeMetadata(meta) {
    if (!meta || typeof meta !== "object" || Array.isArray(meta)) {
      return emptyMetadata();
    }
    return {
      orderNumber: String(meta.orderNumber ?? "").trim(),
      description: String(meta.description ?? "").trim()
    };
  }
  function parsePayload(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return {
        metadata: emptyMetadata(),
        items: {}
      };
    }
    const hasItems = raw.items && typeof raw.items === "object" && !Array.isArray(raw.items);
    const hasMetadata = raw.metadata && typeof raw.metadata === "object" && !Array.isArray(raw.metadata);
    if (hasItems) {
      const items = {};
      Object.keys(raw.items).forEach((key) => {
        if (key === "metadata") return;
        items[key] = raw.items[key];
      });
      return {
        metadata: normalizeMetadata(hasMetadata ? raw.metadata : raw.metadata && typeof raw.metadata === "object" ? raw.metadata : {}),
        items
      };
    }
    if (hasMetadata) {
      const items = {};
      Object.keys(raw).forEach((key) => {
        if (key === "metadata") return;
        items[key] = raw[key];
      });
      return {
        metadata: normalizeMetadata(raw.metadata),
        items
      };
    }
    return {
      metadata: emptyMetadata(),
      items: { ...raw }
    };
  }
  function getStoredPayload() {
    try {
      const data = getStorageData(STORAGE_KEY, null);
      return parsePayload(data);
    } catch (e) {
      return {
        metadata: emptyMetadata(),
        items: {}
      };
    }
  }
  function getMetadataFromStorage() {
    return getStoredPayload().metadata;
  }
  function getItemsFromStorage() {
    return getStoredPayload().items;
  }
  function getCodesFromStorage() {
    try {
      const items = getItemsFromStorage();
      return Object.keys(items).map(normalizeMatCode).filter(Boolean);
    } catch (e) {
      return [];
    }
  }
  function clearCopiedData() {
    removeStorageData(STORAGE_KEY);
    clearProgress();
    clearPedidoProgress();
  }
  function saveCopiedItems(items, metadata) {
    const cleanItems = {};
    Object.keys(items || {}).forEach((key) => {
      if (key !== "metadata")
        cleanItems[key] = items[key];
    });
    const sortedItems = {};
    Object.keys(cleanItems).sort(
      (a, b) => a.localeCompare(b, "pt-BR", {
        sensitivity: "base",
        numeric: true
      })
    ).forEach((code) => {
      sortedItems[code] = cleanItems[code];
    });
    removeStorageData(STORAGE_KEY);
    saveStorageData(STORAGE_KEY, {
      metadata: normalizeMetadata(metadata),
      items: sortedItems
    });
    return Object.keys(sortedItems).length;
  }
  function normalizeClipboardItems(items) {
    const normalized = {};
    if (!items || typeof items !== "object" || Array.isArray(items))
      return normalized;
    Object.keys(items).forEach((key) => {
      const raw = items[key];
      const item = raw && typeof raw === "object" ? raw : {};
      const code = normalizeMatCode(item.code || key) || String(item.code || key || "").trim().toUpperCase();
      const quantity = String(
        raw && typeof raw === "object" ? item.quantity ?? "" : raw ?? ""
      ).trim();
      if (!code || !quantity)
        return;
      normalized[code] = {
        code,
        quantity
      };
    });
    const sorted = {};
    Object.keys(normalized).sort(
      (a, b) => a.localeCompare(b, "pt-BR", {
        sensitivity: "base",
        numeric: true
      })
    ).forEach((code) => {
      sorted[code] = normalized[code];
    });
    return sorted;
  }
  function parseClipboardPayload(value) {
    let data = value;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch (err) {
        return null;
      }
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return null;
    }
    if (String(data.source || "") !== CLIPBOARD_SOURCE)
      return null;
    const parsed = parsePayload(data);
    const items = normalizeClipboardItems(parsed.items);
    if (!Object.keys(items).length)
      return null;
    const timestamp = Number(data.timestamp);
    return {
      source: CLIPBOARD_SOURCE,
      timestamp: Number.isFinite(timestamp) ? timestamp : Date.now(),
      metadata: parsed.metadata,
      items
    };
  }
  function saveClipboardPayload(payload) {
    const parsed = parseClipboardPayload(payload);
    if (!parsed)
      return 0;
    const count = Object.keys(parsed.items).length;
    removeStorageData(STORAGE_KEY);
    saveStorageData(STORAGE_KEY, {
      source: parsed.source,
      timestamp: parsed.timestamp,
      metadata: parsed.metadata,
      items: parsed.items
    });
    resetProgress(count);
    resetPedidoProgress(count);
    return count;
  }
  function readProgress(key, total) {
    try {
      const saved = getStorageData(key, null);
      if (!saved || Number(saved.total) !== Number(total)) {
        return {
          nextIndex: 0,
          total,
          paused: false,
          notFound: []
        };
      }
      let nextIndex = Number(saved.nextIndex);
      if (!Number.isFinite(nextIndex)) {
        nextIndex = 0;
      }
      nextIndex = Math.max(
        0,
        Math.min(nextIndex, total)
      );
      return {
        nextIndex,
        total,
        paused: Boolean(saved.paused),
        notFound: Array.isArray(saved.notFound) ? saved.notFound : []
      };
    } catch (e) {
      return {
        nextIndex: 0,
        total,
        paused: false,
        notFound: []
      };
    }
  }
  function writeProgress(key, nextIndex, total, paused = false, notFound = null) {
    const old = readProgress(key, total);
    saveStorageData(
      key,
      {
        nextIndex,
        total,
        paused,
        notFound: Array.isArray(notFound) ? notFound : old.notFound,
        updatedAt: Date.now()
      }
    );
    notifyProgressChanged();
  }
  function clearStoredProgress(key, total) {
    saveStorageData(
      key,
      {
        nextIndex: 0,
        total,
        paused: false,
        notFound: [],
        updatedAt: Date.now()
      }
    );
  }
  function getProgress(total) {
    return readProgress(PROGRESS_KEY, total);
  }
  function saveProgress(nextIndex, total, paused = false, notFound = null) {
    writeProgress(
      PROGRESS_KEY,
      nextIndex,
      total,
      paused,
      notFound
    );
  }
  function resetProgress(total) {
    clearStoredProgress(PROGRESS_KEY, total);
  }
  function clearProgress() {
    removeStorageData(PROGRESS_KEY);
  }
  function getPedidoProgress(total) {
    return readProgress(PEDIDO_PROGRESS_KEY, total);
  }
  function savePedidoProgress(nextIndex, total, paused = false, notFound = null) {
    writeProgress(
      PEDIDO_PROGRESS_KEY,
      nextIndex,
      total,
      paused,
      notFound
    );
  }
  function resetPedidoProgress(total) {
    clearStoredProgress(PEDIDO_PROGRESS_KEY, total);
  }
  function clearPedidoProgress() {
    removeStorageData(PEDIDO_PROGRESS_KEY);
  }
  function getSaidaPayload() {
    try {
      const data = getStorageData(SAIDA_STORAGE_KEY, null);
      return parsePayload(data);
    } catch (e) {
      return {
        metadata: emptyMetadata(),
        items: {}
      };
    }
  }
  function getSaidaItemsFromStorage() {
    return getSaidaPayload().items;
  }
  function getSaidaCodesFromStorage() {
    try {
      return Object.keys(getSaidaItemsFromStorage()).map((key) => String(key || "").trim()).filter(Boolean);
    } catch (e) {
      return [];
    }
  }
  function saveSaidaItems(items) {
    const normalized = normalizeClipboardItems(items);
    const count = Object.keys(normalized).length;
    if (!count)
      return 0;
    removeStorageData(SAIDA_STORAGE_KEY);
    saveStorageData(SAIDA_STORAGE_KEY, {
      source: "SAIDA_MENSAL",
      timestamp: Date.now(),
      metadata: emptyMetadata(),
      items: normalized
    });
    resetSaidaProgress(count);
    return count;
  }
  function clearSaidaData() {
    removeStorageData(SAIDA_STORAGE_KEY);
    clearSaidaProgress();
  }
  function getSaidaProgress(total) {
    return readProgress(SAIDA_PROGRESS_KEY, total);
  }
  function saveSaidaProgress(nextIndex, total, paused = false, notFound = null) {
    writeProgress(
      SAIDA_PROGRESS_KEY,
      nextIndex,
      total,
      paused,
      notFound
    );
  }
  function resetSaidaProgress(total) {
    clearStoredProgress(SAIDA_PROGRESS_KEY, total);
  }
  function clearSaidaProgress() {
    removeStorageData(SAIDA_PROGRESS_KEY);
  }
  function normalizeSaidaState(raw) {
    const state = {
      added: [],
      batches: 0
    };
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return state;
    if (Array.isArray(raw.added))
      state.added = raw.added.map((code) => String(code || "").trim()).filter(Boolean);
    const batches = Number(raw.batches);
    if (Number.isFinite(batches) && batches >= 0)
      state.batches = Math.floor(batches);
    return state;
  }
  function getSaidaState() {
    try {
      return normalizeSaidaState(
        getStorageData(SAIDA_STATE_KEY, null)
      );
    } catch (e) {
      return normalizeSaidaState(null);
    }
  }
  function saveSaidaState(partial) {
    const next = normalizeSaidaState({
      ...getSaidaState(),
      ...partial && typeof partial === "object" ? partial : {}
    });
    saveStorageData(SAIDA_STATE_KEY, next);
    return next;
  }
  function resetSaidaAdded() {
    saveStorageData(SAIDA_STATE_KEY, normalizeSaidaState(null));
  }
  var DEPOSITO_PERCENTS = [10, 25, 50, 75];
  var DEPOSITO_PHASES = [
    "idle",
    "adding",
    "added",
    "filled",
    "error"
  ];
  function normalizeDepositoState(raw) {
    const state = {
      percent: 50,
      phase: "idle",
      added: [],
      fills: {},
      batches: 0
    };
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return state;
    const percent = Number(raw.percent);
    if (DEPOSITO_PERCENTS.includes(percent))
      state.percent = percent;
    if (DEPOSITO_PHASES.includes(raw.phase))
      state.phase = raw.phase;
    if (Array.isArray(raw.added))
      state.added = raw.added.map((code) => String(code || "").trim()).filter(Boolean);
    if (raw.fills && typeof raw.fills === "object" && !Array.isArray(raw.fills)) {
      state.fills = raw.fills;
    }
    const batches = Number(raw.batches);
    if (Number.isFinite(batches) && batches >= 0)
      state.batches = Math.floor(batches);
    return state;
  }
  function getDepositoState() {
    try {
      return normalizeDepositoState(
        getStorageData(DEPOSITO_STATE_KEY, null)
      );
    } catch (e) {
      return normalizeDepositoState(null);
    }
  }
  function saveDepositoState(partial) {
    const next = normalizeDepositoState({
      ...getDepositoState(),
      ...partial && typeof partial === "object" ? partial : {}
    });
    saveStorageData(DEPOSITO_STATE_KEY, next);
    return next;
  }
  function resetDepositoAdded(percentToKeep = null) {
    const percent = percentToKeep ?? getDepositoState().percent;
    saveStorageData(
      DEPOSITO_STATE_KEY,
      normalizeDepositoState({ percent })
    );
  }
  function getFabricacaoCatalogoData() {
    try {
      const data = getStorageData(FABRICACAO_CATALOGO_KEY, null);
      return data && typeof data === "object" && !Array.isArray(data) ? data : null;
    } catch (e) {
      return null;
    }
  }
  function saveFabricacaoCatalogoData(catalogo) {
    removeStorageData(FABRICACAO_CATALOGO_KEY);
    saveStorageData(FABRICACAO_CATALOGO_KEY, catalogo);
    return catalogo;
  }
  function getFabricacaoDraft() {
    try {
      return getStorageData(FABRICACAO_DRAFT_KEY, null);
    } catch (e) {
      return null;
    }
  }
  function saveFabricacaoDraft(draft) {
    removeStorageData(FABRICACAO_DRAFT_KEY);
    saveStorageData(FABRICACAO_DRAFT_KEY, draft);
    return draft;
  }
  function getFabricacaoProducao() {
    try {
      return getStorageData(FABRICACAO_PRODUCAO_KEY, null);
    } catch (e) {
      return null;
    }
  }
  function saveFabricacaoProducao(producao) {
    removeStorageData(FABRICACAO_PRODUCAO_KEY);
    saveStorageData(FABRICACAO_PRODUCAO_KEY, producao);
    return producao;
  }
  function toFiniteNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  function normalizePanelState(raw) {
    const state = {
      left: null,
      top: null,
      width: null,
      height: null,
      activeTab: "transferencia"
    };
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      state.left = toFiniteNumber(raw.left);
      state.top = toFiniteNumber(raw.top);
      state.width = toFiniteNumber(raw.width);
      state.height = toFiniteNumber(raw.height);
      if (raw.activeTab === "deposito")
        state.activeTab = "deposito";
      if (raw.activeTab === "fabricacao")
        state.activeTab = "fabricacao";
    }
    return state;
  }
  function loadPanelState() {
    try {
      const saved = getStorageData(PANEL_STATE_KEY, null);
      const legacy = getStorageData(POSITION_KEY, null);
      const source = {
        ...legacy && typeof legacy === "object" ? legacy : {},
        ...saved && typeof saved === "object" ? saved : {}
      };
      return normalizePanelState(source);
    } catch (e) {
      return normalizePanelState(null);
    }
  }
  function savePanelState(partial) {
    const current = loadPanelState();
    const next = normalizePanelState({
      ...current,
      ...partial && typeof partial === "object" ? partial : {}
    });
    saveStorageData(PANEL_STATE_KEY, next);
    return next;
  }
  function loadActiveTab() {
    return loadPanelState().activeTab;
  }
  function saveActiveTab(tab) {
    savePanelState({
      activeTab: tab === "deposito" ? "deposito" : tab === "fabricacao" ? "fabricacao" : "transferencia"
    });
  }
  function savePanelPosition(panel) {
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const collapsed = typeof panel.classList?.contains === "function" && panel.classList.contains("mc-collapsed");
    const partial = {
      left: Math.round(rect.left),
      top: Math.round(rect.top)
    };
    if (!collapsed) {
      const width = toFiniteNumber(panel.offsetWidth) ?? toFiniteNumber(rect.width);
      const height = toFiniteNumber(panel.offsetHeight) ?? toFiniteNumber(rect.height);
      if (width !== null && width > 0)
        partial.width = Math.round(width);
      if (height !== null && height > 0)
        partial.height = Math.round(height);
    }
    savePanelState(partial);
  }
  var progressListener = null;
  function setProgressListener(listener) {
    progressListener = listener;
  }
  function notifyProgressChanged() {
    if (progressListener) {
      progressListener();
    }
  }

  // src/clipboard.js
  function legacyCopy(text) {
    if (typeof document === "undefined")
      return false;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    area.style.top = "0";
    document.body?.appendChild(area);
    area.focus?.();
    area.select?.();
    area.setSelectionRange?.(0, text.length);
    let copied = false;
    try {
      copied = document.execCommand?.("copy") === true;
    } catch (e) {
      copied = false;
    }
    area.remove?.();
    return copied;
  }
  async function writeClipboardText(text, allowEmpty = false) {
    const value = String(text || "");
    if (!value && !allowEmpty)
      return false;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(value);
        return true;
      } catch (e) {
      }
    }
    if (typeof GM_setClipboard === "function") {
      try {
        GM_setClipboard(value, "text");
        return true;
      } catch (e) {
      }
    }
    return legacyCopy(value);
  }
  async function replaceClipboardText(text) {
    await writeClipboardText("", true);
    return writeClipboardText(text);
  }
  async function readClipboardText(allowPrompt = true) {
    if (typeof navigator !== "undefined" && navigator.clipboard?.readText) {
      try {
        const text = await navigator.clipboard.readText();
        if (text)
          return text;
      } catch (e) {
      }
    }
    if (allowPrompt && typeof window !== "undefined" && typeof window.prompt === "function") {
      const text = window.prompt(
        "Cole aqui o JSON copiado do AppSheet:"
      );
      if (text)
        return text;
    }
    return "";
  }

  // src/data/fabricacao.json
  var fabricacao_default = {
    version: 1,
    insumos: {
      MAT100: {
        code: "MAT100",
        name: "Tubo galvanizado 1/2 (6m)"
      },
      MAT101: {
        code: "MAT101",
        name: "Luva de reducao galvanizada"
      },
      MAT102: {
        code: "MAT102",
        name: "Joelho galvanizado"
      },
      MAT001: {
        code: "MAT001",
        name: "Redução galvanizada"
      },
      MAT501: {
        code: "MAT501",
        name: "Redução galvanizada 1x3/4"
      },
      MAT096: {
        code: "MAT096",
        name: "Joelho galvanizado de 1.1/2"
      },
      MAT474: {
        code: "MAT474",
        name: 'Valvula de retenção de PVC roscavel 2" azul'
      },
      MAT064: {
        code: "MAT064",
        name: "Clorador"
      },
      MAT423: {
        code: "MAT423",
        name: 'Curva galvanizada 45° de 2"'
      }
    },
    produtos: {
      chafariz: {
        name: "Chafariz",
        insumos: [
          {
            code: "MAT096",
            quantity: 1
          },
          {
            code: "MAT501",
            quantity: 2
          }
        ]
      },
      cavalete: {
        name: "Cavalete",
        insumos: [
          {
            code: "MAT064",
            quantity: 1
          },
          {
            code: "MAT423",
            quantity: 2
          },
          {
            code: "MAT474",
            quantity: 1
          }
        ]
      }
    }
  };

  // src/fabricacao.js
  var QUANTITY_DECIMALS = 4;
  var NUMERIC_LOCALE = {
    sensitivity: "base",
    numeric: true
  };
  function normalizeFabricacaoCode(value) {
    const mat = normalizeMatCode(value);
    if (mat)
      return mat;
    const cleaned = cleanText(value).toUpperCase();
    if (!cleaned)
      return null;
    return /^[A-Z0-9][A-Z0-9._\/-]{2,}$/.test(cleaned) ? cleaned : null;
  }
  function fabricacaoSlug(name) {
    const base = String(name ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const slug = base.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return slug || "produto";
  }
  function fabricacaoBuscaTermo(texto) {
    return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }
  function normalizeFabricacaoQuantity(value) {
    const parsed = parseQuantity(value);
    if (parsed === null)
      return null;
    const number = Number(parsed);
    if (!Number.isFinite(number) || number <= 0)
      return null;
    return roundFabricacaoQuantity(number);
  }
  function roundFabricacaoQuantity(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0)
      return 0;
    return Math.round(number * 10 ** QUANTITY_DECIMALS) / 10 ** QUANTITY_DECIMALS;
  }
  function formatFabricacaoQuantity(value) {
    const rounded = roundFabricacaoQuantity(value);
    return String(rounded);
  }
  function normalizeCatalogo(raw) {
    const catalogo = {
      version: 1,
      insumos: {},
      produtos: {}
    };
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return catalogo;
    const version = Number(raw.version);
    if (Number.isFinite(version) && version > 0)
      catalogo.version = version;
    const insumosRaw = raw.insumos && typeof raw.insumos === "object" && !Array.isArray(raw.insumos) ? raw.insumos : {};
    for (const key of Object.keys(insumosRaw)) {
      const value = insumosRaw[key];
      const isObject = !!value && typeof value === "object" && !Array.isArray(value);
      const code = normalizeFabricacaoCode(isObject ? value.code ?? key : key);
      if (!code)
        continue;
      const nameSource = isObject ? value.name : typeof value === "string" ? value : key;
      catalogo.insumos[code] = {
        code,
        name: cleanText(nameSource) || code
      };
    }
    const produtosRaw = Array.isArray(raw.produtos) ? raw.produtos : raw.produtos && typeof raw.produtos === "object" && !Array.isArray(raw.produtos) ? Object.keys(raw.produtos).map((key) => {
      const value = raw.produtos[key];
      const item = value && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
      return { ...item, key };
    }) : [];
    for (const entry of produtosRaw) {
      const name = cleanText(entry.name ?? entry.key ?? "");
      if (!name)
        continue;
      const id = fabricacaoSlug(entry.id || name);
      const bom = collectBom(entry.insumos, catalogo);
      catalogo.produtos[id] = {
        name,
        insumos: bom
      };
    }
    return catalogo;
  }
  function collectBom(bomRaw, catalogo) {
    const quantities = {};
    if (!Array.isArray(bomRaw))
      return [];
    for (const item of bomRaw) {
      const isObject = !!item && typeof item === "object" && !Array.isArray(item);
      const code = normalizeFabricacaoCode(isObject ? item.code ?? item.id : item);
      if (!code)
        continue;
      const quantity = isObject ? normalizeFabricacaoQuantity(item.quantity ?? 1) : null;
      if (quantity === null)
        continue;
      if (isObject && item.name) {
        const name = cleanText(item.name);
        if (name && !catalogo.insumos[code])
          catalogo.insumos[code] = { code, name };
      }
      quantities[code] = roundFabricacaoQuantity(
        (quantities[code] || 0) + quantity
      );
    }
    return Object.keys(quantities).sort((a, b) => a.localeCompare(b, "pt-BR", NUMERIC_LOCALE)).map((code) => ({
      code,
      quantity: quantities[code]
    }));
  }
  function ensureFabricacaoCatalogo() {
    const raw = getFabricacaoCatalogoData();
    if (raw)
      return normalizeCatalogo(raw);
    const padrao = normalizeCatalogo(fabricacao_default);
    return saveFabricacaoCatalogoData(padrao);
  }
  function fabricacaoRestaurarPadrao() {
    const padrao = normalizeCatalogo(fabricacao_default);
    saveFabricacaoCatalogoData(padrao);
    return padrao;
  }
  function getFabricacaoProdutos(catalogoOverride = null) {
    const catalogo = catalogoOverride || ensureFabricacaoCatalogo();
    return Object.keys(catalogo.produtos).map((id) => ({
      id,
      name: catalogo.produtos[id].name,
      insumosCount: catalogo.produtos[id].insumos.length
    })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR", NUMERIC_LOCALE));
  }
  function getFabricacaoInsumos(catalogoOverride = null) {
    const catalogo = catalogoOverride || ensureFabricacaoCatalogo();
    return Object.keys(catalogo.insumos).map((code) => ({
      code,
      name: catalogo.insumos[code].name
    })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR", NUMERIC_LOCALE));
  }
  function getInsumoName(catalogo, code) {
    return catalogo?.insumos?.[code]?.name || code;
  }
  function computeFabricacaoProducao(producaoRaw = null) {
    const pro = producaoRaw || ensureFabricacaoProducao();
    const catalogo = ensureFabricacaoCatalogo();
    return explodeFabricacaoLines(
      Array.isArray(pro?.lines) ? pro.lines : [],
      catalogo
    );
  }
  function explodeFabricacaoLines(lines, catalogo) {
    const produtos = [];
    const missing = [];
    const items = {};
    for (const line of lines) {
      const produto = line && catalogo.produtos[line.id];
      if (!produto) {
        missing.push(
          line && line.name || line && line.id || ""
        );
        continue;
      }
      produtos.push({
        id: line.id,
        name: produto.name,
        quantity: line.quantity,
        insumosCount: produto.insumos.length
      });
    }
    for (const produto of produtos) {
      const bom = catalogo.produtos[produto.id].insumos;
      for (const bomEntry of bom) {
        const code = bomEntry.code;
        const atual = items[code] || {
          code,
          name: getInsumoName(catalogo, code),
          quantity: 0
        };
        atual.quantity = roundFabricacaoQuantity(
          atual.quantity + produto.quantity * bomEntry.quantity
        );
        items[code] = atual;
      }
    }
    const order = Object.keys(items).sort((a, b) => a.localeCompare(b, "pt-BR", NUMERIC_LOCALE));
    return {
      produtos,
      missing,
      items,
      order
    };
  }
  function persistirInsumosNaTransferencia(result) {
    const items = {};
    for (const code of result.order) {
      items[code] = {
        code,
        quantity: formatFabricacaoQuantity(result.items[code].quantity)
      };
    }
    const count = saveCopiedItems(items, {});
    resetProgress(count);
    resetPedidoProgress(count);
    appState.activeFlow = "transfer";
    appState.automationState = "idle";
    appState.stopRequested = false;
    appState.pauseRequested = false;
    return count;
  }
  function applyFabricacaoProducaoNaTransferencia(producaoRaw = null) {
    if (appState.currentRunPromise) {
      return {
        ok: false,
        message: "Pare a automação atual antes de buscar os insumos."
      };
    }
    const result = computeFabricacaoProducao(producaoRaw);
    if (!result.produtos.length) {
      const message = result.missing.length ? `Produto(s) não cadastrado(s) no catálogo: ${result.missing.join(", ")}.` : "Nenhum produto na lista de produção.";
      return {
        ok: false,
        message,
        result
      };
    }
    const count = persistirInsumosNaTransferencia(result);
    return {
      ok: true,
      count,
      message: `${result.produtos.length} produto(s) → ${count} insumo(s) buscados.`,
      result
    };
  }
  function producaoVazia() {
    return {
      lines: []
    };
  }
  function ensureFabricacaoProducao() {
    const raw = getFabricacaoProducao();
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return producaoVazia();
    const pro = producaoVazia();
    const rawLines = Array.isArray(raw.lines) ? raw.lines : [];
    pro.lines = rawLines.map((item) => ({
      id: String(item?.id ?? "").trim(),
      name: cleanText(item?.name),
      quantity: normalizeFabricacaoQuantity(item?.quantity) ?? 1
    })).filter((line) => line.id || line.name).map((line) => ({
      ...line,
      id: line.id || fabricacaoSlug(line.name)
    }));
    return pro;
  }
  function fabricacaoProducaoAdicionarSelecionados(ids) {
    const catalogo = ensureFabricacaoCatalogo();
    const pro = ensureFabricacaoProducao();
    const adicionados = [];
    for (const id of Array.isArray(ids) ? ids : []) {
      const produto = catalogo.produtos[id];
      if (!produto)
        continue;
      const existing = pro.lines.find((line) => line.id === id);
      if (existing) {
        existing.quantity = roundFabricacaoQuantity(existing.quantity + 1);
      } else {
        pro.lines.push({
          id,
          name: produto.name,
          quantity: 1
        });
      }
      adicionados.push(produto.name);
    }
    if (!adicionados.length) {
      return {
        ok: false,
        message: "Selecione ao menos um item na lista.",
        producao: pro
      };
    }
    saveFabricacaoProducao(pro);
    return {
      ok: true,
      message: `${adicionados.length} produto(s) na produção (quantidade inicial 1 — ajuste no carrinho): ${adicionados.join(", ")}.`,
      producao: pro
    };
  }
  function fabricacaoProducaoSetQuantity(index, quantityRaw) {
    const pro = ensureFabricacaoProducao();
    const position = Number(index);
    if (!Number.isInteger(position) || position < 0 || position >= pro.lines.length) {
      return {
        ok: false,
        message: "Item não encontrado na produção."
      };
    }
    const quantity = normalizeFabricacaoQuantity(quantityRaw);
    if (quantity === null) {
      return {
        ok: false,
        message: `Quantidade inválida. Use um número maior que zero (ex.: 2 ou 2,5).`
      };
    }
    pro.lines[position].quantity = quantity;
    saveFabricacaoProducao(pro);
    return {
      ok: true,
      producao: pro
    };
  }
  function fabricacaoProducaoRemoveLine(index) {
    const pro = ensureFabricacaoProducao();
    const position = Number(index);
    if (!Number.isInteger(position) || position < 0 || position >= pro.lines.length) {
      return {
        ok: false,
        message: "Item não encontrado na produção."
      };
    }
    const [removed] = pro.lines.splice(position, 1);
    saveFabricacaoProducao(pro);
    return {
      ok: true,
      message: `${removed.name || removed.id} removido da produção.`,
      producao: pro
    };
  }
  function fabricacaoProducaoLimpar() {
    const pro = saveFabricacaoProducao(producaoVazia());
    return {
      ok: true,
      message: "Lista de produção limpa",
      producao: pro
    };
  }
  function fabricacaoProducaoSubTab() {
    const draft = ensureFabricacaoDraft();
    return draft.subTab;
  }
  function fabricacaoProducaoSetSubTab(subTab) {
    const draft = ensureFabricacaoDraft();
    draft.subTab = subTab === "cadastro" ? "cadastro" : "producao";
    return saveFabricacaoDraft(draft);
  }
  function draftVazio() {
    return {
      productId: null,
      name: "",
      insumos: [],
      subTab: "producao"
    };
  }
  function ensureFabricacaoDraft() {
    const raw = getFabricacaoDraft();
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      return draftVazio();
    const draft = draftVazio();
    if (raw.productId)
      draft.productId = String(raw.productId);
    draft.name = cleanText(raw.name);
    if (Array.isArray(raw.insumos)) {
      for (const item of raw.insumos) {
        const isObject = !!item && typeof item === "object" && !Array.isArray(item);
        const code = normalizeFabricacaoCode(isObject ? item.code : item);
        if (!code)
          continue;
        const quantity = normalizeFabricacaoQuantity(
          isObject ? item.quantity : null
        ) ?? 1;
        draft.insumos.push({ code, quantity });
      }
      sortDraftBom(draft);
    }
    draft.subTab = raw.subTab === "cadastro" ? "cadastro" : "producao";
    return draft;
  }
  function sortDraftBom(draft) {
    draft.insumos.sort((a, b) => a.code.localeCompare(b.code, "pt-BR", NUMERIC_LOCALE));
  }
  function fabricacaoDraftStart(productId) {
    const catalogo = ensureFabricacaoCatalogo();
    const draft = draftVazio();
    draft.subTab = ensureFabricacaoDraft().subTab;
    const produto = productId && catalogo.produtos[productId];
    if (produto) {
      draft.productId = productId;
      draft.name = produto.name;
      draft.insumos = produto.insumos.map((entry) => ({
        code: entry.code,
        quantity: entry.quantity
      }));
    }
    return saveFabricacaoDraft(draft);
  }
  function fabricacaoDraftNovo() {
    const draft = draftVazio();
    draft.subTab = ensureFabricacaoDraft().subTab;
    return saveFabricacaoDraft(draft);
  }
  function fabricacaoDraftSaveProduct(nameRaw = "") {
    const draft = ensureFabricacaoDraft();
    const name = cleanText(nameRaw ?? "") || draft.name;
    if (!name) {
      return {
        ok: false,
        message: "Informe o nome do produto."
      };
    }
    if (!draft.insumos.length) {
      return {
        ok: false,
        message: "Adicione pelo menos um insumo ao produto."
      };
    }
    const slug = fabricacaoSlug(name);
    const catalogo = ensureFabricacaoCatalogo();
    if (draft.productId && draft.productId !== slug && catalogo.produtos[draft.productId]) {
      delete catalogo.produtos[draft.productId];
    }
    catalogo.produtos[slug] = {
      name,
      insumos: draft.insumos.map((entry) => ({
        code: entry.code,
        quantity: entry.quantity
      }))
    };
    saveFabricacaoCatalogoData(catalogo);
    draft.productId = slug;
    draft.name = name;
    saveFabricacaoDraft(draft);
    return {
      ok: true,
      message: `Produto "${name}" salvo com ${draft.insumos.length} insumo(s).`,
      catalogo,
      draft
    };
  }
  function fabricacaoDraftSetInsumos(rows) {
    const draft = ensureFabricacaoDraft();
    const catalogo = ensureFabricacaoCatalogo();
    const insumos = [];
    const invalidos = [];
    let catalogoAlterado = false;
    for (const row of Array.isArray(rows) ? rows : []) {
      const code = normalizeFabricacaoCode(row?.code);
      const name = cleanText(row?.name);
      if (!code) {
        invalidos.push(
          name || cleanText(row?.code) || "(vazio)"
        );
        continue;
      }
      const quantity = normalizeFabricacaoQuantity(row?.quantity) ?? 1;
      if (!catalogo.insumos[code]) {
        catalogo.insumos[code] = {
          code,
          name: name || code
        };
        catalogoAlterado = true;
      }
      const existing = insumos.find((entry) => entry.code === code);
      if (existing) {
        existing.quantity = roundFabricacaoQuantity(existing.quantity + quantity);
      } else {
        insumos.push({ code, quantity });
      }
    }
    if (catalogoAlterado)
      saveFabricacaoCatalogoData(catalogo);
    if (invalidos.length) {
      return {
        ok: false,
        message: `Código de insumo inválido: ${invalidos.join(", ")}.`
      };
    }
    draft.insumos = insumos;
    sortDraftBom(draft);
    saveFabricacaoDraft(draft);
    return {
      ok: true,
      message: insumos.length ? `${insumos.length} insumo(s) na receita.` : "Receita vazia.",
      draft,
      catalogo
    };
  }
  function fabricacaoDeleteProduto(productId) {
    const catalogo = ensureFabricacaoCatalogo();
    const draft = ensureFabricacaoDraft();
    if (!productId || !catalogo.produtos[productId]) {
      return {
        ok: false,
        message: "Produto não encontrado no catálogo."
      };
    }
    const nome = catalogo.produtos[productId].name || productId;
    delete catalogo.produtos[productId];
    saveFabricacaoCatalogoData(catalogo);
    if (draft.productId === productId) {
      const limpo = draftVazio();
      limpo.subTab = draft.subTab;
      saveFabricacaoDraft(limpo);
    }
    return {
      ok: true,
      message: `Item "${nome}" apagado do catálogo.`,
      catalogo
    };
  }
  function fabricacaoExportarCatalogoJson() {
    return JSON.stringify(ensureFabricacaoCatalogo(), null, 2);
  }
  function fabricacaoImportarCatalogoJson(text, replace = false) {
    let parsed = null;
    try {
      parsed = JSON.parse(String(text ?? ""));
    } catch (e) {
      return {
        ok: false,
        message: "JSON inválido. Cole o conteúdo exportado pelo painel."
      };
    }
    const incoming = normalizeCatalogo(parsed);
    const insumosCount = Object.keys(incoming.insumos).length;
    const produtosCount = Object.keys(incoming.produtos).length;
    if (!insumosCount && !produtosCount) {
      return {
        ok: false,
        message: "O JSON não contém insumos nem produtos válidos."
      };
    }
    const catalogo = replace ? incoming : (() => {
      const atual = ensureFabricacaoCatalogo();
      atual.version = Math.max(
        atual.version,
        incoming.version
      );
      atual.insumos = {
        ...atual.insumos,
        ...incoming.insumos
      };
      atual.produtos = {
        ...atual.produtos,
        ...incoming.produtos
      };
      return atual;
    })();
    saveFabricacaoCatalogoData(catalogo);
    return {
      ok: true,
      message: `${insumosCount} insumo(s) e ${produtosCount} produto(s) carregados no catálogo.`,
      catalogo
    };
  }

  // src/panel.js
  function getPanel() {
    return document.getElementById(PANEL_ID);
  }
  var PANEL_HTML = `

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
  var PANEL_ACTIONS = [
    {
      selector: ".mc-paste-panel",
      className: "mc-paste-panel",
      text: "📥 CARREGAR / COLAR INSUMOS",
      title: "Carregar os insumos copiados do AppSheet via Área de Transferência"
    },
    {
      selector: ".mc-copy-panel",
      className: "mc-copy-panel",
      text: "📋 COPIAR INSUMOS DO APPSHEET",
      title: "Copiar os insumos exibidos no AppSheet"
    },
    {
      selector: ".mc-copy-pedido",
      className: "mc-copy-pedido",
      text: "📋 COPIAR INSUMOS DO PEDIDO",
      title: "Copiar os itens da solicitação/pedido atual"
    },
    {
      selector: ".mc-pedido-panel",
      className: "mc-pedido-panel",
      text: "⚡ ADICIONAR ITENS NO PEDIDO",
      title: "Abrir a modal, buscar e marcar os itens do pedido"
    },
    {
      selector: ".mc-fill-panel",
      className: "mc-fill-panel",
      text: "⚡ PREENCHER QUANTIDADES",
      title: "Preencher as quantidades copiadas na Transferência"
    }
  ];
  function ensurePanelActions(panel) {
    let container = panel.querySelector(
      '[data-tab-panel="transferencia"] .mc-panel-actions'
    ) || panel.querySelector(".mc-panel-actions");
    if (!container) {
      container = document.createElement("div");
      container.className = "mc-panel-actions";
      const host = panel.querySelector(
        '[data-tab-panel="transferencia"]'
      ) || panel;
      host.appendChild(container);
    }
    for (const action of PANEL_ACTIONS) {
      if (panel.querySelector(action.selector))
        continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = `mc-btn ${action.className}`;
      button.textContent = action.text;
      button.title = action.title;
      button.hidden = true;
      container.appendChild(button);
    }
    return container;
  }
  var activeTab = null;
  var panelSizeHandler = null;
  function normalizeTab(tab) {
    return tab === "deposito" ? "deposito" : tab === "fabricacao" ? "fabricacao" : "transferencia";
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
      panel.style.width = `${clampNumber(width, minWidth, maxWidth)}px`;
    }
    if (Number.isFinite(height) && height > 0) {
      panel.style.height = `${clampNumber(height, minHeight, maxHeight)}px`;
    }
    const left = Number(state?.left);
    const top = Number(state?.top);
    if (!Number.isFinite(left) || !Number.isFinite(top))
      return;
    const effectiveWidth = clampNumber(
      Number.isFinite(width) && width > 0 ? width : panel.offsetWidth || 380,
      minWidth,
      maxWidth
    );
    const effectiveHeight = clampNumber(
      Number.isFinite(height) && height > 0 ? height : panel.offsetHeight || 620,
      minHeight,
      maxHeight
    );
    panel.style.left = `${clampNumber(left, 5, Math.max(5, viewportWidth - effectiveWidth - 5))}px`;
    panel.style.top = `${clampNumber(top, 5, Math.max(5, viewportHeight - effectiveHeight - 5))}px`;
    panel.style.right = "auto";
  }
  function applyActiveTab(panel, tab) {
    if (!panel) return;
    const current = normalizeTab(tab);
    for (const button of panel.querySelectorAll(".mc-tab-button")) {
      const selected = button.dataset.mcTab === current;
      button.classList.toggle("mc-tab-active", selected);
      button.setAttribute("aria-selected", selected ? "true" : "false");
    }
    for (const section of panel.querySelectorAll("[data-tab-panel]")) {
      section.hidden = section.dataset.tabPanel !== current;
    }
  }
  function setActivePanelTab(tab) {
    activeTab = normalizeTab(tab);
    const panel = getPanel();
    if (panel && !panel.classList.contains("mc-collapsed")) {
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
  function isEditingInside(box) {
    if (!box) return false;
    const active = typeof document !== "undefined" ? document.activeElement : null;
    if (!active) return false;
    const tag = (active.tagName || "").toUpperCase();
    if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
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
    if (typeof ResizeObserver !== "undefined") {
      panel._mcResizeObserver = new ResizeObserver(() => {
        if (panel.classList.contains("mc-collapsed"))
          return;
        clearTimeout(panel._mcResizeTimer);
        panel._mcResizeTimer = setTimeout(() => savePanelPosition(panel), 300);
      });
      panel._mcResizeObserver.observe(panel);
    }
    if (panelSizeHandler) {
      panel.removeEventListener("pointerup", panelSizeHandler);
      panel.removeEventListener("mouseup", panelSizeHandler);
    }
    panelSizeHandler = () => {
      if (panel.classList.contains("mc-collapsed"))
        return;
      if (isEditingInside(panel))
        return;
      savePanelPosition(panel);
    };
    panel.addEventListener("pointerup", panelSizeHandler);
    panel.addEventListener("mouseup", panelSizeHandler);
  }
  function createPanel(force = false) {
    if (!appState.extensionEnabled && !force) return null;
    let panel = getPanel();
    if (panel) {
      ensurePanelActions(panel);
      updatePanel();
      return panel;
    }
    panel = document.createElement("div");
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
    if (typeof controls.copyAppSheet === "function") {
      controls.copyAppSheet();
      return;
    }
    setPanelMessage(
      "A cópia do AppSheet não está disponível nesta tela."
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
  async function pasteInsumosFromClipboard() {
    const text = await readClipboardText();
    let payload = parseClipboardPayload(text);
    let origin = "Clipboard";
    if (!payload && !text) {
      payload = readSharedPayloadFallback();
      if (payload)
        origin = "memória compartilhada";
    }
    if (!payload) {
      const message = "Nenhum dado válido do AppSheet encontrado na Área de Transferência.";
      addLog(`⚠️ ${message}`);
      setPanelMessage(message);
      showToast(message, "warning");
      updatePanel();
      return false;
    }
    const count = saveClipboardPayload(payload);
    if (!count) {
      const message = "O conteúdo colado não possui insumos válidos.";
      addLog(`⚠️ ${message}`);
      setPanelMessage(message);
      showToast(message, "warning");
      updatePanel();
      return false;
    }
    appState.copySummary = null;
    controls.sortTables?.(true);
    addLog(
      origin === "Clipboard" ? "✅ Insumos colados e carregados com sucesso do Clipboard!" : `✅ ${count} insumos recuperados da memória compartilhada!`
    );
    setPanelMessage(
      `✅ ${count} insumos carregados. Vá para a Transferência e clique PLAY.`
    );
    showToast(
      `${count} insumos carregados do ${origin}.`,
      "success"
    );
    updatePanel();
    return true;
  }
  var autoClipboardCheck = false;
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
        "✅ Insumos carregados automaticamente do Clipboard!"
      );
      setPanelMessage(
        `✅ ${count} insumos carregados do Clipboard. Vá para a Transferência e clique PLAY.`
      );
      updatePanel();
    } finally {
      autoClipboardCheck = false;
    }
  }
  function handlePanelPlay() {
    if (isAppSheetHost()) {
      copyFromAppSheet();
      return;
    }
    controls.play?.();
  }
  function setupPanelEvents(panel) {
    const minimize = panel.querySelector(
      ".mc-panel-minimize"
    );
    const play = panel.querySelector(".mc-play");
    const pause = panel.querySelector(".mc-pause");
    const cancel = panel.querySelector(".mc-cancel");
    const restart = panel.querySelector(".mc-restart");
    const pastePanel = panel.querySelector(".mc-paste-panel");
    const logCopies = Array.from(
      panel.querySelectorAll(".mc-log-copy")
    );
    const copyPanel = panel.querySelector(".mc-copy-panel");
    const copyPedido = panel.querySelector(".mc-copy-pedido");
    const addPedido = panel.querySelector(".mc-pedido-panel");
    const fillPanel = panel.querySelector(".mc-fill-panel");
    const depositoPlay = panel.querySelector(".mc-deposito-play");
    const depositoFill = panel.querySelector(".mc-deposito-fill");
    const depositoPause = panel.querySelector(".mc-deposito-pause");
    const depositoCancel = panel.querySelector(".mc-deposito-cancel");
    const depositoRestart = panel.querySelector(".mc-deposito-restart");
    const depositoPcts = Array.from(
      panel.querySelectorAll(".mc-pct")
    );
    for (const button of panel.querySelectorAll(".mc-tab-button")) {
      button.addEventListener(
        "click",
        () => setActivePanelTab(button.dataset.mcTab)
      );
    }
    pastePanel?.addEventListener(
      "click",
      () => pasteInsumosFromClipboard()
    );
    for (const logCopy of logCopies) {
      logCopy.addEventListener(
        "click",
        () => copyPanelLog(logCopy)
      );
    }
    copyPanel?.addEventListener(
      "click",
      copyFromAppSheet
    );
    copyPedido?.addEventListener(
      "click",
      () => controls.copyPedido?.()
    );
    addPedido?.addEventListener(
      "click",
      () => controls.play?.()
    );
    fillPanel?.addEventListener(
      "click",
      () => controls.fillTransfer?.()
    );
    depositoPcts.forEach((button) => {
      button.addEventListener(
        "click",
        () => {
          controls.setDepositoPercent?.(
            Number(button.dataset.mcPct)
          );
          updatePanel();
        }
      );
    });
    depositoPlay?.addEventListener(
      "click",
      () => controls.playDeposito?.()
    );
    depositoFill?.addEventListener(
      "click",
      () => controls.fillDeposito?.()
    );
    depositoPause?.addEventListener(
      "click",
      () => controls.pauseDeposito?.()
    );
    depositoCancel?.addEventListener(
      "click",
      () => controls.cancelDeposito?.()
    );
    depositoRestart?.addEventListener(
      "click",
      () => controls.restartDeposito?.()
    );
    minimize?.addEventListener(
      "click",
      (e) => {
        e.stopPropagation();
        setPanelCollapsed(
          panel,
          true
        );
      }
    );
    play?.addEventListener(
      "click",
      handlePanelPlay
    );
    pause?.addEventListener(
      "click",
      () => controls.pause?.()
    );
    cancel?.addEventListener(
      "click",
      () => controls.cancel?.()
    );
    restart?.addEventListener(
      "click",
      () => controls.restart?.()
    );
    setupFabricacaoEvents(panel);
    makeDraggable(
      panel,
      panel.querySelector(
        ".mc-panel-header"
      )
    );
  }
  function setPanelCollapsed(panel, collapsed) {
    if (!panel) return;
    if (!collapsed) {
      recreateExpandedPanel(panel);
      return;
    }
    if (panel.classList.contains("mc-collapsed"))
      return;
    savePanelPosition(panel);
    if (panel._mcResizeObserver) {
      panel._mcResizeObserver.disconnect();
      panel._mcResizeObserver = null;
    }
    panel.classList.add("mc-collapsed");
    panel.style.width = "";
    panel.style.height = "";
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
    panel.querySelector(".mc-panel-open").addEventListener(
      "click",
      (e) => {
        e.stopPropagation();
        recreateExpandedPanel(
          panel
        );
      }
    );
    makeDraggable(
      panel,
      panel.querySelector(
        ".mc-collapsed-bar"
      )
    );
  }
  function recreateExpandedPanel(panel) {
    const rect = panel.getBoundingClientRect();
    const state = loadPanelState();
    panel.classList.remove(
      "mc-collapsed"
    );
    panel.innerHTML = PANEL_HTML;
    ensurePanelActions(panel);
    activeTab = normalizeTab(activeTab || state.activeTab);
    applyPanelGeometry(panel, state);
    applyActiveTab(panel, activeTab);
    panel.style.left = `${Math.max(5, rect.left)}px`;
    panel.style.top = `${Math.max(5, rect.top)}px`;
    panel.style.right = "auto";
    setupPanelEvents(panel);
    setupPanelSizeTracking(panel);
    renderPanelLogHistory();
    savePanelPosition(panel);
    updatePanel();
  }
  function makeDraggable(element, handle) {
    if (!element || !handle) return;
    if (handle.dataset.dragReady === "true") {
      return;
    }
    handle.dataset.dragReady = "true";
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    handle.addEventListener(
      "pointerdown",
      (e) => {
        if (e.target.closest("button")) {
          return;
        }
        const rect = element.getBoundingClientRect();
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        startLeft = rect.left;
        startTop = rect.top;
        element.style.left = `${startLeft}px`;
        element.style.top = `${startTop}px`;
        element.style.right = "auto";
        element.style.bottom = "auto";
        handle.setPointerCapture?.(
          e.pointerId
        );
        e.preventDefault();
      }
    );
    handle.addEventListener(
      "pointermove",
      (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const width = element.offsetWidth;
        const height = element.offsetHeight;
        const left = Math.min(
          Math.max(
            5,
            startLeft + dx
          ),
          Math.max(
            5,
            window.innerWidth - width - 5
          )
        );
        const top = Math.min(
          Math.max(
            5,
            startTop + dy
          ),
          Math.max(
            5,
            window.innerHeight - height - 5
          )
        );
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;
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
      "pointerup",
      stop
    );
    handle.addEventListener(
      "pointercancel",
      stop
    );
  }
  var LOG_LIMIT = 400;
  var logBuffers = /* @__PURE__ */ new Map();
  var LOG_STORAGE_PREFIX = "mc_log_history";
  function persistLogBuffer(selector, lines) {
    try {
      if (typeof sessionStorage === "undefined")
        return;
      sessionStorage.setItem(
        `${LOG_STORAGE_PREFIX}:${selector}`,
        JSON.stringify(lines.slice(-LOG_LIMIT))
      );
    } catch (e) {
    }
  }
  function loadPersistedLogBuffer(selector) {
    try {
      if (typeof sessionStorage === "undefined")
        return null;
      const raw = sessionStorage.getItem(
        `${LOG_STORAGE_PREFIX}:${selector}`
      );
      if (!raw)
        return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch (e) {
      return null;
    }
  }
  function getLogBuffer(selector) {
    let lines = logBuffers.get(selector);
    if (!lines) {
      lines = loadPersistedLogBuffer(selector) || [];
      logBuffers.set(selector, lines);
    }
    return lines;
  }
  function appendPanelLog(selector, message) {
    const panel = getPanel();
    const stamped = `${(/* @__PURE__ */ new Date()).toLocaleTimeString(
      "pt-BR"
    )} - ${message}`;
    const buffer = getLogBuffer(selector);
    buffer.push(stamped);
    while (buffer.length > LOG_LIMIT)
      buffer.shift();
    persistLogBuffer(selector, buffer);
    if (!panel) return;
    const box = panel.querySelector(selector);
    if (!box) return;
    const line = document.createElement("div");
    line.textContent = stamped;
    box.appendChild(line);
    while (box.children.length > LOG_LIMIT) {
      box.removeChild(
        box.firstChild
      );
    }
    box.scrollTop = box.scrollHeight;
  }
  var LOG_SELECTORS = [
    ".mc-panel-log",
    ".mc-deposito-log",
    ".mc-fab-log"
  ];
  function renderPanelLogHistory() {
    const panel = getPanel();
    if (!panel) return;
    for (const selector of LOG_SELECTORS) {
      const lines = getLogBuffer(selector);
      const box = panel.querySelector(selector);
      if (!box) continue;
      clearPanelBox(box);
      for (const value of lines) {
        const line = document.createElement("div");
        line.textContent = value;
        box.appendChild(line);
      }
      box.scrollTop = box.scrollHeight;
    }
  }
  function addLog(message) {
    appendPanelLog(".mc-panel-log", message);
  }
  function addSaidaLog(message) {
    appendPanelLog(".mc-saida-log", message);
  }
  function addDepositoLog(message) {
    appendPanelLog(".mc-deposito-log", message);
  }
  async function copyPanelLog(button) {
    const panel = getPanel();
    if (!panel) return;
    const section = button.closest("[data-tab-panel]") || panel;
    const messageEl = section.querySelector(".mc-panel-message");
    const logEl = panel.querySelector(button.dataset.mcLogTarget);
    const lines = [];
    const push = (value) => {
      const text = String(value || "").trim();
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
    const payload = lines.join("\n");
    if (!payload) {
      showToast(
        "Nada para copiar ainda — o log está vazio.",
        "fail"
      );
      return;
    }
    const copied = await writeClipboardText(payload, true);
    showToast(
      copied ? "📋 Log copiado! Agora é só colar no chat." : "⚠️ Não foi possível copiar o log.",
      copied ? "success" : "fail"
    );
  }
  function setPanelMessage(message) {
    const panel = getPanel();
    const el = panel?.querySelector(
      '[data-tab-panel="transferencia"] .mc-panel-message'
    ) || panel?.querySelector(".mc-panel-message");
    if (el) {
      el.textContent = message;
    }
  }
  function setSaidaMessage(message) {
    const panel = getPanel();
    const el = panel?.querySelector(
      ".mc-saida-message"
    );
    if (el) {
      el.textContent = message;
    }
  }
  var depositoRuntimeMessage = "";
  function setDepositoMessage(message) {
    depositoRuntimeMessage = String(message ?? "");
    const panel = getPanel();
    const el = panel?.querySelector(
      ".mc-deposito-message"
    );
    if (el) {
      el.textContent = depositoRuntimeMessage;
    }
  }
  function depositoMessageForPhase(state) {
    if (depositoRuntimeMessage)
      return depositoRuntimeMessage;
    if (appState.activeFlow === "deposito" && appState.automationState === "running") {
      return "Depósito: processando...";
    }
    if (state.phase === "added")
      return "Itens adicionados. Escolha a % e clique PREENCHER BAIXA.";
    if (state.phase === "filled")
      return "Baixas calculadas. Revise e clique em DAR SAÍDA manualmente.";
    if (state.phase === "adding")
      return "Marcando e adicionando os itens...";
    if (state.added.length)
      return "Itens já registrados no controle. Clique ADICIONAR TUDO para continuar.";
    return "Abra a tela do depósito e clique ADICIONAR INSUMO para começar.";
  }
  function setPanelStatus(status) {
    const panel = getPanel();
    const el = panel?.querySelector(
      ".mc-panel-status"
    );
    if (el) {
      el.innerHTML = `Status: <strong>${status}</strong>`;
    }
  }
  function updatePanel() {
    const panel = getPanel();
    if (!panel) return;
    if (panel.classList.contains(
      "mc-collapsed"
    )) {
      return;
    }
    if (!activeTab) {
      activeTab = normalizeTab(loadActiveTab());
      applyActiveTab(panel, activeTab);
    }
    const codes = getCodesFromStorage();
    const total = codes.length;
    const progress = appState.activeFlow === "pedido" ? getPedidoProgress(total) : getProgress(total);
    const onAppSheet = isAppSheetHost();
    panel.classList.toggle(
      "mc-appsheet",
      onAppSheet
    );
    const onPedido = !onAppSheet && isPedidoPage();
    const onTransfer = !onAppSheet && isTransferenciaPage();
    const summary = onAppSheet ? appState.copySummary : null;
    const copiedNow = summary && summary.count > 0 ? summary.count : 0;
    const found = copiedNow || Math.max(
      0,
      progress.nextIndex - progress.notFound.length
    );
    const current = copiedNow || progress.nextIndex >= total ? "-" : codes[progress.nextIndex];
    const copies = [
      [".mc-paste-panel", !onAppSheet],
      [".mc-copy-panel", onAppSheet],
      [".mc-copy-pedido", onPedido],
      [".mc-pedido-panel", onPedido],
      [".mc-fill-panel", onTransfer]
    ];
    for (const [selector, visible] of copies) {
      const button = panel.querySelector(selector);
      if (button) {
        button.hidden = !visible;
      }
    }
    const actions = panel.querySelector(".mc-panel-actions");
    if (actions) {
      actions.hidden = !onAppSheet && !onPedido && !onTransfer;
    }
    const controlsVisibility = [
      [".mc-pause", !onAppSheet],
      [".mc-cancel", !onAppSheet],
      [".mc-restart", !onAppSheet]
    ];
    for (const [selector, visible] of controlsVisibility) {
      const button = panel.querySelector(selector);
      if (button) {
        button.hidden = !visible;
      }
    }
    const playButton = panel.querySelector(".mc-play");
    if (playButton) {
      playButton.textContent = onPedido ? "▶️ CONTINUAR PEDIDO" : onTransfer ? "▶️ BUSCAR E SELECIONAR" : "▶️ PLAY";
    }
    const progressEl = panel.querySelector(
      ".mc-progress"
    );
    const currentEl = panel.querySelector(
      ".mc-current"
    );
    const foundEl = panel.querySelector(
      ".mc-found"
    );
    const notFoundEl = panel.querySelector(
      ".mc-panel-notfound strong"
    );
    if (progressEl) {
      progressEl.textContent = `${copiedNow || progress.nextIndex} / ${total}`;
    }
    if (currentEl) {
      currentEl.textContent = current;
    }
    if (foundEl) {
      foundEl.textContent = String(found);
    }
    if (notFoundEl) {
      notFoundEl.textContent = !copiedNow && progress.notFound.length ? progress.notFound.join(", ") : "-";
    }
    const itemsEl = panel.querySelector(
      '[data-tab-panel="transferencia"] .mc-panel-items'
    );
    if (itemsEl) {
      while (itemsEl.firstChild)
        itemsEl.removeChild(itemsEl.firstChild);
      const storedItems = getItemsFromStorage();
      const storedCodes = Object.keys(storedItems);
      if (!storedCodes.length) {
        itemsEl.textContent = "Nenhum insumo carregado.";
      } else {
        itemsEl.textContent = "";
        const title = document.createElement("div");
        title.className = "mc-panel-items-title";
        title.textContent = `Itens carregados (${storedCodes.length})`;
        itemsEl.appendChild(title);
        for (const code of storedCodes) {
          const line = document.createElement("div");
          line.textContent = `${code} × ${storedItems[code]?.quantity ?? ""}`;
          itemsEl.appendChild(line);
        }
      }
    }
    let status = "Pronto";
    if (appState.automationState === "running") {
      status = "Rodando";
    } else if (appState.automationState === "paused") {
      status = "Pausado";
    } else if (appState.automationState === "waitingAdd") {
      status = "Aguardando ADICIONAR";
    } else if (appState.automationState === "cancelled") {
      status = "Cancelado";
    } else if (appState.automationState === "completed") {
      status = "Concluído";
    }
    setPanelStatus(status);
    updateSaidaPanel();
    updateDepositoPanel();
    updateFabricacaoPanel();
  }
  function updateDepositoPanel() {
    const panel = getPanel();
    if (!panel) return;
    if (panel.classList.contains("mc-collapsed")) {
      return;
    }
    const state = getDepositoState();
    const codes = Array.isArray(state.added) ? state.added : [];
    const fills = state.fills || {};
    const filledCount = Object.keys(fills).length;
    const addedEl = panel.querySelector(".mc-deposito-added");
    if (addedEl) {
      addedEl.textContent = String(codes.length);
    }
    const batchesEl = panel.querySelector(".mc-deposito-batches");
    if (batchesEl) {
      batchesEl.textContent = String(state.batches || 0);
    }
    const filledEl = panel.querySelector(".mc-deposito-filled");
    if (filledEl) {
      filledEl.textContent = String(filledCount);
    }
    for (const button of panel.querySelectorAll(".mc-pct")) {
      const selected = Number(button.dataset.mcPct) === Number(state.percent);
      button.classList.toggle("mc-pct-active", selected);
    }
    const playButton = panel.querySelector(".mc-deposito-play");
    if (playButton) {
      playButton.textContent = appState.activeFlow === "deposito" && appState.automationState === "paused" ? "▶️ CONTINUAR" : "▶️ ADICIONAR TUDO";
    }
    const messageEl = panel.querySelector(".mc-deposito-message");
    if (messageEl) {
      messageEl.textContent = depositoMessageForPhase(state);
    }
    const itemsEl = panel.querySelector(
      '[data-tab-panel="deposito"] .mc-deposito-items'
    );
    if (!itemsEl) return;
    while (itemsEl.firstChild)
      itemsEl.removeChild(itemsEl.firstChild);
    if (!codes.length) {
      itemsEl.textContent = "Nenhum item adicionado ainda.";
      return;
    }
    itemsEl.textContent = "";
    const title = document.createElement("div");
    title.className = "mc-panel-items-title";
    title.textContent = `Itens do depósito (${codes.length} a ${state.percent}%)`;
    itemsEl.appendChild(title);
    for (const code of codes) {
      const line = document.createElement("div");
      const ffill = fills[code];
      line.textContent = ffill ? `${ffill.code || code} — estoque ${ffill.stock} × ${ffill.percent}% → baixa ${ffill.quantity}` : `${code} ✓ adicionado`;
      itemsEl.appendChild(line);
    }
  }
  function updateSaidaPanel() {
    const panel = getPanel();
    if (!panel) return;
    if (panel.classList.contains("mc-collapsed")) {
      return;
    }
    const codes = getSaidaCodesFromStorage();
    const items = getSaidaItemsFromStorage();
    const total = codes.length;
    const progress = getSaidaProgress(total);
    const found = Math.max(
      0,
      progress.nextIndex - progress.notFound.length
    );
    const progressEl = panel.querySelector(".mc-saida-progress");
    if (progressEl) {
      progressEl.textContent = `${progress.nextIndex} / ${total}`;
    }
    const foundEl = panel.querySelector(".mc-saida-found");
    if (foundEl) {
      foundEl.textContent = String(found);
    }
    const notFoundEl = panel.querySelector(
      ".mc-saida-notfound strong"
    );
    if (notFoundEl) {
      notFoundEl.textContent = progress.notFound.length ? progress.notFound.join(", ") : "-";
    }
    const playButton = panel.querySelector(".mc-saida-play");
    if (playButton) {
      playButton.textContent = appState.activeFlow === "saida" && appState.automationState === "paused" ? "▶️ CONTINUAR SAÍDA" : "▶️ INICIAR SAÍDA";
    }
    const itemsEl = panel.querySelector(
      '[data-tab-panel="saida"] .mc-saida-items'
    );
    if (!itemsEl) return;
    while (itemsEl.firstChild)
      itemsEl.removeChild(itemsEl.firstChild);
    if (!codes.length) {
      itemsEl.textContent = "Nenhum item carregado para saída.";
      return;
    }
    itemsEl.textContent = "";
    const title = document.createElement("div");
    title.className = "mc-panel-items-title";
    title.textContent = `Itens carregados (${codes.length})`;
    itemsEl.appendChild(title);
    for (const code of codes) {
      const line = document.createElement("div");
      line.textContent = `${code} × ${items[code]?.quantity ?? ""}`;
      itemsEl.appendChild(line);
    }
  }
  function addFabricacaoLog(message) {
    appendPanelLog(".mc-fab-log", message);
  }
  function setFabricacaoMessage(message) {
    const panel = getPanel();
    const el = panel?.querySelector(
      ".mc-fab-message"
    );
    if (el) {
      el.textContent = message;
    }
  }
  function renderFabricacaoResult(result) {
    const panel = getPanel();
    if (!panel) return;
    const box = panel.querySelector(".mc-fab-result");
    if (!box) return;
    clearPanelBox(box);
    if (!result || !result.order.length && !result.produtos.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const catalogo = ensureFabricacaoCatalogo();
    if (result.order.length) {
      const title = document.createElement("div");
      title.className = "mc-panel-items-title";
      title.textContent = `Insumos calculados (${result.order.length})`;
      box.appendChild(title);
      for (const code of result.order) {
        const item = result.items[code];
        const line = document.createElement("div");
        line.textContent = `${code} × ${formatFabricacaoQuantity(item.quantity)} — ${getInsumoName(catalogo, code)}`;
        box.appendChild(line);
      }
    }
    if (result.produtos.length) {
      const title = document.createElement("div");
      title.className = "mc-panel-items-title";
      title.textContent = `Produtos servidos (${result.produtos.length})`;
      box.appendChild(title);
      for (const produto of result.produtos) {
        const line = document.createElement("div");
        line.textContent = `${produto.name} × ${formatFabricacaoQuantity(produto.quantity)}`;
        box.appendChild(line);
      }
    }
    for (const name of result.missing) {
      const line = document.createElement("div");
      line.className = "mc-fab-result-missing";
      line.textContent = `⚠️ Produto não cadastrado: ${name}`;
      box.appendChild(line);
    }
  }
  function renderFabricacaoProducao() {
    const panel = getPanel();
    if (!panel) return;
    const pro = ensureFabricacaoProducao();
    const cart = panel.querySelector(".mc-fab-cart");
    const editando = cart && isEditingInside(cart);
    if (cart && !editando) {
      clearPanelBox(cart);
      if (!pro.lines.length) {
        cart.textContent = "Lista vazia. Clique em ADICIONAR PRODUTO para selecionar itens do catálogo.";
      } else {
        const title = document.createElement("div");
        title.className = "mc-panel-items-title";
        title.textContent = `Produção (${pro.lines.length} produto(s))`;
        cart.appendChild(title);
        pro.lines.forEach((line, index) => {
          const row = document.createElement("div");
          row.className = "mc-fab-cart-row";
          const dec = document.createElement("button");
          dec.type = "button";
          dec.className = "mc-fab-cart-step";
          dec.dataset.index = String(index);
          dec.dataset.delta = "-1";
          dec.title = "Reduzir 1";
          dec.textContent = "➖";
          const qty = document.createElement("input");
          qty.type = "text";
          qty.className = "mc-fab-cart-qty";
          qty.dataset.index = String(index);
          qty.value = String(line.quantity);
          qty.spellcheck = false;
          const inc = document.createElement("button");
          inc.type = "button";
          inc.className = "mc-fab-cart-step";
          inc.dataset.index = String(index);
          inc.dataset.delta = "1";
          inc.title = "Aumentar 1";
          inc.textContent = "➕";
          const name = document.createElement("span");
          name.className = "mc-fab-cart-name";
          name.textContent = line.name || line.id;
          const del = document.createElement("button");
          del.type = "button";
          del.className = "mc-fab-cart-del";
          del.dataset.index = String(index);
          del.title = "Remover da produção";
          del.textContent = "✖";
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
  var producaoModalOpen = false;
  var cadastroModalState = {
    open: false,
    mode: "novo"
  };
  var fabricacaoJsonGerado = "";
  function syncFabricacaoJsonBox(panel) {
    const jsonArea = panel.querySelector(".mc-fab-json");
    if (!jsonArea)
      return;
    const ativo = typeof document !== "undefined" ? document.activeElement : null;
    if (ativo === jsonArea)
      return;
    const atual = String(jsonArea.value ?? "");
    if (!atual.trim() || atual === fabricacaoJsonGerado) {
      fabricacaoJsonGerado = fabricacaoExportarCatalogoJson();
      if (atual !== fabricacaoJsonGerado)
        jsonArea.value = fabricacaoJsonGerado;
    }
  }
  function filterFabricacaoItens(produtos, texto) {
    const term = fabricacaoBuscaTermo(texto);
    if (!term)
      return produtos;
    return produtos.filter((produto) => fabricacaoBuscaTermo(produto.name).includes(term) || produto.id.includes(term));
  }
  function renderProducaoModalList(panel) {
    const list = panel.querySelector(".mc-fab-modal-list");
    if (!list) return;
    const marcados = new Set(
      Array.from(
        list.querySelectorAll('input[type="checkbox"]')
      ).filter((box) => box.checked).map((box) => box.dataset.productId).filter(Boolean)
    );
    clearPanelBox(list);
    const catalogo = ensureFabricacaoCatalogo();
    const produtos = getFabricacaoProdutos(catalogo);
    const searchEl = panel.querySelector(".mc-fab-modal-search");
    const visiveis = filterFabricacaoItens(
      produtos,
      searchEl?.value ?? ""
    );
    if (!visiveis.length) {
      list.textContent = produtos.length ? "Nenhum item para o filtro informado." : "Nenhum item produzido cadastrado ainda. Cadastre-o na sub-aba Cadastro.";
      return;
    }
    for (const produto of visiveis) {
      const row = document.createElement("label");
      row.className = "mc-fab-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "mc-fab-row-check";
      box.dataset.productId = produto.id;
      box.checked = marcados.has(produto.id);
      const nome = document.createElement("span");
      nome.className = "mc-fab-row-name";
      nome.textContent = `${produto.name} (${produto.insumosCount} insumo(s))`;
      row.appendChild(box);
      row.appendChild(nome);
      list.appendChild(row);
    }
  }
  function buildFabricacaoCadRow(row, catalogo) {
    const el = document.createElement("div");
    el.className = "mc-fab-cad-row";
    const id = document.createElement("input");
    id.type = "text";
    id.className = "mc-fab-cad-id";
    id.spellcheck = false;
    id.placeholder = "ID (MAT003)";
    if (row?.code)
      id.value = String(row.code);
    const qty = document.createElement("input");
    qty.type = "text";
    qty.className = "mc-fab-cad-qty";
    qty.spellcheck = false;
    qty.placeholder = "Qtd";
    if (row?.quantity !== void 0 && row?.quantity !== null)
      qty.value = String(row.quantity);
    const nome = document.createElement("input");
    nome.type = "text";
    nome.className = "mc-fab-cad-name";
    nome.spellcheck = false;
    nome.placeholder = "Nome do insumo";
    if (row?.name) {
      nome.value = String(row.name);
    } else if (row?.code) {
      const conhecido = getInsumoName(catalogo, row.code);
      if (conhecido)
        nome.value = conhecido;
    }
    const del = document.createElement("button");
    del.type = "button";
    del.className = "mc-fab-cad-del";
    del.title = "Remover insumo da receita";
    del.textContent = "✖";
    el.appendChild(id);
    el.appendChild(qty);
    el.appendChild(nome);
    el.appendChild(del);
    return el;
  }
  function renderFabricacaoCadastroRows(panel, rows) {
    const list = panel.querySelector(".mc-fab-cad-list");
    if (!list) return;
    clearPanelBox(list);
    const catalogo = ensureFabricacaoCatalogo();
    const linhas = Array.isArray(rows) && rows.length ? rows : [{ code: "", quantity: "", name: "" }];
    for (const row of linhas)
      list.appendChild(
        buildFabricacaoCadRow(row, catalogo)
      );
  }
  function applyFabricacaoModalsState(panel) {
    const producaoModal = panel.querySelector('.mc-fab-modal[data-fab-modal="producao"]');
    if (producaoModal) {
      producaoModal.hidden = !producaoModalOpen;
      if (producaoModalOpen && !producaoModal.querySelector(".mc-fab-row"))
        renderProducaoModalList(panel);
    }
    const cadastroModal = panel.querySelector('.mc-fab-modal[data-fab-modal="cadastro"]');
    if (cadastroModal) {
      cadastroModal.hidden = !cadastroModalState.open;
      if (cadastroModalState.open) {
        const title = cadastroModal.querySelector(".mc-fab-modal-title");
        if (title) {
          const draft = ensureFabricacaoDraft();
          title.textContent = cadastroModalState.mode === "editar" && draft.productId ? `✏️ Editar "${draft.name}"` : "➕ Novo item";
        }
      }
    }
  }
  function renderFabricacaoCatalog() {
    const panel = getPanel();
    if (!panel) return;
    const catalogo = ensureFabricacaoCatalogo();
    const produtos = getFabricacaoProdutos(catalogo);
    const insumos = getFabricacaoInsumos(catalogo);
    const searchEl = panel.querySelector(".mc-fab-search");
    const visiveis = filterFabricacaoItens(
      produtos,
      searchEl?.value ?? ""
    );
    const listEl = panel.querySelector(".mc-fab-items");
    if (listEl) {
      clearPanelBox(listEl);
      if (!produtos.length) {
        listEl.textContent = "Nenhum item produzido cadastrado ainda.";
      } else if (!visiveis.length) {
        listEl.textContent = "Nenhum item para o filtro informado.";
      } else {
        for (const produto of visiveis) {
          const row = document.createElement("div");
          row.className = "mc-fab-item-row";
          const nome = document.createElement("span");
          nome.className = "mc-fab-item-name";
          nome.textContent = `${produto.name} (${produto.insumosCount} insumo(s))`;
          row.appendChild(nome);
          const edit = document.createElement("button");
          edit.type = "button";
          edit.className = "mc-fab-item-edit";
          edit.dataset.productId = produto.id;
          edit.title = "Editar item";
          edit.textContent = "✏️";
          row.appendChild(edit);
          const del = document.createElement("button");
          del.type = "button";
          del.className = "mc-fab-item-del";
          del.dataset.productId = produto.id;
          del.title = "Apagar item";
          del.textContent = "🗑️";
          row.appendChild(del);
          listEl.appendChild(row);
        }
      }
    }
    const countEl = panel.querySelector(".mc-fab-count");
    if (countEl) {
      countEl.textContent = `${produtos.length} item(ns), ${insumos.length} insumo(s)`;
    }
    syncFabricacaoJsonBox(panel);
  }
  function updateFabricacaoPanel() {
    const panel = getPanel();
    if (!panel) return;
    if (panel.classList.contains("mc-collapsed")) {
      return;
    }
    const subTab = fabricacaoProducaoSubTab();
    for (const button of panel.querySelectorAll(".mc-fab-subtab")) {
      button.classList.toggle(
        "mc-fab-subtab-active",
        button.dataset.fabSubtab === subTab
      );
    }
    for (const view of panel.querySelectorAll("[data-fab-view]")) {
      view.hidden = view.dataset.fabView !== subTab;
    }
    applyFabricacaoModalsState(panel);
    renderFabricacaoProducao();
    renderFabricacaoCatalog();
  }
  function setupFabricacaoEvents(panel) {
    const producaoAdd = panel.querySelector(".mc-fab-producao-add");
    const producaoModal = panel.querySelector('.mc-fab-modal[data-fab-modal="producao"]');
    const producaoSearch = panel.querySelector(".mc-fab-modal-search");
    const producaoOk = panel.querySelector(".mc-fab-modal-ok");
    const producaoCancel = panel.querySelector(".mc-fab-modal-cancel");
    const cart = panel.querySelector(".mc-fab-cart");
    const buscarButton = panel.querySelector(".mc-fab-buscar");
    const clearButton = panel.querySelector(".mc-fab-clear");
    const searchInput = panel.querySelector(".mc-fab-search");
    const itemsList = panel.querySelector(".mc-fab-items");
    const newItemButton = panel.querySelector(".mc-fab-newitem");
    const cadastroModal = panel.querySelector('.mc-fab-modal[data-fab-modal="cadastro"]');
    const cadNome = panel.querySelector(".mc-fab-cad-nome");
    const cadList = panel.querySelector(".mc-fab-cad-list");
    const cadAddRow = panel.querySelector(".mc-fab-cad-addrow");
    const cadSave = panel.querySelector(".mc-fab-cad-save");
    const cadCancel = panel.querySelector(".mc-fab-cad-cancel");
    const jsonArea = panel.querySelector(".mc-fab-json");
    const exportButton = panel.querySelector(".mc-fab-export");
    const importButton = panel.querySelector(".mc-fab-import");
    const resetButton = panel.querySelector(".mc-fab-reset");
    panel.querySelector(".mc-fab-subnav")?.addEventListener(
      "click",
      (e) => {
        const button = e.target?.closest?.(".mc-fab-subtab");
        if (!button) return;
        fabricacaoProducaoSetSubTab(
          button.dataset.fabSubtab
        );
        updateFabricacaoPanel();
        updatePanel();
      }
    );
    producaoAdd?.addEventListener(
      "click",
      () => {
        producaoModalOpen = true;
        if (producaoModal)
          producaoModal.hidden = false;
        renderProducaoModalList(panel);
        setFabricacaoMessage(
          "Selecione os itens e clique em ADICIONAR (quantidade inicial 1)."
        );
        updatePanel();
      }
    );
    producaoSearch?.addEventListener(
      "input",
      () => {
        if (producaoModalOpen)
          renderProducaoModalList(panel);
      }
    );
    producaoOk?.addEventListener(
      "click",
      () => {
        const ids = Array.from(
          producaoModal ? producaoModal.querySelectorAll('input[type="checkbox"]') : []
        ).filter((box) => box.checked).map((box) => box.dataset.productId).filter(Boolean);
        if (!ids.length) {
          setFabricacaoMessage(
            "⚠️ Selecione ao menos um item na lista."
          );
          updatePanel();
          return;
        }
        const outcome = fabricacaoProducaoAdicionarSelecionados(ids);
        setFabricacaoMessage(
          `${outcome.ok ? "➕" : "⚠️"} ${outcome.message}`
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
      "click",
      () => {
        producaoModalOpen = false;
        if (producaoModal)
          producaoModal.hidden = true;
        renderFabricacaoProducao();
        updatePanel();
      }
    );
    cart?.addEventListener(
      "click",
      (e) => {
        const step = e.target?.closest?.(".mc-fab-cart-step");
        if (step) {
          const proNow = ensureFabricacaoProducao();
          const atual = proNow.lines[Number(step.dataset.index)]?.quantity ?? 1;
          const alvo = roundFabricacaoQuantity(
            atual + Number(step.dataset.delta)
          );
          let outcome2;
          if (alvo <= 0) {
            outcome2 = fabricacaoProducaoRemoveLine(
              Number(step.dataset.index)
            );
          } else {
            outcome2 = fabricacaoProducaoSetQuantity(
              Number(step.dataset.index),
              String(alvo)
            );
          }
          setFabricacaoMessage(
            `${outcome2.ok ? "✏️" : "⚠️"} ${outcome2.message}`
          );
          addFabricacaoLog(outcome2.message);
          renderFabricacaoProducao();
          updatePanel();
          return;
        }
        const del = e.target?.closest?.(".mc-fab-cart-del");
        if (!del) return;
        const outcome = fabricacaoProducaoRemoveLine(
          Number(del.dataset.index)
        );
        setFabricacaoMessage(
          `${outcome.ok ? "➖" : "⚠️"} ${outcome.message}`
        );
        addFabricacaoLog(outcome.message);
        renderFabricacaoProducao();
        updatePanel();
      }
    );
    cart?.addEventListener(
      "input",
      (e) => {
        const qtyInput = e.target?.closest?.(".mc-fab-cart-qty");
        if (!qtyInput) return;
        const outcome = fabricacaoProducaoSetQuantity(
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
      "change",
      (e) => {
        const qtyInput = e.target?.closest?.(".mc-fab-cart-qty");
        if (!qtyInput) return;
        const outcome = fabricacaoProducaoSetQuantity(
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
      "click",
      () => {
        const outcome = applyFabricacaoProducaoNaTransferencia();
        if (!outcome.ok) {
          setFabricacaoMessage(
            `⚠️ ${outcome.message}`
          );
          addFabricacaoLog(
            `⚠️ ${outcome.message}`
          );
          showToast(
            outcome.message,
            "warning"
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
          "success"
        );
        setActivePanelTab("transferencia");
        if (!isAppSheetHost())
          controls.play?.();
        updatePanel();
      }
    );
    clearButton?.addEventListener(
      "click",
      () => {
        const outcome = fabricacaoProducaoLimpar();
        setFabricacaoMessage(
          `🗑️ ${outcome.message}`
        );
        addFabricacaoLog(outcome.message);
        renderFabricacaoProducao();
        updatePanel();
      }
    );
    searchInput?.addEventListener(
      "input",
      () => renderFabricacaoCatalog()
    );
    itemsList?.addEventListener(
      "click",
      (e) => {
        const editButton = e.target?.closest?.(".mc-fab-item-edit");
        if (editButton) {
          const draft = fabricacaoDraftStart(
            editButton.dataset.productId
          );
          if (draft.productId) {
            cadastroModalState = {
              open: true,
              mode: "editar"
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
        const delButton = e.target?.closest?.(".mc-fab-item-del");
        if (delButton) {
          const outcome = fabricacaoDeleteProduto(
            delButton.dataset.productId
          );
          setFabricacaoMessage(
            `${outcome.ok ? "🗑️" : "⚠️"} ${outcome.message}`
          );
          addFabricacaoLog(outcome.message);
          if (outcome.ok)
            showToast(outcome.message, "success");
          renderFabricacaoCatalog();
          updatePanel();
        }
      }
    );
    newItemButton?.addEventListener(
      "click",
      () => {
        cadastroModalState = {
          open: true,
          mode: "novo"
        };
        fabricacaoDraftNovo();
        if (cadastroModal) {
          cadastroModal.hidden = false;
          if (cadNome)
            cadNome.value = "";
        }
        renderFabricacaoCadastroRows(panel, []);
        setFabricacaoMessage(
          "🆕 Informe o nome do item e os insumos da receita."
        );
        updatePanel();
      }
    );
    cadAddRow?.addEventListener(
      "click",
      () => {
        const list = cadList || panel.querySelector(".mc-fab-cad-list");
        if (!list) return;
        list.appendChild(
          buildFabricacaoCadRow(
            { code: "", quantity: "", name: "" },
            ensureFabricacaoCatalogo()
          )
        );
        updatePanel();
      }
    );
    cadList?.addEventListener(
      "click",
      (e) => {
        const delButton = e.target?.closest?.(".mc-fab-cad-del");
        if (!delButton) return;
        delButton.parentElement?.remove();
        updatePanel();
      }
    );
    cadSave?.addEventListener(
      "click",
      () => {
        const rows = Array.from(
          (cadList || panel.querySelector(".mc-fab-cad-list"))?.querySelectorAll(".mc-fab-cad-row") ?? []
        ).map((row) => ({
          code: row.querySelector(".mc-fab-cad-id")?.value ?? "",
          quantity: row.querySelector(".mc-fab-cad-qty")?.value ?? "",
          name: row.querySelector(".mc-fab-cad-name")?.value ?? ""
        }));
        const setOutcome = fabricacaoDraftSetInsumos(rows);
        if (!setOutcome.ok) {
          setFabricacaoMessage(
            `⚠️ ${setOutcome.message}`
          );
          addFabricacaoLog(setOutcome.message);
          updatePanel();
          return;
        }
        const outcome = fabricacaoDraftSaveProduct(
          cadNome?.value ?? ""
        );
        setFabricacaoMessage(
          `${outcome.ok ? "✅" : "⚠️"} ${outcome.message}`
        );
        addFabricacaoLog(outcome.message);
        if (outcome.ok) {
          showToast(outcome.message, "success");
          cadastroModalState = {
            open: false,
            mode: "novo"
          };
          if (cadastroModal)
            cadastroModal.hidden = true;
          renderFabricacaoCatalog();
        }
        updatePanel();
      }
    );
    cadCancel?.addEventListener(
      "click",
      () => {
        cadastroModalState = {
          open: false,
          mode: "novo"
        };
        if (cadastroModal)
          cadastroModal.hidden = true;
        fabricacaoDraftNovo();
        renderFabricacaoCatalog();
        setFabricacaoMessage(
          "Modal fechada sem salvar."
        );
        updatePanel();
      }
    );
    exportButton?.addEventListener(
      "click",
      () => {
        if (jsonArea) {
          jsonArea.value = fabricacaoExportarCatalogoJson();
          fabricacaoJsonGerado = jsonArea.value;
        }
        setFabricacaoMessage(
          "📤 JSON do catálogo gerado. Copie o conteúdo para guardar ou transferir."
        );
        addFabricacaoLog(
          "📤 Catálogo exportado para a caixa de texto."
        );
        updatePanel();
      }
    );
    importButton?.addEventListener(
      "click",
      () => {
        const outcome = fabricacaoImportarCatalogoJson(
          jsonArea?.value ?? "",
          true
        );
        setFabricacaoMessage(
          `${outcome.ok ? "✅" : "⚠️"} ${outcome.message}`
        );
        addFabricacaoLog(outcome.message);
        if (outcome.ok) {
          showToast(
            outcome.message,
            "success"
          );
          if (jsonArea) {
            jsonArea.value = fabricacaoExportarCatalogoJson();
            fabricacaoJsonGerado = jsonArea.value;
          }
          renderFabricacaoCatalog();
        }
        updatePanel();
      }
    );
    resetButton?.addEventListener(
      "click",
      () => {
        fabricacaoRestaurarPadrao();
        if (jsonArea) {
          jsonArea.value = fabricacaoExportarCatalogoJson();
          fabricacaoJsonGerado = jsonArea.value;
        }
        renderFabricacaoCatalog();
        setFabricacaoMessage(
          "🔄 Catálogo padrão restaurado (exemplos Chafariz e Cavalete)."
        );
        addFabricacaoLog(
          "🔄 Catálogo padrão restaurado."
        );
        showToast(
          "Catálogo padrão restaurado.",
          "success"
        );
        updatePanel();
      }
    );
  }
  function showToast(message, type = "info") {
    if (!appState.extensionEnabled) return;
    let toast = document.getElementById(
      "mc-automation-toast"
    );
    if (!toast) {
      toast = document.createElement(
        "div"
      );
      toast.id = "mc-automation-toast";
      toast.className = UI_CLASS;
      document.body.appendChild(
        toast
      );
    }
    toast.textContent = message;
    toast.dataset.type = type;
    toast.style.display = "block";
    clearTimeout(
      showToast.timer
    );
    showToast.timer = setTimeout(
      () => {
        toast.style.display = "none";
      },
      4e3
    );
  }
  function removeExtensionUI() {
    document.querySelectorAll(
      `.${UI_CLASS}`
    ).forEach(
      (el) => el.remove()
    );
  }
  function refreshPanelState() {
    updatePanel();
    autoPasteFromClipboard();
  }
  function setupStorageSync() {
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener(
        "focus",
        refreshPanelState
      );
    }
    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.visibilityState === "visible")
            refreshPanelState();
        }
      );
    }
  }
  setupStorageSync();
  setProgressListener(updatePanel);

  // src/control.js
  async function controlledSleep(ms) {
    const step = 100;
    let elapsed = 0;
    while (elapsed < ms) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused") {
        return "pause";
      }
      await sleep(
        Math.min(
          step,
          ms - elapsed
        )
      );
      elapsed += step;
    }
    return "ok";
  }

  // src/erp.js
  async function waitForAdicionarInsumoModal(timeout = ERP.timeouts.modalOpen) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
      const st = await controlledSleep(200);
      if (st !== "ok")
        return st;
      if (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
        return "ok";
    }
    if (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
      return "ok";
    addLog("⚠️ Timeout aguardando abertura da modal de Adicionar Insumo.");
    return "fail";
  }
  async function waitForTransferenciaPage(timeout = ERP.timeouts.modalClose) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
      const st = await controlledSleep(250);
      if (st !== "ok")
        return st;
      if (isTransferenciaPage())
        return "ok";
    }
    if (isTransferenciaPage())
      return "ok";
    addLog("⚠️ Timeout aguardando retorno à tela de Transferência.");
    return "fail";
  }
  async function waitForEnabledAdicionarInsumoButton(timeout = ERP.timeouts.modalOpen) {
    const inicio = Date.now();
    let ultimoBotao = null;
    while (Date.now() - inicio < timeout) {
      const botao = getAdicionarInsumoButton();
      if (botao) {
        ultimoBotao = botao;
        if (isElementEnabled(botao))
          return botao;
      }
      const st = await controlledSleep(200);
      if (st !== "ok")
        return st;
    }
    if (ultimoBotao && isElementEnabled(ultimoBotao))
      return ultimoBotao;
    return null;
  }
  async function openAdicionarInsumoModal() {
    if (isAdicionarInsumoPage()) {
      const input = getAdicionarInsumoSearchInput();
      if (input)
        return "ok";
      return await waitForAdicionarInsumoModal();
    }
    const inicio = Date.now();
    let tentativas = 0;
    while (Date.now() - inicio < ERP.timeouts.modalOpen) {
      if (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
        return "ok";
      const restante = ERP.timeouts.modalOpen - (Date.now() - inicio);
      const botao = await waitForEnabledAdicionarInsumoButton(restante);
      if (botao === "pause" || botao === "cancel")
        return botao;
      if (!botao)
        break;
      tentativas++;
      try {
        appState.suppressHooks = true;
        botao.click();
      } catch (e) {
        addLog("⚠️ Não foi possível clicar em ADICIONAR INSUMO.");
        return "fail";
      } finally {
        appState.suppressHooks = false;
      }
      addLog(
        `➕ Clicado em ADICIONAR INSUMO: abrindo a modal de busca (tentativa ${tentativas}).`
      );
      const espera = Math.max(
        1e3,
        Math.min(2500, ERP.timeouts.modalOpen - (Date.now() - inicio))
      );
      const opened = await waitForAdicionarInsumoModal(espera);
      if (opened !== "fail")
        return opened;
      addLog("⚠️ A modal de Adicionar Insumo não abriu. Tentando novamente...");
      const st = await controlledSleep(300);
      if (st !== "ok")
        return st;
      if (tentativas >= 3)
        break;
    }
    addLog("⚠️ Botão ADICIONAR INSUMO não encontrado ou indisponível na tela de Transferência.");
    return "fail";
  }
  async function commitBatch() {
    if (!isAdicionarInsumoPage()) {
      addLog("⚠️ A modal de Adicionar Insumo não está aberta para confirmar o lote.");
      return "fail";
    }
    const botao = getAdicionarButton();
    if (!botao) {
      addLog("⚠️ Botão ADICIONAR (X) não encontrado para confirmar o lote.");
      return "fail";
    }
    const rotulo = cleanText(botao.innerText || botao.textContent || botao.value || "");
    addLog(`✅ Confirmando lote: ${rotulo || "ADICIONAR"}.`);
    try {
      appState.suppressHooks = true;
      botao.click();
    } catch (e) {
      appState.suppressHooks = false;
      addLog("⚠️ Não foi possível clicar no botão ADICIONAR para confirmar o lote.");
      return "fail";
    }
    appState.suppressHooks = false;
    return await waitForTransferenciaPage();
  }
  async function fillReactInput(inputEl, value) {
    if (!inputEl)
      return false;
    inputEl.focus();
    try {
      inputEl.select();
    } catch (e) {
    }
    document.execCommand(
      "delete"
    );
    const texto = String(value ?? "");
    for (const char of texto) {
      document.execCommand(
        "insertText",
        false,
        char
      );
      await sleep(20);
    }
    inputEl.dispatchEvent(
      new Event(
        "input",
        {
          bubbles: true,
          cancelable: true
        }
      )
    );
    inputEl.dispatchEvent(
      new Event(
        "change",
        {
          bubbles: true,
          cancelable: true
        }
      )
    );
    return true;
  }
  function pressEnter(inputEl) {
    if (!inputEl)
      return;
    inputEl.focus();
    [
      "keydown",
      "keypress",
      "keyup"
    ].forEach((type) => {
      inputEl.dispatchEvent(
        new KeyboardEvent(
          type,
          {
            key: "Enter",
            code: "Enter",
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
            view: window
          }
        )
      );
    });
  }
  async function searchMaterial(code) {
    const input = getAdicionarInsumoSearchInput();
    if (!input) {
      log(
        "Campo de busca não encontrado."
      );
      return false;
    }
    const searchNumber = getSearchNumber(code);
    const hint = getSearchInputHint(input);
    addLog(
      `🔎 ${code} → ${searchNumber}${hint ? ` (campo: ${hint})` : ""}`
    );
    const filled = await fillReactInput(
      input,
      searchNumber
    );
    if (!filled)
      return false;
    let state = await controlledSleep(100);
    if (state !== "ok") {
      return state;
    }
    pressEnter(input);
    state = await controlledSleep(
      2500
    );
    return state === "ok" ? true : state;
  }
  function findMaterialRow(code) {
    const targetCode = normalizeMatCode(code);
    if (!targetCode)
      return null;
    const scopes = [];
    const modal = getAdicionarInsumoModal();
    if (modal)
      scopes.push(modal);
    scopes.push(document);
    for (const scope of scopes) {
      const rows = Array.from(
        scope.querySelectorAll(
          'table tr, [role="row"]'
        )
      ).filter(
        (row) => row.children.length > 1
      );
      for (const row of rows) {
        const rowText = row.innerText || "";
        const rowCode = extractMatCode(
          rowText
        );
        if (rowCode && rowCode === targetCode) {
          return row;
        }
      }
    }
    return null;
  }
  async function waitForMaterialRow(code, timeout = ERP.timeouts.materialRow) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused") {
        return "pause";
      }
      const row = findMaterialRow(code);
      if (row)
        return row;
      await sleep(300);
    }
    return null;
  }
  function selectMaterialRow(row, code) {
    if (!row)
      return false;
    const checkbox = row.querySelector(
      'input[type="checkbox"], [role="checkbox"], .MuiCheckbox-root input'
    );
    if (!checkbox) {
      log(
        `${code}: linha encontrada, mas sem checkbox.`
      );
      return false;
    }
    const isChecked = () => {
      if (typeof checkbox.checked === "boolean")
        return checkbox.checked;
      return checkbox.getAttribute?.("aria-checked") === "true";
    };
    if (!isChecked()) {
      checkbox.click();
      try {
        checkbox.dispatchEvent(
          new Event(
            "change",
            {
              bubbles: true
            }
          )
        );
      } catch (e) {
      }
    }
    return true;
  }
  async function clearSearch() {
    const input = getAdicionarInsumoSearchInput();
    if (!input)
      return false;
    const result = await fillReactInput(
      input,
      ""
    );
    if (!result)
      return false;
    return await controlledSleep(
      250
    );
  }
  function hookAdicionarButton() {
    const botao = getAdicionarButton();
    if (!botao)
      return;
    if (botao.dataset.mcContinueHook === "true") {
      return;
    }
    botao.dataset.mcContinueHook = "true";
    botao.addEventListener(
      "click",
      () => {
        if (!appState.extensionEnabled)
          return;
        if (appState.suppressHooks)
          return;
        if (appState.automationState === "running")
          return;
        const codes = getCodesFromStorage();
        const progress = getProgress(
          codes.length
        );
        if (progress.nextIndex < codes.length) {
          appState.automationState = "waitingAdd";
          setPanelMessage(
            `ADICIONAR foi clicado. Quando terminar, clique PLAY para continuar no item ${progress.nextIndex + 1}.`
          );
          addLog(
            "🟢 Botão ADICIONAR do ERP clicado."
          );
          updatePanel();
        }
      },
      true
    );
  }

  // src/copiar.js
  function getSortedItemCodes(items) {
    return Object.keys(items || {}).sort(
      (a, b) => a.localeCompare(b, "pt-BR", {
        sensitivity: "base",
        numeric: true
      })
    );
  }
  function saveExtractedItems(items, metadata) {
    const codes = getSortedItemCodes(items);
    if (!codes.length)
      return 0;
    const payload = {};
    for (const code of codes) {
      const item = items[code] || {};
      payload[code] = {
        code: item.code || code,
        quantity: String(item.quantity ?? "")
      };
    }
    saveCopiedItems(payload, metadata);
    resetProgress(codes.length);
    resetPedidoProgress(codes.length);
    appState.automationState = "idle";
    appState.stopRequested = false;
    appState.pauseRequested = false;
    return codes.length;
  }
  function buildClipboardPayload(items, metadata) {
    const sortedItems = {};
    getSortedItemCodes(items).forEach((code) => {
      sortedItems[code] = items[code];
    });
    return {
      source: CLIPBOARD_SOURCE,
      timestamp: Date.now(),
      metadata: {
        orderNumber: String(metadata?.orderNumber ?? "").trim(),
        description: String(metadata?.description ?? "").trim()
      },
      items: sortedItems
    };
  }
  function serializeClipboardPayload(items, metadata) {
    return JSON.stringify(
      buildClipboardPayload(items, metadata)
    );
  }
  function notifyCopied(count, metadata, source) {
    const order = metadata?.orderNumber ? ` ${metadata.orderNumber}` : "";
    const fromAppSheet = String(source).toLowerCase() === "appsheet";
    addLog(
      fromAppSheet ? `✅ ${count} insumos copiados com sucesso do AppSheet!` : `📋 ${count} insumos copiados${order} (${source}).`
    );
    setPanelMessage(
      fromAppSheet ? `${count} insumos copiados com sucesso do AppSheet!` : `${count} insumos copiados${order}. Vá para a Transferência no Mais Controle e clique PLAY.`
    );
    updatePanel();
    showToast(
      `${count} insumos copiados do ${source}. Vá para a Transferência no Mais Controle.`,
      "success"
    );
  }

  // src/tables.js
  function getRelevantTables() {
    return Array.from(
      document.querySelectorAll(
        "table"
      )
    ).filter(
      (table) => {
        const text = cleanText(
          table.innerText
        );
        if (/MAT\s*[-_]?\s*\d+/i.test(text)) {
          return true;
        }
        return isTransferenciaScreen() && /qtde\s+a\s+transfer/i.test(text);
      }
    );
  }
  function canRenderTableChrome(table) {
    if (isDepositoExitScreen())
      return false;
    if (isInsideDialogContainer(table)) {
      if (!isTransferenciaScreen())
        return false;
      if (isInsideAdicionarInsumoModal(table))
        return false;
    }
    return true;
  }
  function hasIndexHeader(table) {
    return Array.from(
      table.querySelectorAll(
        "thead th, tr:first-child th"
      )
    ).some(
      (th) => cleanText(
        th.innerText
      ).toLowerCase() === "índice"
    );
  }
  function getSortWrapperAnchor(table) {
    const parent = table?.parentElement;
    if (parent && /MuiTableContainer-root/i.test(
      String(parent.className || "")
    )) {
      return parent;
    }
    return table;
  }
  function removeTableChrome(table) {
    if (!table || typeof table.querySelectorAll !== "function")
      return;
    table.querySelectorAll(
      ".mc-index-header, .mc-index-cell"
    ).forEach(
      (el) => el.remove?.()
    );
    const anchor = getSortWrapperAnchor(table);
    const previous = anchor.previousElementSibling;
    if (previous && previous.classList?.contains(UI_CLASS) && previous.querySelector?.(".mc-sort-button")) {
      previous.remove?.();
    }
  }
  function ensureIndexColumn(table) {
    if (table && !canRenderTableChrome(table)) {
      return;
    }
    const headerRow = table.querySelector(
      "thead tr"
    ) || table.querySelector(
      "tr"
    );
    if (!headerRow)
      return;
    const existingIndex = headerRow.querySelector(
      ".mc-index-header"
    );
    const alreadyNative = hasIndexHeader(
      table
    );
    if (!alreadyNative && !existingIndex) {
      const th = document.createElement(
        "th"
      );
      th.textContent = "Índice";
      th.className = "mc-index-header mc-index-cell";
      th.dataset.mcGenerated = "true";
      headerRow.insertBefore(
        th,
        headerRow.firstElementChild
      );
      const bodyRows = Array.from(
        table.querySelectorAll(
          "tbody tr"
        )
      );
      bodyRows.forEach(
        (row) => {
          const td = document.createElement(
            "td"
          );
          td.className = `mc-index-cell ${UI_CLASS}`;
          td.dataset.mcGenerated = "true";
          row.insertBefore(
            td,
            row.firstElementChild
          );
        }
      );
    }
    reindexTable(table);
  }
  function getBodyRows(table) {
    let rows = Array.from(
      table.querySelectorAll(
        "tbody tr"
      )
    );
    if (!rows.length) {
      rows = Array.from(
        table.querySelectorAll(
          "tr"
        )
      ).slice(1);
    }
    if (isTransferenciaScreen()) {
      return rows.filter(
        (row) => row.querySelectorAll(
          "td"
        ).length > 0
      );
    }
    return rows.filter(
      (row) => {
        const text = cleanText(
          row.innerText
        );
        return /MAT\s*[-_]?\s*\d+/i.test(text);
      }
    );
  }
  function getIndexCell(row) {
    const cells = Array.from(
      row.children
    );
    return cells.find(
      (cell) => cell.classList.contains(
        "mc-index-cell"
      )
    ) || null;
  }
  function reindexTable(table) {
    const rows = getBodyRows(table);
    if (!rows.length)
      return;
    rows.forEach(
      (row, index) => {
        let cell = getIndexCell(
          row
        );
        if (!cell) {
          const first = row.firstElementChild;
          if (first && !extractMatCode(
            first.innerText
          )) {
            const firstText = cleanText(
              first.innerText
            );
            if (/^\d+$/.test(
              firstText
            )) {
              cell = first;
              cell.classList.add(
                "mc-index-cell"
              );
            }
          }
        }
        if (cell) {
          cell.textContent = String(
            index + 1
          );
          cell.classList.add(
            "mc-index-cell"
          );
        }
      }
    );
  }
  function getNameForRow(row) {
    const text = cleanText(
      row.innerText
    );
    const codeMatch = text.match(
      /\bMAT\s*[-_]?\s*\d+\b/i
    );
    if (!codeMatch) {
      const parts = String(
        row.innerText || ""
      ).split(/[\t\n\r]+/).map((part) => part.trim()).filter(
        (part) => part && !/^\d+([.,]\d+)?$/.test(part)
      );
      if (parts.length)
        return cleanText(parts.join(" ")).toLowerCase();
      return text.toLowerCase();
    }
    const afterCode = text.slice(
      codeMatch.index + codeMatch[0].length
    ).replace(
      /^\s*[-–—:]?\s*/,
      ""
    ).trim();
    return afterCode.toLowerCase();
  }
  function sortTable(table, ascending = true) {
    const tbody = table.querySelector(
      "tbody"
    );
    if (!tbody)
      return;
    const rows = getBodyRows(
      table
    );
    if (rows.length < 2) {
      return;
    }
    rows.sort(
      (a, b) => {
        const nameA = getNameForRow(a);
        const nameB = getNameForRow(b);
        return ascending ? nameA.localeCompare(
          nameB,
          "pt-BR",
          {
            sensitivity: "base"
          }
        ) : nameB.localeCompare(
          nameA,
          "pt-BR",
          {
            sensitivity: "base"
          }
        );
      }
    );
    rows.forEach(
      (row) => tbody.appendChild(
        row
      )
    );
    reindexTable(
      table
    );
  }
  function addSortButton(table) {
    if (!appState.extensionEnabled) {
      return;
    }
    if (table && !canRenderTableChrome(table)) {
      return;
    }
    ensureIndexColumn(
      table
    );
    const anchor = getSortWrapperAnchor(table);
    const existing = anchor.previousElementSibling;
    if (existing && existing.classList?.contains(UI_CLASS) && existing.querySelector?.(".mc-sort-button")) {
      table.dataset.mcSortButtonAdded = "true";
      return;
    }
    const wrapper = document.createElement(
      "div"
    );
    wrapper.className = UI_CLASS;
    wrapper.style.display = "flex";
    wrapper.style.justifyContent = "flex-end";
    wrapper.style.marginBottom = "4px";
    const button = document.createElement(
      "button"
    );
    button.type = "button";
    button.className = `mc-sort-button ${UI_CLASS}`;
    button.textContent = "⇅ Ordenar por Nome (A-Z)";
    let ascending = true;
    button.addEventListener(
      "click",
      () => {
        sortTable(
          table,
          ascending
        );
        button.textContent = ascending ? "⇅ Ordenar por Nome (Z-A)" : "⇅ Ordenar por Nome (A-Z)";
        ascending = !ascending;
      }
    );
    wrapper.appendChild(
      button
    );
    anchor.parentElement?.insertBefore(
      wrapper,
      anchor
    );
    table.dataset.mcSortButtonAdded = "true";
  }
  function sortRelevantTables(ascending = true) {
    const tables = getRelevantTables().filter(
      canRenderTableChrome
    );
    const direction = ascending !== false;
    tables.forEach(
      (table) => {
        ensureIndexColumn(
          table
        );
        sortTable(
          table,
          direction
        );
      }
    );
    appState.sortAscending = direction;
    return tables.length;
  }
  function setupSortingAndIndexes() {
    if (!appState.extensionEnabled) {
      return;
    }
    getRelevantTables().forEach(
      (table) => {
        if (!canRenderTableChrome(table)) {
          removeTableChrome(table);
          return;
        }
        ensureIndexColumn(
          table
        );
        addSortButton(
          table
        );
      }
    );
  }
  registerControls({
    sortTables: sortRelevantTables
  });

  // src/pedido.js
  function extractOrderMetadata() {
    let body = "";
    if (document.body) {
      body = document.body.innerText || "";
    }
    const title = document.title || body || "";
    let orderNumber = "";
    const match = title.match(/solicita(?:ç|c)[ãa]o\s*#\s*(\d+)/i) || body.match(/solicita(?:ç|c)[ãa]o\s*#\s*(\d+)/i) || body.match(/pedido\s*#\s*(\d+)/i) || body.match(/#\s*(\d+)/);
    if (match && match[1]) {
      orderNumber = `#${match[1]}`;
    }
    let description = extractDescription(title, body);
    return { orderNumber, description };
  }
  function extractDescription(title, body) {
    const labels = Array.from(document.querySelectorAll("label, th, legend, span, div, p"));
    const candidates = labels.map((el) => ({ el, text: cleanText(el.innerText || el.textContent || "") })).filter((x) => /^descri(?:ç|c)[ãa]o$/i.test(x.text)).sort((a, b) => a.text.length - b.textLength);
    for (const { el } of candidates) {
      const value = readValueFromLabel(el);
      if (value) return value;
    }
    const m = body.match(/descri(?:ç|c)[ãa]o\s*[:\-]?\s*(.+?)(?:\n|\r|$)/i) || title.match(/descri(?:ç|c)[ãa]o\s*[:\-]?\s*(.+?)(?:\n|\r|$)/i);
    return m ? cleanText(m[1]) : "";
  }
  function readValueFromLabel(label) {
    if (label.control) {
      const v = String(label.control.value ?? "").trim();
      if (v) return cleanText(v);
    }
    const scoped = label.querySelector("input, textarea") || label.parentElement?.querySelector("input, textarea");
    if (scoped) {
      const v = String(scoped.value ?? "").trim();
      if (v) return cleanText(v);
    }
    const next = label.nextElementSibling;
    if (next) {
      const v = String(next.value ?? "").trim();
      if (v) return cleanText(v);
      const inner = cleanText(next.innerText || next.textContent || "");
      if (inner && !/^descri(?:ç|c)[ãa]o$/i.test(inner)) return inner;
    }
    const parent = label.parentElement;
    if (parent) {
      const inner = cleanText(parent.innerText || parent.textContent || "").replace(/descri(?:ç|c)[ãa]o/i, "").trim();
      if (inner && inner.length > 2) return inner;
    }
    return "";
  }
  function getHeaderIndex(table) {
    const headers = Array.from(
      table.querySelectorAll(
        "thead th, tr:first-child th"
      )
    ).map(
      (th) => cleanText(
        th.innerText
      ).toLowerCase()
    );
    const find = (...terms) => headers.findIndex(
      (h) => terms.some(
        (t) => h.includes(t)
      )
    );
    return {
      item: find(
        "item",
        "material",
        "descrição",
        "descricao"
      ),
      quantity: find(
        "qtde solicitada",
        "quantidade solicitada",
        "qtde"
      ),
      unit: find(
        "unid",
        "unidade"
      )
    };
  }
  function extractPedidoItems() {
    const tables = getRelevantTables();
    const items = {};
    for (const table of tables) {
      const rows = Array.from(
        table.querySelectorAll(
          "tbody tr, tr"
        )
      ).filter(
        (row) => row.querySelectorAll(
          "td"
        ).length > 0
      );
      const indexes = getHeaderIndex(
        table
      );
      for (const row of rows) {
        const text = cleanText(
          row.innerText
        );
        const code = extractMatCode(
          text
        );
        if (!code)
          continue;
        const cells = Array.from(
          row.querySelectorAll(
            "td"
          )
        );
        let quantity = null;
        if (indexes.quantity >= 0 && cells[indexes.quantity]) {
          quantity = parseQuantity(
            cells[indexes.quantity].innerText
          );
        }
        if (quantity == null) {
          for (const cell of cells) {
            const cellText = cleanText(
              cell.innerText
            );
            if (/^\d+(?:[.,]\d+)?$/.test(
              cellText
            )) {
              quantity = parseQuantity(
                cellText
              );
              if (quantity != null) {
                break;
              }
            }
          }
        }
        if (quantity == null) {
          continue;
        }
        items[code] = {
          code,
          quantity,
          name: text
        };
      }
    }
    return items;
  }
  function copyPedidoInsumos() {
    if (isAppSheetHost() || !isPedidoPage()) {
      setPanelMessage(
        "Abra a tela do Pedido/Solicitação para copiar os insumos."
      );
      return false;
    }
    clearCopiedData();
    appState.copySummary = null;
    const items = extractPedidoItems();
    const metadata = extractOrderMetadata();
    const count = saveExtractedItems(
      items,
      metadata
    );
    if (!count) {
      setPanelMessage(
        "Nenhum MAT + quantidade foi encontrado nesta página."
      );
      showToast(
        "Nenhum insumo encontrado na solicitação.",
        "warning"
      );
      return false;
    }
    notifyCopied(
      count,
      metadata,
      "pedido"
    );
    return true;
  }
  registerControls({
    copyPedido: copyPedidoInsumos
  });

  // src/pedido_automation.js
  var KEYWORD_SELECTOR = 'input#keyword, input[name="keyword"], search-field input, .search-field input, input[type="search"], input[placeholder*="Buscar"], input[placeholder*="buscar"], input[placeholder*="insumo"]';
  var CLICKABLE_SELECTOR = 'button, a, [role="button"], input[type="button"], input[type="submit"]';
  var MODAL_SELECTOR2 = ERP.modalSelectors.join(", ");
  var ADD_ITEM_PATTERN = /(?:adicionar|incluir|novo|nova)\s+(?:it(?:em|ens)|insumos?|produtos?|materiais|material)\b/i;
  var CONFIRM_PATTERN = /^(?:incluir|adicionar|confirmar|salvar|finalizar|ok)\b/i;
  function normalizeText(text) {
    return cleanText(text).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function elementText(el) {
    return normalizeText(
      el?.innerText || el?.textContent || el?.value || ""
    ).replace(/^[^a-z0-9]+/, "");
  }
  function isOwnUI(el) {
    try {
      if (el.classList?.contains?.(UI_CLASS))
        return true;
      return !!el.closest?.(`.${UI_CLASS}`);
    } catch (e) {
      return false;
    }
  }
  function isReallyVisible2(el) {
    if (!isElementVisible(el))
      return false;
    let node = el;
    let depth = 0;
    while (node && node !== document.body && depth < 25) {
      if (node.hidden)
        return false;
      if (node.getAttribute?.("aria-hidden") === "true")
        return false;
      const style = window.getComputedStyle?.(node);
      if (style) {
        if (style.display === "none")
          return false;
        if (style.visibility === "hidden" || style.visibility === "collapse")
          return false;
        if (style.opacity === "0")
          return false;
      }
      node = node.parentElement;
      depth++;
    }
    return true;
  }
  function isDisabledLike(el) {
    if (!el)
      return true;
    if (el.disabled)
      return true;
    if (el.getAttribute?.("disabled") !== null)
      return true;
    if (el.getAttribute?.("aria-disabled") === "true")
      return true;
    if (el.classList?.contains?.("Mui-disabled"))
      return true;
    return false;
  }
  function getVisibleClickables() {
    return Array.from(
      document.querySelectorAll(CLICKABLE_SELECTOR)
    ).filter(isReallyVisible2).filter((el) => !isOwnUI(el));
  }
  function getVisibleKeywordInputs() {
    const set = /* @__PURE__ */ new Set();
    const add = (el) => {
      if (!el)
        return;
      if (!isReallyVisible2(el))
        return;
      set.add(el);
    };
    Array.from(document.querySelectorAll(KEYWORD_SELECTOR)).forEach(add);
    Array.from(document.querySelectorAll("input")).forEach((input) => {
      const ph = String(input.getAttribute?.("placeholder") || "").toLowerCase();
      const ngModel = String(input.getAttribute?.("ng-model") || "").toLowerCase();
      if (ph.includes("buscar") || ph.includes("insumo") || ngModel.includes("keyword"))
        add(input);
    });
    return Array.from(set);
  }
  function findDialogAncestor(el) {
    let node = el?.parentElement;
    let found = null;
    let depth = 0;
    while (node && node !== document.body && depth < 12) {
      if (isDialogLike(node))
        found = node;
      node = node.parentElement;
      depth++;
    }
    return found;
  }
  function findConfirmCandidates() {
    return getVisibleClickables().filter((el) => {
      const text = elementText(el);
      return text && CONFIRM_PATTERN.test(text) && !ADD_ITEM_PATTERN.test(text);
    });
  }
  function isPedidoAutomationPage() {
    if (typeof document === "undefined")
      return false;
    if (isAppSheetHost())
      return false;
    if (isTransferenciaPage())
      return false;
    if (isAdicionarInsumoPage() && getAdicionarInsumoButton())
      return false;
    if (isPedidoPath())
      return true;
    if (isAdicionarInsumoPage())
      return false;
    return isPedidoPage();
  }
  function getPedidoModal() {
    const inputs = getVisibleKeywordInputs();
    if (!inputs.length)
      return null;
    for (const input of inputs) {
      const dialog = findDialogAncestor(input);
      if (dialog)
        return dialog;
    }
    const modalContainers = getModalContainers().filter(isReallyVisible2).filter(isDialogLike);
    for (const container of modalContainers) {
      if (container.querySelector("input") && (container.querySelector('table tr, [role="row"]') || container.querySelector('input[type="checkbox"]')))
        return container;
      if (container.querySelector(KEYWORD_SELECTOR))
        return container;
    }
    for (const input of inputs) {
      const dialog = findDialogAncestor(input);
      if (dialog)
        return dialog;
    }
    if (inputs.length >= 2) {
      const last = inputs[inputs.length - 1];
      return findDialogAncestor(last) || last.closest?.(MODAL_SELECTOR2) || last.closest?.('[role="dialog"], [aria-modal="true"]') || last;
    }
    const confirms = findConfirmCandidates();
    if (confirms.length) {
      let node = inputs[0].parentElement;
      let depth = 0;
      while (node && depth < 12) {
        if (confirms.some((btn) => node.contains?.(btn)))
          return node;
        node = node.parentElement;
        depth++;
      }
    }
    for (const input of inputs) {
      let node = input.parentElement;
      let depth = 0;
      while (node && depth < 15) {
        if (node.querySelector && node.querySelector('table tr, [role="row"]') && node.querySelector('input[type="checkbox"]'))
          return node;
        node = node.parentElement;
        depth++;
      }
    }
    return null;
  }
  function getPedidoSearchInput() {
    const modal = getPedidoModal();
    const inputs = getVisibleKeywordInputs();
    if (modal) {
      if (String(modal.tagName || "").toUpperCase() === "INPUT") {
        return modal;
      }
      const inside = inputs.filter(
        (input) => modal.contains?.(input)
      );
      if (inside.length)
        return inside[inside.length - 1];
      for (const input of inputs) {
        if (modal.contains?.(input))
          return input;
      }
      if (inputs.length)
        return inputs[inputs.length - 1];
      return null;
    }
    if (inputs.length === 1)
      return inputs[0];
    if (inputs.length >= 2)
      return inputs[inputs.length - 1];
    return inputs.length ? inputs[inputs.length - 1] : null;
  }
  function isPedidoModalReallyOpen() {
    const modal = getPedidoModal();
    if (!modal)
      return false;
    const input = getPedidoSearchInput();
    return !!input && isReallyVisible2(input);
  }
  function getPedidoAddItemButton() {
    const modal = isPedidoModalReallyOpen() ? getPedidoModal() : null;
    const candidates = getVisibleClickables().filter((el) => !modal || !modal.contains?.(el)).filter((el) => !isDisabledLike(el)).filter((el) => ADD_ITEM_PATTERN.test(elementText(el)));
    if (!candidates.length)
      return null;
    const exact = candidates.find((el) => {
      const text = elementText(el);
      return /^(?:adicionar|incluir)\s+(?:item|insumo)$/.test(text) || /^(?:adicionar|incluir)\s+(?:itens|insumos)$/.test(text);
    });
    if (exact)
      return exact;
    return candidates.sort(
      (a, b) => elementText(a).length - elementText(b).length
    )[0];
  }
  function getPedidoConfirmButton() {
    const modal = getPedidoModal();
    const all = getVisibleClickables().filter((el) => CONFIRM_PATTERN.test(elementText(el)));
    if (!all.length)
      return null;
    if (modal) {
      const inside = all.filter(
        (button) => modal.contains?.(button)
      );
      if (!inside.length)
        return null;
      const preferred = inside.filter(
        (button) => !ADD_ITEM_PATTERN.test(elementText(button))
      );
      const list = preferred.length ? preferred : inside;
      return list[list.length - 1];
    }
    const confirms = all.filter(
      (button) => !ADD_ITEM_PATTERN.test(elementText(button))
    );
    return confirms.length ? confirms[confirms.length - 1] : null;
  }
  async function waitForPedidoModal(timeout = ERP.timeouts.modalOpen) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
      const state = await controlledSleep(200);
      if (state !== "ok")
        return state;
      if (isPedidoModalReallyOpen())
        return "ok";
    }
    if (isPedidoModalReallyOpen())
      return "ok";
    addLog("⚠️ Timeout aguardando a modal de Adicionar item do Pedido.");
    return "fail";
  }
  async function waitForPedidoModalClose(timeout = ERP.timeouts.modalClose) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
      const state = await controlledSleep(250);
      if (state !== "ok")
        return state;
      if (!isPedidoModalReallyOpen())
        return "ok";
    }
    if (!isPedidoModalReallyOpen())
      return "ok";
    addLog("⚠️ Timeout aguardando o fechamento da modal de Adicionar item.");
    return "fail";
  }
  async function openPedidoItemModal() {
    if (isPedidoModalReallyOpen())
      return "ok";
    const maxAttempts = 6;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused") {
        return "pause";
      }
      if (isPedidoModalReallyOpen())
        return "ok";
      const button = getPedidoAddItemButton();
      if (!button) {
        addLog(`⚠️ Botão "Adicionar item" não encontrado na tela de Pedido (tentativa ${attempt}/${maxAttempts}).`);
      } else {
        try {
          appState.suppressHooks = true;
          button.click();
        } catch (e) {
          addLog('⚠️ Não foi possível clicar em "Adicionar item".');
        } finally {
          appState.suppressHooks = false;
        }
        addLog('➕ Clicado em "Adicionar item": abrindo a modal de busca.');
        const opened = await waitForPedidoModal(
          attempt === 1 ? ERP.timeouts.modalOpen : 2500
        );
        if (opened === "pause")
          return "pause";
        if (opened === "cancel")
          return "cancel";
        if (isPedidoModalReallyOpen())
          return "ok";
      }
      const settle = await controlledSleep(
        600 * attempt
      );
      if (settle !== "ok")
        return settle;
    }
    addLog("⚠️ Não foi possível abrir a modal de Adicionar item do Pedido.");
    return "fail";
  }
  function findPedidoMaterialRow(code) {
    const target = normalizeMatCode(code);
    if (!target)
      return null;
    const modal = getPedidoModal();
    const scopes = [];
    if (modal)
      scopes.push(modal);
    else
      scopes.push(document);
    for (const scope of scopes) {
      const rows = Array.from(
        scope.querySelectorAll(
          'table tr, [role="row"]'
        )
      ).filter((row) => row.children.length > 1);
      for (const row of rows) {
        const rowCode = extractMatCode(row.innerText || "");
        if (rowCode === target)
          return row;
      }
    }
    return null;
  }
  async function waitForPedidoMaterialRow(code, timeout = ERP.timeouts.materialRow) {
    const inicio = Date.now();
    while (Date.now() - inicio < timeout) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused") {
        return "pause";
      }
      const row = findPedidoMaterialRow(code);
      if (row)
        return row;
      await sleep(300);
    }
    return null;
  }
  async function searchPedidoMaterial(code) {
    let input = getPedidoSearchInput();
    if (!input) {
      const inputs = getVisibleKeywordInputs();
      if (inputs.length)
        input = inputs[inputs.length - 1];
    }
    if (!input) {
      addLog("⚠️ Campo de busca da modal de Pedido não encontrado.");
      return false;
    }
    const searchNumber = getSearchNumber(code);
    addLog(`🔎 Pedido: ${code} → ${searchNumber}`);
    try {
      input.scrollIntoView?.({ block: "center" });
    } catch (e) {
    }
    try {
      input.focus?.();
    } catch (e) {
    }
    try {
      input.click?.();
    } catch (e) {
    }
    const filled = await fillReactInput(input, searchNumber);
    if (!filled)
      return false;
    try {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } catch (e) {
    }
    let state = await controlledSleep(200);
    if (state !== "ok")
      return state;
    try {
      pressEnter(input);
    } catch (e) {
    }
    state = await controlledSleep(3e3);
    return state === "ok" ? true : state;
  }
  async function clearPedidoSearch() {
    const input = getPedidoSearchInput();
    if (!input)
      return false;
    const filled = await fillReactInput(input, "");
    if (!filled)
      return false;
    return await controlledSleep(250);
  }
  function selectPedidoRow(row, code) {
    if (!row)
      return false;
    const checkbox = row.querySelector('input[type="checkbox"]');
    if (!checkbox) {
      addLog(`⚠️ ${code}: linha encontrada, mas sem checkbox.`);
      return false;
    }
    if (!checkbox.checked) {
      checkbox.click();
      checkbox.dispatchEvent(
        new Event(
          "change",
          {
            bubbles: true
          }
        )
      );
    }
    return true;
  }
  async function commitPedidoBatch() {
    if (!isPedidoModalReallyOpen()) {
      addLog("⚠️ A modal de Adicionar item não está aberta para confirmar o lote.");
      return "fail";
    }
    const button = getPedidoConfirmButton();
    if (!button) {
      addLog('⚠️ Botão "Incluir"/"Adicionar" não encontrado para confirmar o lote do Pedido.');
      return "fail";
    }
    const label = cleanText(
      button.innerText || button.textContent || button.value || ""
    );
    addLog(`✅ Confirmando lote do Pedido: ${label || "INCLUIR"}.`);
    try {
      appState.suppressHooks = true;
      button.click();
    } catch (e) {
      appState.suppressHooks = false;
      addLog("⚠️ Não foi possível confirmar o lote do Pedido.");
      return "fail";
    } finally {
      appState.suppressHooks = false;
    }
    return await waitForPedidoModalClose();
  }
  async function processPedidoItem(code, index, total, notFound) {
    setPanelMessage(
      `Pedido: processando ${code} (${index + 1}/${total})`
    );
    addLog(
      `▶️ Pedido: processando ${code} (${index + 1}/${total})`
    );
    updatePanel();
    const searchResult = await searchPedidoMaterial(code);
    if (searchResult === "pause")
      return "pause";
    if (searchResult === "cancel")
      return "cancel";
    if (searchResult !== true) {
      addLog("⚠️ Campo de busca do Pedido indisponível ou não confirmado.");
      return "fail";
    }
    const rowResult = await waitForPedidoMaterialRow(
      code,
      ERP.timeouts.materialRow
    );
    if (rowResult === "pause")
      return "pause";
    if (rowResult === "cancel")
      return "cancel";
    if (!rowResult) {
      if (!notFound.includes(code))
        notFound.push(code);
      addLog(`❌ Pedido: ${code} não encontrado.`);
      const clear2 = await clearPedidoSearch();
      if (clear2 === "pause")
        return "pause";
      if (clear2 === "cancel")
        return "cancel";
      return "ok";
    }
    const selected = selectPedidoRow(rowResult, code);
    if (!selected) {
      if (!notFound.includes(code))
        notFound.push(code);
      addLog(`⚠️ Pedido: ${code} linha encontrada, mas não foi possível marcar.`);
    } else {
      addLog(`✅ Pedido: ${code} marcado.`);
    }
    const clear = await clearPedidoSearch();
    if (clear === "pause")
      return "pause";
    if (clear === "cancel")
      return "cancel";
    return selected ? "found" : "ok";
  }
  function interruptPedido(state, index, total, notFound, message) {
    if (state === "pause") {
      appState.automationState = "paused";
      savePedidoProgress(index, total, true, notFound);
      setPanelMessage(
        message || `Pedido pausado antes do item ${index + 1}. Clique PLAY para continuar.`
      );
      addLog(`⏸️ Pedido pausado antes do item ${index + 1}.`);
      updatePanel();
      return;
    }
    if (state === "cancel") {
      appState.automationState = "cancelled";
      savePedidoProgress(index, total, true, notFound);
      setPanelMessage(
        `Pedido cancelado antes do item ${index + 1}. O progresso foi mantido.`
      );
      addLog(`⛔ Pedido cancelado antes do item ${index + 1}.`);
      updatePanel();
      return;
    }
    appState.automationState = "paused";
    savePedidoProgress(index, total, true, notFound);
    setPanelMessage(message || "Automação do Pedido pausada.");
    addLog(`⚠️ ${message || "Automação do Pedido pausada."}`);
    updatePanel();
  }
  async function runPedidoBatch() {
    const codes = getCodesFromStorage();
    const total = codes.length;
    if (!total) {
      setPanelMessage('Nenhum insumo copiado. Primeiro use "Copiar Insumos".');
      showToast("Nenhum insumo foi copiado.", "warning");
      updatePanel();
      return;
    }
    const progress = getPedidoProgress(total);
    let index = progress.nextIndex;
    const notFound = Array.isArray(progress.notFound) ? [...progress.notFound] : [];
    let foundInBatch = 0;
    while (index < total) {
      if (appState.stopRequested) {
        interruptPedido("cancel", index, total, notFound);
        return;
      }
      if (appState.pauseRequested || appState.automationState === "paused") {
        interruptPedido("pause", index, total, notFound);
        return;
      }
      addLog(
        `📦 Pedido: procurando até ${BATCH_SIZE} itens encontrados (${total - index} restante(s) de ${total}).`
      );
      setPanelMessage(
        `Pedido: buscando itens encontrados ${foundInBatch}/${BATCH_SIZE} (${index}/${total} processado(s)).`
      );
      updatePanel();
      const opened = await openPedidoItemModal();
      if (opened === "pause") {
        interruptPedido("pause", index, total, notFound);
        return;
      }
      if (opened === "cancel") {
        interruptPedido("cancel", index, total, notFound);
        return;
      }
      if (opened !== "ok") {
        interruptPedido("fail", index, total, notFound, "Não foi possível abrir a modal de Adicionar item. Automação do Pedido pausada.");
        return;
      }
      while (index < total && foundInBatch < BATCH_SIZE) {
        if (appState.stopRequested) {
          interruptPedido("cancel", index, total, notFound);
          return;
        }
        if (appState.pauseRequested || appState.automationState === "paused") {
          interruptPedido("pause", index, total, notFound);
          return;
        }
        const result = await processPedidoItem(codes[index], index, total, notFound);
        if (result === "pause") {
          interruptPedido("pause", index, total, notFound);
          return;
        }
        if (result === "cancel") {
          interruptPedido("cancel", index, total, notFound);
          return;
        }
        if (result === "fail") {
          interruptPedido("fail", index, total, notFound, "Falha ao processar insumo do Pedido. Automação pausada.");
          return;
        }
        if (result === "found") {
          foundInBatch++;
          addLog(
            `✅ Pedido: lote ${foundInBatch}/${BATCH_SIZE} item(ns) encontrado(s).`
          );
        }
        index++;
        savePedidoProgress(index, total, false, notFound);
        setPanelMessage(
          `Pedido: lote ${foundInBatch}/${BATCH_SIZE} encontrado(s) — ${index}/${total} processado(s).`
        );
        updatePanel();
      }
      if (foundInBatch === 0) {
        addLog(
          "⚠️ Pedido: nenhum item encontrado. Nada para confirmar — seguindo sem clicar em Incluir."
        );
        break;
      }
      if (appState.stopRequested) {
        interruptPedido("cancel", index, total, notFound);
        return;
      }
      if (appState.pauseRequested || appState.automationState === "paused") {
        interruptPedido("pause", index, total, notFound);
        return;
      }
      const batchFound = foundInBatch;
      const committed = await commitPedidoBatch();
      if (committed === "pause") {
        interruptPedido("pause", index, total, notFound);
        return;
      }
      if (committed === "cancel") {
        interruptPedido("cancel", index, total, notFound);
        return;
      }
      if (committed !== "ok") {
        interruptPedido("fail", index, total, notFound, "Falha ao confirmar o lote do Pedido. Automação pausada.");
        return;
      }
      foundInBatch = 0;
      if (index < total) {
        const settle = await controlledSleep(400);
        if (settle === "pause") {
          interruptPedido("pause", index, total, notFound);
          return;
        }
        if (settle === "cancel") {
          interruptPedido("cancel", index, total, notFound);
          return;
        }
        setPanelMessage(`Pedido: lote confirmado (${batchFound} item(ns), ${index}/${total}). Abrindo a modal do próximo lote...`);
        addLog(`⏭️ Pedido: lote confirmado com ${batchFound} item(ns) (${index}/${total}). Abrindo o próximo lote.`);
        updatePanel();
      } else {
        addLog(`⏭️ Pedido: lote final concluído com ${batchFound} item(ns) confirmado(s) (${index}/${total}).`);
      }
    }
    appState.automationState = "completed";
    savePedidoProgress(total, total, true, notFound);
    const message = notFound.length ? `Pedido concluído. ${notFound.length} item(ns) não encontrado(s).` : "Pedido concluído! Todos os itens foram adicionados.";
    setPanelMessage(message);
    addLog(`🏁 ${message}`);
    updatePanel();
    showToast(
      message,
      notFound.length ? "warning" : "success"
    );
  }
  async function playPedidoAutomation() {
    if (!appState.extensionEnabled)
      return;
    if (appState.currentRunPromise)
      return;
    if (!isPedidoAutomationPage() && !(appState.activeFlow === "pedido" && isPedidoPage() && !isTransferenciaPage())) {
      setPanelMessage(
        "Abra a tela de Solicitação/Pedido do Mais Controle para automatizar."
      );
      showToast(
        "Esta automação só funciona na tela de Pedido/Solicitação.",
        "warning"
      );
      updatePanel();
      return;
    }
    const codes = getCodesFromStorage();
    const total = codes.length;
    if (!total) {
      setPanelMessage(
        'Nenhum insumo copiado. Primeiro use "Copiar Insumos".'
      );
      showToast(
        "Nenhum insumo foi copiado.",
        "warning"
      );
      updatePanel();
      return;
    }
    if (appState.stopRequested)
      appState.stopRequested = false;
    if (appState.pauseRequested)
      appState.pauseRequested = false;
    appState.activeFlow = "pedido";
    appState.automationState = "running";
    const progress = getPedidoProgress(total);
    savePedidoProgress(
      progress.nextIndex,
      total,
      false,
      progress.notFound
    );
    setPanelMessage("Iniciando processamento do Pedido...");
    addLog(`▶️ Pedido: continuando no item ${progress.nextIndex + 1}/${total}.`);
    updatePanel();
    appState.currentRunPromise = runPedidoBatch();
    try {
      await appState.currentRunPromise;
    } finally {
      appState.currentRunPromise = null;
    }
  }
  function pausePedidoAutomation() {
    if (appState.automationState === "running") {
      appState.pauseRequested = true;
      setPanelMessage("Pausando o Pedido após o item atual...");
      addLog("⏸️ Pedido: solicitação de pausa recebida.");
      return;
    }
    if (appState.automationState === "paused") {
      appState.automationState = "paused";
      setPanelMessage("Pedido pausado. Clique PLAY para continuar.");
      updatePanel();
    }
  }
  function cancelPedidoAutomation() {
    appState.stopRequested = true;
    appState.pauseRequested = false;
    const total = getCodesFromStorage().length;
    const progress = getPedidoProgress(total);
    savePedidoProgress(
      progress.nextIndex,
      total,
      true,
      progress.notFound
    );
    appState.automationState = "cancelled";
    setPanelMessage("Pedido cancelado. O progresso foi mantido. PLAY continua de onde parou.");
    addLog("⛔ Pedido cancelado. Progresso mantido.");
    updatePanel();
  }
  function restartPedidoAutomation() {
    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.currentRunPromise = null;
    const total = getCodesFromStorage().length;
    resetPedidoProgress(total);
    appState.automationState = "idle";
    setPanelMessage("Progresso do Pedido zerado. Clique PLAY para começar novamente.");
    addLog("🔄 Progresso do Pedido reiniciado.");
    updatePanel();
  }
  function setupPedidoAutomation() {
    if (!appState.extensionEnabled)
      return;
    createPanel();
    updatePanel();
  }

  // src/appsheet.js
  var FIELD_HEADER_SELECTOR = [
    ".field-header",
    ".field-title",
    ".field-label",
    ".field-name",
    ".column-name",
    ".cell-label",
    ".detail-label",
    '[class*="field-header"]',
    '[class*="field-title"]',
    '[class*="field-label"]',
    '[class*="field-name"]',
    '[class*="column-name"]',
    '[class*="detail-label"]'
  ].join(", ");
  var VALUE_SELECTOR = [
    ".field-value",
    ".field-text",
    ".field-data",
    ".cell-value",
    ".detail-value",
    ".detail-data",
    '[class*="field-value"]',
    '[class*="field-data"]',
    '[class*="cell-value"]',
    '[class*="detail-value"]',
    '[class*="value-text"]'
  ].join(", ");
  var FIELD_SYNONYMS = {
    observacoes: [
      "observacoes",
      "observacao",
      "obs"
    ],
    destino: [
      "destino",
      "obra",
      "local de destino",
      "local de entrega",
      "local"
    ],
    responsavel: [
      "responsavel",
      "solicitante",
      "requerente",
      "responsavel pela retirada"
    ],
    descricao: [
      "descricao",
      "cliente",
      "pedido",
      "nome",
      "titulo"
    ]
  };
  var QUANTITY_HEADERS = [
    "quantidade",
    "quantidade solicitada",
    "quantidade pedida",
    "qtde",
    "qtd",
    "qtd.",
    "qtd solicitada",
    "qtde solicitada",
    "quant",
    "quant."
  ];
  function normalizeLabel(text) {
    return cleanText(text).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[:*]+$/, "").replace(/\s+/g, " ").trim();
  }
  function normalizeSynonyms(list) {
    return list.map(normalizeLabel);
  }
  function readOwnValue(el) {
    if (!el)
      return "";
    const tag = String(el.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      const value = String(el.value ?? "").trim();
      if (value)
        return cleanText(value);
    }
    const inner = el.querySelector?.("input, textarea");
    if (inner) {
      const value = String(inner.value ?? "").trim();
      if (value)
        return cleanText(value);
    }
    return cleanText(el.innerText || el.textContent || "");
  }
  function isLabelLike(el) {
    const className = String(el?.className || "").toLowerCase();
    return /header|title|label/.test(className);
  }
  function readValueNear(node) {
    if (!node)
      return "";
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT")
      return readOwnValue(node);
    const own = node.querySelector?.("input, textarea");
    if (own) {
      const value = String(own.value ?? "").trim();
      if (value)
        return cleanText(value);
    }
    const parent = node.parentElement;
    if (parent) {
      let next = node.nextElementSibling;
      while (next) {
        if (!isLabelLike(next)) {
          const value = readOwnValue(next);
          if (value)
            return value;
        }
        next = next.nextElementSibling;
      }
      const valueEl = parent.querySelector(VALUE_SELECTOR);
      if (valueEl && !valueEl.contains(node)) {
        const value = readOwnValue(valueEl);
        if (value)
          return value;
      }
      const parentInput = parent.querySelector("input, textarea");
      if (parentInput && parentInput !== node) {
        const value = String(parentInput.value ?? "").trim();
        if (value)
          return cleanText(value);
      }
      const siblings = parent.children;
      if (siblings.length === 2 && siblings[0] === node) {
        const value = readOwnValue(siblings[1]);
        if (value)
          return value;
      }
    }
    return "";
  }
  function collectFieldValues(root = document) {
    const fields = /* @__PURE__ */ new Map();
    const set = (label, value) => {
      const key = normalizeLabel(label);
      if (!key)
        return;
      const text = cleanText(value);
      if (!text)
        return;
      if (!fields.has(key))
        fields.set(key, text);
    };
    const headers = Array.from(
      root.querySelectorAll(FIELD_HEADER_SELECTOR)
    );
    for (const node of headers) {
      const label = cleanText(
        node.innerText || node.textContent || ""
      );
      set(label, readValueNear(node));
    }
    const detailNodes = Array.from(
      root.querySelectorAll(
        '.detail-field, .detail-row, .detail-item, [class*="detail-field"], [class*="detail-row"], [class*="detail-item"]'
      )
    );
    for (const node of detailNodes) {
      const labelEl = node.querySelector(FIELD_HEADER_SELECTOR);
      if (!labelEl)
        continue;
      const label = cleanText(
        labelEl.innerText || labelEl.textContent || ""
      );
      let value = readValueNear(labelEl);
      if (!value) {
        const valueEl = node.querySelector(VALUE_SELECTOR);
        if (valueEl && !valueEl.contains(labelEl))
          value = readOwnValue(valueEl);
      }
      set(label, value);
    }
    const ariaNodes = Array.from(
      root.querySelectorAll("[aria-label]")
    );
    for (const node of ariaNodes) {
      const label = node.getAttribute("aria-label");
      if (!label)
        continue;
      set(label, readOwnValue(node));
    }
    const labels = Array.from(
      root.querySelectorAll("label")
    );
    for (const node of labels) {
      const label = cleanText(
        node.innerText || node.textContent || ""
      );
      const value = readValueNear(node);
      if (!value && node.control)
        set(label, readOwnValue(node.control));
      else
        set(label, value);
    }
    for (const table of getVisibleTables()) {
      const rows = Array.from(
        table.querySelectorAll("tr")
      );
      for (const row of rows) {
        const th = row.querySelector("th");
        if (!th)
          continue;
        const label = cleanText(th.innerText);
        const td = row.querySelector("td");
        if (td)
          set(label, readOwnValue(td));
      }
    }
    return fields;
  }
  function pickField(fields, synonyms) {
    if (!fields)
      return "";
    const wanted = normalizeSynonyms(synonyms);
    for (const key of fields.keys()) {
      if (wanted.includes(key))
        return fields.get(key);
    }
    for (const key of fields.keys()) {
      if (wanted.some((term) => key.startsWith(term)))
        return fields.get(key);
    }
    return "";
  }
  function extractAppSheetMetadata() {
    const fields = collectFieldValues();
    const body = document.body?.innerText || "";
    const orderNumber = extractOrderNumber(fields, body);
    const description = extractDescription2(fields);
    return { orderNumber, description };
  }
  function extractOrderNumber(fields, body) {
    const observacoes = pickField(
      fields,
      FIELD_SYNONYMS.observacoes
    );
    const fromObservacoes = String(observacoes || "").match(/#\s*(\d+)/) || String(observacoes || "").match(/\bpedido\s*(?:n[º°o.]*)?\s*(\d+)/i);
    if (fromObservacoes)
      return `#${fromObservacoes[1]}`;
    const pedido = pickField(
      fields,
      FIELD_SYNONYMS.descricao
    );
    const fromPedido = String(pedido || "").match(/#\s*(\d+)/);
    if (fromPedido)
      return `#${fromPedido[1]}`;
    const fromBody = String(body || "").match(/#\s*(\d+)/);
    if (fromBody)
      return `#${fromBody[1]}`;
    return "";
  }
  function extractDescription2(fields) {
    const destino = pickField(
      fields,
      FIELD_SYNONYMS.destino
    );
    const responsavel = pickField(
      fields,
      FIELD_SYNONYMS.responsavel
    );
    const parts = [destino, responsavel].map((part) => cleanText(part || "")).filter(Boolean);
    if (!parts.length) {
      const descricao = pickField(
        fields,
        FIELD_SYNONYMS.descricao
      );
      if (descricao)
        parts.push(cleanText(descricao));
    }
    return parts.join(" - ");
  }
  function getCells(row) {
    if (!row)
      return [];
    const tds = Array.from(row.querySelectorAll("td"));
    if (tds.length)
      return tds;
    const roles = Array.from(
      row.querySelectorAll('[role="cell"], [role="gridcell"]')
    );
    if (roles.length)
      return roles;
    return Array.from(row.children);
  }
  function isHeaderRow(row) {
    if (row.closest?.("thead"))
      return true;
    const cells = getCells(row);
    if (!cells.length)
      return true;
    return cells.every(
      (cell) => String(cell.tagName || "").toUpperCase() === "TH"
    );
  }
  function getTableHeaders(table) {
    const ths = Array.from(
      table.querySelectorAll("thead th")
    );
    if (ths.length) {
      return ths.map(
        (th) => cleanText(th.innerText)
      );
    }
    const firstRow = table.querySelector("tr");
    if (firstRow) {
      const rowThs = Array.from(
        firstRow.querySelectorAll("th")
      );
      if (rowThs.length) {
        return rowThs.map(
          (th) => cleanText(th.innerText)
        );
      }
    }
    return [];
  }
  function findHeaderIndex(headers, terms) {
    if (!headers || !headers.length)
      return -1;
    const wanted = terms.map(normalizeLabel);
    const exact = headers.findIndex(
      (header) => wanted.includes(normalizeLabel(header))
    );
    if (exact >= 0)
      return exact;
    return headers.findIndex(
      (header) => wanted.some(
        (term) => normalizeLabel(header).includes(term)
      )
    );
  }
  function readQuantity(cells, codeIndex, headers) {
    const index = findHeaderIndex(
      headers,
      QUANTITY_HEADERS
    );
    if (index >= 0 && cells[index]) {
      const quantity = parseQuantity(
        readOwnValue(cells[index])
      );
      if (quantity != null)
        return quantity;
    }
    for (let i = 0; i < cells.length; i++) {
      if (i === codeIndex)
        continue;
      const text = readOwnValue(cells[i]);
      if (/^\d+(?:[.,]\d+)?$/.test(text)) {
        const quantity = parseQuantity(text);
        if (quantity != null)
          return quantity;
      }
    }
    return null;
  }
  var MAX_ROW_TEXT_LENGTH = 500;
  var MAX_FALLBACK_SEGMENT = 400;
  function matCodeCount(text) {
    const matches = String(text || "").match(/\bMAT\s*[-_]?\s*\d+\b/gi);
    return matches ? matches.length : 0;
  }
  function looksLikeRow(node) {
    if (!node)
      return false;
    const tag = String(node.tagName || "").toUpperCase();
    if (tag === "TR")
      return true;
    const role = String(
      node.getAttribute?.("role") || ""
    ).toLowerCase();
    if (role === "row")
      return true;
    const className = String(node.className || "");
    if (/(^|[\s_-])(row|data-row|grid-row|table-row|list-row)([\s_-]|$)/i.test(className))
      return true;
    const cells = getCells(node);
    const filled = cells.filter(
      (cell) => readOwnValue(cell)
    );
    return cells.length >= 2 && filled.length >= 2;
  }
  function findRowFor(node) {
    let current = node;
    let best = node;
    if (looksLikeRow(current))
      return current;
    for (let depth = 0; depth < 10; depth++) {
      const parent = current?.parentElement;
      if (!parent)
        break;
      const text = readOwnValue(parent);
      if (!text)
        break;
      if (matCodeCount(text) !== 1)
        break;
      if (text.length > MAX_ROW_TEXT_LENGTH)
        break;
      best = parent;
      if (looksLikeRow(parent))
        return parent;
      current = parent;
    }
    return best;
  }
  var ACTIVE_ROW_SELECTOR = [
    "tr",
    '[role="row"]',
    '[class*="data-row"]',
    '[class*="grid-row"]',
    '[class*="list-row"]',
    '[class*="item-row"]'
  ].join(", ");
  function isWithinViewport(el) {
    if (!el)
      return false;
    const rect = el.getBoundingClientRect?.();
    if (!rect)
      return isElementVisible(el);
    const left = Number(
      rect.left ?? 0
    );
    const top = Number(
      rect.top ?? 0
    );
    const width = Number(
      rect.width ?? rect.right - rect.left
    );
    const height = Number(
      rect.height ?? rect.bottom - rect.top
    );
    if (!(width > 0) || !(height > 0))
      return false;
    const right = Number(
      rect.right ?? left + width
    );
    const bottom = Number(
      rect.bottom ?? top + height
    );
    const viewportWidth = Number(
      typeof window !== "undefined" ? window.innerWidth : 0
    );
    const viewportHeight = Number(
      typeof window !== "undefined" ? window.innerHeight : 0
    );
    if (!(viewportWidth > 0) || !(viewportHeight > 0))
      return true;
    if (top < 0 || bottom > viewportHeight)
      return false;
    return bottom > 0 && right > 0 && top < viewportHeight && left < viewportWidth;
  }
  function isActiveOnScreen(el) {
    if (!el)
      return false;
    if (!isElementVisible(el))
      return false;
    if (typeof el.getBoundingClientRect !== "function")
      return false;
    const rect = el.getBoundingClientRect();
    if (!rect)
      return false;
    const width = Number(rect.width ?? rect.right - rect.left);
    const height = Number(rect.height ?? rect.bottom - rect.top);
    if (!(width > 0) || !(height > 0))
      return false;
    return isWithinViewport(el);
  }
  function nodeDepth(el) {
    let depth = 0;
    let current = el;
    while (current?.parentElement) {
      depth++;
      current = current.parentElement;
    }
    return depth;
  }
  function isDataRowCandidate(row) {
    return Boolean(row) && !isHeaderRow(row) && matCodeCount(readOwnValue(row)) === 1;
  }
  function readScrollMetrics(el) {
    if (!el)
      return null;
    const scrollTop = Number(el.scrollTop ?? 0);
    const scrollHeight = Number(el.scrollHeight);
    const clientHeight = Number(el.clientHeight);
    if (!Number.isFinite(scrollHeight) || !Number.isFinite(clientHeight))
      return null;
    return {
      scrollTop: Number.isFinite(scrollTop) ? scrollTop : 0,
      scrollHeight,
      clientHeight
    };
  }
  function findScrollableContainer(node) {
    let innermost = null;
    let current = node;
    while (current && current !== document.body && current !== document.documentElement) {
      const style = typeof window.getComputedStyle === "function" ? window.getComputedStyle(current) : null;
      if (style) {
        const overflowY = String(style.overflowY || "");
        const overflowX = String(style.overflowX || "");
        if (/auto|scroll|overlay/i.test(overflowY) || /auto|scroll|overlay/i.test(overflowX)) {
          if (!innermost)
            innermost = current;
          const metrics = readScrollMetrics(current);
          if (metrics && metrics.scrollHeight > metrics.clientHeight)
            return current;
        }
      }
      current = current.parentElement;
    }
    return innermost;
  }
  function identifyTableContainer(scope) {
    const root = scope || document;
    if (!root || typeof root.querySelectorAll !== "function")
      return null;
    const rowEls = Array.from(
      root.querySelectorAll(ACTIVE_ROW_SELECTOR)
    );
    const dataRows = rowEls.filter(isDataRowCandidate);
    const pool = dataRows.length ? dataRows : rowEls;
    const candidates = /* @__PURE__ */ new Map();
    for (const row of pool) {
      const container = findScrollableContainer(row);
      if (!container)
        continue;
      candidates.set(
        container,
        (candidates.get(container) || 0) + 1
      );
    }
    if (!candidates.size) {
      const first = dataRows[0] || rowEls[0];
      if (first)
        return findScrollableContainer(first);
      return null;
    }
    let best = null;
    for (const [container, count] of candidates) {
      if (!best || count > best.count || count === best.count && nodeDepth(container) > nodeDepth(best.container)) {
        best = { container, count };
      }
    }
    return best ? best.container : null;
  }
  function getTableContainerRect(scope) {
    const container = identifyTableContainer(scope);
    if (!container || typeof container.getBoundingClientRect !== "function") {
      return null;
    }
    const rect = container.getBoundingClientRect();
    if (!rect)
      return null;
    if (!(rect.width > 0) || !(rect.height > 0))
      return null;
    return rect;
  }
  function isRowInVisibleArea(rect, containerRect, viewportHeight) {
    if (!rect)
      return false;
    const width = Number(rect.width ?? rect.right - rect.left);
    const height = Number(rect.height ?? rect.bottom - rect.top);
    if (!(width > 0) || !(height > 0))
      return false;
    if (containerRect) {
      const rowTop = Number(rect.top ?? 0);
      const rowBottom = Number(rect.bottom ?? rowTop + height);
      const rowLeft = Number(rect.left ?? 0);
      const rowRight = Number(rect.right ?? rowLeft + width);
      const cTop = Number(containerRect.top ?? 0);
      const cBottom = Number(containerRect.bottom ?? cTop + (containerRect.height ?? 0));
      const cLeft = Number(containerRect.left ?? 0);
      const cRight = Number(containerRect.right ?? cLeft + (containerRect.width ?? 0));
      const vertical = rowBottom >= cTop && rowTop <= cBottom;
      const horizontal = rowRight >= cLeft && rowLeft <= cRight;
      return vertical && horizontal;
    }
    return true;
  }
  function getActiveDataRows(scope, debug = false) {
    const root = scope || document;
    const viewportHeight = Number(
      typeof window !== "undefined" ? window.innerHeight : 0
    );
    const containerRect = getTableContainerRect(scope);
    const scrollContainer = identifyTableContainer(scope);
    return Array.from(
      root.querySelectorAll(ACTIVE_ROW_SELECTOR)
    ).filter(
      (row) => {
        let skipReason = "";
        const rect = typeof row.getBoundingClientRect === "function" ? row.getBoundingClientRect() : null;
        const logRow = (passed) => {
          if (!debug)
            return;
          const text = cleanText(
            readOwnValue(row)
          ).slice(0, 200);
          const rectInfo = rect ? {
            top: Math.round(rect.top),
            bottom: Math.round(rect.bottom),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            width: Math.round(rect.width ?? rect.right - rect.left),
            height: Math.round(rect.height ?? rect.bottom - rect.top)
          } : null;
          console.log(
            "[AppSheet Extractor] Elemento verificado:",
            { texto: text, rect: rectInfo, passou: passed },
            passed ? "" : `| Motivo: ${skipReason}`
          );
        };
        if (!isDataRowCandidate(row)) {
          skipReason = "Não é linha de dados (sem MAT único ou é cabeçalho)";
          logRow(false);
          return false;
        }
        if (!isElementVisible(row)) {
          skipReason = "Oculto";
          logRow(false);
          return false;
        }
        if (typeof row.getBoundingClientRect !== "function") {
          skipReason = "Sem getBoundingClientRect";
          logRow(false);
          return false;
        }
        if (!rect) {
          skipReason = "Sem rect válido";
          logRow(false);
          return false;
        }
        const width = Number(rect.width ?? rect.right - rect.left);
        const height = Number(rect.height ?? rect.bottom - rect.top);
        if (!(width > 0) || !(height > 0)) {
          skipReason = "Dimensões zeradas";
          logRow(false);
          return false;
        }
        if (scrollContainer && scrollContainer.contains(row)) {
          logRow(true);
          return true;
        }
        if (containerRect) {
          if (!isRowInVisibleArea(rect, containerRect, viewportHeight)) {
            skipReason = "Fora do container visível da tabela";
            logRow(false);
            return false;
          }
          logRow(true);
          return true;
        }
        logRow(true);
        return true;
      }
    );
  }
  function findActiveItemsContainer() {
    const candidates = /* @__PURE__ */ new Map();
    const add = (container) => {
      if (!container || container === document.body || container === document.documentElement) {
        return;
      }
      if (candidates.has(container))
        return;
      if (!isActiveOnScreen(container))
        return;
      const score = getActiveDataRows(container).length;
      if (!score)
        return;
      candidates.set(container, {
        container,
        score,
        depth: nodeDepth(container)
      });
    };
    for (const table of getVisibleTables())
      add(table);
    for (const row of getActiveDataRows(document.body)) {
      add(row.parentElement);
      add(row.closest?.("table"));
      add(
        row.closest?.(
          '[role="grid"], [role="treegrid"], [role="table"], [class*="related"], [class*="list"], [class*="grid"]'
        )
      );
    }
    let best = null;
    for (const candidate of candidates.values()) {
      if (!best || candidate.score > best.score || candidate.score === best.score && candidate.depth > best.depth) {
        best = candidate;
      }
    }
    return best ? best.container : null;
  }
  function findHeadersFor(row) {
    const table = row?.closest?.("table");
    if (table)
      return getTableHeaders(table);
    const container = row?.parentElement || row;
    if (!container)
      return [];
    return Array.from(
      container.querySelectorAll('[role="columnheader"]')
    ).filter(isActiveOnScreen).map((header) => cleanText(header.innerText));
  }
  function collectDataRows() {
    const rows = [];
    const seen = /* @__PURE__ */ new Set();
    const viewportHeight = Number(
      typeof window !== "undefined" ? window.innerHeight : 0
    );
    const add = (row, headers) => {
      if (!row)
        return;
      if (seen.has(row))
        return;
      if (!isElementVisible(row))
        return;
      if (typeof row.getBoundingClientRect !== "function")
        return;
      const rect = row.getBoundingClientRect();
      if (!rect)
        return;
      const width = Number(rect.width ?? rect.right - rect.left);
      const height = Number(rect.height ?? rect.bottom - rect.top);
      if (!(width > 0) || !(height > 0))
        return;
      if (!isRowInVisibleArea(rect, containerRect, viewportHeight))
        return;
      if (!isDataRowCandidate(row))
        return;
      seen.add(row);
      rows.push({ row, headers: headers || [] });
    };
    const scope = findActiveItemsContainer();
    const containerRect = getTableContainerRect(scope);
    for (const row of getActiveDataRows(scope || document.body, true))
      add(row, findHeadersFor(row));
    if (!rows.length) {
      const leafScope = scope || document.body;
      const all = Array.from(
        leafScope.querySelectorAll("*")
      );
      for (const node of all) {
        if (!isElementVisible(node))
          continue;
        if (typeof node.getBoundingClientRect !== "function")
          continue;
        const nrect = node.getBoundingClientRect();
        if (!nrect)
          continue;
        const nwidth = Number(nrect.width ?? nrect.right - nrect.left);
        const nheight = Number(nrect.height ?? nrect.bottom - nrect.top);
        if (!(nwidth > 0) || !(nheight > 0))
          continue;
        if (!isRowInVisibleArea(nrect, containerRect, viewportHeight))
          continue;
        const text = node.textContent || "";
        if (!text || text.length > MAX_ROW_TEXT_LENGTH)
          continue;
        if (matCodeCount(text) !== 1)
          continue;
        const hasChildWithMat = Array.from(node.children || []).some(
          (child) => /\bMAT\s*[-_]?\s*\d+\b/i.test(child.textContent || "")
        );
        if (hasChildWithMat)
          continue;
        const row = findRowFor(node);
        add(row, findHeadersFor(row));
      }
    }
    return { rows, scope };
  }
  function numericCandidates(value) {
    const candidates = [];
    const re = /-?\d+(?:[.,]\d+)?/g;
    let match;
    while (match = re.exec(value)) {
      const raw = match[0];
      const start2 = match.index;
      const end = start2 + raw.length;
      const before = value[start2 - 1];
      const after = value[end];
      if (before === "#" || before === "/" || after === "/")
        continue;
      const around = value.slice(
        Math.max(0, start2 - 6),
        Math.min(value.length, end + 6)
      );
      if (/\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4}/.test(around))
        continue;
      candidates.push(raw);
    }
    return candidates;
  }
  function readQuantityFromText(text, code) {
    let value = String(text || "");
    if (!value)
      return null;
    const codeMatch = value.match(
      /\bMAT\s*[-_]?\s*\d+\b/i
    );
    if (codeMatch && codeMatch.index != null) {
      value = value.slice(
        codeMatch.index + codeMatch[0].length
      );
    }
    value = value.replace(/^[\s:;|,\-]+/, "");
    if (!value)
      return null;
    const labelled = value.match(
      /(?:quantidade|quant\.?|qtde\.?|qtd\.?)\s*[:.\-]?\s*(\d+(?:[.,]\d+)?)/i
    );
    if (labelled) {
      const parsed = parseQuantity(labelled[1]);
      if (parsed != null)
        return parsed;
    }
    const lines = value.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = cleanText(lines[i]);
      if (!line)
        continue;
      if (/^\d+(?:[.,]\d+)?(?:\s*[a-zA-Z]{1,8}\.?)?$/.test(line)) {
        const parsed = parseQuantity(line);
        if (parsed != null)
          return parsed;
      }
    }
    const candidates = numericCandidates(value);
    if (!candidates.length)
      return null;
    return parseQuantity(candidates[candidates.length - 1]);
  }
  function extractItemsFromVisibleText(text) {
    const items = {};
    const source = String(text || "");
    if (!source || !/\bMAT\s*[-_]?\s*\d+\b/i.test(source))
      return items;
    const lines = source.split(/\r?\n/);
    for (const line of lines) {
      if (!/\bMAT\s*[-_]?\s*\d+\b/i.test(line))
        continue;
      const matches2 = Array.from(
        line.matchAll(/\bMAT\s*[-_]?\s*\d+\b/gi)
      );
      for (let i = 0; i < matches2.length; i++) {
        const match = matches2[i];
        const code = extractMatCode(match[0]);
        if (!code || items[code])
          continue;
        const start2 = match.index + match[0].length;
        const end = i + 1 < matches2.length ? matches2[i + 1].index : line.length;
        const quantity = readQuantityFromText(
          line.slice(start2, end),
          code
        );
        if (quantity != null) {
          items[code] = {
            code,
            quantity: String(quantity)
          };
        }
      }
    }
    const matches = Array.from(
      source.matchAll(/\bMAT\s*[-_]?\s*\d+\b/gi)
    );
    for (let i = 0; i < matches.length; i++) {
      const match = matches[i];
      const code = extractMatCode(match[0]);
      if (!code || items[code])
        continue;
      const start2 = match.index + match[0].length;
      const nextStart = i + 1 < matches.length ? matches[i + 1].index : source.length;
      const end = Math.min(
        nextStart,
        start2 + MAX_FALLBACK_SEGMENT
      );
      const quantity = readQuantityFromText(
        source.slice(start2, end),
        code
      );
      if (quantity != null) {
        items[code] = {
          code,
          quantity: String(quantity)
        };
      }
    }
    return items;
  }
  function extractAppSheetItems() {
    const items = {};
    const viewportHeight = Number(
      typeof window !== "undefined" ? window.innerHeight : 0
    );
    const addItem = (code, quantity) => {
      if (!code || quantity == null)
        return;
      const key = String(code).toUpperCase();
      if (items[key])
        return;
      items[key] = {
        code: key,
        quantity: String(quantity)
      };
      console.log(
        `[AppSheet Extractor] ✅ Matéria-prima válida encontrada -> Código: [${key}], Qtd: [${String(quantity)}]`
      );
    };
    const { rows: dataRows, scope } = collectDataRows();
    const containerRect = getTableContainerRect(scope);
    const scrollContainer = identifyTableContainer(scope);
    for (const { row, headers } of dataRows) {
      if (!row)
        continue;
      if (!isElementVisible(row))
        continue;
      if (typeof row.getBoundingClientRect !== "function")
        continue;
      const rect = row.getBoundingClientRect();
      if (!rect)
        continue;
      const width = Number(rect.width ?? rect.right - rect.left);
      const height = Number(rect.height ?? rect.bottom - rect.top);
      if (!(width > 0) || !(height > 0))
        continue;
      if (scrollContainer && scrollContainer.contains(row)) {
      } else if (containerRect) {
        if (!isRowInVisibleArea(rect, containerRect, viewportHeight)) {
          continue;
        }
      } else if (!containerRect && viewportHeight > 0) {
        const top = Number(rect.top ?? 0);
        const bottom = Number(rect.bottom ?? top + height);
        if (top < 0 || bottom > viewportHeight)
          continue;
      }
      const rowText = readOwnValue(row);
      const cells = getCells(row);
      let code = null;
      let codeIndex = -1;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (!cell)
          continue;
        if (!isElementVisible(cell))
          continue;
        if (typeof cell.getBoundingClientRect === "function") {
          const crect = cell.getBoundingClientRect();
          if (crect) {
            const cwidth = Number(crect.width ?? crect.right - crect.left);
            const cheight = Number(crect.height ?? crect.bottom - crect.top);
            if (!(cwidth > 0) || !(cheight > 0))
              continue;
          }
        }
        const found = extractMatCode(
          readOwnValue(cell)
        );
        if (found) {
          code = found;
          codeIndex = i;
          break;
        }
      }
      if (!code)
        code = extractMatCode(rowText);
      if (!code)
        continue;
      let quantity = readQuantity(
        cells,
        codeIndex,
        headers
      );
      if (quantity == null)
        quantity = readQuantityFromText(rowText, code);
      addItem(code, quantity);
    }
    if (!Object.keys(items).length) {
      const fallbackSource = scope || document.body;
      if (!fallbackSource)
        return items;
      if (!isElementVisible(fallbackSource))
        return items;
      if (typeof fallbackSource.getBoundingClientRect === "function") {
        const frect = fallbackSource.getBoundingClientRect();
        if (frect) {
          const fwidth = Number(frect.width ?? frect.right - frect.left);
          const fheight = Number(frect.height ?? frect.bottom - frect.top);
          if (!(fwidth > 0) || !(fheight > 0))
            return items;
        }
      }
      const fallbackText = fallbackSource?.innerText || fallbackSource?.textContent || "";
      const fallbackItems = extractItemsFromVisibleText(fallbackText);
      for (const code of Object.keys(fallbackItems)) {
        if (!items[code])
          items[code] = fallbackItems[code];
      }
    }
    return items;
  }
  function copyAppSheetInsumos() {
    console.log(
      `[AppSheet Extractor] 🔄 Hard Reset executado. A limpar buffers, storage e clipboard...`
    );
    const items = {};
    if (appState) {
      appState.copySummary = null;
    }
    if (!isAppSheetHost()) {
      setPanelMessage(
        "Abra uma tela do AppSheet para copiar os insumos."
      );
      return false;
    }
    clearCopiedData();
    if (appState) {
      appState.copySummary = null;
    }
    const extracted = extractAppSheetItems();
    Object.keys(extracted).forEach((key) => {
      items[key] = extracted[key];
    });
    const metadata = extractAppSheetMetadata();
    const count = saveExtractedItems(
      items,
      metadata
    );
    if (!count) {
      appState.copySummary = null;
      setPanelMessage(
        "Nenhum MAT + quantidade foi encontrado no AppSheet."
      );
      updatePanel();
      showToast(
        "Nenhum insumo encontrado no AppSheet.",
        "warning"
      );
      return false;
    }
    appState.copySummary = {
      count,
      source: "AppSheet"
    };
    console.log(
      `[AppSheet Extractor] 📦 Payload final gerado (Total de ${count} itens):`,
      JSON.stringify(items, null, 2)
    );
    const clipboardJson = serializeClipboardPayload(items, metadata);
    replaceClipboardText(clipboardJson).then((copied) => {
      if (copied) {
        addLog(
          "✅ Dados copiados para a Área de Transferência (Ctrl+C)!"
        );
        return;
      }
      addLog(
        "⚠️ Não foi possível copiar os dados para a Área de Transferência."
      );
      showToast(
        "Copie manualmente: a área de transferência foi bloqueada.",
        "warning"
      );
    }).catch(() => {
      addLog(
        "⚠️ Falha ao copiar os dados para a Área de Transferência."
      );
    });
    notifyCopied(
      count,
      metadata,
      "AppSheet"
    );
    return true;
  }
  function setupCopiarAppSheet() {
    if (!isAppSheetHost())
      return;
    createPanel(true);
    updatePanel();
  }
  registerControls({
    copyAppSheet: copyAppSheetInsumos
  });

  // src/preencher.js
  var FIELD_SELECTOR2 = 'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="button"]):not([type="submit"]), textarea';
  function setInputValue(input, value) {
    if (!input)
      return false;
    const tag = String(input.tagName || "").toUpperCase();
    const ctor = tag === "TEXTAREA" ? typeof HTMLTextAreaElement !== "undefined" ? HTMLTextAreaElement : null : typeof HTMLInputElement !== "undefined" ? HTMLInputElement : null;
    const descriptor = ctor ? Object.getOwnPropertyDescriptor(ctor.prototype, "value") : null;
    if (input.focus) input.focus();
    if (descriptor?.set) {
      descriptor.set.call(input, String(value ?? ""));
    } else {
      input.value = String(value ?? "");
    }
    input.dispatchEvent(
      new Event(
        "input",
        {
          bubbles: true
        }
      )
    );
    input.dispatchEvent(
      new Event(
        "change",
        {
          bubbles: true
        }
      )
    );
    input.dispatchEvent(
      new Event(
        "blur",
        {
          bubbles: true
        }
      )
    );
    return true;
  }
  function isObservacoesLabel(text) {
    const normalized = String(text || "").replace(/[:*]+$/, "").trim();
    return ERP.observacoesLabels.some((label) => normalized === label || normalized.startsWith(`${label} `));
  }
  function isUsableField(el, modal) {
    if (!el) return false;
    if (modal && modal.contains(el)) return false;
    const tag = String(el.tagName || "").toUpperCase();
    if (tag !== "TEXTAREA" && tag !== "INPUT") return false;
    const type = String(el.type || "").toLowerCase();
    if (tag === "INPUT" && (type === "checkbox" || type === "radio" || type === "hidden" || type === "button" || type === "submit")) return false;
    return true;
  }
  function resolveFieldFromLabel(label, modal) {
    if (label.control && isUsableField(label.control, modal)) {
      return label.control;
    }
    const nested = label.querySelector(FIELD_SELECTOR2);
    if (isUsableField(nested, modal)) return nested;
    const next = label.nextElementSibling;
    if (next) {
      if (isUsableField(next, modal)) return next;
      const inner = next.querySelector(FIELD_SELECTOR2);
      if (isUsableField(inner, modal)) return inner;
    }
    const parent = label.parentElement;
    if (parent) {
      const inner = parent.querySelector(FIELD_SELECTOR2);
      if (isUsableField(inner, modal)) return inner;
    }
    return null;
  }
  function findObservacoesField() {
    const modal = getAdicionarInsumoModal();
    const labels = Array.from(document.querySelectorAll("label, th, legend, span, div, p")).map((el) => ({ el, text: cleanText(el.innerText || el.textContent || "").toLowerCase() })).filter((x) => isObservacoesLabel(x.text)).sort((a, b) => a.text.length - b.text.length);
    for (const { el } of labels) {
      const field = resolveFieldFromLabel(el, modal);
      if (field) return field;
    }
    const byAttr = Array.from(document.querySelectorAll(FIELD_SELECTOR2)).find((el) => {
      if (modal && modal.contains(el)) return false;
      const attrs = [el.placeholder, el.name, el.id, el.getAttribute?.("aria-label")].filter(Boolean).join(" ").toLowerCase();
      return attrs.includes("observa");
    });
    if (byAttr) return byAttr;
    const textareas = Array.from(document.querySelectorAll("textarea")).filter((el) => !modal || !modal.contains(el));
    if (textareas.length === 1)
      return textareas[0];
    return null;
  }
  function buildObservacoesText(metadata) {
    const orderNumber = String(metadata?.orderNumber || "").trim();
    const description = String(metadata?.description || "").trim();
    const parts = [];
    if (orderNumber)
      parts.push(`Pedido ${orderNumber}`);
    if (description)
      parts.push(description);
    return parts.join(" - ");
  }
  function fillObservacoes() {
    if (!isTransferenciaPage())
      return false;
    const field = findObservacoesField();
    if (!field)
      return false;
    const current = String(field.value ?? "").trim();
    if (current) {
      field.dataset.mcObservacoes = "done";
      return false;
    }
    if (field.dataset.mcObservacoes === "done")
      return false;
    const metadata = getMetadataFromStorage();
    const text = buildObservacoesText(metadata);
    if (!text)
      return false;
    const ok = setInputValue(field, text);
    if (ok) {
      field.dataset.mcObservacoes = "done";
      addLog(`📝 Observações preenchidas: ${text}`);
      setPanelMessage(`Observações preenchidas com "${text}".`);
      updatePanel();
    }
    return ok;
  }
  function findTransferRow(code) {
    const target = normalizeMatCode(code);
    if (!target)
      return null;
    const rows = Array.from(
      document.querySelectorAll(
        "table tr"
      )
    ).filter(
      (row) => row.querySelectorAll(
        "td"
      ).length > 0
    );
    for (const row of rows) {
      const rowCode = extractMatCode(
        row.innerText
      );
      if (rowCode === target) {
        return row;
      }
    }
    return null;
  }
  function fillTransferQuantities() {
    if (!isTransferenciaPage()) {
      setPanelMessage(
        "Abra a tela de Transferência para preencher as quantidades."
      );
      return false;
    }
    const items = getItemsFromStorage();
    const codes = Object.keys(items);
    if (!codes.length) {
      setPanelMessage(
        "Nenhum insumo copiado para preencher."
      );
      showToast(
        "Primeiro copie os insumos do pedido.",
        "warning"
      );
      return false;
    }
    let preenchidos = 0;
    let faltantes = [];
    for (const rawCode of codes) {
      const code = normalizeMatCode(
        rawCode
      );
      const item = items[rawCode];
      const row = findTransferRow(
        code
      );
      if (!row) {
        faltantes.push(
          code
        );
        continue;
      }
      const input = row.querySelector(
        'input:not([type="checkbox"]), textarea'
      );
      if (!input) {
        faltantes.push(
          code
        );
        continue;
      }
      if (setInputValue(
        input,
        item.quantity
      )) {
        preenchidos++;
      }
    }
    const msg = faltantes.length ? `${preenchidos} preenchidos. Não encontrados: ${faltantes.join(", ")}` : `${preenchidos} quantidades preenchidas.`;
    addLog(
      `🧮 ${msg}`
    );
    setPanelMessage(
      msg
    );
    updatePanel();
    showToast(
      msg,
      faltantes.length ? "warning" : "success"
    );
    return true;
  }
  function setupPreencherTransferencia() {
    if (!appState.extensionEnabled || !isTransferenciaPage()) {
      return;
    }
    fillObservacoes();
    updatePanel();
  }
  registerControls({
    fillTransfer: fillTransferQuantities
  });

  // src/automation.js
  async function processItem(code, index, total, notFound) {
    setPanelMessage(
      `Processando ${code} (${index + 1}/${total})`
    );
    addLog(
      `▶️ Processando ${code} (${index + 1}/${total})`
    );
    updatePanel();
    const searchResult = await searchMaterial(code);
    if (searchResult === "pause") {
      return "pause";
    }
    if (searchResult === "cancel") {
      return "cancel";
    }
    if (searchResult !== true) {
      addLog("⚠️ Campo de busca indisponível ou não confirmado.");
      return "fail";
    }
    const rowResult = await waitForMaterialRow(code, ERP.timeouts.materialRow);
    if (rowResult === "pause") {
      return "pause";
    }
    if (rowResult === "cancel") {
      return "cancel";
    }
    if (!rowResult) {
      if (!notFound.includes(code)) {
        notFound.push(code);
      }
      addLog(`❌ ${code} não encontrado.`);
      const clearRes2 = await clearSearch();
      if (clearRes2 === "pause") return "pause";
      if (clearRes2 === "cancel") return "cancel";
      return "ok";
    }
    const selected = selectMaterialRow(rowResult, code);
    if (!selected) {
      if (!notFound.includes(code)) {
        notFound.push(code);
      }
      addLog(`⚠️ ${code}: não foi possível selecionar.`);
    } else {
      addLog(`✅ ${code} selecionado.`);
    }
    const clearRes = await clearSearch();
    if (clearRes === "pause") return "pause";
    if (clearRes === "cancel") return "cancel";
    return selected ? "found" : "ok";
  }
  function interrupt(state, index, total, notFound, message) {
    if (state === "pause") {
      appState.automationState = "paused";
      saveProgress(index, total, true, notFound);
      setPanelMessage(
        message || `Pausado antes do item ${index + 1}. Clique PLAY para continuar.`
      );
      addLog(
        `⏸️ Pausado antes do item ${index + 1}.`
      );
      updatePanel();
      return;
    }
    if (state === "cancel") {
      appState.automationState = "cancelled";
      saveProgress(index, total, true, notFound);
      setPanelMessage(
        `Cancelado antes do item ${index + 1}. O progresso foi mantido.`
      );
      addLog(
        `⛔ Cancelado antes do item ${index + 1}.`
      );
      updatePanel();
      return;
    }
    appState.automationState = "paused";
    saveProgress(index, total, true, notFound);
    setPanelMessage(message || "Automação pausada.");
    addLog(`⚠️ ${message || "Automação pausada."}`);
    updatePanel();
  }
  async function ensureAdicionarInsumoModal() {
    if (isAdicionarInsumoPage()) {
      const input = getAdicionarInsumoSearchInput();
      if (input)
        return "ok";
      return await waitForAdicionarInsumoModal();
    }
    if (!isTransferenciaPage()) {
      addLog("⚠️ Tela atual não é a de Transferência nem a modal de Adicionar Insumo.");
      return "fail";
    }
    const opened = await openAdicionarInsumoModal();
    if (opened !== "ok") {
      if (opened === "pause" || opened === "cancel")
        return opened;
      addLog("⚠️ Não foi possível abrir a modal de Adicionar Insumo.");
      return "fail";
    }
    return "ok";
  }
  async function runBatch() {
    const codes = getCodesFromStorage();
    const total = codes.length;
    if (!total) {
      setPanelMessage('Nenhum insumo copiado. Primeiro use "Copiar Insumos do Pedido".');
      showToast("Nenhum insumo foi copiado.", "warning");
      updatePanel();
      return;
    }
    const progress = getProgress(total);
    let index = progress.nextIndex;
    const notFound = Array.isArray(progress.notFound) ? [...progress.notFound] : [];
    let foundInBatch = 0;
    while (index < total) {
      if (appState.stopRequested) {
        interrupt("cancel", index, total, notFound);
        return;
      }
      if (appState.pauseRequested || appState.automationState === "paused") {
        interrupt("pause", index, total, notFound);
        return;
      }
      addLog(
        `📦 Procurando até ${BATCH_SIZE} itens encontrados (${total - index} restante(s) de ${total}).`
      );
      setPanelMessage(
        `Buscando itens encontrados: ${foundInBatch}/${BATCH_SIZE} (${index}/${total} processado(s)).`
      );
      updatePanel();
      const ensured = await ensureAdicionarInsumoModal();
      if (ensured === "pause") {
        interrupt("pause", index, total, notFound);
        return;
      }
      if (ensured === "cancel") {
        interrupt("cancel", index, total, notFound);
        return;
      }
      if (ensured !== "ok") {
        interrupt("fail", index, total, notFound, "Não foi possível abrir a modal de Adicionar Insumo. Automação pausada.");
        return;
      }
      while (index < total && foundInBatch < BATCH_SIZE) {
        if (appState.stopRequested) {
          interrupt("cancel", index, total, notFound);
          return;
        }
        if (appState.pauseRequested || appState.automationState === "paused") {
          interrupt("pause", index, total, notFound);
          return;
        }
        const result = await processItem(codes[index], index, total, notFound);
        if (result === "pause") {
          interrupt("pause", index, total, notFound);
          return;
        }
        if (result === "cancel") {
          interrupt("cancel", index, total, notFound);
          return;
        }
        if (result === "fail") {
          interrupt("fail", index, total, notFound, "Falha ao processar insumo. Automação pausada.");
          return;
        }
        if (result === "found") {
          foundInBatch++;
          addLog(
            `✅ Lote: ${foundInBatch}/${BATCH_SIZE} item(ns) encontrado(s).`
          );
        }
        index++;
        saveProgress(index, total, false, notFound);
        setPanelMessage(
          `Lote: ${foundInBatch}/${BATCH_SIZE} encontrado(s) — ${index}/${total} processado(s).`
        );
        updatePanel();
      }
      if (foundInBatch === 0) {
        addLog(
          "⚠️ Nenhum item encontrado. Nada para confirmar — seguindo sem clicar em ADICIONAR."
        );
        break;
      }
      if (appState.stopRequested) {
        interrupt("cancel", index, total, notFound);
        return;
      }
      if (appState.pauseRequested || appState.automationState === "paused") {
        interrupt("pause", index, total, notFound);
        return;
      }
      const batchFound = foundInBatch;
      const committed = await commitBatch();
      if (committed === "pause") {
        interrupt("pause", index, total, notFound);
        return;
      }
      if (committed === "cancel") {
        interrupt("cancel", index, total, notFound);
        return;
      }
      if (committed !== "ok") {
        interrupt("fail", index, total, notFound, "Falha ao confirmar o lote. Automação pausada.");
        return;
      }
      foundInBatch = 0;
      if (index < total) {
        const settle = await controlledSleep(400);
        if (settle === "pause") {
          interrupt("pause", index, total, notFound);
          return;
        }
        if (settle === "cancel") {
          interrupt("cancel", index, total, notFound);
          return;
        }
        setPanelMessage(`Lote confirmado (${batchFound} item(ns), ${index}/${total}). Abrindo a modal do próximo lote...`);
        addLog(`⏭️ Lote confirmado com ${batchFound} item(ns) (${index}/${total}). Voltou para Transferência — abrindo a modal do próximo lote.`);
        updatePanel();
      } else {
        addLog(`⏭️ Lote final concluído: ${batchFound} item(ns) confirmado(s) (${index}/${total}).`);
      }
    }
    appState.automationState = "completed";
    saveProgress(total, total, true, notFound);
    const msg = notFound.length ? `Concluído. ${notFound.length} item(ns) não encontrado(s).` : "Concluído! Todos os itens foram selecionados.";
    setPanelMessage(msg);
    addLog(`🏁 ${msg}`);
    updatePanel();
    showToast(msg, notFound.length ? "warning" : "success");
  }
  async function playAutomation() {
    if (!appState.extensionEnabled)
      return;
    if (appState.currentRunPromise)
      return;
    if (isPedidoAutomationPage() || appState.activeFlow === "pedido" && isPedidoPage() && !isTransferenciaPage()) {
      return playPedidoAutomation();
    }
    appState.activeFlow = "transfer";
    const codes = getCodesFromStorage();
    const total = codes.length;
    if (!total) {
      setPanelMessage(
        'Nenhum insumo copiado. Primeiro use "Copiar Insumos do Pedido".'
      );
      showToast(
        "Nenhum insumo foi copiado.",
        "warning"
      );
      updatePanel();
      return;
    }
    if (appState.stopRequested)
      appState.stopRequested = false;
    if (appState.pauseRequested)
      appState.pauseRequested = false;
    appState.automationState = "running";
    const progress = getProgress(total);
    saveProgress(progress.nextIndex, total, false, progress.notFound);
    setPanelMessage("Iniciando processamento...");
    addLog(`▶️ Continuando no item ${progress.nextIndex + 1}/${total}.`);
    updatePanel();
    appState.currentRunPromise = runBatch();
    try {
      await appState.currentRunPromise;
    } finally {
      appState.currentRunPromise = null;
    }
  }
  function pauseAutomation() {
    if (appState.activeFlow === "pedido")
      return pausePedidoAutomation();
    if (appState.activeFlow === "saida" && typeof controls.pauseSaida === "function") {
      return controls.pauseSaida();
    }
    if (appState.automationState === "running") {
      appState.pauseRequested = true;
      setPanelMessage(
        "Pausando após o item atual..."
      );
      addLog(
        "⏸️ Solicitação de pausa recebida."
      );
      return;
    }
    if (appState.automationState === "paused") {
      appState.automationState = "paused";
      setPanelMessage(
        "Automação pausada. Clique PLAY para continuar."
      );
      updatePanel();
    }
  }
  function cancelAutomation() {
    if (appState.activeFlow === "pedido")
      return cancelPedidoAutomation();
    if (appState.activeFlow === "saida" && typeof controls.cancelSaida === "function") {
      return controls.cancelSaida();
    }
    appState.stopRequested = true;
    appState.pauseRequested = false;
    const total = getCodesFromStorage().length;
    const progress = getProgress(total);
    saveProgress(
      progress.nextIndex,
      total,
      true,
      progress.notFound
    );
    appState.automationState = "cancelled";
    setPanelMessage(
      "Automação cancelada. O progresso foi mantido. PLAY continua de onde parou."
    );
    addLog(
      "⛔ Automação cancelada. Progresso mantido."
    );
    updatePanel();
  }
  function restartAutomation() {
    if (appState.activeFlow === "pedido")
      return restartPedidoAutomation();
    if (appState.activeFlow === "saida" && typeof controls.restartSaida === "function") {
      return controls.restartSaida();
    }
    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.currentRunPromise = null;
    const total = getCodesFromStorage().length;
    resetProgress(total);
    appState.automationState = "idle";
    setPanelMessage(
      "Progresso zerado. Clique PLAY para começar novamente."
    );
    addLog(
      "🔄 Progresso reiniciado."
    );
    updatePanel();
  }
  registerControls({
    play: playAutomation,
    pause: pauseAutomation,
    cancel: cancelAutomation,
    restart: restartAutomation
  });

  // src/saida.js
  var SAIDA_SELECTORS = {
    batchSize: 10,
    dialog: [
      '[role="dialog"]',
      '[aria-modal="true"]',
      ".MuiDialog-paper",
      ".MuiDialog-container",
      ".modal",
      ".modal-dialog",
      ".modal-content",
      ".modal-body",
      ".popup",
      ".drawer"
    ],
    searchInput: [
      "input#keyword",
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
      "button",
      "a",
      '[role="button"]',
      'input[type="button"]'
    ],
    openTexts: [
      "saída mensal",
      "saida mensal",
      "saída de insumos",
      "saida de insumos",
      "dar baixa",
      "baixa de estoque",
      "baixa mensal",
      "saída",
      "saida"
    ],
    rowSelector: 'table tr, [role="row"]',
    checkboxSelector: 'input[type="checkbox"], [role="checkbox"], .MuiCheckbox-root input',
    checkboxSelectors: [
      'input[type="checkbox"]',
      '[role="checkbox"]',
      ".MuiCheckbox-root input"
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
      "button",
      '[role="button"]',
      'input[type="button"]',
      'input[type="submit"]'
    ],
    confirmTexts: [
      "adicionar",
      "confirmar",
      "salvar",
      "dar baixa",
      "baixa",
      "registrar",
      "lançar",
      "lancar",
      "finalizar"
    ],
    carregarMaisTexts: [
      "carregar mais",
      "carregar mais",
      "mostrar mais",
      "ver mais",
      "load more"
    ],
    fillInputSelector: [
      'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="search"])',
      "textarea"
    ]
  };
  function configureSaidaSelectors(overrides) {
    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides))
      return SAIDA_SELECTORS;
    Object.keys(overrides).forEach((key) => {
      const value = overrides[key];
      if (value === void 0)
        return;
      if (Array.isArray(value)) {
        SAIDA_SELECTORS[key] = value.slice();
        return;
      }
      if (value && typeof value === "object") {
        SAIDA_SELECTORS[key] = {
          ...SAIDA_SELECTORS[key] || {},
          ...value
        };
        return;
      }
      SAIDA_SELECTORS[key] = value;
    });
    return SAIDA_SELECTORS;
  }
  if (typeof window !== "undefined") {
    window.MC_SAIDA_SELECTORS = SAIDA_SELECTORS;
    window.configureSaidaSelectors = configureSaidaSelectors;
  }
  function queryAll(selectorOrList, root) {
    const scope = root || document;
    if (!scope || typeof scope.querySelectorAll !== "function")
      return [];
    const selectors = Array.isArray(selectorOrList) ? selectorOrList : [selectorOrList];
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
  function getButtonText2(element) {
    return cleanText(
      element?.innerText || element?.textContent || element?.value || ""
    ).toLowerCase();
  }
  function normalizeSaidaCode(value) {
    const mat = normalizeMatCode(value);
    if (mat)
      return mat;
    const cleaned = cleanText(value).toUpperCase();
    if (!cleaned)
      return null;
    return /^[A-Z0-9][A-Z0-9._\/-]{2,}$/.test(cleaned) ? cleaned : null;
  }
  function extractFirstCode(text) {
    const mat = normalizeMatCode(text);
    if (mat)
      return mat;
    const match = String(text || "").toUpperCase().match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/);
    return match ? normalizeSaidaCode(match[0]) : null;
  }
  function getVisibleSearchInput(root) {
    return queryAll(SAIDA_SELECTORS.searchInput, root).filter(isReallyVisible).filter(isElementEnabled)[0] || null;
  }
  function getVisibleDialogs() {
    const dialogs = [];
    for (const element of queryAll(SAIDA_SELECTORS.dialog)) {
      if (typeof document !== "undefined" && (element === document.body || element === document.documentElement)) {
        continue;
      }
      if (!isReallyVisible(element))
        continue;
      if (!dialogs.includes(element))
        dialogs.push(element);
    }
    return dialogs;
  }
  function getSaidaDialog() {
    const dialogs = getVisibleDialogs();
    for (let i = dialogs.length - 1; i >= 0; i--) {
      if (getVisibleSearchInput(dialogs[i]))
        return dialogs[i];
    }
    return null;
  }
  function getSaidaScope() {
    const dialog = getSaidaDialog();
    if (dialog)
      return dialog;
    if (isTransferenciaPage())
      return null;
    if (getVisibleSearchInput(document))
      return document;
    return null;
  }
  function isOwnUiElement(element) {
    try {
      return !!element?.closest?.(".mc-automation-ui");
    } catch (e) {
      return false;
    }
  }
  function findSaidaOpenButton(scope) {
    const root = scope || document;
    const candidates = queryAll(SAIDA_SELECTORS.openButtonSelectors, root).filter(isReallyVisible).filter(isElementEnabled).filter((el) => !isOwnUiElement(el));
    return candidates.find((element) => {
      const text = getButtonText2(element);
      if (!text)
        return false;
      return SAIDA_SELECTORS.openTexts.some(
        (term) => text === term || text.startsWith(`${term} `) || text.includes(term)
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
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(200);
      if (state !== "ok")
        return state;
      if (getSaidaScope() || isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
        return "ok";
    }
    return getSaidaScope() || isAdicionarInsumoPage() && getAdicionarInsumoSearchInput() ? "ok" : "fail";
  }
  function clickOpenButton(button, label) {
    if (!button)
      return false;
    const clicked = clickElement(button);
    if (clicked) {
      addSaidaLog(
        `➕ Abrindo a modal de insumos para a saída (${label || getButtonText2(button) || "botão"}).`
      );
    }
    return clicked;
  }
  async function ensureSaidaSearchArea() {
    if (getSaidaScope() || isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
      return "ok";
    if (isTransferenciaPage() && !(findSaidaOpenButton() || getAdicionarInsumoButton())) {
      return "fail";
    }
    const start2 = Date.now();
    let clicks = 0;
    while (Date.now() - start2 < ERP.timeouts.modalOpen) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused")
        return "pause";
      if (getSaidaScope() || isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
        return "ok";
      let button = findSaidaOpenButton();
      if (button && getAdicionarInsumoModal()?.contains?.(button)) {
        button = null;
      }
      if (!button)
        button = getAdicionarInsumoButton();
      if (!button) {
        const st = await controlledSleep(250);
        if (st !== "ok")
          return st;
        continue;
      }
      if (!isElementEnabled(button)) {
        const st = await controlledSleep(250);
        if (st !== "ok")
          return st;
        continue;
      }
      clicks++;
      if (!clickOpenButton(button, getButtonText2(button)))
        return "fail";
      const opened = await waitForSaidaModalOpen(
        Math.max(1500, ERP.timeouts.modalOpen - (Date.now() - start2))
      );
      if (opened === "pause" || opened === "cancel")
        return opened;
      if (opened === "ok")
        return "ok";
    }
    addSaidaLog(
      "⚠️ Não foi possível abrir a modal de insumos para a saída."
    );
    return getSaidaScope() ? "ok" : "fail";
  }
  function checkboxChecked(checkbox) {
    if (typeof checkbox?.checked === "boolean")
      return checkbox.checked;
    return checkbox?.getAttribute?.("aria-checked") === "true";
  }
  var SAIDA_SETTLE_MS = 100;
  var SAIDA_MARK_VERIFY_MS = 1500;
  async function waitSaidaCheckbox(checkbox, timeout) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      await controlledSleep(SAIDA_SETTLE_MS);
      if (checkboxChecked(checkbox))
        return true;
    }
    return checkboxChecked(checkbox);
  }
  async function markSaidaRow(row, code, quantity) {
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
        new Event("change", { bubbles: true })
      );
    } catch (e) {
    }
    const confirmed = checkboxChecked(checkbox) || await waitSaidaCheckbox(checkbox, SAIDA_MARK_VERIFY_MS);
    if (!confirmed)
      return false;
    if (quantity !== void 0 && quantity !== null && String(quantity) !== "") {
      try {
        const input = findSaidaQuantityInput(null, row);
        if (input) {
          setInputValue(input, quantity);
          addSaidaLog(
            `✍️ ${code}: quantidade ${quantity}.`
          );
        }
      } catch (e) {
      }
    }
    return true;
  }
  var MAX_SESSIONS = 500;
  var MAX_LOAD_CLICKS = 400;
  var MAX_SCAN_ROUNDS = 300;
  function normalizeSaidaRowCode(value) {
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
  function extractSaidaRowCode(row) {
    if (!row)
      return null;
    for (const cell of Array.from(row.children || [])) {
      if (isOwnUiElement(cell))
        continue;
      const code = normalizeSaidaRowCode(
        cell?.innerText || cell?.textContent || ""
      );
      if (code)
        return code;
    }
    const match = String(
      row.innerText || row.textContent || ""
    ).toUpperCase().match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/);
    return match ? normalizeSaidaCode(match[0]) : null;
  }
  function findSaidaCarregarMaisButton(scope) {
    const root = scope || document;
    const candidates = queryAll(SAIDA_SELECTORS.openButtonSelectors, root).filter(isReallyVisible).filter(isElementEnabled).filter((el) => !isOwnUiElement(el));
    return candidates.find((element) => {
      const text = getButtonText2(element);
      if (!text)
        return false;
      return SAIDA_SELECTORS.carregarMaisTexts.some(
        (term) => text === term || text.includes(term)
      );
    }) || null;
  }
  function countSaidaModalRows(modal) {
    return queryAll(SAIDA_SELECTORS.rowSelector, modal).filter((row) => row.children && row.children.length > 1).length;
  }
  async function waitForSaidaRowsGrowth(modal, previousCount, timeout = 4e3) {
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(250);
      if (state !== "ok")
        return state;
      if (countSaidaModalRows(modal) > previousCount)
        return "ok";
    }
    return countSaidaModalRows(modal) > previousCount ? "ok" : "fail";
  }
  var SAIDA_MAX_MARK_ATTEMPTS = 2;
  async function markSaidaRowsInScope(scope, limit, marker, pendingSet) {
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
      marker.attempts = /* @__PURE__ */ new Map();
    if (!marker.warned)
      marker.warned = /* @__PURE__ */ new Set();
    const rows = queryAll(SAIDA_SELECTORS.rowSelector, scope).filter((row) => row.children && row.children.length > 1);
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
      const quantity = marker.items?.[code]?.quantity;
      if (await markSaidaRow(row, code, quantity)) {
        marker.attempts.delete(code);
        marker.sessionMarked.add(code);
        result.marked++;
        addSaidaLog(
          `✅ ${code} marcado (lote: ${marker.sessionMarked.size}${quantity ? `, qtd. ${quantity}` : ""}).`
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
  function getSaidaConfirmButton(modal) {
    const counted = getAdicionarButton();
    if (counted && (!modal || modal.contains?.(counted)))
      return counted;
    const candidates = queryAll(SAIDA_SELECTORS.confirmButtonSelectors, modal).filter(isReallyVisible).filter(isElementEnabled).filter((el) => !isOwnUiElement(el)).filter((element) => {
      const text = getButtonText2(element);
      return SAIDA_SELECTORS.confirmTexts.some(
        (term) => text === term || text.startsWith(`${term} `) || text.startsWith(`${term}(`) || text.startsWith(`${term} (`)
      );
    });
    return candidates[candidates.length - 1] || null;
  }
  async function waitForSaidaModalClose(timeout = ERP.timeouts.modalClose) {
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(250);
      if (state !== "ok")
        return state;
      if (!isAdicionarInsumoPage() && !getSaidaDialog())
        return "ok";
    }
    return !isAdicionarInsumoPage() && !getSaidaDialog() ? "ok" : "fail";
  }
  async function commitSaidaBatch(codes) {
    if (!codes.length)
      return "ok";
    const modal = getAdicionarInsumoModal() || getSaidaDialog();
    if (!modal) {
      addSaidaLog(
        "⚠️ A modal não está aberta para confirmar o lote da saída."
      );
      return "fail";
    }
    const button = getSaidaConfirmButton(modal);
    if (!button) {
      addSaidaLog(
        '⚠️ Botão de confirmação ("Adicionar"/"Confirmar") não encontrado para o lote da saída.'
      );
      return "fail";
    }
    const label = getButtonText2(button);
    const clicked = clickElement(button);
    if (!clicked) {
      addSaidaLog(
        "⚠️ Não foi possível clicar no botão de confirmação da saída."
      );
      return "fail";
    }
    addSaidaLog(
      `✅ Confirmando o lote da saída com ${codes.length} item(ns)${label ? ` (${label})` : ""}.`
    );
    const closed = await waitForSaidaModalClose();
    if (closed === "pause" || closed === "cancel")
      return closed;
    if (closed !== "ok") {
      addSaidaLog(
        "⚠️ A modal não fechou após a confirmação. Confirme manualmente e clique INICIAR SAÍDA para continuar."
      );
      return "fail";
    }
    const state = getSaidaState();
    saveSaidaState({
      added: [
        ...state.added,
        ...codes.filter((code) => !state.added.includes(code))
      ],
      batches: state.batches + 1
    });
    updatePanel();
    return "ok";
  }
  async function processSaidaSession(pendingSet, batchSize) {
    const modal = getAdicionarInsumoModal() || getSaidaDialog();
    if (!modal) {
      addSaidaLog(
        "⚠️ Modal de insumos não está aberta para marcar o lote da saída."
      );
      return { status: "fail", codes: [], more: false };
    }
    const marker = {
      sessionMarked: /* @__PURE__ */ new Set(),
      items: getSaidaItemsFromStorage(),
      attempts: /* @__PURE__ */ new Map(),
      warned: /* @__PURE__ */ new Set()
    };
    let loadClicks = 0;
    addSaidaLog(
      `🔁 Saída: marcando o lote (0/${batchSize}) — ${pendingSet.size} item(ns) pendente(s).`
    );
    updatePanel();
    for (let round = 0; round < MAX_SCAN_ROUNDS; round++) {
      if (appState.stopRequested)
        return { status: "cancel", codes: [], more: false };
      if (appState.pauseRequested || appState.automationState === "paused")
        return { status: "pause", codes: [], more: false };
      const scan = await markSaidaRowsInScope(
        modal,
        batchSize - marker.sessionMarked.size,
        marker,
        pendingSet
      );
      if (marker.sessionMarked.size >= batchSize) {
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: !!findSaidaCarregarMaisButton(modal)
        };
      }
      if (scan.pending > 0) {
        await controlledSleep(300);
        continue;
      }
      const loadButton = findSaidaCarregarMaisButton(modal);
      if (!loadButton) {
        if (marker.sessionMarked.size === 0 && round === 0) {
          addSaidaLog(
            "ℹ️ Nenhum item pendente marcável nesta página da modal de saída."
          );
        }
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: false
        };
      }
      if (loadClicks >= MAX_LOAD_CLICKS) {
        addSaidaLog(
          '⚠️ Limite de cliques em "Carregar mais" atingido. Encerrando a sessão.'
        );
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: false
        };
      }
      const previousCount = countSaidaModalRows(modal);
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
      if (grown === "pause" || grown === "cancel")
        return { status: grown, codes: [], more: false };
      if (grown !== "ok") {
        addSaidaLog(
          '⚠️ "Carregar mais" não trouxe novas linhas — fechando o lote com o que já foi marcado.'
        );
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: !!findSaidaCarregarMaisButton(modal)
        };
      }
    }
    return {
      status: "ok",
      codes: Array.from(marker.sessionMarked),
      more: !!findSaidaCarregarMaisButton(modal)
    };
  }
  function interruptSaida(kind, message) {
    appState.activeFlow = "saida";
    const total = getSaidaCodesFromStorage().length;
    const added = getSaidaState().added.length;
    if (kind === "pause") {
      appState.automationState = "paused";
      saveSaidaProgress(Math.min(total, added), total, true, []);
      const finalMessage2 = message || "Saída pausada. Clique INICIAR SAÍDA para continuar.";
      setSaidaMessage(finalMessage2);
      addSaidaLog(`⏸️ ${finalMessage2}`);
      updatePanel();
      return;
    }
    if (kind === "cancel") {
      appState.automationState = "cancelled";
      saveSaidaProgress(Math.min(total, added), total, true, []);
      const finalMessage2 = message || "Saída cancelada. O progresso foi mantido.";
      setSaidaMessage(finalMessage2);
      addSaidaLog(`⛔ ${finalMessage2}`);
      updatePanel();
      return;
    }
    appState.automationState = "paused";
    saveSaidaProgress(Math.min(total, added), total, true, []);
    const finalMessage = message || "Saída mensal pausada por falha.";
    setSaidaMessage(finalMessage);
    addSaidaLog(`⚠️ ${finalMessage}`);
    updatePanel();
  }
  function finishSaida(notFound) {
    const codes = getSaidaCodesFromStorage();
    const total = codes.length;
    const state = getSaidaState();
    const addedSet = new Set(state.added);
    const added = codes.filter((code) => addedSet.has(code)).length;
    appState.automationState = "completed";
    saveSaidaProgress(total, total, true, notFound);
    const message = notFound.length ? `Saída: ${added} item(ns) adicionado(s). ${notFound.length} não encontrado(s): ${notFound.join(", ")}.` : `Saída concluída! ${added} item(ns) adicionado(s).`;
    setSaidaMessage(message);
    addSaidaLog(`🏁 ${message}`);
    updatePanel();
    showToast(
      message,
      notFound.length ? "warning" : "success"
    );
  }
  async function runSaidaBatch() {
    const codes = getSaidaCodesFromStorage();
    const total = codes.length;
    if (!total) {
      setSaidaMessage("Nenhum item carregado para saída.");
      updatePanel();
      return;
    }
    const batchSize = Number(SAIDA_SELECTORS.batchSize) || Number(BATCH_SIZE) || 10;
    setSaidaMessage(
      "Saída: marcando e adicionando os itens carregados em lotes..."
    );
    addSaidaLog(
      `▶️ Saída: iniciando a marcação da lista (${total} item(ns), lotes de ${batchSize}).`
    );
    updatePanel();
    for (let session = 1; session <= MAX_SESSIONS; session++) {
      if (appState.stopRequested) {
        interruptSaida("cancel");
        return;
      }
      if (appState.pauseRequested || appState.automationState === "paused") {
        interruptSaida("pause");
        return;
      }
      const state = getSaidaState();
      const addedSet = new Set(state.added);
      const pending = codes.filter((code) => !addedSet.has(code));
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
      if (ensured === "pause") {
        interruptSaida("pause");
        return;
      }
      if (ensured === "cancel") {
        interruptSaida("cancel");
        return;
      }
      if (ensured !== "ok") {
        interruptSaida(
          "fail",
          "Não foi possível abrir a modal de insumos da saída. Abra a tela e clique INICIAR SAÍDA para continuar."
        );
        return;
      }
      const result = await processSaidaSession(new Set(pending), batchSize);
      if (result.status === "pause") {
        interruptSaida("pause");
        return;
      }
      if (result.status === "cancel") {
        interruptSaida("cancel");
        return;
      }
      if (result.status === "fail") {
        interruptSaida(
          "fail",
          "Falha ao marcar itens na modal da saída. Automação pausada."
        );
        return;
      }
      if (!result.codes.length && !result.more) {
        finishSaida(pending);
        return;
      }
      if (!result.codes.length) {
        const settle = await controlledSleep(500);
        if (settle !== "ok") {
          interruptSaida(settle);
          return;
        }
        continue;
      }
      const committed = await commitSaidaBatch(result.codes);
      if (committed === "pause") {
        interruptSaida("pause");
        return;
      }
      if (committed === "cancel") {
        interruptSaida("cancel");
        return;
      }
      if (committed !== "ok") {
        interruptSaida(
          "fail",
          "Falha ao confirmar o lote da saída. Confira a tela e clique INICIAR SAÍDA para continuar."
        );
        return;
      }
      const overall = getSaidaState().added.length;
      setSaidaMessage(
        `Lote confirmado (${result.codes.length} item(ns), ${overall}/${total} no total). Preparando o próximo lote...`
      );
      addSaidaLog(
        `⏭️ Lote de saída confirmado com ${result.codes.length} item(ns) — ${overall}/${total} adicionado(s).`
      );
      updatePanel();
      if (result.more) {
        const settle = await controlledSleep(500);
        if (settle === "pause" || settle === "cancel") {
          interruptSaida(settle);
          return;
        }
      }
    }
    interruptSaida(
      "fail",
      "Limite de sessões da saída atingido. Confira a tela e clique INICIAR SAÍDA para continuar."
    );
  }
  async function playSaidaAutomation() {
    if (!appState.extensionEnabled)
      return;
    if (appState.currentRunPromise) {
      showToast(
        "Já existe uma automação em execução. Aguarde ou cancele antes de iniciar outra.",
        "warning"
      );
      return;
    }
    const codes = getSaidaCodesFromStorage();
    const total = codes.length;
    if (!total) {
      const message = "Nenhum item carregado para saída. Cole ou carregue a lista primeiro.";
      setSaidaMessage(message);
      showToast(message, "warning");
      updatePanel();
      return;
    }
    if (appState.stopRequested)
      appState.stopRequested = false;
    if (appState.pauseRequested)
      appState.pauseRequested = false;
    appState.activeFlow = "saida";
    appState.automationState = "running";
    const added = getSaidaState().added.length;
    saveSaidaProgress(
      Math.min(total, added),
      total,
      false,
      []
    );
    setSaidaMessage(
      added > 0 ? `Iniciando saída no item ${added + 1} de ${total} (retomando o que já foi adicionado)...` : `Iniciando saída mensal (${total} item(ns))...`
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
  function pauseSaidaAutomation() {
    if (appState.activeFlow !== "saida")
      return;
    if (appState.automationState === "running") {
      appState.pauseRequested = true;
      setSaidaMessage("Pausando após o item atual...");
      addSaidaLog("⏸️ Solicitação de pausa da saída recebida.");
      updatePanel();
      return;
    }
    if (appState.automationState === "paused") {
      setSaidaMessage(
        "Saída pausada. Clique INICIAR SAÍDA para continuar."
      );
      updatePanel();
    }
  }
  function cancelSaidaAutomation() {
    appState.activeFlow = "saida";
    appState.stopRequested = true;
    appState.pauseRequested = false;
    const total = getSaidaCodesFromStorage().length;
    const progress = getSaidaProgress(total);
    saveSaidaProgress(
      progress.nextIndex,
      total,
      true,
      progress.notFound
    );
    appState.automationState = "cancelled";
    const message = "Saída cancelada. O progresso foi mantido.";
    setSaidaMessage(message);
    addSaidaLog(`⛔ ${message}`);
    updatePanel();
  }
  function restartSaidaAutomation() {
    appState.activeFlow = "saida";
    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.currentRunPromise = null;
    const total = getSaidaCodesFromStorage().length;
    resetSaidaProgress(total);
    resetSaidaAdded();
    appState.automationState = "idle";
    const message = `Controle da saída zerado (${total} item(ns)). Clique INICIAR SAÍDA para começar novamente.`;
    setSaidaMessage(message);
    addSaidaLog(`🔄 ${message}`);
    updatePanel();
  }
  function clearSaidaAutomation() {
    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.automationState = "idle";
    appState.activeFlow = "saida";
    clearSaidaData();
    resetSaidaAdded();
    const message = "Lista de saída limpa.";
    setSaidaMessage(message);
    addSaidaLog(`🗑️ ${message}`);
    updatePanel();
  }
  function parseSaidaText(text) {
    const raw = String(text ?? "").trim();
    if (!raw)
      return { items: {}, ignored: 0 };
    const payload = parseClipboardPayload(raw);
    if (payload)
      return { items: payload.items, ignored: 0 };
    if (/^[\[{]/.test(raw)) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const source = parsed.items && typeof parsed.items === "object" && !Array.isArray(parsed.items) ? parsed.items : parsed;
          const items2 = {};
          Object.keys(source).forEach((key) => {
            if (key === "metadata" || key === "source" || key === "timestamp") {
              return;
            }
            const value = source[key];
            const code = normalizeSaidaCode(
              value && typeof value === "object" ? value.code || key : key
            );
            const rawQuantity = value && typeof value === "object" ? value.quantity ?? "" : value ?? "";
            const quantity = parseQuantity(rawQuantity) || cleanText(rawQuantity);
            if (!code || !quantity)
              return;
            items2[code] = { code, quantity };
          });
          return { items: items2, ignored: 0 };
        }
      } catch (e) {
      }
    }
    const items = {};
    let ignored = 0;
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || line.startsWith("//")) {
        continue;
      }
      const code = extractFirstCode(line);
      if (!code) {
        ignored++;
        continue;
      }
      const match = line.match(/\bMAT\s*[-_]?\s*\d+\b/i) || line.match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/i);
      const remainder = match ? line.slice(match.index + match[0].length) : line;
      const quantity = parseQuantity(remainder);
      if (!quantity) {
        ignored++;
        continue;
      }
      items[code] = { code, quantity };
    }
    return { items, ignored };
  }
  function loadSaidaItemsFromText(text) {
    if (appState.currentRunPromise) {
      const message2 = "Pare a automação atual antes de carregar uma nova lista de saída.";
      setSaidaMessage(message2);
      showToast(message2, "warning");
      return 0;
    }
    const { items, ignored } = parseSaidaText(text);
    const count = saveSaidaItems(items);
    if (!count) {
      const message2 = 'Nenhum item válido encontrado. Use linhas como "MAT001; 5".';
      setSaidaMessage(message2);
      addSaidaLog(`⚠️ ${message2}`);
      showToast(message2, "warning");
      updatePanel();
      return 0;
    }
    resetSaidaAdded();
    appState.activeFlow = "saida";
    appState.automationState = "idle";
    appState.stopRequested = false;
    appState.pauseRequested = false;
    const message = ignored > 0 ? `${count} item(ns) carregado(s) para saída — ${ignored} linha(s) ignorada(s).` : `${count} item(ns) carregado(s) para saída.`;
    setSaidaMessage(message);
    addSaidaLog(`✅ ${message}`);
    showToast(message, "success");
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

  // src/deposito.js
  var DEPOSITO_SELECTORS = {
    batchSize: 10,
    buttonSelector: [
      "button",
      "a",
      '[role="button"]',
      'input[type="button"]',
      'input[type="submit"]'
    ],
    carregarMaisTexts: [
      "carregar mais",
      "carregar mais",
      "carregar +",
      "carregar+",
      "carregue mais",
      "carregue mais",
      "carregue +",
      "carregue+",
      "carregue + itens",
      "mostrar mais",
      "ver mais",
      "load more"
    ],
    /*
     * O ERP tambem renderiza "Carregar [+]" com o "+" como
     * ICONE SVG (AddIcon): o texto visivel do botao fica
     * apenas "carregar". Match EXATO — "Carregar arquivo"
     * e afins nao podem casar.
     */
    carregarMaisExactTexts: [
      "carregar",
      "carregue",
      "carrega"
    ],
    rowSelector: 'table tr, [role="row"]',
    checkboxSelector: [
      'input[type="checkbox"]',
      '[role="checkbox"]',
      ".MuiCheckbox-root input"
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
      "textarea"
    ],
    stockCellSelectors: [
      "[data-mc-stock]",
      "[data-mc-estoque]"
    ],
    stockHeaderPattern: "estoque|saldo|dispon"
  };
  function configureDepositoSelectors(overrides) {
    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides))
      return DEPOSITO_SELECTORS;
    Object.keys(overrides).forEach((key) => {
      const value = overrides[key];
      if (value === void 0)
        return;
      if (Array.isArray(value)) {
        DEPOSITO_SELECTORS[key] = value.slice();
        return;
      }
      if (value && typeof value === "object") {
        DEPOSITO_SELECTORS[key] = {
          ...DEPOSITO_SELECTORS[key] || {},
          ...value
        };
        return;
      }
      DEPOSITO_SELECTORS[key] = value;
    });
    return DEPOSITO_SELECTORS;
  }
  if (typeof window !== "undefined") {
    window.MC_DEPOSITO_SELECTORS = DEPOSITO_SELECTORS;
    window.configureDepositoSelectors = configureDepositoSelectors;
  }
  var DEPOSITO_PERCENTS2 = [10, 25, 50, 75];
  var MAX_SESSIONS2 = 500;
  var MAX_LOAD_CLICKS2 = 400;
  var MAX_SCAN_ROUNDS2 = 300;
  var ROUND_GAP_MS = 400;
  var CARREGAR_SETTLE_MS = 700;
  var LIST_LOAD_GAP_MS = 600;
  var MAX_LIST_LOAD_CLICKS = 100;
  function queryAll2(selectorOrList, root) {
    const scope = root || document;
    if (!scope || typeof scope.querySelectorAll !== "function")
      return [];
    const selectors = Array.isArray(selectorOrList) ? selectorOrList : [selectorOrList];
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
  function getButtonText3(element) {
    return cleanText(
      element?.innerText || element?.textContent || element?.value || ""
    ).toLowerCase();
  }
  function isOwnUiElement2(element) {
    try {
      return !!element?.closest?.(".mc-automation-ui");
    } catch (e) {
      return false;
    }
  }
  function fmtNumber(value) {
    return String(value ?? "").replace(".", ",");
  }
  function normalizeDepositoCode(value) {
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
  function extractDepositoRowCode(row) {
    if (!row)
      return null;
    for (const cell of Array.from(row.children || [])) {
      const code = normalizeDepositoCode(
        cell?.innerText || cell?.textContent || ""
      );
      if (code)
        return code;
    }
    const match = String(
      row.innerText || row.textContent || ""
    ).toUpperCase().match(/\b[A-Z]{2,}[A-Z0-9._\/-]*\d[A-Z0-9._\/-]*\b/);
    return match ? normalizeDepositoCode(match[0]) : null;
  }
  function computeDepositoQuantity(stock, percent) {
    const stockNumber = Number(stock);
    const percentNumber = Number(percent);
    if (!Number.isFinite(stockNumber) || !Number.isFinite(percentNumber) || stockNumber <= 0 || percentNumber <= 0) {
      return null;
    }
    const quantized = Math.round(stockNumber * 1e6);
    return Math.floor(
      quantized * percentNumber / 1e8
    );
  }
  function buildStockHeaderPattern() {
    try {
      return new RegExp(
        String(DEPOSITO_SELECTORS.stockHeaderPattern || ""),
        "i"
      );
    } catch (e) {
      return /estoque|saldo|dispon/i;
    }
  }
  function findStockColumnIndex(table) {
    if (!table || typeof table.querySelectorAll !== "function")
      return -1;
    const headers = Array.from(
      table.querySelectorAll("thead th")
    );
    if (!headers.length)
      return -1;
    const pattern = buildStockHeaderPattern();
    for (let i = 0; i < headers.length; i++) {
      const text = cleanText(
        headers[i]?.innerText || headers[i]?.textContent || ""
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
      if (inputIndex < 0 && typeof cell.querySelector === "function" && cell.querySelector('input:not([type="checkbox"]):not([type="hidden"]), textarea')) {
        inputIndex = index;
      }
      const text = cleanText(
        cell?.innerText || cell?.textContent || ""
      ).replace(/\s/g, "");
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
    const before = inputIndex >= 0 ? numeric.filter((entry) => entry.index < inputIndex) : numeric;
    const pool = before.length ? before : numeric;
    return pool[pool.length - 1].cell;
  }
  function toStockNumber(value) {
    const parsed = parseQuantity(value);
    if (parsed === null || parsed === void 0)
      return null;
    const number = Number(parsed);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }
  function readStockFromRow(row) {
    if (!row)
      return null;
    try {
      const hook = row?.dataset?.mcStockQuantity;
      if (hook !== void 0 && hook !== null && String(hook) !== "") {
        const hooked = toStockNumber(hook);
        if (hooked !== null)
          return hooked;
      }
    } catch (e) {
    }
    for (const selector of DEPOSITO_SELECTORS.stockCellSelectors) {
      try {
        const cell2 = row.querySelector?.(selector);
        if (!cell2)
          continue;
        const value = toStockNumber(cell2.innerText || cell2.textContent || "");
        if (value !== null)
          return value;
      } catch (e) {
      }
    }
    const table = row.closest?.("table");
    if (table) {
      const index = findStockColumnIndex(table);
      if (index >= 0) {
        const cells = Array.from(row.children || []);
        const value = toStockNumber(
          cells[index]?.innerText || cells[index]?.textContent || ""
        );
        if (value !== null)
          return value;
      }
    }
    try {
      const text = row?.innerText || row?.textContent || "";
      const match = String(text).match(/(?:estoque|saldo|dispon)[^0-9-]{0,16}([+-]?\d+(?:[.,]\d+)?)/i);
      if (match) {
        const value = toStockNumber(match[1]);
        if (value !== null)
          return value;
      }
    } catch (e) {
    }
    const cell = findStockCellFallback(row);
    if (cell) {
      const value = toStockNumber(
        cell.innerText || cell.textContent || ""
      );
      if (value !== null)
        return value;
    }
    return null;
  }
  var CARREGAR_MAIS_TERMS = /carreg\w{0,5}\s*(?:mais|itens|\+)/i;
  function matchesCarregarMais(element, text) {
    if (!text)
      return false;
    if (CARREGAR_MAIS_TERMS.test(text))
      return true;
    if (DEPOSITO_SELECTORS.carregarMaisTexts.some(
      (term) => text === term || text.includes(term)
    ))
      return true;
    if (DEPOSITO_SELECTORS.carregarMaisExactTexts.includes(text))
      return true;
    return Boolean(
      /^carreg/.test(text) && element?.querySelector?.('svg[data-testid="AddIcon"]')
    );
  }
  function findCarregarMaisButton(scope, excludeDialogs = false) {
    const root = scope || document;
    const candidates = queryAll2(DEPOSITO_SELECTORS.buttonSelector, root).filter(isReallyVisible).filter(isElementEnabled).filter((el) => !isOwnUiElement2(el)).filter((el) => !excludeDialogs || !isInsideDialogContainer(el));
    return candidates.find(
      (element) => matchesCarregarMais(element, getButtonText3(element))
    ) || null;
  }
  function getExitListLoadButtonState() {
    const modal = getAdicionarInsumoModal();
    const candidates = queryAll2(DEPOSITO_SELECTORS.buttonSelector, document).filter(isReallyVisible).filter((el) => !isOwnUiElement2(el)).filter((el) => !modal || !modal.contains(el)).filter(
      (element) => matchesCarregarMais(element, getButtonText3(element))
    );
    const outsideDialogs = candidates.filter((el) => !isInsideDialogContainer(el));
    const pool = outsideDialogs.length ? outsideDialogs : candidates;
    const button = pool[0] || null;
    if (!button)
      return { button: null, enabled: false };
    return {
      button,
      enabled: isElementEnabled(button)
    };
  }
  function countExitListRows() {
    const modal = getAdicionarInsumoModal();
    return queryAll2(DEPOSITO_SELECTORS.rowSelector, document).filter((row) => row.children && row.children.length > 1).filter((row) => !modal || !modal.contains(row)).length;
  }
  function collectExitListCodes() {
    const modal = getAdicionarInsumoModal();
    const codes = /* @__PURE__ */ new Set();
    for (const row of queryAll2(DEPOSITO_SELECTORS.rowSelector, document).filter((row2) => row2.children && row2.children.length > 1).filter(isReallyVisible).filter((row2) => !modal || !modal.contains(row2))) {
      if (!findDepositoQuantityInput(row))
        continue;
      const code = extractDepositoRowCode(row);
      if (code)
        codes.add(code);
    }
    return codes;
  }
  async function waitForExitListGrowth(previousCount, timeout = 8e3) {
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(300);
      if (state !== "ok")
        return state;
      if (countExitListRows() > previousCount)
        return "ok";
    }
    return countExitListRows() > previousCount ? "ok" : "fail";
  }
  function isExitListLoadBlocked() {
    const { button, enabled } = getExitListLoadButtonState();
    return button && !enabled;
  }
  async function clickExitListLoadButton(index) {
    const { button } = getExitListLoadButtonState();
    try {
      appState.suppressHooks = true;
      button.click();
    } catch (e) {
      addDepositoLog(
        '⚠️ Não foi possível clicar em "Carregar +" na lista.'
      );
      return "fail";
    } finally {
      appState.suppressHooks = false;
    }
    if (index)
      addDepositoLog(
        `⤵️ Carregando mais itens da lista (${index})...`
      );
    return "ok";
  }
  async function ensureExitListLoaded() {
    let staleClicks = 0;
    for (let i = 0; i < MAX_LIST_LOAD_CLICKS; i++) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused")
        return "pause";
      if (isExitListLoadBlocked()) {
        addDepositoLog(
          '🧾 Botão "Carregar +" desabilitado — a lista inteira está na tela.'
        );
        return "ok";
      }
      const { button } = getExitListLoadButtonState();
      if (!button) {
        addDepositoLog(
          '🧾 Nenhum botão "Carregar +" na lista — a lista inteira já está na tela.'
        );
        return "ok";
      }
      const previousCount = countExitListRows();
      const clicked = await clickExitListLoadButton(i + 1);
      if (clicked !== "ok")
        return "ok";
      const grown = await waitForExitListGrowth(previousCount);
      if (grown === "pause" || grown === "cancel")
        return grown;
      if (grown !== "ok") {
        if (isExitListLoadBlocked()) {
          addDepositoLog(
            '🧾 Botão "Carregar +" desabilitado — lista completa carregada.'
          );
          return "ok";
        }
        staleClicks++;
        addDepositoLog(
          `⚠️ "Carregar +" não trouxe linhas novas (${staleClicks}).`
        );
        if (staleClicks >= 3) {
          addDepositoLog(
            "⚠️ Vários cliques sem novas linhas — seguindo com o que está na tela."
          );
          return "ok";
        }
        continue;
      }
      staleClicks = 0;
      await controlledSleep(LIST_LOAD_GAP_MS);
    }
    addDepositoLog(
      "⚠️ Limite de carregamentos da lista atingido."
    );
    return "ok";
  }
  function checkboxChecked2(checkbox) {
    if (typeof checkbox?.checked === "boolean")
      return checkbox.checked;
    return checkbox?.getAttribute?.("aria-checked") === "true";
  }
  var ROW_SETTLE_MS = 100;
  var MARK_VERIFY_MS = 1500;
  async function waitCheckbox(checkbox, timeout) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      await controlledSleep(ROW_SETTLE_MS);
      if (checkboxChecked2(checkbox))
        return true;
    }
    return checkboxChecked2(checkbox);
  }
  async function markDepositoRow(row, code) {
    if (!row)
      return false;
    const checkbox = queryAll2(DEPOSITO_SELECTORS.checkboxSelector, row)[0];
    if (!checkbox)
      return false;
    if (checkboxChecked2(checkbox))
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
        new Event("change", { bubbles: true })
      );
    } catch (e) {
    }
    if (checkboxChecked2(checkbox))
      return true;
    return waitCheckbox(checkbox, MARK_VERIFY_MS);
  }
  var MAX_MARK_ATTEMPTS = 2;
  async function markVisibleRowsInScope(scope, limit, marker) {
    const added = new Set(getDepositoState().added);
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
      marker.attempts = /* @__PURE__ */ new Map();
    if (!marker.warned)
      marker.warned = /* @__PURE__ */ new Set();
    const rows = queryAll2(DEPOSITO_SELECTORS.rowSelector, scope).filter((row) => row.children && row.children.length > 1);
    for (const row of rows) {
      if (result.marked >= limit)
        break;
      const checkbox = queryAll2(DEPOSITO_SELECTORS.checkboxSelector, row)[0];
      if (!checkbox)
        continue;
      const code = extractDepositoRowCode(row);
      if (!code)
        continue;
      if (added.has(code) || marker && marker.sessionMarked.has(code))
        continue;
      if (exitCodes.has(code)) {
        if (!marker.exitSeen)
          marker.exitSeen = /* @__PURE__ */ new Set();
        if (!marker.exitSeen.has(code)) {
          marker.exitSeen.add(code);
          addDepositoLog(
            `↩️ ${code} já está na lista de baixa — não marcado para não repetir.`
          );
          updatePanel();
        }
        continue;
      }
      if (checkboxChecked2(checkbox)) {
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
    return queryAll2(DEPOSITO_SELECTORS.rowSelector, modal).filter((row) => row.children && row.children.length > 1).length;
  }
  async function waitForRowsGrowth(modal, previousCount, timeout = 8e3) {
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(300);
      if (state !== "ok")
        return state;
      if (countModalRows(modal) > previousCount)
        return "ok";
    }
    return countModalRows(modal) > previousCount ? "ok" : "fail";
  }
  async function processDepositoSession(batchSize, sessionNumber) {
    const modal = getAdicionarInsumoModal();
    if (!modal) {
      addDepositoLog(
        "⚠️ Modal de insumos não está aberta para marcar o lote."
      );
      return { status: "fail", codes: [] };
    }
    const marker = {
      sessionMarked: /* @__PURE__ */ new Set(),
      attempts: /* @__PURE__ */ new Map(),
      warned: /* @__PURE__ */ new Set()
    };
    let loadClicks = 0;
    let emptyRounds = 0;
    addDepositoLog(
      `🔁 Depósito: sessão ${sessionNumber} — marcando o lote (0/${batchSize}).`
    );
    updatePanel();
    for (let round = 0; round < MAX_SCAN_ROUNDS2; round++) {
      if (appState.stopRequested)
        return { status: "cancel", codes: [], more: false };
      if (appState.pauseRequested || appState.automationState === "paused")
        return { status: "pause", codes: [], more: false };
      if (round > 0)
        await controlledSleep(ROUND_GAP_MS);
      const scan = await markVisibleRowsInScope(
        modal,
        batchSize - marker.sessionMarked.size,
        marker
      );
      if (marker.sessionMarked.size >= batchSize) {
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: !!findCarregarMaisButton(modal)
        };
      }
      if (scan.pending > 0) {
        continue;
      }
      const loadButton = findCarregarMaisButton(modal);
      if (!loadButton) {
        if (marker.sessionMarked.size === 0) {
          if (emptyRounds === 0) {
            emptyRounds++;
            addDepositoLog(
              "ℹ️ Nenhum item marcável ainda — aguardando a modal renderizar (re-confere)."
            );
            await controlledSleep(1500);
            continue;
          }
          addDepositoLog(
            "ℹ️ Nenhum item novo marcável nesta página da modal."
          );
        }
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: false
        };
      }
      if (loadClicks >= MAX_LOAD_CLICKS2) {
        addDepositoLog(
          '⚠️ Limite de cliques em "Carregar mais" atingido. Encerrando a sessão.'
        );
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: false
        };
      }
      const previousCount = countModalRows(modal);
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
      if (grown === "pause" || grown === "cancel")
        return { status: grown, codes: [], more: false };
      if (grown !== "ok") {
        addDepositoLog(
          '⚠️ "Carregar mais" não trouxe novas linhas — fechando o lote com o que já foi marcado.'
        );
        return {
          status: "ok",
          codes: Array.from(marker.sessionMarked),
          more: !!findCarregarMaisButton(modal)
        };
      }
      await controlledSleep(CARREGAR_SETTLE_MS);
    }
    return {
      status: "ok",
      codes: Array.from(marker.sessionMarked),
      more: !!findCarregarMaisButton(modal)
    };
  }
  function getDepositoConfirmButton(modal) {
    const counted = getAdicionarButton(modal);
    if (counted)
      return counted;
    const candidates = queryAll2(DEPOSITO_SELECTORS.buttonSelector, modal).filter(isReallyVisible).filter(isElementEnabled).filter((el) => !isOwnUiElement2(el)).filter((el) => getButtonText3(el) === "adicionar");
    return candidates[candidates.length - 1] || null;
  }
  async function waitForDepositoModalClose(timeout = ERP.timeouts.modalClose) {
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(250);
      if (state !== "ok")
        return state;
      if (!isAdicionarInsumoPage())
        return "ok";
    }
    return isAdicionarInsumoPage() ? "fail" : "ok";
  }
  async function commitDepositoBatch(codes) {
    if (!codes.length)
      return "ok";
    if (!isAdicionarInsumoPage()) {
      addDepositoLog(
        "⚠️ A modal não está aberta para confirmar o lote do depósito."
      );
      return "fail";
    }
    const modal = getAdicionarInsumoModal();
    const button = getDepositoConfirmButton(modal);
    if (!button) {
      addDepositoLog(
        '⚠️ Botão "ADICIONAR (n)" não encontrado para confirmar o lote.'
      );
      return "fail";
    }
    const label = cleanText(
      button.innerText || button.textContent || ""
    );
    try {
      appState.suppressHooks = true;
      button.click();
    } catch (e) {
      addDepositoLog(
        "⚠️ Não foi possível clicar em ADICIONAR para confirmar o lote."
      );
      return "fail";
    } finally {
      appState.suppressHooks = false;
    }
    addDepositoLog(
      `✅ Confirmando o lote do depósito com ${codes.length} item(ns)${label ? ` (${label})` : ""}.`
    );
    const closed = await waitForDepositoModalClose();
    if (closed === "pause" || closed === "cancel")
      return closed;
    if (closed !== "ok") {
      addDepositoLog(
        "⚠️ A modal não fechou após ADICIONAR. Confirme manualmente e clique ADICIONAR TUDO para continuar."
      );
      return "fail";
    }
    const state = getDepositoState();
    saveDepositoState({
      added: [
        ...state.added,
        ...codes.filter((code) => !state.added.includes(code))
      ],
      batches: state.batches + 1,
      phase: "adding"
    });
    updatePanel();
    const settle = await controlledSleep(900);
    if (settle === "pause" || settle === "cancel")
      return settle;
    return "ok";
  }
  async function ensureDepositoModalSession() {
    if (isAdicionarInsumoPage()) {
      const input = getAdicionarInsumoSearchInput();
      if (input)
        return "ok";
    }
    if (!getAdicionarInsumoButton())
      return "fail";
    const start2 = Date.now();
    let clicks = 0;
    let lastClickAt = 0;
    while (Date.now() - start2 < ERP.timeouts.modalOpen) {
      if (appState.stopRequested)
        return "cancel";
      if (appState.pauseRequested || appState.automationState === "paused")
        return "pause";
      if (isAdicionarInsumoPage()) {
        if (getAdicionarInsumoSearchInput())
          return "ok";
        await sleep(200);
        continue;
      }
      const button = getAdicionarInsumoButton();
      if (!button)
        return "fail";
      if (!isElementEnabled(button)) {
        await sleep(250);
        continue;
      }
      if (Date.now() - lastClickAt < 1e3) {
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
          "⚠️ Não foi possível clicar em ADICIONAR INSUMO."
        );
        return "fail";
      } finally {
        appState.suppressHooks = false;
      }
      addDepositoLog(
        `➕ Clicado em ADICIONAR INSUMO (tentativa ${clicks}).`
      );
      const opened = await waitForDepositoModalOpen(
        Math.max(1500, ERP.timeouts.modalOpen - (Date.now() - start2))
      );
      if (opened === "pause" || opened === "cancel")
        return opened;
      if (opened === "ok")
        return "ok";
    }
    addDepositoLog(
      "⚠️ A modal de insumos não abriu. Verifique se está na tela do depósito com o botão ADICIONAR INSUMO."
    );
    return "fail";
  }
  async function waitForDepositoModalOpen(timeout = ERP.timeouts.modalOpen) {
    const start2 = Date.now();
    while (Date.now() - start2 < timeout) {
      const state = await controlledSleep(200);
      if (state !== "ok")
        return state;
      if (isAdicionarInsumoPage() && getAdicionarInsumoSearchInput())
        return "ok";
    }
    return isAdicionarInsumoPage() && getAdicionarInsumoSearchInput() ? "ok" : "fail";
  }
  function interruptDeposito(kind, message) {
    appState.activeFlow = "deposito";
    if (kind === "pause") {
      appState.automationState = "paused";
      saveDepositoState({ phase: "adding" });
      const final2 = message || "Pausado. A modal atual segue com os itens marcados; clique ADICIONAR TUDO para continuar.";
      setDepositoMessage(final2);
      addDepositoLog(`⏸️ ${final2}`);
      updatePanel();
      return;
    }
    if (kind === "cancel") {
      appState.automationState = "cancelled";
      const final2 = message || "Cancelado. Os itens já confirmados continuam adicionados; REINICIAR zera o controle.";
      setDepositoMessage(final2);
      addDepositoLog(`⛔ ${final2}`);
      updatePanel();
      return;
    }
    appState.automationState = "paused";
    const final = message || "Depósito: automação pausada por falha.";
    setDepositoMessage(final);
    addDepositoLog(`⚠️ ${final}`);
    updatePanel();
  }
  async function runDepositoAddAll() {
    const batchSize = Number(BATCH_SIZE) || Number(DEPOSITO_SELECTORS.batchSize) || 10;
    saveDepositoState({ phase: "adding" });
    setDepositoMessage(
      "Depósito: marcando e adicionando todos os itens em lotes..."
    );
    addDepositoLog(
      `▶️ Depósito: iniciando a marcação completa (lotes de ${batchSize}).`
    );
    updatePanel();
    for (let session = 1; session <= MAX_SESSIONS2; session++) {
      if (appState.stopRequested) {
        interruptDeposito("cancel");
        return;
      }
      if (appState.pauseRequested || appState.automationState === "paused") {
        interruptDeposito("pause");
        return;
      }
      const ensured = await ensureDepositoModalSession();
      if (ensured === "pause") {
        interruptDeposito("pause");
        return;
      }
      if (ensured === "cancel") {
        interruptDeposito("cancel");
        return;
      }
      if (ensured !== "ok") {
        interruptDeposito(
          "fail",
          "Não foi possível abrir a modal de insumos. Abra a tela de baixa do depósito e clique ADICIONAR TUDO para continuar."
        );
        return;
      }
      const result = await processDepositoSession(batchSize, session);
      if (result.status === "pause") {
        interruptDeposito("pause");
        return;
      }
      if (result.status === "cancel") {
        interruptDeposito("cancel");
        return;
      }
      if (result.status === "fail") {
        interruptDeposito(
          "fail",
          "Falha ao marcar itens na modal do depósito. Automação pausada."
        );
        return;
      }
      if (!result.codes.length) {
        const state = getDepositoState();
        appState.automationState = "completed";
        saveDepositoState({ phase: "added" });
        const message = state.added.length ? `Depósito: ${state.added.length} item(ns) adicionados em ${state.batches} lote(s). Escolha a % no painel e clique PREENCHER BAIXA — o DAR SAÍDA fica com você.` : "Depósito: nenhum item novo para adicionar. A lista já está completa.";
        setDepositoMessage(message);
        addDepositoLog(`🏁 ${message}`);
        updatePanel();
        showToast(message, "success");
        return;
      }
      const committed = await commitDepositoBatch(result.codes);
      if (committed === "pause") {
        interruptDeposito("pause");
        return;
      }
      if (committed === "cancel") {
        interruptDeposito("cancel");
        return;
      }
      if (committed !== "ok") {
        interruptDeposito(
          "fail",
          "Falha ao confirmar o lote do depósito. Verifique a tela e clique ADICIONAR TUDO para continuar."
        );
        return;
      }
      const total = getDepositoState().added.length;
      setDepositoMessage(
        `Lote confirmado (${result.codes.length} item(ns), ${total} no total). Preparando o próximo lote...`
      );
      addDepositoLog(
        `⏭️ Lote confirmado com ${result.codes.length} item(ns) — ${total} adicionado(s).`
      );
      updatePanel();
      if (result.more === false) {
        const finalState = getDepositoState();
        appState.automationState = "completed";
        saveDepositoState({ phase: "added" });
        const finalMessage = `Depósito: ${finalState.added.length} item(ns) adicionados em ${finalState.batches} lote(s) — itens esgotados. Escolha a % no painel e clique PREENCHER BAIXA.`;
        setDepositoMessage(finalMessage);
        addDepositoLog(`🏁 ${finalMessage}`);
        updatePanel();
        showToast(finalMessage, "success");
        return;
      }
      const settle = await controlledSleep(1300);
      if (settle === "pause" || settle === "cancel") {
        interruptDeposito(settle);
        return;
      }
    }
    interruptDeposito(
      "fail",
      "Limite de sessões atingido. Confira a tela e clique ADICIONAR TUDO para continuar."
    );
  }
  var MAX_ROW_LOAD_CLICKS_PER_ITEM = 200;
  async function findDepositoRowWithLoading(code) {
    const target = normalizeDepositoCode(code);
    if (!target)
      return { status: "fail", row: null };
    let row = findDepositoRow(target);
    if (row)
      return { status: "ok", row };
    let staleClicks = 0;
    for (let i = 0; i < MAX_ROW_LOAD_CLICKS_PER_ITEM; i++) {
      if (appState.stopRequested)
        return { status: "cancel", row: null };
      if (appState.pauseRequested || appState.automationState === "paused")
        return { status: "pause", row: null };
      const { button, enabled } = getExitListLoadButtonState();
      if (!button || !enabled)
        return { status: "fail", row: null };
      const previousCount = countExitListRows();
      const clicked = await clickExitListLoadButton(0);
      if (clicked !== "ok")
        return { status: "fail", row: null };
      addDepositoLog(
        `⤵️ ${target}: fora da tela — "Carregar +" para buscar mais itens (${i + 1}).`
      );
      let grown = await waitForExitListGrowth(previousCount);
      if (grown === "pause" || grown === "cancel")
        return { status: grown, row: null };
      row = findDepositoRow(target);
      if (row)
        return { status: "ok", row };
      if (grown !== "ok") {
        if (isExitListLoadBlocked())
          return { status: "fail", row: null };
        staleClicks++;
        if (staleClicks >= 3) {
          addDepositoLog(
            `⚠️ ${target}: "Carregar +" não trouxe mais linhas — item não está na lista.`
          );
          return { status: "fail", row: null };
        }
        continue;
      }
      staleClicks = 0;
      await controlledSleep(LIST_LOAD_GAP_MS);
    }
    return { status: "fail", row: null };
  }
  function findDepositoRow(code) {
    const target = normalizeDepositoCode(code);
    if (!target)
      return null;
    const modal = getAdicionarInsumoModal();
    let fallback = null;
    const rows = queryAll2(DEPOSITO_SELECTORS.rowSelector, document).filter((row) => row.children && row.children.length > 1).filter(isReallyVisible).filter((row) => !modal || !modal.contains(row));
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
  var QUANTITY_HEADER_PATTERN = /^(qtde|qtd|quantidade|quant\.?|qty)\b/i;
  function getQuantityColumnIndex(table) {
    if (!table || typeof table.querySelector !== "function")
      return -1;
    const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
    if (!headerRow)
      return -1;
    const headers = Array.from(headerRow.children || []);
    return headers.findIndex((cell) => {
      const text = cleanText(
        cell?.innerText || cell?.textContent || ""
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
    return queryAll2(DEPOSITO_SELECTORS.fillInputSelector, cell).filter(isReallyVisible).filter(isElementEnabled)[0] || null;
  }
  function isEtapaInput(input) {
    const hint = cleanText([
      input?.getAttribute?.("aria-label"),
      input?.getAttribute?.("placeholder"),
      input?.getAttribute?.("name"),
      input?.id || ""
    ].join(" ")).toLowerCase();
    return /etapa/i.test(hint);
  }
  function findDepositoQuantityInput(row) {
    if (!row)
      return null;
    const table = row.closest?.("table") || null;
    const columnIndex = getQuantityColumnIndex(table);
    if (columnIndex >= 0) {
      const cell = row.children?.[columnIndex];
      const input = findEditableInputIn(cell);
      if (input)
        return input;
    }
    const priority = queryAll2(DEPOSITO_SELECTORS.quantityInput, row).filter(isReallyVisible).filter(isElementEnabled);
    if (priority.length)
      return priority[0];
    const generic = queryAll2(DEPOSITO_SELECTORS.fillInputSelector, row).filter(isReallyVisible).filter(isElementEnabled);
    const quantityLike = generic.filter((input) => !isEtapaInput(input));
    if (quantityLike.length)
      return quantityLike[0];
    return generic[0] || null;
  }
  async function fillDepositoQuantities() {
    if (appState.currentRunPromise) {
      showToast(
        "Espere o ADICIONAR TUDO terminar antes de preencher.",
        "warning"
      );
      return false;
    }
    const state = getDepositoState();
    const codes = state.added;
    if (!codes.length) {
      const message2 = "Nenhum item adicionado ainda. Use ADICIONAR TUDO primeiro.";
      setDepositoMessage(message2);
      showToast(message2, "warning");
      updatePanel();
      return false;
    }
    const percent = state.percent;
    appState.activeFlow = "deposito";
    appState.automationState = "running";
    setDepositoMessage(
      `Depósito: carregando a lista completa antes de preencher (${codes.length} item(ns))...`
    );
    addDepositoLog(
      `📄 Depósito: carregando a lista completa antes de preencher (${codes.length} item(ns))...`
    );
    updatePanel();
    const loaded = await ensureExitListLoaded();
    if (loaded === "pause") {
      appState.automationState = "paused";
      setDepositoMessage(
        "Preenchimento pausado durante o carregamento da lista. Clique PREENCHER BAIXA para continuar."
      );
      addDepositoLog("⏸️ Preenchimento pausado no carregamento da lista.");
      updatePanel();
      return false;
    }
    if (loaded === "cancel") {
      appState.automationState = "cancelled";
      setDepositoMessage(
        "Preenchimento cancelado durante o carregamento da lista."
      );
      addDepositoLog("⛔ Preenchimento cancelado no carregamento da lista.");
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
    const interruptFill = (kind) => {
      saveDepositoState({
        phase: "filled",
        fills: { ...state.fills, ...fillsUpdate }
      });
      if (kind === "pause") {
        appState.automationState = "paused";
        setDepositoMessage(
          "Preenchimento pausado. Clique PREENCHER BAIXA para continuar (os campos preenchidos são recalculados)."
        );
        addDepositoLog(
          `⏸️ Preenchimento interrompido no ${filled}/${codes.length}.`
        );
      } else {
        appState.automationState = "cancelled";
        setDepositoMessage(
          "Preenchimento cancelado. Os campos já preenchidos continuam na tela."
        );
        addDepositoLog(
          `⛔ Preenchimento interrompido no ${filled}/${codes.length}.`
        );
      }
      updatePanel();
    };
    for (const code of codes) {
      const stop = appState.stopRequested ? "cancel" : appState.pauseRequested ? "pause" : await controlledSleep(250);
      if (stop === "pause" || stop === "cancel") {
        interruptFill(stop);
        return false;
      }
      const rowResult = await findDepositoRowWithLoading(code);
      if (rowResult.status === "pause" || rowResult.status === "cancel") {
        interruptFill(rowResult.status);
        return false;
      }
      const row = rowResult.row;
      if (!row) {
        missingRow.push(code);
        addDepositoLog(
          `⚠️ ${code}: não está na lista de baixa mesmo com a lista completa — verifique se o item foi adicionado.`
        );
        continue;
      }
      const stock = readStockFromRow(row);
      if (stock === null || !Number.isFinite(stock)) {
        missingStock.push(code);
        addDepositoLog(
          `⚠️ ${code}: quantidade em estoque não identificada na linha (envie o HTML para ajustarmos a leitura).`
        );
        continue;
      }
      const quantity = computeDepositoQuantity(stock, percent);
      if (!(quantity >= 1)) {
        skipped++;
        addDepositoLog(
          `↪️ ${code}: estoque ${fmtNumber(stock)} × ${percent}% < 1 — sem baixa (nunca zera).`
        );
        continue;
      }
      const input = findDepositoQuantityInput(row);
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
      phase: "filled",
      fills: { ...finalState.fills, ...fillsUpdate }
    });
    appState.automationState = "completed";
    const warnings = [];
    if (missingRow.length)
      warnings.push(`${missingRow.length} sem linha`);
    if (missingStock.length)
      warnings.push(`${missingStock.length} sem estoque identificado`);
    if (missingInput.length)
      warnings.push(`${missingInput.length} sem campo de quantidade`);
    const message = warnings.length ? `Depósito: ${filled} baixa(s) preenchida(s), ${skipped} pulada(s) (<1) — ${warnings.join(", ")}. Confira e clique em DAR SAÍDA manualmente.` : `Depósito: ${filled} baixa(s) preenchida(s) a ${percent}% (${skipped} pulada(s) por < 1). Revise e clique em DAR SAÍDA manualmente.`;
    setDepositoMessage(message);
    addDepositoLog(`🏁 ${message}`);
    updatePanel();
    showToast(message, warnings.length ? "warning" : "success");
    return true;
  }
  function setDepositoPercent(percent) {
    const pct = Number(percent);
    if (!DEPOSITO_PERCENTS2.includes(pct))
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
  async function playDepositoAutomation() {
    if (!appState.extensionEnabled)
      return;
    if (appState.currentRunPromise) {
      showToast(
        "Já existe uma automação em execução. Aguarde ou cancele antes de iniciar outra.",
        "warning"
      );
      return;
    }
    if (!(isAdicionarInsumoPage() || getAdicionarInsumoButton())) {
      const message = "Abra a tela do depósito (com o botão ADICIONAR INSUMO) antes de iniciar a baixa.";
      setDepositoMessage(message);
      showToast(message, "warning");
      updatePanel();
      return;
    }
    if (appState.stopRequested)
      appState.stopRequested = false;
    if (appState.pauseRequested)
      appState.pauseRequested = false;
    appState.activeFlow = "deposito";
    appState.automationState = "running";
    setDepositoMessage("Iniciando a baixa por depósito...");
    addDepositoLog("▶️ Depósito: fluxo iniciado.");
    updatePanel();
    appState.currentRunPromise = runDepositoAddAll();
    try {
      await appState.currentRunPromise;
    } finally {
      appState.currentRunPromise = null;
    }
  }
  function pauseDepositoAutomation() {
    if (appState.activeFlow !== "deposito")
      return;
    if (appState.automationState === "running") {
      appState.pauseRequested = true;
      setDepositoMessage("Pausando após o item atual...");
      addDepositoLog("⏸️ Solicitação de pausa do depósito recebida.");
      updatePanel();
      return;
    }
    if (appState.automationState === "paused") {
      setDepositoMessage(
        "Depósito pausado. Clique ADICIONAR TUDO para continuar."
      );
      updatePanel();
    }
  }
  function cancelDepositoAutomation() {
    appState.activeFlow = "deposito";
    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.automationState = "cancelled";
    const message = "Baixa do depósito cancelada. Itens já confirmados continuam no controle.";
    setDepositoMessage(message);
    addDepositoLog(`⛔ ${message}`);
    updatePanel();
  }
  function restartDepositoAutomation() {
    appState.activeFlow = "deposito";
    appState.stopRequested = true;
    appState.pauseRequested = false;
    appState.currentRunPromise = null;
    resetDepositoAdded();
    appState.automationState = "idle";
    const state = getDepositoState();
    const message = `Controle do depósito zerado (${state.added.length} item(ns)). A % em ${state.percent}% foi mantida.`;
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

  // src/transferencia.js
  var observacoesTimer = null;
  function scheduleObservacoes() {
    if (observacoesTimer) {
      clearTimeout(observacoesTimer);
    }
    observacoesTimer = setTimeout(() => {
      observacoesTimer = null;
      try {
        fillObservacoes();
      } catch (e) {
      }
    }, OBSERVER_DELAY);
  }
  function hotkeyMatches(e) {
    return e.ctrlKey === HOTKEY.ctrl && e.altKey === HOTKEY.alt && e.shiftKey === HOTKEY.shift && e.metaKey === HOTKEY.meta && String(e.key).toLowerCase() === String(HOTKEY.key).toLowerCase();
  }
  function hotkeyLabel() {
    const parts = [];
    if (HOTKEY.ctrl)
      parts.push("CTRL");
    if (HOTKEY.alt)
      parts.push("ALT");
    if (HOTKEY.shift)
      parts.push("SHIFT");
    if (HOTKEY.meta)
      parts.push("META");
    parts.push(
      String(
        HOTKEY.key
      ).toUpperCase()
    );
    return parts.join(" + ");
  }
  function toggleExtension() {
    appState.extensionEnabled = !appState.extensionEnabled;
    if (appState.extensionEnabled) {
      installStyles();
      setupAutomationButtons();
      createPanel();
      showToast(
        `AutomaÃ§Ã£o ativada â€” ${hotkeyLabel()} para desativar.`,
        "success"
      );
      return;
    }
    if (appState.automationState === "running") {
      appState.pauseRequested = true;
    }
    appState.extensionEnabled = false;
    removeExtensionUI();
    if (isAppSheetHost()) {
      setupCopiarAppSheet();
    }
  }
  function setupAutomationButtons() {
    if (!appState.extensionEnabled) {
      return;
    }
    if (appState.setupRunning)
      return;
    if (appState.automationState === "running") {
      return;
    }
    appState.setupRunning = true;
    try {
      installStyles();
      if (isAppSheetHost()) {
        setupCopiarAppSheet();
        return;
      }
      createPanel();
      setupPedidoAutomation();
      setupPreencherTransferencia();
      setupSortingAndIndexes();
      hookAdicionarButton();
      updatePanel();
    } finally {
      appState.setupRunning = false;
    }
  }
  function start() {
    appState.extensionEnabled = false;
    appState.automationState = "idle";
    appState.stopRequested = false;
    appState.pauseRequested = false;
    if (document.body) {
      observer.observe(
        document.body,
        {
          childList: true,
          subtree: true
        }
      );
    }
    try {
      fillObservacoes();
    } catch (e) {
    }
    if (isAppSheetHost()) {
      installStyles();
      setupCopiarAppSheet();
    }
    log(
      `ExtensÃ£o carregada desligada. Atalho: ${hotkeyLabel()}`
    );
  }
  document.addEventListener(
    "keydown",
    (e) => {
      if (!hotkeyMatches(e)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      toggleExtension();
    },
    true
  );
  window.addEventListener(
    "hashchange",
    () => {
      if (!appState.extensionEnabled || appState.automationState === "running") {
        return;
      }
      setTimeout(
        () => {
          try {
            setupAutomationButtons();
          } catch (e) {
          }
        },
        OBSERVER_DELAY
      );
    }
  );
  var observer = new MutationObserver(
    () => {
      if (appState.automationState === "running") {
        return;
      }
      scheduleObservacoes();
      if (!appState.extensionEnabled) {
        return;
      }
      if (appState.observerTimer) {
        clearTimeout(
          appState.observerTimer
        );
      }
      appState.observerTimer = setTimeout(
        () => {
          appState.observerTimer = null;
          setupAutomationButtons();
        },
        OBSERVER_DELAY
      );
    }
  );
  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      start
    );
  } else {
    start();
  }
})();
