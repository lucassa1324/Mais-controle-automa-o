import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import '../rateio.js';
import '../storage.js';

const R = globalThis.Rateio;
const S = globalThis.RateioStorage;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const scripts = ['rateio.js', 'storage.js', 'app.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8'));

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

let passou = 0;
let falhou = 0;

async function teste(nome, fn) {
  try {
    await fn();
    passou++;
    console.log('ok   - ' + nome);
  } catch (erro) {
    falhou++;
    console.error('FALHA - ' + nome);
    console.error(erro && erro.stack ? erro.stack : erro);
  }
}

async function abrirApp(opcoes = {}) {
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    url: 'https://rateio.local/',
    pretendToBeVisual: true
  });
  const w = dom.window;
  w.confirm = () => (opcoes.confirmar !== undefined ? opcoes.confirmar : true);
  w.scrollTo = () => {};
  if (!w.HTMLElement.prototype.scrollIntoView) w.HTMLElement.prototype.scrollIntoView = function () {};
  if (opcoes.storageInicial) {
    for (const [k, v] of Object.entries(opcoes.storageInicial)) w.localStorage.setItem(k, v);
  }
  for (const code of scripts) w.eval(code);
  await tick(5);
  return dom;
}

function el(w, id) { return w.document.getElementById(id); }
function todos(w, sel) { return Array.from(w.document.querySelectorAll(sel)); }
function clicar(w, alvo) { alvo.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); }
function digitar(w, campo, valor) { campo.value = valor; campo.dispatchEvent(new w.Event('input', { bubbles: true })); }
function selecionar(w, campo, valor) { campo.value = valor; campo.dispatchEvent(new w.Event('change', { bubbles: true })); }
function enviar(w, form) { form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); }
function textosLinha(tr) { return Array.from(tr.children).map(td => td.textContent.replace(/\s+/g, ' ').trim()); }
function estadoSalvo(w) { return JSON.parse(w.localStorage.getItem(S.CHAVE)); }
function ultimoToast(w) {
  const lista = todos(w, '#toastStack .toast');
  return lista.length ? lista[lista.length - 1] : null;
}

/* ---------- Testes ---------- */

await teste('estado inicial: vazio, indicador de salvamento e botões de exportação desabilitados', async () => {
  const { window: w } = await abrirApp();
  assert.equal(el(w, 'kpiItensValor').textContent, '0');
  assert.equal(el(w, 'kpiUnidadesValor').textContent, '0');
  assert.equal(el(w, 'kpiContratosValor').textContent, '0');
  assert.equal(el(w, 'kpiStatusValor').textContent, '—');
  assert.equal(el(w, 'saveText').textContent, 'Salvo localmente');
  assert.equal(el(w, 'btnCopiarMatriz').disabled, true);
  assert.equal(el(w, 'btnExportarCsv').disabled, true);
  assert.match(el(w, 'panel-resumo').textContent, /Nenhuma devolução cadastrada/);
  assert.equal(el(w, 'parseDevolucoes').textContent, 'Nenhum texto colado.');
  assert.equal(el(w, 'dataBody').hidden, false);
  assert.equal(el(w, 'panel-detalhado').hidden, true);
  assert.equal(el(w, 'panel-matriz').hidden, true);
  assert.equal(el(w, 'txtDevolucoes').value, '');
});

