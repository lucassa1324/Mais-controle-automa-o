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
const TMP = path.join(os.tmpdir(), 'mais-controle-fabricacao');

fs.mkdirSync(TMP, { recursive: true });

const ENTRY = path.join(TMP, 'fabricacao-entry.js');

fs.writeFileSync(ENTRY, `
import {
    normalizeFabricacaoCode,
    fabricacaoSlug,
    normalizeFabricacaoQuantity,
    roundFabricacaoQuantity,
    formatFabricacaoQuantity,
    normalizeCatalogo,
    ensureFabricacaoCatalogo,
    fabricacaoRestaurarPadrao,
    getFabricacaoProdutos,
    getFabricacaoInsumos,
    parseFabricacaoLines,
    computeFabricacao,
    applyFabricacaoNaTransferencia,
    ensureFabricacaoProducao,
    fabricacaoProducaoAdd,
    fabricacaoProducaoSetQuantity,
    fabricacaoProducaoRemoveLine,
    fabricacaoProducaoLimpar,
    fabricacaoProducaoSubTab,
    fabricacaoProducaoSetSubTab,
    fabricacaoProducaoAdicionarSelecionados,
    computeFabricacaoProducao,
    applyFabricacaoProducaoNaTransferencia,
    ensureFabricacaoDraft,
    fabricacaoDraftStart,
    fabricacaoDraftNovo,
    fabricacaoDraftSetInsumos,
    fabricacaoDraftAddInsumo,
    fabricacaoDraftRemoveInsumo,
    fabricacaoDraftSaveProduct,
    fabricacaoDraftDeleteProduct,
    fabricacaoDeleteProduto,
    fabricacaoBuscaTermo,
    fabricacaoExportarCatalogoJson,
    fabricacaoImportarCatalogoJson
} from ${JSON.stringify(`${BASE}/src/fabricacao.js`)};
import {
    getFabricacaoCatalogoData,
    getFabricacaoDraft,
    getItemsFromStorage,
    getCodesFromStorage,
    getMetadataFromStorage,
    loadActiveTab,
    saveActiveTab
} from ${JSON.stringify(`${BASE}/src/storage.js`)};
import { appState } from ${JSON.stringify(`${BASE}/src/state.js`)};

export {
    normalizeFabricacaoCode,
    fabricacaoSlug,
    normalizeFabricacaoQuantity,
    roundFabricacaoQuantity,
    formatFabricacaoQuantity,
    normalizeCatalogo,
    ensureFabricacaoCatalogo,
    fabricacaoRestaurarPadrao,
    getFabricacaoProdutos,
    getFabricacaoInsumos,
    parseFabricacaoLines,
    computeFabricacao,
    applyFabricacaoNaTransferencia,
    ensureFabricacaoProducao,
    fabricacaoProducaoAdd,
    fabricacaoProducaoSetQuantity,
    fabricacaoProducaoRemoveLine,
    fabricacaoProducaoLimpar,
    fabricacaoProducaoSubTab,
    fabricacaoProducaoSetSubTab,
    fabricacaoProducaoAdicionarSelecionados,
    computeFabricacaoProducao,
    applyFabricacaoProducaoNaTransferencia,
    ensureFabricacaoDraft,
    fabricacaoDraftStart,
    fabricacaoDraftNovo,
    fabricacaoDraftSetInsumos,
    fabricacaoDraftAddInsumo,
    fabricacaoDraftRemoveInsumo,
    fabricacaoDraftSaveProduct,
    fabricacaoDraftDeleteProduct,
    fabricacaoDeleteProduto,
    fabricacaoBuscaTermo,
    fabricacaoExportarCatalogoJson,
    fabricacaoImportarCatalogoJson,
    getFabricacaoCatalogoData,
    getFabricacaoDraft,
    getItemsFromStorage,
    getCodesFromStorage,
    getMetadataFromStorage,
    loadActiveTab,
    saveActiveTab,
    appState
};
`, 'utf8');

const OUT = path.join(TMP, 'b-fabricacao.js');

