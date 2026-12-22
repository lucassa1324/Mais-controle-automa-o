import assert from 'node:assert/strict';
import '../rateio.js';
import '../storage.js';

const R = globalThis.Rateio;
const S = globalThis.RateioStorage;

let passou = 0;
let falhou = 0;

function teste(nome, fn) {
  try {
    fn();
    passou++;
    console.log('ok   - ' + nome);
  } catch (erro) {
    falhou++;
    console.error('FALHA - ' + nome);
    console.error(erro && erro.stack ? erro.stack : erro);
  }
}

function perto(a, b, msg) {
  assert.equal(a, b, msg);
}

function somaColuna(linhas, campo) {
  return linhas.reduce((acc, l) => acc + l[campo], 0);
}

/* ---------- Quantidade ---------- */

teste('parseQuantidade aceita inteiros e separador de milhar com ponto', () => {
  assert.deepEqual(R.parseQuantidade('10'), { ok: true, valor: 10, motivo: '' });
  assert.equal(R.parseQuantidade('9.500').valor, 9500);
  assert.equal(R.parseQuantidade('1.234.567').valor, 1234567);
  assert.equal(R.parseQuantidade(' 9 500 ').valor, 9500);
  assert.equal(R.parseQuantidade('1,500').valor, 1500);
  assert.equal(R.parseQuantidade('1,234,567').valor, 1234567);
  assert.equal(R.parseQuantidade('0').valor, 0);
});

teste('parseQuantidade rejeita decimais, negativos, texto e vazio', () => {
  for (const entrada of ['9,5', '2.5', '1.234,56', '1234.567', '-5', 'abc', '', '   ', '10a', '1.2345']) {
    assert.equal(R.parseQuantidade(entrada).ok, false, 'deveria rejeitar: ' + JSON.stringify(entrada));
  }
});

/* ---------- Parsing de devoluções ---------- */

teste('parseDevolucoes reconhece pipe, tab, ponto e vírgula, vírgula e espaços múltiplos', () => {
  const texto = [
    'Código | Material | Quantidade Devolvida',
    '1001 | Parafuso M8 | 10',
    '1002\tCabo 2,5mm\t7',
    '1003;Argamassa;12',
    '1004,Conector,5',
    '1005   Porca   3',
    '',
    '1006 | Arruela | 9.500'
  ].join('\n');
  const res = R.parseDevolucoes(texto);
  assert.equal(res.ignoradas.length, 0);
  assert.equal(res.itens.length, 6);
  assert.deepEqual(res.itens[0], { codigo: '1001', material: 'Parafuso M8', qtd: 10 });
  assert.deepEqual(res.itens[1], { codigo: '1002', material: 'Cabo 2,5mm', qtd: 7 });
  assert.deepEqual(res.itens[2], { codigo: '1003', material: 'Argamassa', qtd: 12 });
  assert.deepEqual(res.itens[3], { codigo: '1004', material: 'Conector', qtd: 5 });
  assert.deepEqual(res.itens[4], { codigo: '1005', material: 'Porca', qtd: 3 });
  assert.equal(res.itens[5].qtd, 9500);
});

teste('parseDevolucoes soma códigos duplicados e normaliza o código', () => {
  const res = R.parseDevolucoes('ab-1 | Item A | 4\nAB-1 | Item A | 6\nab-1 | outro | 1.000');
  assert.equal(res.itens.length, 1);
  assert.equal(res.itens[0].codigo, 'AB-1');
  assert.equal(res.itens[0].qtd, 1010);
  assert.equal(res.itens[0].material, 'Item A');
  assert.equal(res.duplicados, 2);
});

teste('parseDevolucoes reporta linhas ignoradas com número e motivo', () => {
  const res = R.parseDevolucoes([
    'Código | Material | Qtd',
    '1001 | Ok | 5',
    '1002 | Sem qtd',
    '1003 | Negativo | -2',
    '1004 | Zero | 0',
    '1005 | Decimal | 2,5',
    '1006 | Texto | abc',
    '| Vazio | 3'
  ].join('\n'));
  assert.equal(res.itens.length, 1);
  assert.equal(res.ignoradas.length, 6);
  assert.deepEqual(res.ignoradas.map(i => i.linha), [3, 4, 5, 6, 7, 8]);
  assert.match(res.ignoradas[0].motivo, /3 colunas/);
});