await teste('carregar exemplo: KPIs, resumo, detalhe, matriz e cache', async () => {
  const { window: w } = await abrirApp();
  clicar(w, el(w, 'btnExemplo'));
  await tick(5);

  assert.equal(el(w, 'kpiItensValor').textContent, '4');
  assert.equal(el(w, 'kpiUnidadesValor').textContent, '34');
  assert.equal(el(w, 'kpiContratosValor').textContent, '3');
  assert.equal(el(w, 'kpiStatusValor').textContent, 'OK');
  assert.ok(el(w, 'kpiStatus').classList.contains('kpi-ok'));
  assert.match(el(w, 'kpiUnidadesHint').textContent, /100% rateadas/);
  assert.equal(el(w, 'dataBody').hidden, true);
  assert.equal(el(w, 'btnToggleDados').getAttribute('aria-expanded'), 'false');
  assert.equal(el(w, 'btnToggleDadosTexto').textContent, 'Expandir');

  const salvo = estadoSalvo(w);
  assert.equal(salvo.devolucoes.length, 4);
  assert.equal(salvo.saldos.length, 11);
  assert.equal(salvo.abaAtiva, 'resumo');
  assert.equal(salvo.dadosAbertos, false);
  assert.ok(salvo.textoDevolucoes.includes('1001 | Parafuso'));
  assert.equal(el(w, 'txtDevolucoes').value, salvo.textoDevolucoes);
  assert.equal(el(w, 'txtSaldos').value, salvo.textoSaldos);
  assert.match(el(w, 'saveText').textContent, /^Salvo localmente · \d{2}:\d{2}:\d{2}$/);
  assert.match(el(w, 'parseDevolucoes').textContent, /4 itens reconhecidos/);
  assert.match(el(w, 'parseSaldos').textContent, /11 saldos reconhecidos/);

  assert.equal(todos(w, '#panel-resumo .resumo-table tbody tr').length, 4);
  assert.equal(todos(w, '#panel-resumo .badge-ok').length, 5);
  assert.equal(el(w, 'tabCountResumo').textContent, '4');
  assert.equal(el(w, 'tabCountDetalhado').textContent, '11');
  assert.equal(el(w, 'tabCountMatriz').textContent, '4');
  assert.equal(el(w, 'btnCopiarMatriz').disabled, false);
  assert.equal(el(w, 'btnExportarCsv').disabled, false);

  const linhasDetalhe = todos(w, '#panel-detalhado .detalhe-table tbody tr');
  assert.equal(linhasDetalhe.length, 11);
  assert.equal(todos(w, '#panel-detalhado .detalhe-table tbody tr.row-sobra').length, 3);
  assert.equal(todos(w, '#panel-detalhado .badge-sobra').length, 3);
  assert.deepEqual(textosLinha(linhasDetalhe[0]), ['1001', 'Parafuso Sextavado M8 x 40mm', 'Obra Centro Sobra +1', '9.500', '3', '+1', '+4', '9.504']);
  assert.deepEqual(textosLinha(linhasDetalhe[3]), ['1002', 'Cabo Flexível 2,5mm² Azul (rolo 100m)', 'Obra Centro Sobra +1 · empate', '1.250', '2', '+1', '+3', '1.253']);
  assert.deepEqual(textosLinha(linhasDetalhe[4]), ['1002', 'Cabo Flexível 2,5mm² Azul (rolo 100m)', 'Obra Norte', '1.250', '2', '0', '+2', '1.252']);
  assert.deepEqual(textosLinha(linhasDetalhe[9]), ['2050', 'Conector Wago 3 vias', 'Obra Norte Sobra +2', '400', '1', '+2', '+3', '403']);

  const linhasMatriz = todos(w, '#panel-matriz .matrix-table tbody tr');
  assert.equal(linhasMatriz.length, 4);
  assert.deepEqual(textosLinha(linhasMatriz[0]), ['1001', 'Parafuso Sextavado M8 x 40mm', '4', '3', '3', '10', 'OK']);
  assert.deepEqual(textosLinha(linhasMatriz[2]), ['1003', 'Argamassa AC-III 20kg', '0', '6', '6', '12', 'OK']);
  assert.deepEqual(textosLinha(todos(w, '#panel-matriz .matrix-table tfoot tr')[0]), ['Total', 'Total por contrato', '8', '14', '12', '34', '']);
  assert.equal(todos(w, '#panel-matriz .matrix-table thead th').length, 7);
});