await esbuild.build({
    bundle: true, format: 'iife', globalName: '__EXPORTS',
    target: ['chrome100'], charset: 'utf8', legalComments: 'none', logLevel: 'error',
    entryPoints: [ENTRY], outfile: OUT
});


function runInFreshSandbox(builder = () => ({ body: el('body') })) {

    const dom = builder();

    const sb = makeSandbox(dom);

    vm.runInContext(fs.readFileSync(OUT, 'utf8'), sb, { filename: 'b-fabricacao.js' });

    return { T: sb.__EXPORTS, dom, sb };
}


/* ---------- códigos, slug e quantidades ---------- */

const T0 = runInFreshSandbox();

assert.equal(T0.T.normalizeFabricacaoCode('mat389'), 'MAT389');
assert.equal(T0.T.normalizeFabricacaoCode('MAT 389'), 'MAT389');
assert.equal(T0.T.normalizeFabricacaoCode('ors-4840'), 'ORS-4840');
assert.equal(T0.T.normalizeFabricacaoCode('sin_00000414'), 'SIN_00000414');
assert.equal(T0.T.normalizeFabricacaoCode('UN'), null);
assert.equal(T0.T.normalizeFabricacaoCode('luva galvanizada'), null);
assert.equal(T0.T.normalizeFabricacaoCode(''), null);

assert.equal(T0.T.fabricacaoSlug('Chafariz de Óleo'), 'chafariz-de-oleo');
assert.equal(T0.T.fabricacaoSlug('  CAVALETE  '), 'cavalete');
assert.equal(T0.T.fabricacaoSlug('___'), 'produto');

assert.equal(T0.T.normalizeFabricacaoQuantity('2,5'), 2.5);
assert.equal(T0.T.normalizeFabricacaoQuantity('0'), null);
assert.equal(T0.T.normalizeFabricacaoQuantity('-3'), null);
assert.equal(T0.T.normalizeFabricacaoQuantity('abc'), null);
assert.equal(T0.T.normalizeFabricacaoQuantity(null), null);

assert.equal(T0.T.formatFabricacaoQuantity(0.1 + 0.2), '0.3');
assert.equal(T0.T.formatFabricacaoQuantity(22), '22');
assert.equal(T0.T.formatFabricacaoQuantity(6.25), '6.25');

console.log('OK   fabricação: códigos MAT/SIN/ORS, slug sem acento e quantidades decimais');


/* ---------- semente padrão ---------- */

const T1 = runInFreshSandbox();

const padrao = T1.T.ensureFabricacaoCatalogo();

assert.equal(padrao.version, 1);
assert.equal(padrao.produtos.chafariz.name, 'Chafariz');
assert.deepEqual(padrao.produtos.chafariz.insumos.map(entry => entry.code), ['MAT096', 'MAT501']);
assert.equal(padrao.produtos.chafariz.insumos.find(entry => entry.code === 'MAT501').quantity, 2);
assert.equal(padrao.produtos.cavalete.name, 'Cavalete');
assert.equal(padrao.insumos.MAT501.name, 'Redução galvanizada 1x3/4');

/* semente persistida em storage */
const salvo = T1.T.getFabricacaoCatalogoData();
assert.equal(salvo.produtos.chafariz.name, 'Chafariz');

assert.equal(T1.T.getFabricacaoProdutos().length, 2);
assert.equal(T1.T.getFabricacaoInsumos().length, Object.keys(padrao.insumos).length);

console.log('OK   fabricação: catálogo padrão (chafariz + cavalete) semeado no storage');


/* ---------- parse das linhas de produção ---------- */

assert.deepEqual(
    T1.T.parseFabricacaoLines('Chafariz; 3\nCavalete 4\n# comentario\nluva; abc'),
    {
        lines: [
            { name: 'Chafariz', quantity: 3, rawName: 'Chafariz' },
            { name: 'Cavalete', quantity: 4, rawName: 'Cavalete' }
        ],
        missing: [],
        ignored: ['luva; abc']
    }
);

