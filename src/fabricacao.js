/* =========================================================
   FABRICACAO (catalogo de produtos + explosao de insumos)
   ========================================================= */

/*
 * O catalogo vive em GM_* / localStorage (sem banco de dados).
 *
 * Estrutura:
 *   insumos  = { MAT101: { code, name } }
 *   produtos = { chafariz: { name, insumos: [{ code, quantity }] } }
 *
 * O JSON embarcado em src/data/fabricacao.json e a semente
 * inicial (primeira execucao) e pode ser restaurado pelo painel.
 */

import FABRICACAO_PADRAO from './data/fabricacao.json'
import { appState } from './state'
import {
    getFabricacaoCatalogoData,
    getFabricacaoDraft,
    getFabricacaoProducao,
    resetPedidoProgress,
    resetProgress,
    saveCopiedItems,
    saveFabricacaoCatalogoData,
    saveFabricacaoDraft,
    saveFabricacaoProducao
} from './storage'
import { cleanText, normalizeMatCode, parseQuantity } from './utils'


const QUANTITY_DECIMALS = 4;

const NUMERIC_LOCALE = {
    sensitivity: 'base',
    numeric: true
};


/* =========================================================
   NORMALIZACAO
   ========================================================= */

export function normalizeFabricacaoCode(value) {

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


export function fabricacaoSlug(name) {

    const base = String(name ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    const slug = base
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');

    return slug || 'produto';
}


export function fabricacaoBuscaTermo(texto) {

    return String(texto ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}


export function normalizeFabricacaoQuantity(value) {

    const parsed = parseQuantity(value);

    if (parsed === null)
        return null;

    const number = Number(parsed);

    if (!Number.isFinite(number) || number <= 0)
        return null;

    return roundFabricacaoQuantity(number);
}


export function roundFabricacaoQuantity(value) {

    const number = Number(value);

    if (!Number.isFinite(number) || number <= 0)
        return 0;

    return Math.round(number * (10 ** QUANTITY_DECIMALS)) / (10 ** QUANTITY_DECIMALS);
}


export function formatFabricacaoQuantity(value) {

    const rounded = roundFabricacaoQuantity(value);

    return String(rounded);
}


/* =========================================================
   CATALOGO (normalizacao, semente, consulta)
   ========================================================= */

export function normalizeCatalogo(raw) {

    const catalogo = {
        version: 1,
        insumos: {},
        produtos: {}
    };

    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return catalogo;


    const version = Number(raw.version);

    if (Number.isFinite(version) && version > 0)
        catalogo.version = version;


    const insumosRaw =
        raw.insumos &&
        typeof raw.insumos === 'object' &&
        !Array.isArray(raw.insumos)
            ? raw.insumos
            : {};

    for (const key of Object.keys(insumosRaw)) {

        const value = insumosRaw[key];

        const isObject =
            !!value &&
            typeof value === 'object' &&
            !Array.isArray(value);

        const code =
            normalizeFabricacaoCode(isObject ? (value.code ?? key) : key);

        if (!code)
            continue;


        const nameSource = isObject
            ? value.name
            : (typeof value === 'string' ? value : key);

        catalogo.insumos[code] = {
            code,

            name:
                cleanText(nameSource) || code
        };
    }


    const produtosRaw = Array.isArray(raw.produtos)
        ? raw.produtos
        : (raw.produtos && typeof raw.produtos === 'object' && !Array.isArray(raw.produtos)
            ? Object.keys(raw.produtos).map(key => {
                const value = raw.produtos[key];
                const item =
                    value && typeof value === 'object' && !Array.isArray(value)
                        ? { ...value }
                        : {};
                return { ...item, key };
            })
            : []);

    for (const entry of produtosRaw) {

        const name = cleanText(entry.name ?? entry.key ?? '');

        if (!name)
            continue;


        const id =
            fabricacaoSlug(entry.id || name);


        const bom =
            collectBom(entry.insumos, catalogo);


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

        const isObject =
            !!item &&
            typeof item === 'object' &&
            !Array.isArray(item);

        const code =
            normalizeFabricacaoCode(isObject ? (item.code ?? item.id) : item);

        if (!code)
            continue;


        const quantity =
            isObject
                ? normalizeFabricacaoQuantity(item.quantity ?? 1)
                : null;

        if (quantity === null)
            continue;


        /*
         * Importacao permite definir o nome do insumo
         * junto da receita: { code, quantity, name }.
         */
        if (isObject && item.name) {

            const name = cleanText(item.name);

            if (name && !catalogo.insumos[code])
                catalogo.insumos[code] = { code, name };
        }


        quantities[code] =
            roundFabricacaoQuantity(
                (quantities[code] || 0) + quantity
            );
    }


    return Object.keys(quantities)
        .sort((a, b) => a.localeCompare(b, 'pt-BR', NUMERIC_LOCALE))
        .map(code => ({
            code,

            quantity: quantities[code]
        }));
}


export function ensureFabricacaoCatalogo() {

    const raw = getFabricacaoCatalogoData();

    if (raw)
        return normalizeCatalogo(raw);


    const padrao =
        normalizeCatalogo(FABRICACAO_PADRAO);

    return saveFabricacaoCatalogoData(padrao);
}


export function fabricacaoRestaurarPadrao() {

    const padrao =
        normalizeCatalogo(FABRICACAO_PADRAO);

    saveFabricacaoCatalogoData(padrao);

    return padrao;
}


export function getFabricacaoProdutos(catalogoOverride = null) {

    const catalogo =
        catalogoOverride || ensureFabricacaoCatalogo();

    return Object.keys(catalogo.produtos)
        .map(id => ({
            id,

            name: catalogo.produtos[id].name,

            insumosCount: catalogo.produtos[id].insumos.length
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', NUMERIC_LOCALE));
}


export function getFabricacaoInsumos(catalogoOverride = null) {

    const catalogo =
        catalogoOverride || ensureFabricacaoCatalogo();

    return Object.keys(catalogo.insumos)
        .map(code => ({
            code,

            name: catalogo.insumos[code].name
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', NUMERIC_LOCALE));
}


export function getInsumoName(catalogo, code) {
    return catalogo?.insumos?.[code]?.name || code;
}


/* =========================================================
   PRODUCAO EM TEXTO (nome; quantidade -> insumos)
   ========================================================= */

export function parseFabricacaoLines(text) {

    const lines = [];
    const missing = [];
    const ignored = [];

    for (const rawLine of String(text ?? '').split(/\r?\n/)) {

        const line = rawLine.trim();

        if (
            !line ||
            line.startsWith('#') ||
            line.startsWith('//')
        ) {
            continue;
        }


        const name =
            splitProductLineName(line);

        if (!name) {
            ignored.push(line);
            continue;
        }


        const quantity =
            parseProductLineQuantity(line);

        if (quantity === null) {
            ignored.push(line);
            continue;
        }


        const existing =
            lines.find(item =>
                fabricacaoSlug(item.name) === fabricacaoSlug(name));

        if (existing) {
            existing.quantity =
                roundFabricacaoQuantity(existing.quantity + quantity);
            continue;
        }


        lines.push({
            name,

            quantity,
            rawName: name
        });
    }

    return {
        lines,
        missing,
        ignored
    };
}


export function splitProductLineName(line) {

    const raw = String(line ?? '');

    let namePart = raw;


    if (raw.includes(';')) {

        namePart =
            raw.split(';')[0];

    } else {

        const matchQty =
            raw.match(/(-?\d+(?:[.,]\d+)?)\s*$/);

        if (matchQty && matchQty.index > 0)
            namePart =
                raw.slice(0, matchQty.index);
    }


    const name = cleanText(namePart)
        .replace(/\s*[x×*\-–—:]\s*$/i, '')
        .trim();

    return name || null;
}


export function parseProductLineQuantity(line) {

    const raw = String(line ?? '');

    if (raw.includes(';')) {

        return normalizeFabricacaoQuantity(
            raw.split(';').slice(1).join(';')
        );
    }


    const matchQty =
        raw.match(/(-?\d+(?:[.,]\d+)?)\s*$/);

    if (matchQty && matchQty.index > 0)
        return normalizeFabricacaoQuantity(matchQty[1]);


    return 1;
}


export function computeFabricacao(text, catalogoOverride = null) {

    const catalogo =
        catalogoOverride || ensureFabricacaoCatalogo();

    const parsed =
        parseFabricacaoLines(text);


    const lines = parsed.lines
        .map(line => ({
            id: fabricacaoSlug(line.name),
            name: line.name,
            quantity: line.quantity
        }));


    const result =
        explodeFabricacaoLines(lines, catalogo);


    return {
        ...result,

        ignored: parsed.ignored
    };
}


export function computeFabricacaoProducao(producaoRaw = null) {

    const pro =
        producaoRaw || ensureFabricacaoProducao();

    const catalogo =
        ensureFabricacaoCatalogo();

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

        const produto =
            line && catalogo.produtos[line.id];

        if (!produto) {

            missing.push(
                (line && line.name) || (line && line.id) || ''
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

        const bom =
            catalogo.produtos[produto.id].insumos;

        for (const bomEntry of bom) {

            const code = bomEntry.code;

            const atual =
                items[code] || {
                    code,
                    name: getInsumoName(catalogo, code),
                    quantity: 0
                };


            atual.quantity =
                roundFabricacaoQuantity(
                    atual.quantity +
                    produto.quantity * bomEntry.quantity
                );

            items[code] = atual;
        }
    }


    const order =
        Object.keys(items).sort((a, b) =>
            a.localeCompare(b, 'pt-BR', NUMERIC_LOCALE));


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

            quantity:
                formatFabricacaoQuantity(result.items[code].quantity)
        };
    }


    const count =
        saveCopiedItems(items, {});


    resetProgress(count);

    resetPedidoProgress(count);


    appState.activeFlow = 'transfer';

    appState.automationState = 'idle';

    appState.stopRequested = false;

    appState.pauseRequested = false;


    return count;
}


export function applyFabricacaoNaTransferencia(text) {

    if (appState.currentRunPromise) {

        return {
            ok: false,
            message:
                'Pare a automação atual antes de carregar os insumos da Fabricação.'
        };
    }


    const result =
        computeFabricacao(text);


    if (!result.produtos.length) {

        const message =
            result.missing.length
                ? `Produto(s) não cadastrado(s) no catálogo: ${result.missing.join(', ')}.`
                : 'Nenhum produto válido na lista.';

        return {
            ok: false,
            message,
            result
        };
    }


    const count =
        persistirInsumosNaTransferencia(result);


    return {
        ok: true,
        count,
        message: `${count} insumo(s) carregado(s) na Transferência.`,
        result
    };
}


export function applyFabricacaoProducaoNaTransferencia(producaoRaw = null) {

    if (appState.currentRunPromise) {

        return {
            ok: false,
            message:
                'Pare a automação atual antes de buscar os insumos.'
        };
    }


    const result =
        computeFabricacaoProducao(producaoRaw);


    if (!result.produtos.length) {

        const message =
            result.missing.length
                ? `Produto(s) não cadastrado(s) no catálogo: ${result.missing.join(', ')}.`
                : 'Nenhum produto na lista de produção.';

        return {
            ok: false,
            message,
            result
        };
    }


    const count =
        persistirInsumosNaTransferencia(result);


    return {
        ok: true,
        count,
        message: `${result.produtos.length} produto(s) → ${count} insumo(s) buscados.`,
        result
    };
}


/* =========================================================
   PRODUCAO (lista para transferir para a oficina)
   ========================================================= */

function producaoVazia() {
    return {
        lines: []
    };
}


export function ensureFabricacaoProducao() {

    const raw = getFabricacaoProducao();

    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return producaoVazia();


    const pro = producaoVazia();

    const rawLines =
        Array.isArray(raw.lines) ? raw.lines : [];


    pro.lines = rawLines
        .map(item => ({

            id: String(item?.id ?? '').trim(),

            name: cleanText(item?.name),

            quantity:
                normalizeFabricacaoQuantity(item?.quantity) ?? 1
        }))
        .filter(line => line.id || line.name)
        .map(line => ({
            ...line,

            id: line.id || fabricacaoSlug(line.name)
        }));


    return pro;
}


export function fabricacaoProducaoAdd(productId) {

    const catalogo =
        ensureFabricacaoCatalogo();

    const produto =
        catalogo.produtos[productId];

    if (!produto) {

        return {
            ok: false,
            message: 'Produto não encontrado no catálogo.'
        };
    }


    const pro =
        ensureFabricacaoProducao();


    const existing =
        pro.lines.find(line => line.id === productId);


    if (existing) {

        existing.quantity =
            roundFabricacaoQuantity(existing.quantity + 1);

    } else {

        pro.lines.push({
            id: productId,
            name: produto.name,
            quantity: 1
        });
    }


    saveFabricacaoProducao(pro);


    return {
        ok: true,
        message: `${produto.name} na produção (qtd ${existing ? existing.quantity : 1}).`,

        producao: pro
    };
}


export function fabricacaoProducaoAdicionarSelecionados(ids) {

    const catalogo =
        ensureFabricacaoCatalogo();

    const pro =
        ensureFabricacaoProducao();


    const adicionados = [];


    for (const id of Array.isArray(ids) ? ids : []) {

        const produto =
            catalogo.produtos[id];

        if (!produto)
            continue;


        const existing =
            pro.lines.find(line => line.id === id);


        if (existing) {

            existing.quantity =
                roundFabricacaoQuantity(existing.quantity + 1);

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
            message: 'Selecione ao menos um item na lista.',
            producao: pro
        };
    }


    saveFabricacaoProducao(pro);


    return {
        ok: true,
        message:
            `${adicionados.length} produto(s) na produção (quantidade inicial 1 — ajuste no carrinho): ${adicionados.join(', ')}.`,

        producao: pro
    };
}


export function fabricacaoProducaoSetQuantity(index, quantityRaw) {

    const pro =
        ensureFabricacaoProducao();

    const position = Number(index);

    if (
        !Number.isInteger(position) ||
        position < 0 ||
        position >= pro.lines.length
    ) {

        return {
            ok: false,
            message: 'Item não encontrado na produção.'
        };
    }


    const quantity =
        normalizeFabricacaoQuantity(quantityRaw);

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


export function fabricacaoProducaoRemoveLine(index) {

    const pro =
        ensureFabricacaoProducao();

    const position = Number(index);

    if (
        !Number.isInteger(position) ||
        position < 0 ||
        position >= pro.lines.length
    ) {

        return {
            ok: false,
            message: 'Item não encontrado na produção.'
        };
    }


    const [removed] =
        pro.lines.splice(position, 1);

    saveFabricacaoProducao(pro);


    return {
        ok: true,
        message: `${removed.name || removed.id} removido da produção.`,

        producao: pro
    };
}


export function fabricacaoProducaoLimpar() {

    const pro =
        saveFabricacaoProducao(producaoVazia());

    return {
        ok: true,
        message: 'Lista de produção limpa',

        producao: pro
    };
}


export function fabricacaoProducaoSubTab() {

    const draft =
        ensureFabricacaoDraft();

    return draft.subTab;
}


export function fabricacaoProducaoSetSubTab(subTab) {

    const draft =
        ensureFabricacaoDraft();

    draft.subTab =
        subTab === 'cadastro' ? 'cadastro' : 'producao';

    return saveFabricacaoDraft(draft);
}


/* =========================================================
   RASCUNHO DO PRODUTO (cadastro/edicao)
   ========================================================= */

function draftVazio() {
    return {
        productId: null,
        name: '',
        insumos: [],
        subTab: 'producao'
    };
}


export function ensureFabricacaoDraft() {

    const raw = getFabricacaoDraft();

    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return draftVazio();


    const draft = draftVazio();

    if (raw.productId)
        draft.productId = String(raw.productId);

    draft.name = cleanText(raw.name);

    if (Array.isArray(raw.insumos)) {

        for (const item of raw.insumos) {

            const isObject = !!item && typeof item === 'object' && !Array.isArray(item);

            const code =
                normalizeFabricacaoCode(isObject ? item.code : item);

            if (!code)
                continue;

            const quantity =
                normalizeFabricacaoQuantity(
                    isObject ? item.quantity : null
                ) ?? 1;

            draft.insumos.push({ code, quantity });
        }

        sortDraftBom(draft);
    }

    draft.subTab =
        raw.subTab === 'cadastro' ? 'cadastro' : 'producao';

    return draft;
}


function sortDraftBom(draft) {

    draft.insumos.sort((a, b) =>
        a.code.localeCompare(b.code, 'pt-BR', NUMERIC_LOCALE));
}


export function fabricacaoDraftStart(productId) {

    const catalogo = ensureFabricacaoCatalogo();

    const draft = draftVazio();

    draft.subTab =
        ensureFabricacaoDraft().subTab;

    const produto =
        productId && catalogo.produtos[productId];

    if (produto) {

        draft.productId = productId;

        draft.name = produto.name;

        draft.insumos = produto.insumos
            .map(entry => ({
                code: entry.code,
                quantity: entry.quantity
            }));
    }


    return saveFabricacaoDraft(draft);
}


export function fabricacaoDraftNovo() {

    const draft = draftVazio();

    draft.subTab =
        ensureFabricacaoDraft().subTab;

    return saveFabricacaoDraft(draft);
}


export function fabricacaoDraftAddInsumo(codeRaw, quantityRaw, nameRaw = '') {

    const code =
        normalizeFabricacaoCode(codeRaw);

    if (!code) {

        return {
            ok: false,
            message: 'Informe um código de insumo válido (ex.: MAT101, ORS-4840).'
        };
    }


    const quantity =
        normalizeFabricacaoQuantity(quantityRaw);

    if (quantity === null) {

        return {
            ok: false,
            message: `Quantidade inválida para o insumo ${code}.`
        };
    }


    const catalogo =
        ensureFabricacaoCatalogo();

    const registeredNow = !catalogo.insumos[code];

    if (registeredNow) {

        catalogo.insumos[code] = {
            code,
            name: cleanText(nameRaw) || code
        };

        saveFabricacaoCatalogoData(catalogo);
    }


    const draft =
        ensureFabricacaoDraft();


    const existing =
        draft.insumos.find(entry => entry.code === code);

    if (existing) {

        existing.quantity =
            roundFabricacaoQuantity(existing.quantity + quantity);

    } else {

        draft.insumos.push({
            code,
            quantity
        });

        sortDraftBom(draft);
    }


    saveFabricacaoDraft(draft);


    return {
        ok: true,
        message: registeredNow
            ? `${code} adicionado ao rascunho (insumo novo na lista: ${cleanText(nameRaw) || code}).`
            : `${code} adicionado ao rascunho.`,

        catalogo,
        draft
    };
}


export function fabricacaoDraftRemoveInsumo(index) {

    const draft =
        ensureFabricacaoDraft();

    const position = Number(index);

    if (
        !Number.isInteger(position) ||
        position < 0 ||
        position >= draft.insumos.length
    ) {

        return {
            ok: false,
            message: 'Insumo não encontrado no rascunho.'
        };
    }


    const [removed] =
        draft.insumos.splice(position, 1);

    saveFabricacaoDraft(draft);


    return {
        ok: true,
        message: `${removed.code} removido do rascunho.`,
        draft
    };
}


export function fabricacaoDraftSaveProduct(nameRaw = '') {

    const draft =
        ensureFabricacaoDraft();


    const name =
        cleanText(nameRaw ?? '') || draft.name;

    if (!name) {

        return {
            ok: false,
            message: 'Informe o nome do produto.'
        };
    }


    if (!draft.insumos.length) {

        return {
            ok: false,
            message: 'Adicione pelo menos um insumo ao produto.'
        };
    }


    const slug =
        fabricacaoSlug(name);


    const catalogo =
        ensureFabricacaoCatalogo();


    if (
        draft.productId &&
        draft.productId !== slug &&
        catalogo.produtos[draft.productId]
    ) {
        delete catalogo.produtos[draft.productId];
    }


    catalogo.produtos[slug] = {
        name,

        insumos: draft.insumos.map(entry => ({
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


export function fabricacaoDraftDeleteProduct() {

    const draft =
        ensureFabricacaoDraft();


    if (!draft.productId) {

        return {
            ok: false,
            message: 'Selecione um produto cadastrado para apagar.'
        };
    }


    const catalogo =
        ensureFabricacaoCatalogo();


    const nome =
        catalogo.produtos[draft.productId]?.name || draft.productId;

    delete catalogo.produtos[draft.productId];

    saveFabricacaoCatalogoData(catalogo);


    const limpo = draftVazio();

    limpo.subTab = draft.subTab;

    saveFabricacaoDraft(limpo);


    return {
        ok: true,
        message: `Produto "${nome}" apagado do catálogo.`,
        catalogo
    };
}


export function fabricacaoDraftSetInsumos(rows) {

    const draft =
        ensureFabricacaoDraft();

    const catalogo =
        ensureFabricacaoCatalogo();


    const insumos = [];

    const invalidos = [];

    let catalogoAlterado = false;


    for (const row of Array.isArray(rows) ? rows : []) {

        const code =
            normalizeFabricacaoCode(row?.code);

        const name =
            cleanText(row?.name);


        if (!code) {

            invalidos.push(
                name || cleanText(row?.code) || '(vazio)'
            );

            continue;
        }


        const quantity =
            normalizeFabricacaoQuantity(row?.quantity) ?? 1;


        if (!catalogo.insumos[code]) {

            catalogo.insumos[code] = {
                code,
                name: name || code
            };

            catalogoAlterado = true;
        }


        const existing =
            insumos.find(entry => entry.code === code);


        if (existing) {

            existing.quantity =
                roundFabricacaoQuantity(existing.quantity + quantity);

        } else {

            insumos.push({ code, quantity });
        }
    }


    if (catalogoAlterado)
        saveFabricacaoCatalogoData(catalogo);


    if (invalidos.length) {

        return {
            ok: false,
            message: `Código de insumo inválido: ${invalidos.join(', ')}.`

        };
    }


    draft.insumos = insumos;

    sortDraftBom(draft);

    saveFabricacaoDraft(draft);


    return {
        ok: true,
        message:
            insumos.length
                ? `${insumos.length} insumo(s) na receita.`
                : 'Receita vazia.',

        draft,
        catalogo
    };
}


export function fabricacaoDeleteProduto(productId) {

    const catalogo =
        ensureFabricacaoCatalogo();

    const draft =
        ensureFabricacaoDraft();


    if (
        !productId ||
        !catalogo.produtos[productId]
    ) {

        return {
            ok: false,
            message: 'Produto não encontrado no catálogo.'
        };
    }


    const nome =
        catalogo.produtos[productId].name || productId;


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


/* =========================================================
   BACKUP (exportar / importar JSON)
   ========================================================= */

export function fabricacaoExportarCatalogoJson() {
    return JSON.stringify(ensureFabricacaoCatalogo(), null, 2);
}


export function fabricacaoImportarCatalogoJson(text, replace = false) {

    let parsed = null;

    try {
        parsed = JSON.parse(String(text ?? ''));
    } catch (e) {

        return {
            ok: false,
            message: 'JSON inválido. Cole o conteúdo exportado pelo painel.'
        };
    }


    const incoming =
        normalizeCatalogo(parsed);


    const insumosCount =
        Object.keys(incoming.insumos).length;

    const produtosCount =
        Object.keys(incoming.produtos).length;


    if (!insumosCount && !produtosCount) {

        return {
            ok: false,
            message: 'O JSON não contém insumos nem produtos válidos.'
        };
    }


    const catalogo = replace
        ? incoming
        : (() => {

            const atual =
                ensureFabricacaoCatalogo();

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