teste('parseDevolucoes ignora cabeçalho e aceita material vazio', () => {
  const res = R.parseDevolucoes('CODIGO;DESCRICAO;QTDE DEVOLVIDA\n1001;;4');
  assert.equal(res.ignoradas.length, 0);
  assert.deepEqual(res.itens, [{ codigo: '1001', material: '', qtd: 4 }]);
});

/* ---------- Parsing de saldos ---------- */

teste('parseSaldos reconhece formato, milhar com ponto e contrato com espaços', () => {
  const texto = [
    'Código | Insumo | Qtde Estoque | Centro de Custo',
    '1001 | Parafuso M8 | 9.500 | Obra Centro',
    '1001 | Parafuso M8 | 4.200 | Obra Norte',
    '1002; Cabo; 1.250; Obra Sul',
    '1003\tArgamassa\t320\tObra  Norte ',
    '1004,Conector,0,Obra X'
  ].join('\n');
  const res = R.parseSaldos(texto);
  assert.equal(res.ignoradas.length, 0);
  assert.equal(res.saldos.length, 5);
  assert.deepEqual(res.saldos[0], { codigo: '1001', insumo: 'Parafuso M8', contrato: 'Obra Centro', estoque: 9500 });
  assert.deepEqual(res.saldos[2], { codigo: '1002', insumo: 'Cabo', contrato: 'Obra Sul', estoque: 1250 });
  assert.equal(res.saldos[3].contrato, 'Obra Norte');
  assert.equal(res.saldos[4].estoque, 0);
});

teste('parseSaldos soma duplicados de código + contrato (ignorando caixa/acentos)', () => {
  const res = R.parseSaldos('1001 | A | 10 | Obra São\n1001 | A | 5 | obra sao\n1001 | A | 7 | Obra Norte');
  assert.equal(res.saldos.length, 2);
  assert.equal(res.saldos[0].estoque, 15);
  assert.equal(res.saldos[0].contrato, 'Obra São');
  assert.equal(res.duplicados, 1);
});

teste('parseSaldos ignora linhas com colunas erradas ou valores inválidos', () => {
  const res = R.parseSaldos([
    'Código | Insumo | Qtde Estoque | Centro de Custo',
    '1001 | A | 10 | Obra A',
    '1001 | A | 10',
    '1002 | B | abc | Obra A',
    '1003 | C | 10 | ',
    '1004 | D | 1.234,5 | Obra A',
    '1005 | E | 5 | Obra B'
  ].join('\n'));
  assert.equal(res.saldos.length, 2);
  assert.equal(res.ignoradas.length, 4);
  assert.deepEqual(res.ignoradas.map(i => i.linha), [3, 4, 5, 6]);
});

/* ---------- Cálculo do rateio ---------- */

teste('exemplo: totais gerais e rateio de cada item', () => {
  const ex = R.obterExemplo();
  assert.equal(ex.devolucoes.length, 4);
  assert.equal(ex.saldos.length, 11);
  const calc = R.calcularRateio(ex.devolucoes, ex.saldos);
  assert.equal(calc.totais.itens, 4);
  assert.equal(calc.totais.unidadesDevolvidas, 34);
  assert.equal(calc.totais.unidadesRateadas, 34);
  assert.equal(calc.totais.contratos, 3);
  assert.equal(calc.totais.pendentes, 0);
  assert.equal(calc.totais.linhas, 11);
  assert.deepEqual(calc.contratos, ['Obra Centro', 'Obra Norte', 'Obra Sul']);

  const item = (cod) => calc.itens.find(i => i.codigo === cod);

  const i1001 = item('1001');
  assert.equal(i1001.status, 'ok');
  assert.deepEqual(i1001.linhas.map(l => [l.contrato, l.base, l.sobra, l.qtdDevolver, l.novoSaldo]),
    [['Obra Centro', 3, 1, 4, 9504], ['Obra Norte', 3, 0, 3, 4203], ['Obra Sul', 3, 0, 3, 1303]]);
  assert.equal(i1001.linhas[0].recebeuSobra, true);
  assert.equal(i1001.linhas[0].empate, false);

  const i1002 = item('1002');
  assert.deepEqual(i1002.linhas.map(l => [l.contrato, l.base, l.sobra, l.qtdDevolver, l.novoSaldo]),
    [['Obra Centro', 2, 1, 3, 1253], ['Obra Norte', 2, 0, 2, 1252], ['Obra Sul', 2, 0, 2, 802]]);
  assert.equal(i1002.linhas[0].empate, true, 'empate deve ir para o primeiro da lista');

  const i1003 = item('1003');
  assert.deepEqual(i1003.linhas.map(l => [l.contrato, l.base, l.sobra, l.qtdDevolver, l.novoSaldo]),
    [['Obra Norte', 6, 0, 6, 326], ['Obra Sul', 6, 0, 6, 326]]);
  assert.ok(i1003.linhas.every(l => !l.recebeuSobra));

  const i2050 = item('2050');
  assert.deepEqual(i2050.linhas.map(l => [l.contrato, l.base, l.sobra, l.qtdDevolver, l.novoSaldo]),
    [['Obra Centro', 1, 0, 1, 151], ['Obra Norte', 1, 2, 3, 403], ['Obra Sul', 1, 0, 1, 151]]);
  assert.equal(i2050.linhas[1].recebeuSobra, true);
});