await teste('abas: clique, teclado e persistência da aba ativa', async () => {
  const { window: w } = await abrirApp();
  clicar(w, el(w, 'btnExemplo'));
  await tick(5);

  clicar(w, el(w, 'tab-detalhado'));
  assert.equal(el(w, 'panel-detalhado').hidden, false);
  assert.equal(el(w, 'panel-resumo').hidden, true);
  assert.equal(el(w, 'tab-detalhado').getAttribute('aria-selected'), 'true');
  assert.equal(estadoSalvo(w).abaAtiva, 'detalhado');

  el(w, 'tab-detalhado').focus();
  el(w, 'tab-detalhado').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(estadoSalvo(w).abaAtiva, 'matriz');
  assert.equal(el(w, 'panel-matriz').hidden, false);
  assert.equal(w.document.activeElement, el(w, 'tab-matriz'));

  el(w, 'tab-matriz').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  assert.equal(estadoSalvo(w).abaAtiva, 'resumo');
  assert.equal(el(w, 'panel-resumo').hidden, false);
});

await teste('filtros do rateio detalhado: contrato, texto, item, limpar e persistência', async () => {
  const { window: w } = await abrirApp();
  clicar(w, el(w, 'btnExemplo'));
  await tick(5);
  clicar(w, el(w, 'tab-detalhado'));

  assert.equal(el(w, 'filtroContagem').textContent, '11 linhas');
  assert.equal(el(w, 'btnLimparFiltros').hidden, true);

  selecionar(w, el(w, 'filtroContrato'), 'obra norte');
  assert.equal(todos(w, '#panel-detalhado .detalhe-table tbody tr').length, 4);
  assert.equal(el(w, 'filtroContagem').textContent, 'Exibindo 4 de 11 linhas');
  assert.equal(el(w, 'btnLimparFiltros').hidden, false);
  assert.equal(estadoSalvo(w).filtros.contrato, 'obra norte');

  digitar(w, el(w, 'filtroTexto'), 'argamassa');
  let linhas = todos(w, '#panel-detalhado .detalhe-table tbody tr');
  assert.equal(linhas.length, 1);
  assert.deepEqual(textosLinha(linhas[0]), ['1003', 'Argamassa AC-III 20kg', 'Obra Norte', '320', '6', '0', '+6', '326']);
  assert.equal(todos(w, '#panel-detalhado .detalhe-table tfoot tr').length, 1);
  assert.match(todos(w, '#panel-detalhado .detalhe-table tfoot tr')[0].textContent, /Total \(linhas filtradas\)/);

  digitar(w, el(w, 'filtroTexto'), 'obra centro 2050');
  assert.equal(todos(w, '#panel-detalhado .detalhe-table tbody tr').length, 0);
  assert.match(el(w, 'detalhadoConteudo').textContent, /Nenhuma linha encontrada/);
  assert.equal(el(w, 'filtroContagem').textContent, 'Exibindo 0 de 11 linhas');

  clicar(w, w.document.querySelector('[data-acao-global="limpar-filtros"]'));
  assert.equal(todos(w, '#panel-detalhado .detalhe-table tbody tr').length, 11);
  assert.equal(el(w, 'filtroTexto').value, '');
  assert.equal(el(w, 'filtroItem').value, '');
  assert.equal(el(w, 'filtroContrato').value, '');
  assert.equal(el(w, 'btnLimparFiltros').hidden, true);
  assert.equal(estadoSalvo(w).filtros.texto, '');
});