assert.deepEqual(
    T1.T.parseFabricacaoLines('cavalete; 0,5\nchafariz - 2'),
    {
        lines: [
            { name: 'cavalete', quantity: 0.5, rawName: 'cavalete' },
            { name: 'chafariz', quantity: 2, rawName: 'chafariz' }
        ],
        missing: [],
        ignored: []
    }
);

assert.deepEqual(
    T1.T.parseFabricacaoLines('chafariz; 2\n\nChafariz; 3'),
    {
        lines: [{ name: 'chafariz', quantity: 5, rawName: 'chafariz' }],
        missing: [],
        ignored: []
    }
);

console.log('OK   fabricação: parse "nome; qty", "nome qty", comentários e linhas repetidas');


/* ---------- explosão de insumos (derivada do cadastro do usuário) ---------- */

T1.T.fabricacaoRestaurarPadrao();

const bomChafariz =
    new Map(padrao.produtos.chafariz.insumos.map(entry => [entry.code, entry.quantity]));

const bomCavalete =
    new Map(padrao.produtos.cavalete.insumos.map(entry => [entry.code, entry.quantity]));

const resultado = T1.T.computeFabricacao('Chafariz; 3\nCavalete 4\nPipa');

assert.deepEqual(resultado.produtos, [
    { id: 'chafariz', name: 'Chafariz', quantity: 3, insumosCount: bomChafariz.size },
    { id: 'cavalete', name: 'Cavalete', quantity: 4, insumosCount: bomCavalete.size }
]);

assert.deepEqual(resultado.missing, ['Pipa']);

/* união dos códigos das duas receitas, ordenada */
const codes = [...new Set([...bomChafariz.keys(), ...bomCavalete.keys()])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'variant' }));

assert.deepEqual(resultado.order, codes);

for (const code of resultado.order) {

    const esperado =
        T1.T.roundFabricacaoQuantity(
            3 * (bomChafariz.get(code) ?? 0) +
            4 * (bomCavalete.get(code) ?? 0)
        );

    assert.equal(resultado.items[code].quantity, esperado);
}

assert.equal(
    resultado.items[codes[0]].name,
    padrao.insumos[codes[0]].name
);

/* meio chafariz (quantidades decimais) */
const meio = T1.T.computeFabricacao('chafariz; 0,5');

for (const [codeOf, quantityOf] of bomChafariz) {
    assert.equal(
        meio.items[codeOf].quantity,
        T1.T.roundFabricacaoQuantity(quantityOf * 0.5)
    );
}

console.log('OK   fabricação: explosão (3 Chafariz + 4 Cavalete) segue a receita do catálogo e valida produtos ausentes');


/* ---------- aplicar na transferência ---------- */

const carga = T1.T.applyFabricacaoNaTransferencia('Chafariz; 2\nCavalete; 3');

assert.equal(carga.ok, true);
assert.equal(carga.count, codes.length);

const itensTransferencia = T1.T.getItemsFromStorage();

for (const code of carga.result.order) {

    const esperado =
        T1.T.formatFabricacaoQuantity(
            T1.T.roundFabricacaoQuantity(
                2 * (bomChafariz.get(code) ?? 0) +
                3 * (bomCavalete.get(code) ?? 0)
            )
        );

    assert.deepEqual(itensTransferencia[code], { code, quantity: esperado });
}

assert.deepEqual(T1.T.getCodesFromStorage(), carga.result.order);
assert.deepEqual(T1.T.getMetadataFromStorage(), { orderNumber: '', description: '' });
assert.equal(T1.T.appState.activeFlow, 'transfer');
assert.equal(T1.T.appState.automationState, 'idle');

const falha = T1.T.applyFabricacaoNaTransferencia('Pipa; 1');
assert.equal(falha.ok, false);
assert.ok(falha.message.includes('Pipa'));

const vazia = T1.T.applyFabricacaoNaTransferencia('');
assert.equal(vazia.ok, false);

console.log('OK   fabricação: carga na Transferência (qtd somadas) e validação de produtos ausentes');


/* ---------- rascunho do produto ---------- */