teste('soma das quantidades a devolver fecha exatamente com o total devolvido', () => {
  const ex = R.obterExemplo();
  const calc = R.calcularRateio(ex.devolucoes, ex.saldos);
  for (const item of calc.itens) {
    assert.equal(somaColuna(item.linhas, 'qtdDevolver'), item.qtdDevolvida, item.codigo);
    assert.equal(somaColuna(item.linhas, 'base') + somaColuna(item.linhas, 'sobra'), item.qtdDevolvida, item.codigo);
    assert.ok(item.linhas.every(l => Number.isInteger(l.qtdDevolver) && l.qtdDevolver >= 0));
    assert.ok(item.linhas.every(l => l.novoSaldo === l.estoque + l.qtdDevolver));
    assert.ok(item.linhas.every(l => l.sobra === 0 || l.recebeuSobra));
  }
});

teste('sobra vai para o maior saldo, não para o primeiro; empate vai para o primeiro', () => {
  const dev = [{ codigo: 'A', material: 'Item A', qtd: 11 }];
  const saldos = [
    { codigo: 'A', insumo: 'Item A', contrato: 'C1', estoque: 10 },
    { codigo: 'A', insumo: 'Item A', contrato: 'C2', estoque: 50 },
    { codigo: 'A', insumo: 'Item A', contrato: 'C3', estoque: 50 }
  ];
  const item = R.calcularRateio(dev, saldos).itens[0];
  assert.equal(item.linhas[0].qtdDevolver, 3);
  assert.equal(item.linhas[1].qtdDevolver, 5);
  assert.equal(item.linhas[1].sobra, 2);
  assert.equal(item.linhas[1].recebeuSobra, true);
  assert.equal(item.linhas[1].empate, true);
  assert.equal(item.linhas[2].qtdDevolver, 3);
  assert.equal(item.linhas[2].sobra, 0);
  assert.equal(item.linhas[2].recebeuSobra, false);
  assert.equal(item.linhas[2].empate, false);
});

teste('total menor que o número de contratos e contrato único', () => {
  const dev = [{ codigo: 'A', material: '', qtd: 2 }, { codigo: 'B', material: '', qtd: 7 }];
  const saldos = [
    { codigo: 'A', contrato: 'C1', estoque: 5 },
    { codigo: 'A', contrato: 'C2', estoque: 9 },
    { codigo: 'A', contrato: 'C3', estoque: 9 },
    { codigo: 'B', contrato: 'C1', estoque: 100 }
  ];
  const calc = R.calcularRateio(dev, saldos);
  const a = calc.itens.find(i => i.codigo === 'A');
  assert.deepEqual(a.linhas.map(l => l.qtdDevolver), [0, 2, 0]);
  assert.deepEqual(a.linhas.map(l => l.base), [0, 0, 0]);
  assert.deepEqual(a.linhas.map(l => l.sobra), [0, 2, 0]);
  const b = calc.itens.find(i => i.codigo === 'B');
  assert.deepEqual(b.linhas.map(l => [l.base, l.sobra, l.qtdDevolver, l.novoSaldo]), [[7, 0, 7, 107]]);
});

