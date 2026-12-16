/* =========================================================
   TABELAS / INDICES / ORDENACAO
   ========================================================= */

import { UI_CLASS } from './config'
import { appState, registerControls } from './state'
import { cleanText, extractMatCode } from './utils'
import {
    isDepositoExitScreen,
    isInsideDialogContainer,
    isInsideAdicionarInsumoModal,
    isTransferenciaScreen
} from './pages'


export function getRelevantTables() {

    return Array.from(
        document.querySelectorAll(
            'table'
        )
    )
    .filter(
        table => {

            const text =
                cleanText(
                    table.innerText
                );


            /*
             * Qualquer tabela que tenha MAT
             * é candidata.
             */

            if (/MAT\s*[-_]?\s*\d+/i
                .test(text)
            ) {
                return true;
            }


            /*
             * Na tela de Transferencia (rota hash
             * #/app/inventories/transfer) a listagem
             * pode vir SEM o codigo MAT — usamos o
             * cabecalho "QTDE A TRANSFERIR" como sinal
             * de que e a tabela de itens.
             */

            return isTransferenciaScreen() &&
                /qtde\s+a\s+transfer/i.test(text);
        }
    );
}


/*
 * Onde o nosso chrome de tabela (índice +
 * botão ordenar) pode aparecer:
 *
 * - NUNCA dentro de modal/dialog (modal de
 *   saída, pedido, etc.);
 * - NUNCA na tela de saída do estoque
 *   (#/app/inventories/exit — depósito
 *   / DAR SAÍDA);
 * - EXCEÇÃO: na rota nova da transferência
 *   (#/app/inventories/transfer/new) a TELA
 *   INTEIRA é um dialog MUI full-screen — a
 *   listagem de itens vive "dentro de um
 *   dialog" sem ser a modal de busca. Ali o
 *   chrome é permitido, desde que não seja a
 *   modal "Adicionar Insumo".
 */
