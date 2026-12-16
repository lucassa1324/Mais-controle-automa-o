/* =========================================================
   CSS DA EXTENSAO
   ========================================================= */

import { PANEL_ID, UI_CLASS } from './config'
import { log } from './utils'

export function installStyles() {

    if (
        document.getElementById(
            'mc-automation-styles'
        )
    ) {
        return;
    }


    const style =
        document.createElement('style');


    style.id =
        'mc-automation-styles';


    style.className =
        UI_CLASS;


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


/**
 * Container unico dos botoes flutuantes.
 *
 * Todos os botoes da extensao sao inseridos aqui,
 * empilhados/agrupados pelo flexbox do CSS.
 * Assim nenhum botao fica exatamente em cima do outro.
 */
export function getFloatingActionsContainer() {

    installStyles();

    let container =
        document.getElementById(
            'mc-floating-actions'
        );


    if (!container) {

        container =
            document.createElement('div');

        container.id =
            'mc-floating-actions';

        container.className =
            `mc-floating-actions ${UI_CLASS}`;

        document.body.appendChild(
            container
        );
    }


    return container;
}


export function mountFloatingButton(button) {

    if (!button)
        return null;

    getFloatingActionsContainer()
        .appendChild(button);

    return button;
}