teste('rateio é sempre inteiro e fecha para totais e quantidades de contratos variados', () => {
  for (let total = 1; total <= 40; total++) {
    for (let n = 1; n <= 7; n++) {
      const saldos = [];
      for (let c = 0; c < n; c++) {
        saldos.push({ codigo: 'X', contrato: 'C' + c, estoque: c === 2 ? 100 : (c * 7) % 11 });
      }
      const item = R.calcularRateio([{ codigo: 'X', qtd: total, material: 'X' }], saldos).itens[0];
      assert.equal(somaColuna(item.linhas, 'qtdDevolver'), total, `total=${total} n=${n}`);
      const base = Math.floor(total / n);
      const sobra = total % n;
      assert.ok(item.linhas.every(l => l.base === base));
      assert.equal(somaColuna(item.linhas, 'sobra'), sobra);
      const maior = Math.max(...saldos.map(s => s.estoque));
      const idxEsperado = saldos.findIndex(s => s.estoque === maior);
      assert.equal(item.linhas[idxEsperado].sobra, sobra, `sobra no maior saldo (total=${total} n=${n})`);
      assert.ok(item.linhas.every(l => Number.isInteger(l.qtdDevolver)));
    }
  }
});

teste('itens pendentes: devolução sem contrato e saldo sem devolução', () => {
  const dev = [
    { codigo: 'A', material: 'Com contrato', qtd: 5 },
    { codigo: 'B', material: 'Sem contrato', qtd: 9 }
  ];
  const saldos = [
    { codigo: 'A', insumo: 'Com contrato', contrato: 'C1', estoque: 10 },
    { codigo: 'A', insumo: 'Com contrato', contrato: 'C2', estoque: 20 },
    { codigo: 'C', insumo: 'Só saldo', contrato: 'C1', estoque: 30 }
  ];
  const calc = R.calcularRateio(dev, saldos);
  assert.equal(calc.itens.length, 3);
  const [a, b, c] = calc.itens;
  assert.equal(a.status, 'ok');
  assert.equal(b.status, 'sem-contrato');
  assert.equal(b.totalContratos, 0);
  assert.equal(b.totalRateado, 0);
  assert.equal(b.linhas.length, 0);
  assert.equal(c.status, 'sem-devolucao');
  assert.equal(c.qtdDevolvida, 0);
  assert.equal(c.totalContratos, 1);
  assert.equal(c.totalRateado, 0);
  assert.equal(c.material, 'Só saldo');
  assert.equal(c.saldos[0].estoque, 30);
  assert.equal(calc.totais.pendentes, 2);
  assert.equal(calc.totais.unidadesDevolvidas, 14);
  assert.equal(calc.totais.unidadesRateadas, 5);
  assert.equal(calc.totais.itensOk, 1);
});

teste('normaliza contratos equivalentes (caixa/acentos) e funde duplicados defensivamente', () => {
  const dev = [{ codigo: 'A', material: 'A', qtd: 10 }, { codigo: 'a', material: 'A2', qtd: 5 }];
  const saldos = [
    { codigo: 'a', contrato: 'Obra São', estoque: 10 },
    { codigo: 'A', contrato: 'obra sao', estoque: 30 },
    { codigo: 'A', contrato: 'OBRA SÃO', estoque: 20 }
  ];
  const calc = R.calcularRateio(dev, saldos);
  assert.deepEqual(calc.contratos, ['Obra São']);
  assert.equal(calc.itens.length, 1);
  const item = calc.itens[0];
  assert.equal(item.qtdDevolvida, 15);
  assert.equal(item.linhas.length, 1);
  assert.equal(item.linhas[0].estoque, 60);
  assert.equal(item.linhas[0].qtdDevolver, 15);
  assert.equal(item.linhas[0].novoSaldo, 75);
});

teste('descrição do item usa fallback do insumo do saldo', () => {
  const calc = R.calcularRateio(
    [{ codigo: 'A', material: '', qtd: 4 }],
    [{ codigo: 'A', insumo: 'Insumo do saldo', contrato: 'C1', estoque: 1 }]
  );
  assert.equal(calc.itens[0].material, 'Insumo do saldo');
});