const T2 = runInFreshSandbox();
T2.T.fabricacaoRestaurarPadrao();

assert.deepEqual(T2.T.ensureFabricacaoDraft(), { productId: null, name: '', insumos: [], subTab: 'producao' });

const edit1 = T2.T.fabricacaoDraftStart('chafariz');
assert.equal(edit1.productId, 'chafariz');
assert.equal(edit1.name, 'Chafariz');
assert.equal(edit1.insumos.length, bomChafariz.size);
assert.equal(edit1.subTab, 'producao');

/* insumo novo na receita (registra nome) */
const add1 = T2.T.fabricacaoDraftAddInsumo('mat103', '3', 'Cotovelo 90 galvanizado');
assert.equal(add1.ok, true);
assert.equal(add1.catalogo.insumos.MAT103.name, 'Cotovelo 90 galvanizado');
assert.ok(add1.draft.insumos.find(entry => entry.code === 'MAT103'));

/* soma na mesma entrada */
const add2 = T2.T.fabricacaoDraftAddInsumo('MAT103', '2,5', '');
assert.ok(add2.draft.insumos.find(entry => entry.code === 'MAT103'));
assert.equal(add2.draft.insumos.find(entry => entry.code === 'MAT103').quantity, 5.5);

const invalido = T2.T.fabricacaoDraftAddInsumo('luva galvanizada', '2', '');
assert.equal(invalido.ok, false);

const semQtd = T2.T.fabricacaoDraftAddInsumo('MAT104', 'abc', '');
assert.equal(semQtd.ok, false);

console.log('OK   fabricação: rascunho carrega receita e registra insumo novo (com nome)');


/* ---------- salvar / renomear / apagar produto ---------- */

const salva1 = T2.T.fabricacaoDraftSaveProduct('Chafariz Premium');
assert.equal(salva1.ok, true);
const catSalvo = T2.T.getFabricacaoCatalogoData();
assert.equal(catSalvo.produtos['chafariz-premium'].name, 'Chafariz Premium');
assert.equal(catSalvo.produtos['chafariz-premium'].insumos.length, bomChafariz.size + 1);
assert.equal(catSalvo.produtos.chafariz, undefined);

const rascunhoSalvo = T2.T.getFabricacaoDraft();
assert.equal(rascunhoSalvo.productId, 'chafariz-premium');

/* rascunho totalmente novo, sem nome: não salva */
T2.T.fabricacaoDraftNovo();

const semNome = T2.T.fabricacaoDraftSaveProduct('   ');
assert.equal(semNome.ok, false);

/* volta ao rascunho do produto salvo */
T2.T.fabricacaoDraftStart('chafariz-premium');

const erroRemocao = T2.T.fabricacaoDraftRemoveInsumo(99);
assert.equal(erroRemocao.ok, false);

const remocao = T2.T.fabricacaoDraftRemoveInsumo(0);
assert.equal(remocao.ok, true);

const deleteFora = T2.T.fabricacaoDraftDeleteProduct();
assert.equal(deleteFora.ok, true);
assert.equal(T2.T.getFabricacaoCatalogoData().produtos['chafariz-premium'], undefined);
assert.deepEqual(T2.T.ensureFabricacaoDraft().productId, null);
assert.equal(T2.T.ensureFabricacaoDraft().subTab, 'producao');

console.log('OK   fabricação: salvar renomeando produto e apagar do catálogo (sub-aba preservada)');


/* ---------- exportar / importar / restaurar ---------- */

T2.T.fabricacaoRestaurarPadrao();
T2.T.fabricacaoDraftStart('chafariz');

const backup = T2.T.fabricacaoExportarCatalogoJson();

assert.ok(backup.includes('"chafariz"'));

const textoInvalido = T2.T.fabricacaoImportarCatalogoJson('isto não é json', true);
assert.equal(textoInvalido.ok, false);

const textoVazio = T2.T.fabricacaoImportarCatalogoJson('{}', true);
assert.equal(textoVazio.ok, false);