await teste('F5: restaura dados, textos, aba, filtros e seção de dados do localStorage', async () => {
  const primeira = await abrirApp();
  const w1 = primeira.window;
  clicar(w1, el(w1, 'btnExemplo'));
  await tick(5);
  clicar(w1, el(w1, 'tab-detalhado'));
  selecionar(w1, el(w1, 'filtroContrato'), 'obra sul');
  digitar(w1, el(w1, 'filtroTexto'), 'cabo');
  clicar(w1, el(w1, 'tab-matriz'));
  clicar(w1, el(w1, 'btnToggleDados'));
  assert.equal(el(w1, 'dataBody').hidden, false);
  await tick(300);

  const snapshot = { [S.CHAVE]: w1.localStorage.getItem(S.CHAVE) };
  const segunda = await abrirApp({ storageInicial: snapshot });
  const w2 = segunda.window;

  assert.equal(el(w2, 'kpiItensValor').textContent, '4');
  assert.equal(el(w2, 'kpiUnidadesValor').textContent, '34');
  assert.equal(el(w2, 'kpiStatusValor').textContent, 'OK');
  assert.equal(el(w2, 'panel-matriz').hidden, false);
  assert.equal(el(w2, 'panel-detalhado').hidden, true);
  assert.equal(el(w2, 'dataBody').hidden, false);
  assert.equal(el(w2, 'btnToggleDadosTexto').textContent, 'Recolher');
  assert.equal(el(w2, 'filtroTexto').value, 'cabo');
  assert.equal(el(w2, 'filtroContrato').value, 'obra sul');
  assert.match(el(w2, 'txtDevolucoes').value, /1001 \| Parafuso/);
  assert.match(el(w2, 'txtSaldos').value, /Obra Sul/);
  assert.match(el(w2, 'saveText').textContent, /^Salvo localmente · /);

  clicar(w2, el(w2, 'tab-detalhado'));
  const linhas = todos(w2, '#panel-detalhado .detalhe-table tbody tr');
  assert.equal(linhas.length, 1);
  assert.deepEqual(textosLinha(linhas[0]).slice(0, 3), ['1002', 'Cabo Flexível 2,5mm² Azul (rolo 100m)', 'Obra Sul']);
  assert.equal(el(w2, 'filtroContagem').textContent, 'Exibindo 1 de 11 linhas');
});

await teste('colagem em lote: importar devoluções, colar saldos com auto-importação e linhas inválidas', async () => {
  const { window: w } = await abrirApp();

  el(w, 'txtDevolucoes').value = 'Código | Material | Quantidade\n9001 | Item X | 10\n9002 | Item Y | 5\nlinha inválida';
  el(w, 'txtDevolucoes').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.match(el(w, 'parseDevolucoes').textContent, /2 itens reconhecidos/);
  assert.match(el(w, 'parseDevolucoes').textContent, /1 linha ignorada/);
  assert.equal(estadoSalvo(w), null, 'digitar não deve importar automaticamente');

  clicar(w, el(w, 'btnImportarDevolucoes'));
  assert.equal(estadoSalvo(w).devolucoes.length, 2);
  assert.equal(el(w, 'kpiItensValor').textContent, '2');
  assert.equal(el(w, 'kpiUnidadesValor').textContent, '15');
  assert.equal(el(w, 'kpiStatusValor').textContent, 'Pendente');
  assert.ok(el(w, 'kpiStatus').classList.contains('kpi-erro'));
  assert.equal(todos(w, '#panel-resumo .resumo-table tbody tr').length, 2);
  assert.equal(todos(w, '#panel-resumo .resumo-table tbody .badge-danger').length, 2);
  assert.match(el(w, 'panel-resumo').textContent, /Sem contrato/);
  assert.match(el(w, 'panel-resumo').textContent, /2 pendências na conferência/);
  assert.match(ultimoToast(w).textContent, /2 itens importados em Devoluções · 1 linha ignorada/);

  const taSaldos = el(w, 'txtSaldos');
  taSaldos.value = '9001 | Item X | 100 | Obra A\n9001 | Item X | 200 | Obra B\n9002 | Item Y | 50 | Obra A';
  taSaldos.dispatchEvent(new w.Event('input', { bubbles: true }));
  taSaldos.dispatchEvent(new w.Event('paste', { bubbles: true }));
  await tick(10);

  assert.equal(estadoSalvo(w).saldos.length, 3);
  assert.equal(el(w, 'kpiContratosValor').textContent, '2');
  assert.equal(el(w, 'kpiStatusValor').textContent, 'OK');
  assert.ok(el(w, 'kpiStatus').classList.contains('kpi-ok'));
  assert.match(el(w, 'kpiUnidadesHint').textContent, /100% rateadas/);
  assert.match(ultimoToast(w).textContent, /3 saldos importados em Saldos por Contrato/);

  const linhas = todos(w, '#panel-detalhado .detalhe-table tbody tr');
  assert.equal(linhas.length, 3);
  assert.deepEqual(textosLinha(linhas[0]), ['9001', 'Item X', 'Obra A', '100', '5', '0', '+5', '105']);
  assert.deepEqual(textosLinha(linhas[1]), ['9001', 'Item X', 'Obra B', '200', '5', '0', '+5', '205']);
  assert.deepEqual(textosLinha(linhas[2]), ['9002', 'Item Y', 'Obra A', '50', '5', '0', '+5', '55']);
  assert.deepEqual(textosLinha(todos(w, '#panel-matriz .matrix-table tfoot tr')[0]), ['Total', 'Total por contrato', '10', '5', '15', '']);

  const antes = JSON.stringify(estadoSalvo(w).saldos);
  taSaldos.value = 'lixo\n9001 | Item X | abc | Obra A';
  taSaldos.dispatchEvent(new w.Event('input', { bubbles: true }));
  clicar(w, el(w, 'btnImportarSaldos'));
  assert.equal(JSON.stringify(estadoSalvo(w).saldos), antes, 'importação inválida não altera os saldos');
  assert.match(el(w, 'parseSaldos').textContent, /Nenhuma linha válida encontrada/);
  assert.match(el(w, 'parseSaldos').textContent, /2 linhas ignoradas/);
  assert.match(ultimoToast(w).textContent, /Nenhuma linha válida no Bloco 2/);
  assert.equal(todos(w, '#panel-detalhado .detalhe-table tbody tr').length, 3);
});