/* ---------- Matriz, TSV e CSV ---------- */

teste('matriz cruzada: linhas, colunas, totais e pendências', () => {
  const ex = R.obterExemplo();
  const calc = R.calcularRateio(ex.devolucoes, ex.saldos);
  const m = R.montarMatriz(calc);
  assert.deepEqual(m.contratos, ['Obra Centro', 'Obra Norte', 'Obra Sul']);
  assert.equal(m.linhas.length, 4);
  assert.deepEqual(m.linhas[0].valores, [4, 3, 3]);
  assert.equal(m.linhas[0].total, 10);
  assert.deepEqual(m.linhas[1].valores, [3, 2, 2]);
  assert.deepEqual(m.linhas[2].valores, [0, 6, 6]);
  assert.deepEqual(m.linhas[3].valores, [1, 3, 1]);
  assert.deepEqual(m.totaisPorContrato, [8, 14, 12]);
  assert.equal(m.totalGeral, 34);
  assert.equal(m.totaisPorContrato.reduce((a, b) => a + b, 0), m.totalGeral);
  assert.equal(m.linhas.reduce((a, l) => a + l.total, 0), m.totalGeral);

  const calc2 = R.calcularRateio(
    [{ codigo: 'A', material: 'A', qtd: 5 }, { codigo: 'B', material: 'B', qtd: 3 }],
    [{ codigo: 'A', insumo: 'A', contrato: 'C1', estoque: 2 }, { codigo: 'Z', insumo: 'Z', contrato: 'C2', estoque: 7 }]
  );
  const m2 = R.montarMatriz(calc2);
  assert.deepEqual(m2.contratos, ['C1', 'C2']);
  assert.deepEqual(m2.linhas.map(l => [l.codigo, l.valores, l.total, l.status]), [
    ['A', [5, 0], 5, 'ok'],
    ['B', [0, 0], 0, 'sem-contrato'],
    ['Z', [0, 0], 0, 'sem-devolucao']
  ]);
  assert.deepEqual(m2.totaisPorContrato, [5, 0]);
  assert.equal(m2.totalGeral, 5);
});

teste('TSV da matriz: cabeçalho, linhas, totais e status', () => {
  const ex = R.obterExemplo();
  const calc = R.calcularRateio(ex.devolucoes, ex.saldos);
  const tsv = R.gerarTsvMatriz(calc);
  const linhas = tsv.split('\r\n');
  assert.equal(linhas.length, 6);
  assert.equal(linhas[0], 'Código\tInsumo\tObra Centro\tObra Norte\tObra Sul\tTotal\tStatus');
  assert.equal(linhas[1], '1001\tParafuso Sextavado M8 x 40mm\t4\t3\t3\t10\tOK');
  assert.equal(linhas[2], '1002\tCabo Flexível 2,5mm² Azul (rolo 100m)\t3\t2\t2\t7\tOK');
  assert.equal(linhas[3], '1003\tArgamassa AC-III 20kg\t0\t6\t6\t12\tOK');
  assert.equal(linhas[4], '2050\tConector Wago 3 vias\t1\t3\t1\t5\tOK');
  assert.equal(linhas[5], 'Total\t\t8\t14\t12\t34\t');
  for (const linha of linhas) {
    assert.equal(linha.split('\t').length, 7);
  }
});

teste('TSV escapa tabulações/quebras em nomes', () => {
  const calc = R.calcularRateio(
    [{ codigo: 'A', material: 'Item\tcom\ttab\ne quebra', qtd: 1 }],
    [{ codigo: 'A', contrato: 'Contrato\tX', estoque: 1 }]
  );
  const tsv = R.gerarTsvMatriz(calc);
  const linhas = tsv.split('\r\n');
  assert.equal(linhas[0].split('\t').length, 5);
  assert.equal(linhas[1].split('\t').length, 5);
  assert.ok(!/\t.*\t.*\t.*\t.*\t/.test(linhas[1]));
});