export function canRenderTableChrome(table) {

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


export function hasIndexHeader(table) {

    return Array.from(
        table.querySelectorAll(
            'thead th, tr:first-child th'
        )
    )
    .some(
        th =>
            cleanText(
                th.innerText
            )
            .toLowerCase() ===
            'índice'
    );
}


/*
 * Tira o índice e o botão de ordenar de uma tabela
 * onde o chrome não é permitido (ex.: tabela
 * da modal de saída ou da tela do depósito).
 */
/*
 * Ancora onde o botao de ordenar fica:
 *
 * - tabela dentro de .MuiTableContainer-root (sticky
 *   header do ERP): o botao fica ANTES do container,
 *   fora do alcance do re-render que o React faz
 *   dentro do container (senao ele some ao digitar
 *   quantidades / re-renderizar linhas);
 * - tabela "solta": botao fica antes dela mesmo.
 */
export function getSortWrapperAnchor(table) {

    const parent =
        table?.parentElement;

    if (
        parent &&
        /MuiTableContainer-root/i.test(
            String(parent.className || '')
        )
    ) {
        return parent;
    }

    return table;
}


export function removeTableChrome(table) {

    if (!table || typeof table.querySelectorAll !== 'function')
        return;

    table
        .querySelectorAll(
            '.mc-index-header, .mc-index-cell'
        )
        .forEach(
            el => el.remove?.()
        );

    const anchor =
        getSortWrapperAnchor(table);

    const previous =
        anchor.previousElementSibling;

    if (
        previous &&
        previous.classList?.contains(UI_CLASS) &&
        previous.querySelector?.('.mc-sort-button')
    ) {
        previous.remove?.();
    }
}


export function ensureIndexColumn(table) {

    if (
        table &&
        !canRenderTableChrome(table)
    ) {
        return;
    }

    const headerRow =
        table.querySelector(
            'thead tr'
        ) ||
        table.querySelector(
            'tr'
        );


    if (!headerRow)
        return;


    const existingIndex =
        headerRow.querySelector(
            '.mc-index-header'
        );


    const alreadyNative =
        hasIndexHeader(
            table
        );


    if (
        !alreadyNative &&
        !existingIndex
    ) {

        const th =
            document.createElement(
                'th'
            );


        th.textContent =
            'Índice';


        th.className =
            'mc-index-header mc-index-cell';


        th.dataset.mcGenerated =
            'true';


        headerRow.insertBefore(
            th,
            headerRow.firstElementChild
        );


        const bodyRows =
            Array.from(
                table.querySelectorAll(
                    'tbody tr'
                )
            );


        bodyRows.forEach(
            row => {

                const td =
                    document.createElement(
                        'td'
                    );


                td.className =
                    `mc-index-cell ${UI_CLASS}`;


                td.dataset.mcGenerated =
                    'true';


                row.insertBefore(
                    td,
                    row.firstElementChild
                );
            }
        );
    }


    reindexTable(table);
}


export function getBodyRows(table) {

    let rows =
        Array.from(
            table.querySelectorAll(
                'tbody tr'
            )
        );


    if (!rows.length) {

        rows =
            Array.from(
                table.querySelectorAll(
                    'tr'
                )
            )
            .slice(1);
    }


    /*
     * Somente linhas de materiais.
     *
     * Na tela de Transferencia (rota hash
     * #/app/inventories/transfer) a linha pode
     * nao exibir o codigo MAT — nesse caso
     * aceitamos qualquer linha com celulas.
     */

    if (isTransferenciaScreen()) {

        return rows.filter(
            row =>
                row.querySelectorAll(
                    'td'
                )
                .length > 0
        );
    }

    return rows.filter(
        row => {

            const text =
                cleanText(
                    row.innerText
                );


            return /MAT\s*[-_]?\s*\d+/i
                .test(text);
        }
    );
}


export function getIndexCell(row) {

    const cells =
        Array.from(
            row.children
        );


    return (
        cells.find(
            cell =>
                cell.classList.contains(
                    'mc-index-cell'
                )
        ) ||
        null
    );
}


export function reindexTable(table) {

    const rows =
        getBodyRows(table);


    if (!rows.length)
        return;


    rows.forEach(
        (row, index) => {

            let cell =
                getIndexCell(
                    row
                );


            /*
             * Caso o índice já seja nativo
             * do próprio ERP.
             */

            if (!cell) {

                const first =
                    row.firstElementChild;


                if (
                    first &&
                    !extractMatCode(
                        first.innerText
                    )
                ) {

                    const firstText =
                        cleanText(
                            first.innerText
                        );


                    if (
                        /^\d+$/.test(
                            firstText
                        )
                    ) {

                        cell =
                            first;


                        cell.classList.add(
                            'mc-index-cell'
                        );
                    }
                }
            }


            if (cell) {

                /*
                 * Sempre escreve o índice
                 * de acordo com a posição atual.
                 */

                cell.textContent =
                    String(
                        index + 1
                    );


                cell.classList.add(
                    'mc-index-cell'
                );
            }
        }
    );
}


export function getNameForRow(row) {

    const text =
        cleanText(
            row.innerText
        );


    const codeMatch =
        text.match(
            /\bMAT\s*[-_]?\s*\d+\b/i
        );


    if (!codeMatch) {

        /*
         * Sem MAT: usa as celulas da linha em bruto
         * (cleanText colapsa os separadores de celula),
         * descartando pedacos que sao so numero
         * (indice gerado por nos, quantidades etc.) —
         * senao o indice "1", "2", "3..." dominaria a
         * ordenacao alfabetica e a tabela nunca
         * mudaria de lugar.
         */

        const parts = String(
            row.innerText || ''
        )
            .split(/[\t\n\r]+/)
            .map(part => part.trim())
            .filter(
                part =>
                    part &&
                    !/^\d+([.,]\d+)?$/.test(part)
            );

        if (parts.length)
            return cleanText(parts.join(' ')).toLowerCase();

        return text.toLowerCase();
    }


    /*
     * Ordena pelo texto depois do MAT.
     *
     * Exemplo:
     *
     * MAT376 - Manilha Media
     *
     * vira:
     *
     * manilha media
     */

    const afterCode =
        text
            .slice(
                codeMatch.index +
                codeMatch[0].length
            )
            .replace(
                /^\s*[-–—:]?\s*/,
                ''
            )
            .trim();


    return afterCode.toLowerCase();
}


export function sortTable(
    table,
    ascending = true
) {

    const tbody =
        table.querySelector(
            'tbody'
        );


    if (!tbody)
        return;


    const rows =
        getBodyRows(
            table
        );


    if (
        rows.length < 2
    ) {
        return;
    }


    rows.sort(
        (a, b) => {

            const nameA =
                getNameForRow(a);


            const nameB =
                getNameForRow(b);


            return ascending

                ? nameA.localeCompare(
                    nameB,
                    'pt-BR',
                    {
                        sensitivity:
                            'base'
                    }
                )

                : nameB.localeCompare(
                    nameA,
                    'pt-BR',
                    {
                        sensitivity:
                            'base'
                    }
                );
        }
    );


    /*
     * Primeiro move as linhas.
     *
     * DEPOIS recalcula os índices.
     *
     * Assim o índice não viaja com
     * o material.
     */

    rows.forEach(
        row =>
            tbody.appendChild(
                row
            )
    );


    reindexTable(
        table
    );
}


export function addSortButton(table) {

    if (
        !appState.extensionEnabled
    ) {
        return;
    }


    if (
        table &&
        !canRenderTableChrome(table)
    ) {
        return;
    }


    ensureIndexColumn(
        table
    );


    const anchor =
        getSortWrapperAnchor(table);


    /*
     * Auto-reparo: o React pode remover o nosso
     * wrapper num re-render da tabela (a flag
     * `mcSortButtonAdded` fica no <table>, que ele
     * costuma preservar). Se o botao nao esta mais
     * no DOM, recriamos em vez de simplesmente
     * respeitar a flag.
     */

    const existing =
        anchor.previousElementSibling;

    if (
        existing &&
        existing.classList?.contains(UI_CLASS) &&
        existing.querySelector?.('.mc-sort-button')
    ) {

        table.dataset.mcSortButtonAdded =
            'true';

        return;
    }


    const wrapper =
        document.createElement(
            'div'
        );


    wrapper.className =
        UI_CLASS;


    wrapper.style.display =
        'flex';


    wrapper.style.justifyContent =
        'flex-end';


    wrapper.style.marginBottom =
        '4px';


    const button =
        document.createElement(
            'button'
        );


    button.type =
        'button';


    button.className =
        `mc-sort-button ${UI_CLASS}`;


    button.textContent =
        '⇅ Ordenar por Nome (A-Z)';


    let ascending =
        true;


    button.addEventListener(
        'click',
        () => {

            sortTable(
                table,
                ascending
            );


            button.textContent =
                ascending

                    ? '⇅ Ordenar por Nome (Z-A)'

                    : '⇅ Ordenar por Nome (A-Z)';


            ascending =
                !ascending;
        }
    );


    wrapper.appendChild(
        button
    );


    /*
     * O botão fica antes da tabela — ou, quando a
     * tabela vive num container MUI (sticky header),
     * antes do próprio container (fora do re-render
     * do React).
     *
     * Isso funciona tanto:
     *
     * - na tela da solicitação
     * - na tela dos insumos adicionados
     * - na tela de transferência (#/app/inventories/transfer)
     */

    anchor.parentElement?.insertBefore(
        wrapper,
        anchor
    );


    table.dataset.mcSortButtonAdded =
        'true';
}


export function sortRelevantTables(
    ascending = true
) {

    const tables =
        getRelevantTables()
            .filter(
                canRenderTableChrome
            );

    const direction =
        ascending !== false;


    tables.forEach(
        table => {

            ensureIndexColumn(
                table
            );

            sortTable(
                table,
                direction
            );
        }
    );


    appState.sortAscending =
        direction;


    return tables.length;
}


export function setupSortingAndIndexes() {

    if (
        !appState.extensionEnabled
    ) {
        return;
    }


    getRelevantTables()
        .forEach(
            table => {

                if (
                    !canRenderTableChrome(table)
                ) {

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