await teste('entrada manual: adicionar, atualizar, validar, editar, excluir e desfazer', async () => {
  const { window: w } = await abrirApp();

  digitar(w, el(w, 'inpDevCodigo'), 'm-10');
  digitar(w, el(w, 'inpDevMaterial'), 'Teste <b>X</b>');
  digitar(w, el(w, 'inpDevQtd'), '1.000');
  enviar(w, el(w, 'formDevolucao'));
  assert.deepEqual(estadoSalvo(w).devolucoes, [{ codigo: 'M-10', material: 'Teste <b>X</b>', qtd: 1000 }]);
  assert.equal(el(w, 'inpDevCodigo').value, '');
  assert.ok(el(w, 'wrapTabelaDevolucoes').innerHTML.includes('&lt;b&gt;'));
  assert.equal(w.document.querySelector('#wrapTabelaDevolucoes b'), null, 'HTML do material deve ser escapado');
  assert.match(ultimoToast(w).textContent, /adicionado às devoluções/);

  digitar(w, el(w, 'inpDevCodigo'), 'M-10');
  digitar(w, el(w, 'inpDevQtd'), '5');
  enviar(w, el(w, 'formDevolucao'));
  assert.deepEqual(estadoSalvo(w).devolucoes, [{ codigo: 'M-10', material: 'Teste <b>X</b>', qtd: 5 }]);
  assert.match(ultimoToast(w).textContent, /já existia e foi atualizado/);

  digitar(w, el(w, 'inpDevCodigo'), 'M-20');
  digitar(w, el(w, 'inpDevMaterial'), 'Item Y');
  digitar(w, el(w, 'inpDevQtd'), '2,5');
  enviar(w, el(w, 'formDevolucao'));
  assert.match(el(w, 'erroDev').textContent, /Quantidade inválida/);
  assert.equal(estadoSalvo(w).devolucoes.length, 1);
  digitar(w, el(w, 'inpDevQtd'), '3');
  enviar(w, el(w, 'formDevolucao'));
  assert.equal(estadoSalvo(w).devolucoes.length, 2);

  clicar(w, w.document.querySelector('[data-acao="editar-dev"][data-codigo="M-10"]'));
  assert.equal(el(w, 'inpDevCodigo').value, 'M-10');
  assert.equal(el(w, 'inpDevQtd').value, '5');
  assert.equal(el(w, 'editandoDevChip').hidden, false);
  assert.equal(el(w, 'btnSalvarDev').textContent, 'Salvar alterações');
  assert.ok(w.document.querySelector('[data-acao="editar-dev"][data-codigo="M-10"]').closest('tr').classList.contains('row-editing'));
  digitar(w, el(w, 'inpDevQtd'), '8');
  enviar(w, el(w, 'formDevolucao'));
  assert.equal(estadoSalvo(w).devolucoes.find(d => d.codigo === 'M-10').qtd, 8);
  assert.equal(el(w, 'btnSalvarDev').textContent, 'Adicionar item');
  assert.equal(el(w, 'editandoDevChip').hidden, true);
  assert.match(ultimoToast(w).textContent, /Item M-10 atualizado/);

  digitar(w, el(w, 'inpSaldoCodigo'), 'M-10');
  digitar(w, el(w, 'inpSaldoContrato'), 'Obra A');
  digitar(w, el(w, 'inpSaldoEstoque'), '9.500');
  enviar(w, el(w, 'formSaldo'));
  assert.deepEqual(estadoSalvo(w).saldos, [{ codigo: 'M-10', insumo: 'Teste <b>X</b>', contrato: 'Obra A', estoque: 9500 }]);

  digitar(w, el(w, 'inpSaldoCodigo'), 'M-10');
  digitar(w, el(w, 'inpSaldoContrato'), 'obra a');
  digitar(w, el(w, 'inpSaldoEstoque'), '100');
  enviar(w, el(w, 'formSaldo'));
  assert.equal(estadoSalvo(w).saldos.length, 1);
  assert.equal(estadoSalvo(w).saldos[0].contrato, 'Obra A');
  assert.equal(estadoSalvo(w).saldos[0].estoque, 100);
  assert.match(ultimoToast(w).textContent, /atualizado/);

  digitar(w, el(w, 'inpSaldoCodigo'), 'M-10');
  digitar(w, el(w, 'inpSaldoContrato'), 'Obra B');
  digitar(w, el(w, 'inpSaldoEstoque'), '50');
  enviar(w, el(w, 'formSaldo'));
  digitar(w, el(w, 'inpSaldoCodigo'), 'Z-9');
  digitar(w, el(w, 'inpSaldoContrato'), 'Obra A');
  digitar(w, el(w, 'inpSaldoEstoque'), '7');
  enviar(w, el(w, 'formSaldo'));
  assert.equal(estadoSalvo(w).saldos.length, 3);
  assert.equal(estadoSalvo(w).saldos[2].insumo, '');

  assert.equal(el(w, 'kpiStatusValor').textContent, 'Pendente');
  assert.equal(el(w, 'kpiItensValor').textContent, '3');
  assert.equal(el(w, 'kpiContratosValor').textContent, '2');
  assert.match(el(w, 'kpiItensHint').textContent, /2 devolvidos · 1 só em saldo/);
  assert.equal(todos(w, '#panel-resumo .resumo-table tbody tr').length, 3);
  assert.equal(todos(w, '#panel-resumo .resumo-table tbody .badge-danger').length, 2);
  assert.match(el(w, 'panel-detalhado').textContent, /M-20.*sem contrato cadastrado/s);
  assert.match(el(w, 'panel-detalhado').textContent, /Z-9.*saldo cadastrado sem devolução/s);

  const linhas = todos(w, '#panel-detalhado .detalhe-table tbody tr');
  assert.equal(linhas.length, 2);
  assert.deepEqual(textosLinha(linhas[0]), ['M-10', 'Teste <b>X</b>', 'Obra A', '100', '4', '0', '+4', '104']);
  assert.deepEqual(textosLinha(linhas[1]), ['M-10', 'Teste <b>X</b>', 'Obra B', '50', '4', '0', '+4', '54']);

  const matriz = todos(w, '#panel-matriz .matrix-table tbody tr');
  assert.equal(matriz.length, 3);
  assert.deepEqual(textosLinha(matriz[1]), ['M-20', 'Item Y', '0', '0', '0', 'Sem contrato']);
  assert.deepEqual(textosLinha(matriz[2]), ['Z-9', 'Sem descrição', '0', '0', '0', 'Sem devolução']);

  clicar(w, w.document.querySelector('[data-acao="editar-saldo"][data-chave="M-10||obra a"]'));
  assert.equal(el(w, 'inpSaldoCodigo').value, 'M-10');
  assert.equal(el(w, 'inpSaldoContrato').value, 'Obra A');
  assert.equal(el(w, 'inpSaldoEstoque').value, '100');
  assert.equal(el(w, 'btnSalvarSaldo').textContent, 'Salvar alterações');
  digitar(w, el(w, 'inpSaldoContrato'), 'Obra C');
  digitar(w, el(w, 'inpSaldoEstoque'), '200');
  enviar(w, el(w, 'formSaldo'));
  assert.deepEqual(estadoSalvo(w).saldos.map(s => [s.codigo, s.contrato, s.estoque]), [
    ['M-10', 'Obra B', 50],
    ['Z-9', 'Obra A', 7],
    ['M-10', 'Obra C', 200]
  ]);
  assert.equal(el(w, 'btnSalvarSaldo').textContent, 'Vincular contrato');
  assert.equal(el(w, 'editandoSaldoChip').hidden, true);

  clicar(w, w.document.querySelector('[data-acao="excluir-saldo"][data-chave="Z-9||obra a"]'));
  assert.equal(estadoSalvo(w).saldos.length, 2);
  assert.equal(todos(w, '#panel-resumo .resumo-table tbody tr').length, 2);
  assert.match(el(w, 'kpiStatusHint').textContent, /1 item pendente/);
  const desfazer = ultimoToast(w).querySelector('.toast-acao');
  assert.equal(desfazer.textContent, 'Desfazer');
  clicar(w, desfazer);
  assert.equal(estadoSalvo(w).saldos.length, 3);
  assert.equal(todos(w, '#panel-resumo .resumo-table tbody tr').length, 3);
  assert.match(el(w, 'kpiStatusHint').textContent, /2 itens pendentes/);

  clicar(w, w.document.querySelector('[data-acao="excluir-dev"][data-codigo="M-20"]'));
  assert.equal(estadoSalvo(w).devolucoes.length, 1);
  assert.equal(estadoSalvo(w).saldos.length, 3, 'excluir devolução não remove saldos');
  clicar(w, ultimoToast(w).querySelector('.toast-acao'));
  assert.equal(estadoSalvo(w).devolucoes.length, 2);
});