teste('CSV: cabeçalho, linhas, aspas, pendências e totais', () => {
  const ex = R.obterExemplo();
  const calc = R.calcularRateio(ex.devolucoes, ex.saldos);
  const csv = R.gerarCsv(calc);
  assert.ok(csv.endsWith('\r\n'));
  const linhas = csv.trimEnd().split('\r\n');
  assert.equal(linhas[0], 'Código;Material;Contrato;Estoque Atual;Base Igualitária;Sobra;Qtd a Devolver;Novo Saldo Final;Observação');
  assert.equal(linhas.length, 1 + 11 + 1);
  assert.equal(linhas[1], '1001;Parafuso Sextavado M8 x 40mm;Obra Centro;9500;3;1;4;9504;Sobra +1 (maior saldo)');
  assert.equal(linhas[2], '1001;Parafuso Sextavado M8 x 40mm;Obra Norte;4200;3;0;3;4203;');
  assert.match(linhas[4], /^1002;Cabo Flexível 2,5mm² Azul \(rolo 100m\);Obra Centro;1250;2;1;3;1253;"Sobra \+1 \(maior saldo; empate: 1º da lista\)"$/);
  assert.equal(linhas[linhas.length - 1], 'TOTAL;;;19640;30;4;34;19674;Totais do rateio (pendências não somam quantidade a devolver)');

  const calcPend = R.calcularRateio(
    [{ codigo: 'A', material: 'A; com ponto e vírgula', qtd: 5 }, { codigo: 'B', material: 'B', qtd: 3 }],
    [{ codigo: 'A', insumo: 'A', contrato: 'C1', estoque: 2 }, { codigo: 'Z', insumo: 'Z', contrato: 'C2', estoque: 7 }]
  );
  const csv2 = R.gerarCsv(calcPend);
  const l2 = csv2.trimEnd().split('\r\n');
  assert.equal(l2[1], 'A;"A; com ponto e vírgula";C1;2;5;0;5;7;');
  assert.equal(l2[2], 'B;B;(sem contrato);;;;0;;Pendente: item devolvido sem contrato cadastrado');
  assert.equal(l2[3], 'Z;Z;C2;7;0;0;0;7;Pendente: saldo cadastrado sem devolução');
  assert.equal(l2[4], 'TOTAL;;;9;5;0;5;14;Totais do rateio (pendências não somam quantidade a devolver)');
});

/* ---------- Utilidades ---------- */

teste('escaparHtml e helpers de contrato/descrição', () => {
  assert.equal(R.escaparHtml('<img src="x" onerror=\'a&b\'>'), '&lt;img src=&quot;x&quot; onerror=&#39;a&amp;b&#39;&gt;');
  const saldos = [{ codigo: 'A', contrato: 'Obra São', insumo: 'Insumo' }];
  assert.equal(R.resolverNomeContrato(saldos, 'obra sao'), 'Obra São');
  assert.equal(R.resolverNomeContrato(saldos, 'Nova Obra'), 'Nova Obra');
  assert.equal(R.descricaoDoItem([{ codigo: 'A', material: 'Dev' }], saldos, 'a'), 'Dev');
  assert.equal(R.descricaoDoItem([], saldos, 'A'), 'Insumo');
  assert.equal(R.descricaoDoItem([], saldos, 'X'), '');
  assert.equal(R.rotuloMaterial(''), 'Sem descrição');
});

teste('formatarNumero usa separador de milhar pt-BR', () => {
  assert.equal(R.formatarNumero(9500), '9.500');
  assert.equal(R.formatarNumero(0), '0');
  assert.equal(R.formatarNumero(1234567), '1.234.567');
});

/* ---------- Persistência ---------- */

function criarStorageFake() {
  const dados = new Map();
  return {
    dados,
    getItem(k) { return dados.has(k) ? dados.get(k) : null; },
    setItem(k, v) { dados.set(k, String(v)); },
    removeItem(k) { dados.delete(k); }
  };
}