const textoSemDados = T2.T.fabricacaoImportarCatalogoJson(JSON.stringify({ insumos: 'x', produtos: 'y' }), true);
assert.equal(textoSemDados.ok, false);

/* apaga tudo pela rotura do storage e reimporta do backup */
T2.sb.__store.delete('mc_fabricacao_catalogo');

const importado = T2.T.fabricacaoImportarCatalogoJson(backup, true);

assert.equal(importado.ok, true);
const catImportado = T2.T.getFabricacaoCatalogoData();

assert.equal(catImportado.produtos.chafariz.name, 'Chafariz');
assert.equal(catImportado.produtos.chafariz.insumos.length, bomChafariz.size);
assert.equal(catImportado.insumos.MAT102.name, 'Joelho galvanizado');

/* import com receita compacta (nomes inline) */
const inline = T2.T.fabricacaoImportarCatalogoJson(JSON.stringify({
    produtos: [
        { name: 'Portão', insumos: [{ code: 'MAT200', quantity: 4, name: 'Cantoneira 20x20' }, { code: 'MAT101', quantity: 2 }] }
    ]
}), false);

assert.equal(inline.ok, true);
const catInline = T2.T.getFabricacaoCatalogoData();
assert.equal(catInline.produtos.portao.insumos.length, 2);
assert.equal(catInline.insumos.MAT200.name, 'Cantoneira 20x20');
assert.equal(catInline.produtos.chafariz.name, 'Chafariz');

console.log('OK   fabricação: export/import JSON, validação e receita compacta com nome inline');


/* ---------- lista de produção (carrinho p/ oficina) ---------- */

const T4 = runInFreshSandbox();
T4.T.fabricacaoRestaurarPadrao();

assert.deepEqual(T4.T.ensureFabricacaoProducao(), { lines: [] });

/* add soma +1 no mesmo produto */
assert.equal(T4.T.fabricacaoProducaoAdd('chafariz').ok, true);
assert.equal(T4.T.fabricacaoProducaoAdd('chafariz').ok, true);
assert.equal(T4.T.fabricacaoProducaoAdd('cavalete').ok, true);

assert.deepEqual(T4.T.ensureFabricacaoProducao().lines, [
    { id: 'chafariz', name: 'Chafariz', quantity: 2 },
    { id: 'cavalete', name: 'Cavalete', quantity: 1 }
]);

/* produto fora do catálogo */
assert.equal(T4.T.fabricacaoProducaoAdd('pipa').ok, false);

/* quantidade decimal e validações */
const qtyP = T4.T.fabricacaoProducaoSetQuantity(1, '2,5');
assert.equal(qtyP.ok, true);
assert.equal(qtyP.producao.lines[1].quantity, 2.5);

assert.equal(T4.T.fabricacaoProducaoSetQuantity(9, '2').ok, false);
assert.equal(T4.T.fabricacaoProducaoSetQuantity(0, 'abc').ok, false);

/* explosão ligada ao carrinho: Chafariz×2 + Cavalete×2,5 */
const resProducao = T4.T.computeFabricacaoProducao();

const codesProducao = [...new Set([...bomChafariz.keys(), ...bomCavalete.keys()])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'variant' }));

assert.deepEqual(resProducao.order, codesProducao);

for (const code of codesProducao) {

    const esperado =
        T4.T.roundFabricacaoQuantity(
            2 * (bomChafariz.get(code) ?? 0) +
            2.5 * (bomCavalete.get(code) ?? 0)
        );

    assert.equal(resProducao.items[code].quantity, esperado);
}

/* aplicar no carrinho atual */
const cargaProducao = T4.T.applyFabricacaoProducaoNaTransferencia();
assert.equal(cargaProducao.ok, true);
assert.deepEqual(T4.T.getCodesFromStorage(), codesProducao);

const itensProducao = T4.T.getItemsFromStorage();
for (const code of codesProducao) {

    const esperado =
        T4.T.formatFabricacaoQuantity(
            T4.T.roundFabricacaoQuantity(
                2 * (bomChafariz.get(code) ?? 0) +
                2.5 * (bomCavalete.get(code) ?? 0)
            )
        );

    assert.deepEqual(itensProducao[code], { code, quantity: esperado });
}

