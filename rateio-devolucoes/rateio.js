(function (global) {
  'use strict';

  var PALAVRAS_CABECALHO = {
    'codigo': 1, 'cod': 1, 'codigo mat': 1, 'cod mat': 1, 'codigo material': 1,
    'material': 1, 'descricao': 1, 'descricao do material': 1, 'descricao material': 1,
    'insumo': 1, 'quantidade': 1, 'quantidade devolvida': 1, 'qtd': 1, 'qtde': 1,
    'qtd devolvida': 1, 'qtde devolvida': 1, 'total': 1,
    'estoque': 1, 'qtde estoque': 1, 'qtd estoque': 1, 'quantidade estoque': 1,
    'estoque atual': 1, 'saldo': 1, 'contrato': 1, 'centro de custo': 1,
    'centro custo': 1, 'centro': 1, 'custo': 1, 'nome do contrato': 1,
    'contrato centro de custo': 1, 'centro de custos': 1
  };

  function normalizarEspacos(valor) {
    return String(valor == null ? '' : valor)
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizarCodigo(valor) {
    return normalizarEspacos(valor).toUpperCase();
  }

  function chaveTexto(valor) {
    return normalizarEspacos(valor)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function chaveContrato(valor) {
    return chaveTexto(valor);
  }

  function chaveSaldo(saldo) {
    return normalizarCodigo(saldo && saldo.codigo) + '||' + chaveContrato(saldo && saldo.contrato);
  }

  function escaparHtml(valor) {
    return String(valor == null ? '' : valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatarNumero(valor) {
    var n = Number(valor) || 0;
    try {
      return n.toLocaleString('pt-BR');
    } catch (erro) {
      return String(n);
    }
  }

  function parseQuantidade(valor) {
    var texto = String(valor == null ? '' : valor).replace(/[\s\u00a0]/g, '');
    if (texto === '') return { ok: false, valor: null, motivo: 'quantidade vazia' };
    var normalizado;
    if (/^\d+$/.test(texto)) {
      normalizado = texto;
    } else if (/^\d{1,3}(\.\d{3})+$/.test(texto)) {
      normalizado = texto.replace(/\./g, '');
    } else if (/^\d{1,3}(,\d{3})+$/.test(texto)) {
      normalizado = texto.replace(/,/g, '');
    } else {
      return { ok: false, valor: null, motivo: 'quantidade inválida ("' + String(valor).trim() + '") — use inteiros, ex.: 9.500' };
    }
    var numero = Number(normalizado);
    if (!Number.isSafeInteger(numero)) {
      return { ok: false, valor: null, motivo: 'quantidade fora do limite permitido' };
    }
    return { ok: true, valor: numero, motivo: '' };
  }

  function dividirLinha(linha, delimitador) {
    var partes = [];
    var atual = '';
    var entreAspas = false;
    for (var i = 0; i < linha.length; i++) {
      var ch = linha[i];
      if (entreAspas) {
        if (ch === '"') {
          if (linha[i + 1] === '"') {
            atual += '"';
            i++;
          } else {
            entreAspas = false;
          }
        } else {
          atual += ch;
        }
      } else if (ch === '"' && atual.trim() === '') {
        entreAspas = true;
        atual = '';
      } else if (ch === delimitador) {
        partes.push(atual);
        atual = '';
      } else {
        atual += ch;
      }
    }
    partes.push(atual);
    return partes.map(function (p) { return p.trim(); });
  }

  function detectarDelimitador(linha) {
    if (linha.indexOf('\t') >= 0) return '\t';
    if (linha.indexOf('|') >= 0) return '|';
    if (linha.indexOf(';') >= 0) return ';';
    if (linha.indexOf(',') >= 0) return ',';
    return null;
  }

  function dividirLinhaTabela(linha) {
    var delimitador = detectarDelimitador(linha);
    if (delimitador) return dividirLinha(linha, delimitador);
    if (/\s{2,}/.test(linha)) {
      return linha.trim().split(/\s{2,}/).map(function (p) { return p.trim(); });
    }
    return [linha.trim()];
  }

  function ehCabecalho(celulas) {
    var achou = 0;
    for (var i = 0; i < celulas.length; i++) {
      var k = chaveTexto(celulas[i]).replace(/[.:*]/g, '').trim();
      if (PALAVRAS_CABECALHO[k]) achou++;
    }
    return achou >= 2;
  }

  function limparCelulasVaziasFinais(celulas) {
    var copia = celulas.slice();
    while (copia.length > 1 && copia[copia.length - 1] === '') copia.pop();
    return copia;
  }

  function parseDevolucoes(texto) {
    var itens = [];
    var ignoradas = [];
    var mapa = new Map();
    var duplicados = 0;
    var totalLinhas = 0;
    var linhas = String(texto == null ? '' : texto).split(/\r?\n/);

    for (var i = 0; i < linhas.length; i++) {
      var linha = linhas[i].trim();
      if (!linha) continue;
      totalLinhas++;
      var numeroLinha = i + 1;
      var celulas = limparCelulasVaziasFinais(dividirLinhaTabela(linha));
      if (ehCabecalho(celulas)) continue;

      if (celulas.length < 3) {
        ignoradas.push({
          linha: numeroLinha,
          motivo: 'esperadas 3 colunas (Código | Material | Quantidade)',
          conteudo: linha
        });
        continue;
      }

      var codigo = normalizarCodigo(celulas[0]);
      var material = normalizarEspacos(celulas.slice(1, -1).join(' '));
      var qtdBruta = celulas[celulas.length - 1];

      if (!codigo) {
        ignoradas.push({ linha: numeroLinha, motivo: 'código vazio', conteudo: linha });
        continue;
      }
      var q = parseQuantidade(qtdBruta);
      if (!q.ok) {
        ignoradas.push({ linha: numeroLinha, motivo: q.motivo, conteudo: linha });
        continue;
      }
      if (q.valor <= 0) {
        ignoradas.push({ linha: numeroLinha, motivo: 'a quantidade devolvida deve ser maior que zero', conteudo: linha });
        continue;
      }

      if (mapa.has(codigo)) {
        var existente = mapa.get(codigo);
        existente.qtd += q.valor;
        if (!existente.material && material) existente.material = material;
        duplicados++;
      } else {
        var item = { codigo: codigo, material: material, qtd: q.valor };
        mapa.set(codigo, item);
        itens.push(item);
      }
    }

    return { itens: itens, ignoradas: ignoradas, totalLinhas: totalLinhas, duplicados: duplicados };
  }

  function parseSaldos(texto) {
    var saldos = [];
    var ignoradas = [];
    var mapa = new Map();
    var duplicados = 0;
    var totalLinhas = 0;
    var linhas = String(texto == null ? '' : texto).split(/\r?\n/);

    for (var i = 0; i < linhas.length; i++) {
      var linha = linhas[i].trim();
      if (!linha) continue;
      totalLinhas++;
      var numeroLinha = i + 1;
      var celulas = limparCelulasVaziasFinais(dividirLinhaTabela(linha));
      if (ehCabecalho(celulas)) continue;

      if (celulas.length !== 4) {
        ignoradas.push({
          linha: numeroLinha,
          motivo: 'esperadas 4 colunas (Código | Insumo | Qtde Estoque | Centro de Custo)',
          conteudo: linha
        });
        continue;
      }

      var codigo = normalizarCodigo(celulas[0]);
      var insumo = normalizarEspacos(celulas[1]);
      var estoqueBruto = celulas[2];
      var contrato = normalizarEspacos(celulas[3]);

      if (!codigo) {
        ignoradas.push({ linha: numeroLinha, motivo: 'código vazio', conteudo: linha });
        continue;
      }
      if (!contrato) {
        ignoradas.push({ linha: numeroLinha, motivo: 'centro de custo vazio', conteudo: linha });
        continue;
      }
      var q = parseQuantidade(estoqueBruto);
      if (!q.ok) {
        ignoradas.push({ linha: numeroLinha, motivo: 'estoque inválido ("' + estoqueBruto + '") — use inteiros, ex.: 9.500', conteudo: linha });
        continue;
      }

      var chave = codigo + '||' + chaveContrato(contrato);
      if (mapa.has(chave)) {
        var existente = mapa.get(chave);
        existente.estoque += q.valor;
        if (!existente.insumo && insumo) existente.insumo = insumo;
        duplicados++;
      } else {
        var saldo = { codigo: codigo, insumo: insumo, contrato: contrato, estoque: q.valor };
        mapa.set(chave, saldo);
        saldos.push(saldo);
      }
    }

    return { saldos: saldos, ignoradas: ignoradas, totalLinhas: totalLinhas, duplicados: duplicados };
  }

  function calcularRateio(devolucoes, saldos) {
    var contratos = [];
    var contratoPorChave = new Map();
    var saldosPorCodigo = new Map();

    (Array.isArray(saldos) ? saldos : []).forEach(function (s) {
      if (!s) return;
      var codigo = normalizarCodigo(s.codigo);
      var contrato = normalizarEspacos(s.contrato);
      if (!codigo || !contrato) return;
      var ck = chaveContrato(contrato);
      if (!contratoPorChave.has(ck)) {
        contratoPorChave.set(ck, contrato);
        contratos.push(contrato);
      }
      var nomeCanonico = contratoPorChave.get(ck);
      var estoque = Number(s.estoque);
      estoque = Number.isFinite(estoque) && estoque > 0 ? Math.floor(estoque) : 0;
      var insumo = normalizarEspacos(s.insumo || '');

      var grupo = saldosPorCodigo.get(codigo);
      if (!grupo) {
        grupo = { codigo: codigo, insumo: insumo, porContrato: new Map() };
        saldosPorCodigo.set(codigo, grupo);
      } else if (!grupo.insumo && insumo) {
        grupo.insumo = insumo;
      }

      var existente = grupo.porContrato.get(ck);
      if (existente) {
        existente.estoque += estoque;
      } else {
        grupo.porContrato.set(ck, { contrato: nomeCanonico, contratoChave: ck, estoque: estoque });
      }
    });

    var devPorCodigo = new Map();
    var ordemCodigos = [];

    (Array.isArray(devolucoes) ? devolucoes : []).forEach(function (d) {
      if (!d) return;
      var codigo = normalizarCodigo(d.codigo);
      if (!codigo) return;
      var qtd = Number(d.qtd);
      qtd = Number.isFinite(qtd) && qtd > 0 ? Math.floor(qtd) : 0;
      var material = normalizarEspacos(d.material || '');
      if (devPorCodigo.has(codigo)) {
        var existente = devPorCodigo.get(codigo);
        existente.qtd += qtd;
        if (!existente.material && material) existente.material = material;
      } else {
        devPorCodigo.set(codigo, { codigo: codigo, material: material, qtd: qtd });
        ordemCodigos.push(codigo);
      }
    });

    saldosPorCodigo.forEach(function (_, codigo) {
      if (!devPorCodigo.has(codigo)) ordemCodigos.push(codigo);
    });

    var itens = [];
    var totais = {
      itens: 0,
      unidadesDevolvidas: 0,
      unidadesRateadas: 0,
      contratos: contratos.length,
      pendentes: 0,
      itensOk: 0,
      linhas: 0
    };

    ordemCodigos.forEach(function (codigo) {
      var dev = devPorCodigo.get(codigo) || null;
      var grupo = saldosPorCodigo.get(codigo) || null;
      var saldosItem = grupo ? Array.from(grupo.porContrato.values()) : [];
      var qtdDevolvida = dev ? dev.qtd : 0;
      var temDevolucao = Boolean(dev);
      var temSaldos = saldosItem.length > 0;
      var material = (dev && dev.material) || (grupo && grupo.insumo) || '';
      var status;
      var linhas = [];

      if (temDevolucao && temSaldos) {
        status = 'ok';
        var n = saldosItem.length;
        var base = Math.floor(qtdDevolvida / n);
        var sobra = qtdDevolvida - base * n;
        var indiceMaior = 0;
        for (var i = 1; i < n; i++) {
          if (saldosItem[i].estoque > saldosItem[indiceMaior].estoque) indiceMaior = i;
        }
        var maiorEstoque = saldosItem[indiceMaior].estoque;
        var empate = false;
        if (sobra > 0) {
          for (var j = 0; j < n; j++) {
            if (j !== indiceMaior && saldosItem[j].estoque === maiorEstoque) {
              empate = true;
              break;
            }
          }
        }
        linhas = saldosItem.map(function (s, indice) {
          var recebeSobra = indice === indiceMaior ? sobra : 0;
          var qtdDevolver = base + recebeSobra;
          return {
            codigo: codigo,
            material: material,
            contrato: s.contrato,
            contratoChave: s.contratoChave,
            estoque: s.estoque,
            base: base,
            sobra: recebeSobra,
            qtdDevolver: qtdDevolver,
            novoSaldo: s.estoque + qtdDevolver,
            recebeuSobra: recebeSobra > 0,
            empate: recebeSobra > 0 && empate
          };
        });
      } else if (temDevolucao) {
        status = 'sem-contrato';
      } else {
        status = 'sem-devolucao';
      }

      var totalRateado = linhas.reduce(function (acc, l) { return acc + l.qtdDevolver; }, 0);
      itens.push({
        codigo: codigo,
        material: material,
        qtdDevolvida: qtdDevolvida,
        temDevolucao: temDevolucao,
        temSaldos: temSaldos,
        status: status,
        totalContratos: saldosItem.length,
        totalRateado: totalRateado,
        linhas: linhas,
        saldos: saldosItem.map(function (s) {
          return { contrato: s.contrato, contratoChave: s.contratoChave, estoque: s.estoque };
        })
      });

      totais.itens++;
      totais.unidadesDevolvidas += qtdDevolvida;
      totais.unidadesRateadas += totalRateado;
      totais.linhas += linhas.length;
      if (status === 'ok') totais.itensOk++;
      else totais.pendentes++;
    });

    return { itens: itens, contratos: contratos, totais: totais };
  }

  function montarMatriz(calculo) {
    var itens = calculo && Array.isArray(calculo.itens) ? calculo.itens : [];
    var contratos = calculo && Array.isArray(calculo.contratos) ? calculo.contratos : [];
    var indicePorChave = new Map();
    contratos.forEach(function (nome, i) { indicePorChave.set(chaveContrato(nome), i); });

    var linhas = itens.map(function (item) {
      var valores = contratos.map(function () { return 0; });
      item.linhas.forEach(function (l) {
        var indice = indicePorChave.get(l.contratoChave);
        if (indice !== undefined) valores[indice] = l.qtdDevolver;
      });
      var total = valores.reduce(function (acc, v) { return acc + v; }, 0);
      return {
        codigo: item.codigo,
        material: item.material,
        valores: valores,
        total: total,
        status: item.status,
        item: item
      };
    });

    var totaisPorContrato = contratos.map(function (_, i) {
      return linhas.reduce(function (acc, linha) { return acc + linha.valores[i]; }, 0);
    });
    var totalGeral = totaisPorContrato.reduce(function (acc, v) { return acc + v; }, 0);

    return {
      contratos: contratos,
      linhas: linhas,
      totaisPorContrato: totaisPorContrato,
      totalGeral: totalGeral
    };
  }

  var ROTULO_STATUS = {
    'ok': 'OK',
    'sem-contrato': 'Sem contrato',
    'sem-devolucao': 'Sem devolução'
  };

  function rotuloMaterial(material) {
    return normalizarEspacos(material) || 'Sem descrição';
  }

  function campoCsv(valor) {
    var texto = valor == null ? '' : String(valor);
    if (/[";\r\n]/.test(texto)) return '"' + texto.replace(/"/g, '""') + '"';
    return texto;
  }

  function gerarCsv(calculo) {
    var separador = ';';
    var linhas = [['Código', 'Material', 'Contrato', 'Estoque Atual', 'Base Igualitária', 'Sobra', 'Qtd a Devolver', 'Novo Saldo Final', 'Observação']];
    var totais = { estoque: 0, base: 0, sobra: 0, qtd: 0, novo: 0 };
    var itens = calculo && Array.isArray(calculo.itens) ? calculo.itens : [];

    itens.forEach(function (item) {
      var material = rotuloMaterial(item.material);
      if (item.status === 'ok') {
        item.linhas.forEach(function (l) {
          var observacao = '';
          if (l.recebeuSobra) {
            observacao = l.empate
              ? 'Sobra +' + l.sobra + ' (maior saldo; empate: 1º da lista)'
              : 'Sobra +' + l.sobra + ' (maior saldo)';
          }
          linhas.push([item.codigo, material, l.contrato, l.estoque, l.base, l.sobra, l.qtdDevolver, l.novoSaldo, observacao]);
          totais.estoque += l.estoque;
          totais.base += l.base;
          totais.sobra += l.sobra;
          totais.qtd += l.qtdDevolver;
          totais.novo += l.novoSaldo;
        });
      } else if (item.status === 'sem-contrato') {
        linhas.push([item.codigo, material, '(sem contrato)', '', '', '', 0, '', 'Pendente: item devolvido sem contrato cadastrado']);
      } else {
        item.saldos.forEach(function (s) {
          linhas.push([item.codigo, material, s.contrato, s.estoque, 0, 0, 0, s.estoque, 'Pendente: saldo cadastrado sem devolução']);
          totais.estoque += s.estoque;
          totais.novo += s.estoque;
        });
      }
    });

    if (linhas.length > 1) {
      linhas.push(['TOTAL', '', '', totais.estoque, totais.base, totais.sobra, totais.qtd, totais.novo, 'Totais do rateio (pendências não somam quantidade a devolver)']);
    }

    return linhas.map(function (linha) {
      return linha.map(campoCsv).join(separador);
    }).join('\r\n') + '\r\n';
  }

  function campoTsv(valor) {
    return String(valor == null ? '' : valor).replace(/[\t\r\n]+/g, ' ');
  }

  function gerarTsvMatriz(calculo) {
    var matriz = montarMatriz(calculo);
    var linhas = [];
    linhas.push(['Código', 'Insumo'].concat(matriz.contratos, ['Total', 'Status']));
    matriz.linhas.forEach(function (linha) {
      linhas.push([linha.codigo, rotuloMaterial(linha.material)].concat(linha.valores, [linha.total, ROTULO_STATUS[linha.status] || linha.status]));
    });
    linhas.push(['Total', ''].concat(matriz.totaisPorContrato, [matriz.totalGeral, '']));
    return linhas.map(function (linha) {
      return linha.map(campoTsv).join('\t');
    }).join('\r\n');
  }

  function resolverNomeContrato(saldos, nome) {
    var limpo = normalizarEspacos(nome);
    var chave = chaveContrato(limpo);
    var lista = Array.isArray(saldos) ? saldos : [];
    for (var i = 0; i < lista.length; i++) {
      if (chaveContrato(lista[i].contrato) === chave) return normalizarEspacos(lista[i].contrato);
    }
    return limpo;
  }

  function descricaoDoItem(devolucoes, saldos, codigo) {
    var cod = normalizarCodigo(codigo);
    var devs = Array.isArray(devolucoes) ? devolucoes : [];
    for (var i = 0; i < devs.length; i++) {
      if (normalizarCodigo(devs[i].codigo) === cod) {
        var material = normalizarEspacos(devs[i].material || '');
        if (material) return material;
      }
    }
    var sals = Array.isArray(saldos) ? saldos : [];
    for (var j = 0; j < sals.length; j++) {
      if (normalizarCodigo(sals[j].codigo) === cod) {
        var insumo = normalizarEspacos(sals[j].insumo || '');
        if (insumo) return insumo;
      }
    }
    return '';
  }

  var EXEMPLO_DEVOLUCOES = [
    '1001 | Parafuso Sextavado M8 x 40mm | 10',
    '1002 | Cabo Flexível 2,5mm² Azul (rolo 100m) | 7',
    '1003 | Argamassa AC-III 20kg | 12',
    '2050 | Conector Wago 3 vias | 5'
  ].join('\n');

  var EXEMPLO_SALDOS = [
    '1001 | Parafuso Sextavado M8 x 40mm | 9.500 | Obra Centro',
    '1001 | Parafuso Sextavado M8 x 40mm | 4.200 | Obra Norte',
    '1001 | Parafuso Sextavado M8 x 40mm | 1.300 | Obra Sul',
    '1002 | Cabo Flexível 2,5mm² Azul (rolo 100m) | 1.250 | Obra Centro',
    '1002 | Cabo Flexível 2,5mm² Azul (rolo 100m) | 1.250 | Obra Norte',
    '1002 | Cabo Flexível 2,5mm² Azul (rolo 100m) | 800 | Obra Sul',
    '1003 | Argamassa AC-III 20kg | 320 | Obra Norte',
    '1003 | Argamassa AC-III 20kg | 320 | Obra Sul',
    '2050 | Conector Wago 3 vias | 150 | Obra Centro',
    '2050 | Conector Wago 3 vias | 400 | Obra Norte',
    '2050 | Conector Wago 3 vias | 150 | Obra Sul'
  ].join('\n');

  function obterExemplo() {
    var dev = parseDevolucoes(EXEMPLO_DEVOLUCOES);
    var sal = parseSaldos(EXEMPLO_SALDOS);
    return {
      textoDevolucoes: EXEMPLO_DEVOLUCOES,
      textoSaldos: EXEMPLO_SALDOS,
      devolucoes: dev.itens,
      saldos: sal.saldos
    };
  }

  var api = {
    VERSAO: 1,
    normalizarEspacos: normalizarEspacos,
    normalizarCodigo: normalizarCodigo,
    chaveTexto: chaveTexto,
    chaveContrato: chaveContrato,
    chaveSaldo: chaveSaldo,
    escaparHtml: escaparHtml,
    formatarNumero: formatarNumero,
    parseQuantidade: parseQuantidade,
    parseDevolucoes: parseDevolucoes,
    parseSaldos: parseSaldos,
    calcularRateio: calcularRateio,
    montarMatriz: montarMatriz,
    gerarCsv: gerarCsv,
    gerarTsvMatriz: gerarTsvMatriz,
    rotuloMaterial: rotuloMaterial,
    resolverNomeContrato: resolverNomeContrato,
    descricaoDoItem: descricaoDoItem,
    obterExemplo: obterExemplo
  };

  global.Rateio = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