await teste('copiar matriz (TSV) e exportar CSV', async () => {
  const { window: w } = await abrirApp();
  clicar(w, el(w, 'btnExemplo'));
  await tick(5);

  let copiado = null;
  Object.defineProperty(w.navigator, 'clipboard', {
    value: { writeText: (t) => { copiado = t; return Promise.resolve(); } },
    configurable: true
  });
  clicar(w, el(w, 'btnCopiarMatriz'));
  await tick(5);
  const ex = R.obterExemplo();
  assert.equal(copiado, R.gerarTsvMatriz(R.calcularRateio(ex.devolucoes, ex.saldos)));
  assert.match(copiado, /^Código\tInsumo\tObra Centro\tObra Norte\tObra Sul\tTotal\tStatus/);
  assert.match(ultimoToast(w).textContent, /Matriz copiada/);

  let blobCapturado = null;
  let nomeDownload = null;
  let hrefCapturado = null;
  w.URL.createObjectURL = (blob) => { blobCapturado = blob; return 'blob:fake'; };
  w.URL.revokeObjectURL = () => {};
  const clickOriginal = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () { nomeDownload = this.download; hrefCapturado = this.href; };
  clicar(w, el(w, 'btnExportarCsv'));
  await tick(5);
  w.HTMLAnchorElement.prototype.click = clickOriginal;

  assert.match(nomeDownload, /^rateio-devolucoes-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.equal(hrefCapturado, 'blob:fake');
  assert.ok(blobCapturado);
  const buffer = await new Promise((resolve, reject) => {
    const fr = new w.FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsArrayBuffer(blobCapturado);
  });
  const bytes = new Uint8Array(buffer);
  assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf], 'CSV deve ter BOM UTF-8');
  const texto = new TextDecoder('utf-8').decode(bytes.slice(3));
  assert.ok(texto.startsWith('Código;Material;Contrato;Estoque Atual;Base Igualitária;Sobra;Qtd a Devolver;Novo Saldo Final;Observação\r\n'));
  assert.ok(texto.includes('1001;Parafuso Sextavado M8 x 40mm;Obra Centro;9500;3;1;4;9504;Sobra +1 (maior saldo)\r\n'));
  assert.ok(texto.includes('TOTAL;;;19640;30;4;34;19674;'));
  assert.match(ultimoToast(w).textContent, /CSV exportado/);
});