assert.equal(T4.T.appState.activeFlow, 'transfer');
assert.equal(T4.T.appState.automationState, 'idle');

/* remoção e limpeza */
const remP = T4.T.fabricacaoProducaoRemoveLine(0);
assert.equal(remP.ok, true);
assert.deepEqual(remP.producao.lines, [{ id: 'cavalete', name: 'Cavalete', quantity: 2.5 }]);
assert.equal(T4.T.fabricacaoProducaoRemoveLine(9).ok, false);

const limparP = T4.T.fabricacaoProducaoLimpar();
assert.equal(limparP.ok, true);
assert.deepEqual(limparP.producao.lines, []);

const vaziaProducao = T4.T.applyFabricacaoProducaoNaTransferencia();
assert.equal(vaziaProducao.ok, false);

console.log('OK   fabricação: carrinho de produção (add/qtd/remover/limpar) e carga na Transferência');


/* ---------- seleção múltipla (modal de produção) ---------- */

const T5 = runInFreshSandbox();
T5.T.fabricacaoRestaurarPadrao();

/* lote: chafariz (novo) + cavalete (novo) + pipa (ignorado) */
const lote = T5.T.fabricacaoProducaoAdicionarSelecionados([
    'chafariz',
    'cavalete',
    'pipa'
]);

assert.equal(lote.ok, true);
assert.deepEqual(lote.producao.lines, [
    { id: 'chafariz', name: 'Chafariz', quantity: 1 },
    { id: 'cavalete', name: 'Cavalete', quantity: 1 }
]);

/* item que já está no carrinho soma +1 */
const loteRepetido = T5.T.fabricacaoProducaoAdicionarSelecionados(['cavalete']);
assert.equal(loteRepetido.ok, true);
assert.equal(loteRepetido.producao.lines.find(l => l.id === 'cavalete').quantity, 2);

/* nada selecionado */
const nadaSelecionado = T5.T.fabricacaoProducaoAdicionarSelecionados([]);
assert.equal(nadaSelecionado.ok, false);

const foraCatalogo = T5.T.fabricacaoProducaoAdicionarSelecionados(['pipa']);
assert.equal(foraCatalogo.ok, false);

console.log('OK   fabricação: ADICIONAR PRODUTO em lote (checkbox do modal) e valores do carrinho');


/* ---------- modal de cadastro: setInsumos (id + nome + qtd) ---------- */

T5.T.fabricacaoDraftNovo();

const receita = T5.T.fabricacaoDraftSetInsumos([
    { code: 'mat003', quantity: '3', name: 'Luva galvanizada' },
    { code: 'MAT100', quantity: '2' },
    { code: 'MAT100', quantity: '1' }
]);

assert.equal(receita.ok, true);

/* linhas repetidas somam e ordenam por código */
assert.deepEqual(receita.draft.insumos, [
    { code: 'MAT003', quantity: 3 },
    { code: 'MAT100', quantity: 3 }
]);

/* insumo novo registrado com o nome informado */
assert.equal(T5.T.getFabricacaoCatalogoData().insumos.MAT003.name, 'Luva galvanizada');

/* nome de insumo existente não é sobrescrito */
assert.equal(T5.T.getFabricacaoCatalogoData().insumos.MAT100.name, 'Tubo galvanizado 1/2 (6m)');

/* código inválido aborta o salvamento */
const receitaInvalida = T5.T.fabricacaoDraftSetInsumos([
    { code: 'luva galvanizada', quantity: '2' }
]);
assert.equal(receitaInvalida.ok, false);
assert.ok(receitaInvalida.message.includes('luva galvanizada'));

/* rascunho anterior preservado quando a validação falha */
assert.equal(T5.T.getFabricacaoDraft().insumos.length, 2);

/* salva o item produzido pela modal */
T5.T.fabricacaoDraftSetInsumos([
    { code: 'MAT003', quantity: '3', name: 'Luva galvanizada EXEMPLO' }
]);