teste('storage: salvar, carregar e limpar (roundtrip)', () => {
  const fake = criarStorageFake();
  const st = S.estadoPadrao();
  st.devolucoes = [{ codigo: '1001', material: 'Parafuso', qtd: 10 }];
  st.saldos = [{ codigo: '1001', insumo: 'Parafuso', contrato: 'Obra A', estoque: 9500 }];
  st.textoDevolucoes = '1001 | Parafuso | 10';
  st.textoSaldos = '1001 | Parafuso | 9.500 | Obra A';
  st.abaAtiva = 'matriz';
  st.filtros = { texto: 'parafuso', item: '1001', contrato: 'obra a' };
  st.dadosAbertos = false;
  st.salvoEm = '2026-12-22T12:00:00.000Z';

  assert.equal(S.salvar(st, fake).ok, true);
  const carregado = S.carregar(fake);
  assert.equal(carregado.disponivel, true);
  assert.equal(carregado.existia, true);
  assert.deepEqual(carregado.estado, st);

  assert.equal(S.limpar(fake).ok, true);
  assert.equal(carregado.estado.salvoEm, st.salvoEm);
  const depois = S.carregar(fake);
  assert.equal(depois.existia, false);
  assert.deepEqual(depois.estado, S.estadoPadrao());
});

teste('storage: estado vazio/corrompido e normalização de dados inválidos', () => {
  const fake = criarStorageFake();
  fake.setItem(S.CHAVE, '{json quebrado');
  const corrompido = S.carregar(fake);
  assert.equal(corrompido.corrompido, true);
  assert.deepEqual(corrompido.estado, S.estadoPadrao());

  fake.setItem(S.CHAVE, JSON.stringify({
    devolucoes: [
      { codigo: 'a', material: 'A', qtd: 4 },
      { codigo: 'A', material: '', qtd: 6 },
      { codigo: '', qtd: 2 },
      { codigo: 'B', qtd: 0 },
      { codigo: 'C', qtd: -3 },
      { codigo: 'D', qtd: 'x' }
    ],
    saldos: [
      { codigo: 'a', contrato: 'C1', estoque: 10 },
      { codigo: 'A', contrato: 'c1', estoque: 5 },
      { codigo: 'B', contrato: '', estoque: 2 },
      { codigo: 'B', contrato: 'C2', estoque: -1 },
      { codigo: 'B', contrato: 'C2', estoque: 0 }
    ],
    textoDevolucoes: 123,
    textoSaldos: 'ok',
    abaAtiva: 'inexistente',
    filtros: { texto: 5, item: 'A' },
    dadosAbertos: 'sim',
    salvoEm: 42
  }));
  const r = S.carregar(fake);
  assert.equal(r.disponivel, true);
  assert.equal(r.estado.devolucoes.length, 1);
  assert.deepEqual(r.estado.devolucoes[0], { codigo: 'A', material: 'A', qtd: 10 });
  assert.equal(r.estado.saldos.length, 2);
  assert.deepEqual(r.estado.saldos[0], { codigo: 'A', insumo: '', contrato: 'C1', estoque: 15 });
  assert.deepEqual(r.estado.saldos[1], { codigo: 'B', insumo: '', contrato: 'C2', estoque: 0 });
  assert.equal(r.estado.textoDevolucoes, '');
  assert.equal(r.estado.textoSaldos, 'ok');
  assert.equal(r.estado.abaAtiva, 'resumo');
  assert.deepEqual(r.estado.filtros, { texto: '', item: 'A', contrato: '' });
  assert.equal(r.estado.dadosAbertos, true);
  assert.equal(r.estado.salvoEm, null);
});

teste('storage indisponível ou com erro de escrita não quebra', () => {
  const semStorage = S.carregar(null);
  assert.equal(semStorage.disponivel, false);
  assert.deepEqual(semStorage.estado, S.estadoPadrao());

  const quebrado = {
    getItem() { throw new Error('sem acesso'); },
    setItem() { throw new Error('cheio'); },
    removeItem() { throw new Error('sem acesso'); }
  };
  const c = S.carregar(quebrado);
  assert.equal(c.disponivel, false);
  assert.equal(S.salvar(S.estadoPadrao(), quebrado).ok, false);
  assert.equal(S.limpar(quebrado).ok, false);

  const semChave = { getItem() { return null; }, setItem() {}, removeItem() {} };
  assert.equal(S.carregar(semChave).existia, false);
});

console.log('\n' + passou + ' teste(s) aprovado(s), ' + falhou + ' falha(s).');
if (falhou > 0) process.exit(1);