await teste('limpar cache / resetar: confirmação, limpeza e exemplo com confirmação', async () => {
  const { window: w } = await abrirApp();
  clicar(w, el(w, 'btnExemplo'));
  await tick(5);

  w.confirm = () => false;
  clicar(w, el(w, 'btnReset'));
  assert.equal(el(w, 'kpiItensValor').textContent, '4');
  assert.equal(estadoSalvo(w).devolucoes.length, 4);

  clicar(w, el(w, 'btnExemplo'));
  assert.equal(el(w, 'kpiItensValor').textContent, '4', 'exemplo cancelado não altera nada');

  digitar(w, el(w, 'inpDevCodigo'), 'TMP');
  digitar(w, el(w, 'inpDevQtd'), '1');
  enviar(w, el(w, 'formDevolucao'));
  assert.equal(estadoSalvo(w).devolucoes.length, 5);
  w.confirm = () => false;
  clicar(w, el(w, 'btnExemplo'));
  assert.equal(estadoSalvo(w).devolucoes.length, 5);
  w.confirm = () => true;
  clicar(w, el(w, 'btnExemplo'));
  assert.equal(estadoSalvo(w).devolucoes.length, 4);

  clicar(w, el(w, 'btnReset'));
  assert.equal(el(w, 'kpiItensValor').textContent, '0');
  assert.equal(el(w, 'kpiUnidadesValor').textContent, '0');
  assert.equal(el(w, 'kpiStatusValor').textContent, '—');
  assert.equal(el(w, 'txtDevolucoes').value, '');
  assert.equal(el(w, 'txtSaldos').value, '');
  assert.equal(el(w, 'dataBody').hidden, false);
  assert.equal(el(w, 'panel-resumo').hidden, false);
  assert.match(el(w, 'panel-resumo').textContent, /Nenhuma devolução cadastrada/);
  const salvo = estadoSalvo(w);
  assert.deepEqual(salvo.devolucoes, []);
  assert.deepEqual(salvo.saldos, []);
  assert.equal(salvo.textoDevolucoes, '');
  assert.equal(salvo.textoSaldos, '');
  assert.equal(salvo.abaAtiva, 'resumo');
  assert.deepEqual(salvo.filtros, { texto: '', item: '', contrato: '' });
  assert.equal(salvo.dadosAbertos, true);
  assert.match(ultimoToast(w).textContent, /Cache local limpo/);
});