const itemSalvo = T5.T.fabricacaoDraftSaveProduct('Suporte de tubo');
assert.equal(itemSalvo.ok, true);
assert.ok(T5.T.getFabricacaoCatalogoData().produtos['suporte-de-tubo']);
assert.equal(
    T5.T.getFabricacaoCatalogoData().produtos['suporte-de-tubo'].insumos[0].code,
    'MAT003'
);

/* nome de insumo já cadastrado não muda com novo cadastro de item */
assert.equal(T5.T.getFabricacaoCatalogoData().insumos.MAT003.name, 'Luva galvanizada');

console.log('OK   fabricação: modal de cadastro (id/nome/qtd), soma de linhas e validação');


/* ---------- lápis e lixeira na lista de itens ---------- */

T5.T.fabricacaoDraftStart('suporte-de-tubo');
assert.equal(T5.T.ensureFabricacaoDraft().productId, 'suporte-de-tubo');
assert.equal(T5.T.ensureFabricacaoDraft().insumos.length, 1);

/* apagar id inexistente falha */
assert.equal(T5.T.fabricacaoDeleteProduto('pipa').ok, false);

/* apagar item da lista */
const apagar = T5.T.fabricacaoDeleteProduto('suporte-de-tubo');
assert.equal(apagar.ok, true);
assert.equal(T5.T.getFabricacaoCatalogoData().produtos['suporte-de-tubo'], undefined);

/* apagar o item em edição resetou o rascunho */
assert.equal(T5.T.ensureFabricacaoDraft().productId, null);

console.log('OK   fabricação: lixeira apaga o item e limpa o rascunho em edição');


/* ---------- busca (termo vazio NÃO pode filtrar tudo fora) ---------- */

assert.equal(T5.T.fabricacaoBuscaTermo(''), '');
assert.equal(T5.T.fabricacaoBuscaTermo('  '), '');
assert.equal(T5.T.fabricacaoBuscaTermo('Chafariz DE Óleo  '), 'chafariz de oleo');

/* antes: slug('') = 'produto' esvaziava toda lista sem filtro */
const termoPuro = T5.T.fabricacaoBuscaTermo('   ');
if (termoPuro) throw new Error('termo vazio deveria ser vazio para não filtrar');

/* id também casa com o filtro */
assert.equal(
    T5.T.fabricacaoBuscaTermo('Tubo Galvanizado').includes('tubo galvanizado'),
    true
);

console.log('OK   fabricação: busca por nome (normaliza acentos/caixa) e termo vazio lista tudo');


/* ---------- sub-abas produção/cadastro ---------- */

assert.equal(T4.T.fabricacaoProducaoSubTab(), 'producao');

T4.T.fabricacaoProducaoSetSubTab('cadastro');
assert.equal(T4.T.fabricacaoProducaoSubTab(), 'cadastro');

/* valor desconhecido volta para produção */
T4.T.fabricacaoProducaoSetSubTab('xingling');
assert.equal(T4.T.fabricacaoProducaoSubTab(), 'producao');

/* novo rascunho preserva a sub-aba ativa */
T4.T.fabricacaoProducaoSetSubTab('cadastro');
T4.T.fabricacaoDraftStart('chafariz');
assert.equal(T4.T.fabricacaoProducaoSubTab(), 'cadastro');
assert.equal(T4.T.fabricacaoDraftNovo().subTab, 'cadastro');

console.log('OK   fabricação: sub-abas Produção/Cadastro persistidas no rascunho');


/* ---------- persistência da aba ---------- */

const T3 = runInFreshSandbox();

T3.T.saveActiveTab('fabricacao');
assert.equal(T3.T.loadActiveTab(), 'fabricacao');

T3.T.saveActiveTab('transferencia');
assert.equal(T3.T.loadActiveTab(), 'transferencia');

console.log('OK   fabricação: aba ativa persistida entre reinicializações');


console.log('OK   fabricação: todos os testes de catálogo e explosão de insumos passaram');