await teste('cache corrompido: inicia limpo, avisa e continua funcional', async () => {
  const { window: w } = await abrirApp({ storageInicial: { [S.CHAVE]: '{isso não é json' } });
  assert.equal(el(w, 'kpiItensValor').textContent, '0');
  assert.equal(el(w, 'kpiStatusValor').textContent, '—');
  assert.match(el(w, 'toastStack').textContent, /cache local estava corrompido/);
  clicar(w, el(w, 'btnExemplo'));
  assert.equal(el(w, 'kpiItensValor').textContent, '4');
  assert.equal(estadoSalvo(w).devolucoes.length, 4);
});

await teste('salvamento automático com debounce no textarea e indicador', async () => {
  const { window: w } = await abrirApp();
  assert.equal(w.localStorage.getItem(S.CHAVE), null);
  digitar(w, el(w, 'txtDevolucoes'), '1001 | Item | 3');
  assert.equal(el(w, 'saveText').textContent, 'Salvando...');
  assert.equal(w.localStorage.getItem(S.CHAVE), null);
  await tick(300);
  assert.match(el(w, 'saveText').textContent, /^Salvo localmente · \d{2}:\d{2}:\d{2}$/);
  const salvo = estadoSalvo(w);
  assert.equal(salvo.textoDevolucoes, '1001 | Item | 3');
  assert.deepEqual(salvo.devolucoes, [], 'texto no textarea não importa sozinho ao digitar');
  assert.equal(el(w, 'parseDevolucoes').textContent.includes('1 item reconhecido'), true);
});

console.log('\n' + passou + ' teste(s) de DOM aprovado(s), ' + falhou + ' falha(s).');
if (falhou > 0) process.exit(1);
