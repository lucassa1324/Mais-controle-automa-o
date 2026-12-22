(function () {
  'use strict';

  var R = window.Rateio;
  var S = window.RateioStorage;

  function $(id) { return document.getElementById(id); }
  function esc(valor) { return R.escaparHtml(valor == null ? '' : valor); }
  function rotuloMaterial(material) { return R.rotuloMaterial(material); }

  function svgIcone(conteudo, tamanho) {
    var t = tamanho || 16;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + t + '" height="' + t + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + conteudo + '</svg>';
  }

  var ICONES = {
    alerta: svgIcone('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>', 18),
    alertaMini: svgIcone('<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>', 14),
    checkMini: svgIcone('<path d="M20 6 9 17l-5-5"/>', 14),
    ok: svgIcone('<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>', 18),
    statusNeutro: svgIcone('<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>', 18),
    editar: svgIcone('<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>', 14),
    lixeira: svgIcone('<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>', 14),
    exemplo: svgIcone('<path d="M12 2l2.2 6.3L20.5 10.5l-6.3 2.2L12 19l-2.2-6.3L3.5 10.5l6.3-2.2Z"/>', 15),
    inbox: svgIcone('<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>', 25),
    busca: svgIcone('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', 25)
  };

  var estado;
  var disponivelStorage = true;
  var calculo = R.calcularRateio([], []);
  var editandoDevCodigo = null;
  var editandoSaldoChave = null;
  var timerSalvar = null;

  var BOTOES_VAZIO = '<button class="btn btn-soft btn-sm" type="button" data-acao-global="exemplo">' + ICONES.exemplo + ' Carregar Exemplo</button>' +
    '<button class="btn btn-ghost btn-sm" type="button" data-acao-global="abrir-dados">Abrir Dados de Entrada</button>';

  /* ---------- Persistência ---------- */

  function persistir(imediato) {
    if (timerSalvar) {
      clearTimeout(timerSalvar);
      timerSalvar = null;
    }
    if (imediato) {
      salvarAgora();
    } else {
      atualizarIndicadorSalvo('salvando');
      timerSalvar = setTimeout(salvarAgora, 220);
    }
  }

  function salvarAgora() {
    if (timerSalvar) {
      clearTimeout(timerSalvar);
      timerSalvar = null;
    }
    estado.salvoEm = new Date().toISOString();
    var res = S.salvar(estado);
    if (res.ok) atualizarIndicadorSalvo();
    else atualizarIndicadorSalvo('erro');
  }

  function atualizarIndicadorSalvo(forcado) {
    var ind = $('saveIndicator');
    var texto = $('saveText');
    ind.classList.remove('erro', 'salvando');
    if (!disponivelStorage) {
      ind.classList.add('erro');
      texto.textContent = 'Cache local indisponível';
      return;
    }
    if (forcado === 'salvando') {
      ind.classList.add('salvando');
      texto.textContent = 'Salvando...';
      return;
    }
    if (forcado === 'erro') {
      ind.classList.add('erro');
      texto.textContent = 'Falha ao salvar alterações';
      return;
    }
    if (estado.salvoEm) {
      var hora = '';
      try {
        hora = new Date(estado.salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      } catch (erro) { hora = ''; }
      texto.textContent = hora ? 'Salvo localmente · ' + hora : 'Salvo localmente';
    } else {
      texto.textContent = 'Salvo localmente';
    }
  }

  /* ---------- Toasts ---------- */

  function mostrarToast(mensagem, tipo, opcoes) {
    var pilha = $('toastStack');
    if (!pilha) return;
    var el = document.createElement('div');
    el.className = 'toast toast-' + (tipo || 'info');
    var span = document.createElement('span');
    span.textContent = mensagem;
    el.appendChild(span);
    var fechado = false;
    var timer = null;
    function fechar() {
      if (fechado) return;
      fechado = true;
      if (timer) clearTimeout(timer);
      el.classList.add('toast-saindo');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 200);
    }
    if (opcoes && opcoes.rotuloAcao) {
      var botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'toast-acao';
      botao.textContent = opcoes.rotuloAcao;
      botao.addEventListener('click', function () {
        fechar();
        if (typeof opcoes.acao === 'function') opcoes.acao();
      });
      el.appendChild(botao);
    }
    pilha.appendChild(el);
    while (pilha.children.length > 3) pilha.removeChild(pilha.firstElementChild);
    timer = setTimeout(fechar, opcoes && opcoes.rotuloAcao ? 7000 : 3800);
  }

  /* ---------- Renderização ---------- */

  function recalcularERenderizar() {
    calculo = R.calcularRateio(estado.devolucoes, estado.saldos);
    renderKpis();
    renderDatalists();
    renderTabelasManuais();
    renderFiltros();
    renderTabs();
    renderResumo();
    renderDetalhado();
    renderMatriz();
    renderParseStatus();
    renderSecaoDados();
    atualizarBotoesExportacao();
  }

  function renderKpis() {
    var t = calculo.totais;
    $('kpiItensValor').textContent = R.formatarNumero(t.itens);
    var soEmSaldo = calculo.itens.filter(function (i) { return i.status === 'sem-devolucao'; }).length;
    $('kpiItensHint').textContent = t.itens === 0
      ? 'Aguardando dados'
      : (soEmSaldo > 0 ? (t.itens - soEmSaldo) + ' devolvidos · ' + soEmSaldo + ' só em saldo' : 'Todos com devolução registrada');

    $('kpiUnidadesValor').textContent = R.formatarNumero(t.unidadesDevolvidas);
    var semRateio = t.unidadesDevolvidas - t.unidadesRateadas;
    $('kpiUnidadesHint').textContent = t.unidadesDevolvidas === 0
      ? 'Nenhuma unidade devolvida'
      : (semRateio > 0 ? R.formatarNumero(t.unidadesRateadas) + ' rateadas · ' + R.formatarNumero(semRateio) + ' sem rateio' : '100% rateadas entre os contratos');

    $('kpiContratosValor').textContent = R.formatarNumero(t.contratos);
    $('kpiContratosHint').textContent = t.contratos === 0
      ? 'Nenhum centro de custo'
      : (t.contratos === 1 ? '1 centro de custo cadastrado' : t.contratos + ' centros de custo cadastrados');

    var card = $('kpiStatus');
    var icone = $('kpiStatusIcone');
    card.classList.remove('kpi-ok', 'kpi-erro');
    if (t.itens === 0) {
      $('kpiStatusValor').textContent = '—';
      $('kpiStatusHint').textContent = 'Sem dados para conferir';
      icone.innerHTML = ICONES.statusNeutro;
    } else if (t.pendentes === 0) {
      card.classList.add('kpi-ok');
      $('kpiStatusValor').textContent = 'OK';
      $('kpiStatusHint').textContent = 'Devoluções e contratos conferem';
      icone.innerHTML = ICONES.ok;
    } else {
      card.classList.add('kpi-erro');
      $('kpiStatusValor').textContent = 'Pendente';
      $('kpiStatusHint').textContent = t.pendentes + (t.pendentes === 1 ? ' item pendente de conferência' : ' itens pendentes de conferência');
      icone.innerHTML = ICONES.alerta;
    }
  }

  function renderDatalists() {
    $('listaItens').innerHTML = calculo.itens.map(function (item) {
      return '<option value="' + esc(item.codigo) + '" label="' + esc(rotuloMaterial(item.material)) + '"></option>';
    }).join('');
    $('listaContratos').innerHTML = calculo.contratos.map(function (c) {
      return '<option value="' + esc(c) + '"></option>';
    }).join('');
  }

  function renderTabelasManuais() {
    var devs = estado.devolucoes;
    $('countDevolucoes').textContent = devs.length;
    $('wrapTabelaDevolucoes').innerHTML = devs.length
      ? '<table class="mini-table"><thead><tr><th>Código</th><th>Material</th><th class="num">Qtd devolvida</th><th class="acoes-col">Ações</th></tr></thead><tbody>' +
        devs.map(function (d) {
          var editando = editandoDevCodigo === d.codigo;
          return '<tr class="' + (editando ? 'row-editing' : '') + '">' +
            '<td class="mono strong">' + esc(d.codigo) + '</td>' +
            '<td>' + esc(d.material || '—') + '</td>' +
            '<td class="num">' + R.formatarNumero(d.qtd) + '</td>' +
            '<td class="acoes-col">' +
              '<button class="btn-icon" type="button" data-acao="editar-dev" data-codigo="' + esc(d.codigo) + '" title="Editar item" aria-label="Editar item ' + esc(d.codigo) + '">' + ICONES.editar + '</button>' +
              '<button class="btn-icon btn-icon-danger" type="button" data-acao="excluir-dev" data-codigo="' + esc(d.codigo) + '" title="Excluir item" aria-label="Excluir item ' + esc(d.codigo) + '">' + ICONES.lixeira + '</button>' +
            '</td></tr>';
        }).join('') +
        '</tbody></table>'
      : '<div class="mini-empty">Nenhum item devolvido cadastrado.</div>';

    var sals = estado.saldos;
    $('countSaldos').textContent = sals.length;
    $('wrapTabelaSaldos').innerHTML = sals.length
      ? '<table class="mini-table"><thead><tr><th>Código</th><th>Insumo</th><th>Contrato</th><th class="num">Estoque</th><th class="acoes-col">Ações</th></tr></thead><tbody>' +
        sals.map(function (s) {
          var chave = R.chaveSaldo(s);
          var editando = editandoSaldoChave === chave;
          var insumo = s.insumo || R.descricaoDoItem(estado.devolucoes, estado.saldos, s.codigo) || '—';
          return '<tr class="' + (editando ? 'row-editing' : '') + '">' +
            '<td class="mono strong">' + esc(s.codigo) + '</td>' +
            '<td>' + esc(insumo) + '</td>' +
            '<td>' + esc(s.contrato) + '</td>' +
            '<td class="num">' + R.formatarNumero(s.estoque) + '</td>' +
            '<td class="acoes-col">' +
              '<button class="btn-icon" type="button" data-acao="editar-saldo" data-chave="' + esc(chave) + '" title="Editar saldo" aria-label="Editar saldo do item ' + esc(s.codigo) + ' em ' + esc(s.contrato) + '">' + ICONES.editar + '</button>' +
              '<button class="btn-icon btn-icon-danger" type="button" data-acao="excluir-saldo" data-chave="' + esc(chave) + '" title="Excluir saldo" aria-label="Excluir saldo do item ' + esc(s.codigo) + ' em ' + esc(s.contrato) + '">' + ICONES.lixeira + '</button>' +
            '</td></tr>';
        }).join('') +
        '</tbody></table>'
      : '<div class="mini-empty">Nenhum saldo por contrato cadastrado.</div>';
  }

  function renderParseStatus() {
    renderParseBloco('devolucoes');
    renderParseBloco('saldos');
  }

  function renderParseBloco(tipo) {
    var ehDev = tipo === 'devolucoes';
    var texto = ehDev ? $('txtDevolucoes').value : $('txtSaldos').value;
    var alvo = ehDev ? $('parseDevolucoes') : $('parseSaldos');
    alvo.className = 'parse-status';
    if (!texto.trim()) {
      alvo.textContent = 'Nenhum texto colado.';
      return;
    }
    var res = ehDev ? R.parseDevolucoes(texto) : R.parseSaldos(texto);
    var registros = ehDev ? res.itens : res.saldos;
    var nomeSing = ehDev ? 'item' : 'saldo';
    var nomePlur = ehDev ? 'itens' : 'saldos';
    var html = '';
    if (registros.length === 0) {
      html += '<span class="status-erro status-linha">' + ICONES.alertaMini + ' Nenhuma linha válida encontrada</span>';
    } else {
      var n = registros.length;
      var partes = n + ' ' + (n === 1 ? nomeSing : nomePlur) + ' reconhecido' + (n === 1 ? '' : 's');
      if (res.duplicados > 0) {
        partes += ' · ' + res.duplicados + ' duplicado' + (res.duplicados === 1 ? '' : 's') + ' somado' + (res.duplicados === 1 ? '' : 's');
      }
      html += '<span class="status-ok status-linha">' + ICONES.checkMini + ' ' + partes + '</span>';
    }
    if (res.ignoradas.length > 0) {
      var itens = res.ignoradas.slice(0, 8).map(function (ig) {
        var conteudo = ig.conteudo.length > 60 ? ig.conteudo.slice(0, 60) + '…' : ig.conteudo;
        return '<li>Linha ' + ig.linha + ': ' + esc(ig.motivo) + ' <span class="muted">(' + esc(conteudo) + ')</span></li>';
      }).join('');
      if (res.ignoradas.length > 8) itens += '<li>e mais ' + (res.ignoradas.length - 8) + '…</li>';
      html += '<details class="parse-details"><summary class="status-warn">' + res.ignoradas.length + (res.ignoradas.length === 1 ? ' linha ignorada' : ' linhas ignoradas') + '</summary><ul>' + itens + '</ul></details>';
    }
    alvo.innerHTML = html;
  }

  function renderSecaoDados() {
    var aberto = estado.dadosAbertos !== false;
    $('dataBody').hidden = !aberto;
    $('dataSection').classList.toggle('collapsed', !aberto);
    var btn = $('btnToggleDados');
    btn.setAttribute('aria-expanded', aberto ? 'true' : 'false');
    $('btnToggleDadosTexto').textContent = aberto ? 'Recolher' : 'Expandir';
  }

  function renderTabs() {
    var abas = ['resumo', 'detalhado', 'matriz'];
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      var ativa = tab.dataset.tab === estado.abaAtiva;
      tab.classList.toggle('active', ativa);
      tab.setAttribute('aria-selected', ativa ? 'true' : 'false');
      tab.tabIndex = ativa ? 0 : -1;
    });
    abas.forEach(function (nome) {
      var painel = $('panel-' + nome);
      if (painel) painel.hidden = estado.abaAtiva !== nome;
    });
  }

  function temFiltroAtivo() {
    return Boolean((estado.filtros.texto && estado.filtros.texto.trim()) || estado.filtros.item || estado.filtros.contrato);
  }

  function renderFiltros() {
    var itensOpcoes = [];
    var vistosItens = {};
    var contratosPresentes = {};
    calculo.itens.forEach(function (item) {
      if (item.linhas.length === 0) return;
      if (!vistosItens[item.codigo]) {
        vistosItens[item.codigo] = true;
        itensOpcoes.push({ valor: item.codigo, rotulo: item.codigo + ' — ' + rotuloMaterial(item.material) });
      }
      item.linhas.forEach(function (l) { contratosPresentes[l.contratoChave] = true; });
    });
    var contratosOpcoes = calculo.contratos.filter(function (c) {
      return contratosPresentes[R.chaveContrato(c)];
    }).map(function (c) {
      return { valor: R.chaveContrato(c), rotulo: c };
    });

    var itemValido = itensOpcoes.some(function (o) { return o.valor === estado.filtros.item; });
    if (estado.filtros.item && !itemValido) estado.filtros.item = '';
    var contratoValido = contratosOpcoes.some(function (o) { return o.valor === estado.filtros.contrato; });
    if (estado.filtros.contrato && !contratoValido) estado.filtros.contrato = '';

    $('filtroItem').innerHTML = '<option value="">Todos os itens</option>' + itensOpcoes.map(function (o) {
      return '<option value="' + esc(o.valor) + '">' + esc(o.rotulo) + '</option>';
    }).join('');
    $('filtroContrato').innerHTML = '<option value="">Todos os contratos</option>' + contratosOpcoes.map(function (o) {
      return '<option value="' + esc(o.valor) + '">' + esc(o.rotulo) + '</option>';
    }).join('');
    $('filtroItem').value = estado.filtros.item;
    $('filtroContrato').value = estado.filtros.contrato;
    if ($('filtroTexto').value !== estado.filtros.texto) $('filtroTexto').value = estado.filtros.texto;
  }

  function emptyState(titulo, texto, botoes) {
    return '<div class="empty">' +
      '<div class="empty-icon" aria-hidden="true">' + ICONES.inbox + '</div>' +
      '<h3>' + esc(titulo) + '</h3>' +
      '<p>' + esc(texto) + '</p>' +
      (botoes ? '<div class="empty-actions">' + botoes + '</div>' : '') +
      '</div>';
  }

  function badgeStatus(status) {
    if (status === 'ok') return '<span class="badge badge-ok">OK</span>';
    return '<span class="badge badge-danger">' + (status === 'sem-contrato' ? 'Sem contrato' : 'Sem devolução') + '</span>';
  }

  function bannerPendentes(pendentes) {
    return '<div class="banner banner-danger" role="status">' + ICONES.alerta + '<div>' +
      '<strong>' + (pendentes.length === 1 ? '1 pendência na conferência' : pendentes.length + ' pendências na conferência') + '</strong>' +
      '<ul>' + pendentes.map(function (i) {
        var detalhe = i.status === 'sem-contrato'
          ? 'devolução de ' + R.formatarNumero(i.qtdDevolvida) + ' un. sem contrato cadastrado (não entra no rateio)'
          : 'saldo cadastrado sem devolução (não entra no rateio)';
        return '<li><strong>' + esc(i.codigo) + '</strong> — ' + esc(rotuloMaterial(i.material)) + ': ' + detalhe + '</li>';
      }).join('') + '</ul></div></div>';
  }

  function renderResumo() {
    var painel = $('panel-resumo');
    var itens = calculo.itens;
    var totais = calculo.totais;
    $('tabCountResumo').textContent = totais.itens;
    if (itens.length === 0) {
      painel.innerHTML = emptyState('Nenhuma devolução cadastrada', 'Cole as tabelas de devoluções e saldos na seção "Dados de Entrada" ou carregue o exemplo para começar.', BOTOES_VAZIO);
      return;
    }
    var pendentes = itens.filter(function (i) { return i.status !== 'ok'; });
    var html = '';
    if (pendentes.length) html += bannerPendentes(pendentes);
    html += '<div class="table-wrap"><table class="data-table resumo-table"><thead><tr>' +
      '<th>Código</th><th>Material</th><th class="num">Total Devolvido</th><th class="num">Contratos</th><th class="num">Total Rateado</th><th>Status</th>' +
      '</tr></thead><tbody>' +
      itens.map(function (item) {
        var ok = item.status === 'ok';
        return '<tr class="' + (ok ? '' : 'row-pendente') + '">' +
          '<td class="mono strong">' + esc(item.codigo) + '</td>' +
          '<td>' + esc(rotuloMaterial(item.material)) + '</td>' +
          '<td class="num">' + R.formatarNumero(item.qtdDevolvida) + '</td>' +
          '<td class="num">' + (item.totalContratos > 0 ? R.formatarNumero(item.totalContratos) : '<span class="muted">0</span>') + '</td>' +
          '<td class="num strong ' + (ok ? 'txt-ok' : '') + '">' + R.formatarNumero(item.totalRateado) + '</td>' +
          '<td>' + badgeStatus(item.status) + '</td>' +
          '</tr>';
      }).join('') +
      '</tbody><tfoot><tr>' +
      '<td colspan="2">Total (' + itens.length + (itens.length === 1 ? ' item)' : ' itens)') + '</td>' +
      '<td class="num">' + R.formatarNumero(totais.unidadesDevolvidas) + '</td>' +
      '<td></td>' +
      '<td class="num">' + R.formatarNumero(totais.unidadesRateadas) + '</td>' +
      '<td>' + (totais.pendentes === 0
        ? '<span class="badge badge-ok">Conferido</span>'
        : '<span class="badge badge-danger">' + totais.pendentes + (totais.pendentes === 1 ? ' pendente' : ' pendentes') + '</span>') + '</td>' +
      '</tr></tfoot></table></div>';
    painel.innerHTML = html;
  }

  function linhasFiltradas() {
    var tokens = R.chaveTexto(estado.filtros.texto || '').split(' ').filter(Boolean);
    var itemFiltro = estado.filtros.item;
    var contratoFiltro = estado.filtros.contrato;
    var resultado = [];
    calculo.itens.forEach(function (item) {
      if (item.linhas.length === 0) return;
      if (itemFiltro && item.codigo !== itemFiltro) return;
      item.linhas.forEach(function (linha) {
        if (contratoFiltro && linha.contratoChave !== contratoFiltro) return;
        if (tokens.length) {
          var alvo = R.chaveTexto(item.codigo + ' ' + (item.material || '') + ' ' + linha.contrato);
          var ok = tokens.every(function (tk) { return alvo.indexOf(tk) >= 0; });
          if (!ok) return;
        }
        resultado.push({ item: item, linha: linha });
      });
    });
    return resultado;
  }

  function renderDetalhado() {
    var conteudo = $('detalhadoConteudo');
    var filtros = $('filtrosDetalhado');
    var totalLinhas = calculo.totais.linhas;
    var temLinhas = totalLinhas > 0;
    var pendentes = calculo.itens.filter(function (i) { return i.status !== 'ok'; });
    $('tabCountDetalhado').textContent = totalLinhas;
    $('filtrosDetalhado').hidden = !temLinhas;
    $('btnLimparFiltros').hidden = !temFiltroAtivo();

    if (!temLinhas) {
      if (pendentes.length) {
        conteudo.innerHTML = bannerPendentes(pendentes);
      } else {
        conteudo.innerHTML = emptyState('Nenhum rateio calculado ainda', 'Assim que houver devoluções e contratos vinculados, o rateio detalhado aparece aqui.', BOTOES_VAZIO);
      }
      return;
    }

    var linhas = linhasFiltradas();
    var html = '';
    if (pendentes.length) html += bannerPendentes(pendentes);
    $('filtroContagem').textContent = temFiltroAtivo()
      ? 'Exibindo ' + linhas.length + ' de ' + totalLinhas + ' linhas'
      : totalLinhas + (totalLinhas === 1 ? ' linha' : ' linhas');

    if (linhas.length === 0) {
      html += emptyState('Nenhuma linha encontrada', 'Ajuste a busca ou os filtros de item e contrato para visualizar o rateio.', '<button class="btn btn-soft btn-sm" type="button" data-acao-global="limpar-filtros">Limpar filtros</button>');
      conteudo.innerHTML = html;
      return;
    }

    var soma = { estoque: 0, base: 0, sobra: 0, qtd: 0, novo: 0 };
    var rows = linhas.map(function (par) {
      var item = par.item;
      var linha = par.linha;
      soma.estoque += linha.estoque;
      soma.base += linha.base;
      soma.sobra += linha.sobra;
      soma.qtd += linha.qtdDevolver;
      soma.novo += linha.novoSaldo;
      var badgeSobra = '';
      if (linha.recebeuSobra) {
        var titulo = linha.empate
          ? 'Empate de saldo: sobra atribuída ao primeiro contrato da lista'
          : 'Maior saldo atual do item — recebe toda a sobra';
        badgeSobra = ' <span class="badge badge-sobra" title="' + esc(titulo) + '">Sobra +' + R.formatarNumero(linha.sobra) + (linha.empate ? ' · empate' : '') + '</span>';
      }
      return '<tr class="' + (linha.recebeuSobra ? 'row-sobra' : '') + '">' +
        '<td class="mono strong">' + esc(item.codigo) + '</td>' +
        '<td>' + esc(rotuloMaterial(item.material)) + '</td>' +
        '<td>' + esc(linha.contrato) + badgeSobra + '</td>' +
        '<td class="num">' + R.formatarNumero(linha.estoque) + '</td>' +
        '<td class="num">' + R.formatarNumero(linha.base) + '</td>' +
        '<td class="num ' + (linha.recebeuSobra ? 'strong txt-sobra' : 'muted') + '">' + (linha.recebeuSobra ? '+' + R.formatarNumero(linha.sobra) : '0') + '</td>' +
        '<td class="num col-devolver">+' + R.formatarNumero(linha.qtdDevolver) + '</td>' +
        '<td class="num strong">' + R.formatarNumero(linha.novoSaldo) + '</td>' +
        '</tr>';
    }).join('');

    html += '<div class="table-wrap"><table class="data-table detalhe-table"><thead><tr>' +
      '<th>Código</th><th>Material</th><th>Contrato</th>' +
      '<th class="num">Estoque Atual</th><th class="num">Base Igualitária</th><th class="num">Sobra</th>' +
      '<th class="num col-devolver">Qtd a Devolver</th><th class="num">Novo Saldo Final</th>' +
      '</tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr>' +
      '<td colspan="3">Total' + (temFiltroAtivo() ? ' (linhas filtradas)' : '') + '</td>' +
      '<td class="num">' + R.formatarNumero(soma.estoque) + '</td>' +
      '<td class="num">' + R.formatarNumero(soma.base) + '</td>' +
      '<td class="num">' + R.formatarNumero(soma.sobra) + '</td>' +
      '<td class="num col-devolver">+' + R.formatarNumero(soma.qtd) + '</td>' +
      '<td class="num">' + R.formatarNumero(soma.novo) + '</td>' +
      '</tr></tfoot></table></div>';
    conteudo.innerHTML = html;
  }

  function renderMatriz() {
    var painel = $('panel-matriz');
    $('tabCountMatriz').textContent = calculo.totais.itens;
    if (calculo.itens.length === 0) {
      painel.innerHTML = emptyState('Matriz sem dados', 'A matriz cruza cada insumo com todos os contratos cadastrados. Cole os dados ou carregue o exemplo para montá-la.', BOTOES_VAZIO);
      return;
    }
    var matriz = R.montarMatriz(calculo);
    var pendentes = calculo.itens.filter(function (i) { return i.status !== 'ok'; });
    var html = '';
    if (pendentes.length) html += bannerPendentes(pendentes);

    var headCols = matriz.contratos.map(function (c) {
      return '<th class="num col-contrato" title="' + esc(c) + '">' + esc(c) + '</th>';
    }).join('');
    var rows = matriz.linhas.map(function (linha) {
      var celulas = linha.valores.map(function (v) {
        return '<td class="num ' + (v === 0 ? 'muted' : 'strong') + '">' + R.formatarNumero(v) + '</td>';
      }).join('');
      return '<tr class="' + (linha.status === 'ok' ? '' : 'row-pendente') + '">' +
        '<td class="mono strong sticky-col col-codigo">' + esc(linha.codigo) + '</td>' +
        '<td class="sticky-col col-insumo" title="' + esc(linha.material || '') + '">' + esc(rotuloMaterial(linha.material)) + '</td>' +
        celulas +
        '<td class="num col-total">' + R.formatarNumero(linha.total) + '</td>' +
        '<td class="col-status">' + badgeStatus(linha.status) + '</td>' +
        '</tr>';
    }).join('');
    var footCols = matriz.totaisPorContrato.map(function (v) {
      return '<td class="num">' + R.formatarNumero(v) + '</td>';
    }).join('');

    html += '<div class="table-wrap"><table class="data-table matrix-table"><thead><tr>' +
      '<th class="sticky-col col-codigo">Código</th>' +
      '<th class="sticky-col col-insumo">Insumo</th>' +
      headCols +
      '<th class="num col-total">Total</th>' +
      '<th class="col-status">Status</th>' +
      '</tr></thead><tbody>' + rows + '</tbody>' +
      '<tfoot><tr>' +
      '<td class="sticky-col col-codigo">Total</td>' +
      '<td class="sticky-col col-insumo">Total por contrato</td>' +
      footCols +
      '<td class="num col-total">' + R.formatarNumero(matriz.totalGeral) + '</td>' +
      '<td class="col-status"></td>' +
      '</tr></tfoot></table></div>';
    painel.innerHTML = html;
  }

  function atualizarBotoesExportacao() {
    var vazio = calculo.itens.length === 0;
    $('btnCopiarMatriz').disabled = vazio;
    $('btnExportarCsv').disabled = vazio;
  }

  /* ---------- Formulários manuais ---------- */

  function atualizarFormDev() {
    var editando = editandoDevCodigo !== null;
    $('formDevTitulo').textContent = editando ? 'Editar item ' + editandoDevCodigo : 'Item devolvido';
    $('editandoDevChip').hidden = !editando;
    $('btnSalvarDev').textContent = editando ? 'Salvar alterações' : 'Adicionar item';
    $('btnCancelarDev').hidden = !editando;
  }

  function limparFormDev() {
    $('inpDevCodigo').value = '';
    $('inpDevMaterial').value = '';
    $('inpDevQtd').value = '';
  }

  function cancelarEdicaoDev(render) {
    editandoDevCodigo = null;
    limparFormDev();
    $('erroDev').textContent = '';
    atualizarFormDev();
    if (render !== false) renderTabelasManuais();
  }

  function atualizarFormSaldo() {
    var editando = editandoSaldoChave !== null;
    $('formSaldoTitulo').textContent = editando ? 'Editar saldo do contrato' : 'Vincular contrato ao item';
    $('editandoSaldoChip').hidden = !editando;
    $('btnSalvarSaldo').textContent = editando ? 'Salvar alterações' : 'Vincular contrato';
    $('btnCancelarSaldo').hidden = !editando;
  }

  function limparFormSaldo() {
    $('inpSaldoCodigo').value = '';
    $('inpSaldoContrato').value = '';
    $('inpSaldoEstoque').value = '';
  }

  function cancelarEdicaoSaldo(render) {
    editandoSaldoChave = null;
    limparFormSaldo();
    $('erroSaldo').textContent = '';
    atualizarFormSaldo();
    if (render !== false) renderTabelasManuais();
  }

  function iniciarEdicaoDev(codigo) {
    var item = estado.devolucoes.find(function (d) { return d.codigo === codigo; });
    if (!item) return;
    editandoDevCodigo = codigo;
    $('inpDevCodigo').value = item.codigo;
    $('inpDevMaterial').value = item.material || '';
    $('inpDevQtd').value = String(item.qtd);
    $('erroDev').textContent = '';
    atualizarFormDev();
    renderTabelasManuais();
    rolarParaFormulario($('formDevolucao'), $('inpDevQtd'));
  }

  function iniciarEdicaoSaldo(chave) {
    var saldo = estado.saldos.find(function (s) { return R.chaveSaldo(s) === chave; });
    if (!saldo) return;
    editandoSaldoChave = chave;
    $('inpSaldoCodigo').value = saldo.codigo;
    $('inpSaldoContrato').value = saldo.contrato;
    $('inpSaldoEstoque').value = String(saldo.estoque);
    $('erroSaldo').textContent = '';
    atualizarFormSaldo();
    renderTabelasManuais();
    rolarParaFormulario($('formSaldo'), $('inpSaldoEstoque'));
  }

  function rolarParaFormulario(form, campo) {
    if (form && typeof form.scrollIntoView === 'function') {
      try { form.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (erro) { /* ignora */ }
    }
    if (campo && typeof campo.focus === 'function') {
      campo.focus();
      if (typeof campo.select === 'function') campo.select();
    }
  }

  function submeterDevolucao(ev) {
    if (ev) ev.preventDefault();
    var codigo = R.normalizarCodigo($('inpDevCodigo').value);
    var material = R.normalizarEspacos($('inpDevMaterial').value);
    var q = R.parseQuantidade($('inpDevQtd').value);
    if (!codigo) { $('erroDev').textContent = 'Informe o código MAT.'; $('inpDevCodigo').focus(); return; }
    if (!q.ok) { $('erroDev').textContent = 'Quantidade inválida. Use apenas números inteiros (ex.: 10 ou 9.500).'; $('inpDevQtd').focus(); return; }
    if (q.valor <= 0) { $('erroDev').textContent = 'A quantidade devolvida deve ser maior que zero.'; $('inpDevQtd').focus(); return; }
    $('erroDev').textContent = '';

    var original = editandoDevCodigo;
    var mensagem;
    if (original !== null) {
      var idxOrig = estado.devolucoes.findIndex(function (d) { return d.codigo === original; });
      if (original !== codigo) {
        if (idxOrig >= 0) estado.devolucoes.splice(idxOrig, 1);
        var alvoOutro = estado.devolucoes.find(function (d) { return d.codigo === codigo; });
        if (alvoOutro) {
          if (material) alvoOutro.material = material;
          alvoOutro.qtd = q.valor;
          mensagem = 'Item ' + codigo + ' atualizado (código ' + original + ' mesclado ao existente).';
        } else {
          estado.devolucoes.push({ codigo: codigo, material: material, qtd: q.valor });
          mensagem = 'Item ' + original + ' atualizado para ' + codigo + '.';
        }
      } else if (idxOrig >= 0) {
        var alvo = estado.devolucoes[idxOrig];
        if (material) alvo.material = material;
        alvo.qtd = q.valor;
        mensagem = 'Item ' + codigo + ' atualizado.';
      } else {
        estado.devolucoes.push({ codigo: codigo, material: material, qtd: q.valor });
        mensagem = 'Item ' + codigo + ' adicionado às devoluções.';
      }
    } else {
      var existente = estado.devolucoes.find(function (d) { return d.codigo === codigo; });
      if (existente) {
        if (material) existente.material = material;
        existente.qtd = q.valor;
        mensagem = 'Item ' + codigo + ' já existia e foi atualizado.';
      } else {
        estado.devolucoes.push({ codigo: codigo, material: material, qtd: q.valor });
        mensagem = 'Item ' + codigo + ' adicionado às devoluções.';
      }
    }

    cancelarEdicaoDev(false);
    persistir(true);
    recalcularERenderizar();
    mostrarToast(mensagem, 'sucesso');
  }

  function submeterSaldo(ev) {
    if (ev) ev.preventDefault();
    var codigo = R.normalizarCodigo($('inpSaldoCodigo').value);
    var contratoBruto = R.normalizarEspacos($('inpSaldoContrato').value);
    var q = R.parseQuantidade($('inpSaldoEstoque').value);
    if (!codigo) { $('erroSaldo').textContent = 'Informe o código do item.'; $('inpSaldoCodigo').focus(); return; }
    if (!contratoBruto) { $('erroSaldo').textContent = 'Informe o contrato / centro de custo.'; $('inpSaldoContrato').focus(); return; }
    if (!q.ok) { $('erroSaldo').textContent = 'Estoque inválido. Use apenas números inteiros (ex.: 9.500).'; $('inpSaldoEstoque').focus(); return; }
    $('erroSaldo').textContent = '';

    var contrato = R.resolverNomeContrato(estado.saldos, contratoBruto);
    var original = editandoSaldoChave;
    var idxOrig = original ? estado.saldos.findIndex(function (s) { return R.chaveSaldo(s) === original; }) : -1;
    var saldoOrig = idxOrig >= 0 ? estado.saldos[idxOrig] : null;
    var mudouCodigo = Boolean(saldoOrig && saldoOrig.codigo !== codigo);
    var insumoDerivado = R.descricaoDoItem(estado.devolucoes, estado.saldos, codigo);
    var insumo = mudouCodigo
      ? (insumoDerivado || (saldoOrig ? saldoOrig.insumo : ''))
      : ((saldoOrig && saldoOrig.insumo) || insumoDerivado);

    var novaChave = codigo + '||' + R.chaveContrato(contrato);
    var mensagem;

    if (saldoOrig) {
      if (novaChave === original) {
        saldoOrig.estoque = q.valor;
        if (insumo) saldoOrig.insumo = insumo;
        mensagem = 'Saldo do item ' + codigo + ' em ' + contrato + ' atualizado.';
      } else {
        estado.saldos.splice(idxOrig, 1);
        var alvoOutro = estado.saldos.find(function (s) { return R.chaveSaldo(s) === novaChave; });
        if (alvoOutro) {
          alvoOutro.estoque = q.valor;
          if (!alvoOutro.insumo && insumo) alvoOutro.insumo = insumo;
          mensagem = 'Vínculo atualizado e mesclado com o saldo existente de ' + contrato + '.';
        } else {
          estado.saldos.push({ codigo: codigo, insumo: insumo, contrato: contrato, estoque: q.valor });
          mensagem = 'Vínculo do item ' + codigo + ' atualizado.';
        }
      }
    } else {
      var existente = estado.saldos.find(function (s) { return R.chaveSaldo(s) === novaChave; });
      if (existente) {
        existente.estoque = q.valor;
        if (!existente.insumo && insumo) existente.insumo = insumo;
        mensagem = 'Saldo do item ' + codigo + ' em ' + contrato + ' atualizado.';
      } else {
        estado.saldos.push({ codigo: codigo, insumo: insumo, contrato: contrato, estoque: q.valor });
        mensagem = 'Contrato ' + contrato + ' vinculado ao item ' + codigo + '.';
      }
    }

    cancelarEdicaoSaldo(false);
    persistir(true);
    recalcularERenderizar();
    mostrarToast(mensagem, 'sucesso');
  }

  /* ---------- Remoções com desfazer ---------- */

  function removerDevolucao(codigo) {
    var idx = estado.devolucoes.findIndex(function (d) { return d.codigo === codigo; });
    if (idx < 0) return;
    var snapshot = estado.devolucoes.map(function (d) { return Object.assign({}, d); });
    estado.devolucoes.splice(idx, 1);
    if (editandoDevCodigo === codigo) cancelarEdicaoDev(false);
    persistir(true);
    recalcularERenderizar();
    mostrarToast('Item ' + codigo + ' removido das devoluções.', 'info', {
      rotuloAcao: 'Desfazer',
      acao: function () {
        estado.devolucoes = snapshot;
        persistir(true);
        recalcularERenderizar();
        mostrarToast('Remoção desfeita.', 'sucesso');
      }
    });
  }

  function removerSaldo(chave) {
    var idx = estado.saldos.findIndex(function (s) { return R.chaveSaldo(s) === chave; });
    if (idx < 0) return;
    var saldo = estado.saldos[idx];
    var snapshot = estado.saldos.map(function (s) { return Object.assign({}, s); });
    estado.saldos.splice(idx, 1);
    if (editandoSaldoChave === chave) cancelarEdicaoSaldo(false);
    persistir(true);
    recalcularERenderizar();
    mostrarToast('Saldo do item ' + saldo.codigo + ' em ' + saldo.contrato + ' removido.', 'info', {
      rotuloAcao: 'Desfazer',
      acao: function () {
        estado.saldos = snapshot;
        persistir(true);
        recalcularERenderizar();
        mostrarToast('Remoção desfeita.', 'sucesso');
      }
    });
  }

  /* ---------- Importação em lote ---------- */

  function importarDevolucoes(auto) {
    var texto = $('txtDevolucoes').value;
    estado.textoDevolucoes = texto;
    var res = R.parseDevolucoes(texto);
    if (res.itens.length === 0) {
      renderParseStatus();
      persistir(false);
      if (!auto) {
        if (texto.trim()) mostrarToast('Nenhuma linha válida no Bloco 1. Confira o formato: Código | Material | Quantidade.', 'erro');
        else mostrarToast('Cole o Bloco 1 antes de importar.', 'aviso');
      }
      return false;
    }
    estado.devolucoes = res.itens;
    cancelarEdicaoDev(false);
    persistir(true);
    recalcularERenderizar();
    var qtd = res.itens.length;
    var ignoradas = res.ignoradas.length;
    mostrarToast(qtd + (qtd === 1 ? ' item importado' : ' itens importados') + ' em Devoluções' +
      (ignoradas ? ' · ' + ignoradas + (ignoradas === 1 ? ' linha ignorada' : ' linhas ignoradas') : '') + '.', ignoradas ? 'aviso' : 'sucesso');
    return true;
  }

  function importarSaldos(auto) {
    var texto = $('txtSaldos').value;
    estado.textoSaldos = texto;
    var res = R.parseSaldos(texto);
    if (res.saldos.length === 0) {
      renderParseStatus();
      persistir(false);
      if (!auto) {
        if (texto.trim()) mostrarToast('Nenhuma linha válida no Bloco 2. Confira o formato: Código | Insumo | Qtde Estoque | Centro de Custo.', 'erro');
        else mostrarToast('Cole o Bloco 2 antes de importar.', 'aviso');
      }
      return false;
    }
    estado.saldos = res.saldos;
    cancelarEdicaoSaldo(false);
    persistir(true);
    recalcularERenderizar();
    var qtd = res.saldos.length;
    var ignoradas = res.ignoradas.length;
    mostrarToast(qtd + (qtd === 1 ? ' saldo importado' : ' saldos importados') + ' em Saldos por Contrato' +
      (ignoradas ? ' · ' + ignoradas + (ignoradas === 1 ? ' linha ignorada' : ' linhas ignoradas') : '') + '.', ignoradas ? 'aviso' : 'sucesso');
    return true;
  }

  /* ---------- Ações gerais ---------- */

  function selecionarAba(aba) {
    if (['resumo', 'detalhado', 'matriz'].indexOf(aba) < 0) return;
    if (estado.abaAtiva === aba) return;
    estado.abaAtiva = aba;
    persistir(true);
    renderTabs();
  }

  function limparFiltros() {
    estado.filtros = { texto: '', item: '', contrato: '' };
    $('filtroTexto').value = '';
    persistir(true);
    renderFiltros();
    renderDetalhado();
  }

  function abrirDados() {
    estado.dadosAbertos = true;
    persistir(true);
    renderSecaoDados();
    var secao = $('dataSection');
    if (secao && typeof secao.scrollIntoView === 'function') {
      try { secao.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (erro) { /* ignora */ }
    }
  }

  function carregarExemplo() {
    if (estado.devolucoes.length || estado.saldos.length || estado.textoDevolucoes.trim() || estado.textoSaldos.trim()) {
      if (!window.confirm('Carregar o exemplo substitui os dados atuais (devoluções, saldos, textos e filtros). Deseja continuar?')) return;
    }
    var ex = R.obterExemplo();
    estado.devolucoes = ex.devolucoes;
    estado.saldos = ex.saldos;
    estado.textoDevolucoes = ex.textoDevolucoes;
    estado.textoSaldos = ex.textoSaldos;
    estado.filtros = { texto: '', item: '', contrato: '' };
    estado.abaAtiva = 'resumo';
    estado.dadosAbertos = false;
    $('txtDevolucoes').value = estado.textoDevolucoes;
    $('txtSaldos').value = estado.textoSaldos;
    cancelarEdicaoDev(false);
    cancelarEdicaoSaldo(false);
    persistir(true);
    recalcularERenderizar();
    mostrarToast('Exemplo carregado: 4 itens, 3 contratos e 34 unidades devolvidas.', 'sucesso');
  }

  function resetarTudo() {
    var temDados = estado.devolucoes.length || estado.saldos.length || estado.textoDevolucoes.trim() || estado.textoSaldos.trim();
    var msg = temDados
      ? 'Limpar todo o cache local? Todos os itens, saldos, textos colados, filtros e a aba ativa serão apagados.'
      : 'Limpar o cache local e restaurar a tela inicial?';
    if (!window.confirm(msg)) return;
    S.limpar();
    estado = S.estadoPadrao();
    $('txtDevolucoes').value = '';
    $('txtSaldos').value = '';
    $('filtroTexto').value = '';
    cancelarEdicaoDev(false);
    cancelarEdicaoSaldo(false);
    persistir(true);
    recalcularERenderizar();
    mostrarToast('Cache local limpo e dados resetados.', 'info');
    if (typeof window.scrollTo === 'function') {
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (erro) { /* ignora */ }
    }
  }

  function dataArquivo() {
    var d = new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function copiarTexto(texto) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(texto).then(function () { return true; }, function () { return copiarTextoFallback(texto); });
    }
    return Promise.resolve(copiarTextoFallback(texto));
  }

  function copiarTextoFallback(texto) {
    try {
      if (typeof document.execCommand !== 'function') return false;
      var ta = document.createElement('textarea');
      ta.value = texto;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      if (typeof ta.setSelectionRange === 'function') ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (erro) {
      return false;
    }
  }

  function copiarMatriz() {
    if (calculo.itens.length === 0) return;
    var tsv = R.gerarTsvMatriz(calculo);
    copiarTexto(tsv).then(function (ok) {
      if (ok) mostrarToast('Matriz copiada! Cole diretamente no Excel ou Google Planilhas.', 'sucesso');
      else mostrarToast('Não foi possível copiar automaticamente. Verifique a permissão de clipboard do navegador.', 'erro');
    });
  }

  function exportarCsv() {
    if (calculo.itens.length === 0) return;
    try {
      var csv = R.gerarCsv(calculo);
      var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'rateio-devolucoes-' + dataArquivo() + '.csv';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      mostrarToast('CSV exportado com o relatório completo do rateio.', 'sucesso');
    } catch (erro) {
      mostrarToast('Não foi possível gerar o download do CSV neste navegador.', 'erro');
    }
  }

  /* ---------- Eventos ---------- */

  function bindEventos() {
    $('btnExemplo').addEventListener('click', carregarExemplo);
    $('btnReset').addEventListener('click', resetarTudo);

    $('btnToggleDados').addEventListener('click', function () {
      estado.dadosAbertos = !(estado.dadosAbertos !== false);
      persistir(true);
      renderSecaoDados();
    });

    $('txtDevolucoes').addEventListener('input', function () {
      estado.textoDevolucoes = this.value;
      persistir(false);
      renderParseStatus();
    });
    $('txtDevolucoes').addEventListener('paste', function () {
      var ta = this;
      setTimeout(function () {
        estado.textoDevolucoes = ta.value;
        importarDevolucoes(true);
      }, 0);
    });
    $('btnImportarDevolucoes').addEventListener('click', function () { importarDevolucoes(false); });

    $('txtSaldos').addEventListener('input', function () {
      estado.textoSaldos = this.value;
      persistir(false);
      renderParseStatus();
    });
    $('txtSaldos').addEventListener('paste', function () {
      var ta = this;
      setTimeout(function () {
        estado.textoSaldos = ta.value;
        importarSaldos(true);
      }, 0);
    });
    $('btnImportarSaldos').addEventListener('click', function () { importarSaldos(false); });

    $('formDevolucao').addEventListener('submit', submeterDevolucao);
    $('formSaldo').addEventListener('submit', submeterSaldo);
    $('btnCancelarDev').addEventListener('click', function () { cancelarEdicaoDev(); });
    $('btnCancelarSaldo').addEventListener('click', function () { cancelarEdicaoSaldo(); });

    ['inpDevCodigo', 'inpDevMaterial', 'inpDevQtd'].forEach(function (id) {
      $(id).addEventListener('input', function () { if ($('erroDev').textContent) $('erroDev').textContent = ''; });
    });
    ['inpSaldoCodigo', 'inpSaldoContrato', 'inpSaldoEstoque'].forEach(function (id) {
      $(id).addEventListener('input', function () { if ($('erroSaldo').textContent) $('erroSaldo').textContent = ''; });
    });

    $('dataBody').addEventListener('click', function (ev) {
      var btn = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button[data-acao]') : null;
      if (!btn) return;
      var acao = btn.getAttribute('data-acao');
      if (acao === 'editar-dev') iniciarEdicaoDev(btn.getAttribute('data-codigo'));
      else if (acao === 'excluir-dev') removerDevolucao(btn.getAttribute('data-codigo'));
      else if (acao === 'editar-saldo') iniciarEdicaoSaldo(btn.getAttribute('data-chave'));
      else if (acao === 'excluir-saldo') removerSaldo(btn.getAttribute('data-chave'));
    });

    var tabsEl = document.querySelector('.tabs');
    tabsEl.addEventListener('click', function (ev) {
      var tab = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('.tab') : null;
      if (tab) selecionarAba(tab.dataset.tab);
    });
    tabsEl.addEventListener('keydown', function (ev) {
      var atual = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('.tab') : null;
      if (!atual) return;
      var abas = Array.prototype.slice.call(tabsEl.querySelectorAll('.tab'));
      var idx = abas.indexOf(atual);
      var novo = null;
      if (ev.key === 'ArrowRight') novo = abas[(idx + 1) % abas.length];
      else if (ev.key === 'ArrowLeft') novo = abas[(idx - 1 + abas.length) % abas.length];
      else if (ev.key === 'Home') novo = abas[0];
      else if (ev.key === 'End') novo = abas[abas.length - 1];
      if (novo) {
        ev.preventDefault();
        novo.focus();
        selecionarAba(novo.dataset.tab);
      }
    });

    $('filtroTexto').addEventListener('input', function () {
      estado.filtros.texto = this.value;
      persistir(false);
      renderDetalhado();
    });
    $('filtroItem').addEventListener('change', function () {
      estado.filtros.item = this.value;
      persistir(true);
      renderDetalhado();
    });
    $('filtroContrato').addEventListener('change', function () {
      estado.filtros.contrato = this.value;
      persistir(true);
      renderDetalhado();
    });
    $('btnLimparFiltros').addEventListener('click', limparFiltros);

    $('btnCopiarMatriz').addEventListener('click', copiarMatriz);
    $('btnExportarCsv').addEventListener('click', exportarCsv);

    document.addEventListener('click', function (ev) {
      var alvo = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('[data-acao-global]') : null;
      if (!alvo) return;
      var acao = alvo.getAttribute('data-acao-global');
      if (acao === 'exemplo') carregarExemplo();
      else if (acao === 'limpar-filtros') limparFiltros();
      else if (acao === 'abrir-dados') abrirDados();
    });

    window.addEventListener('beforeunload', function () {
      if (timerSalvar) {
        clearTimeout(timerSalvar);
        timerSalvar = null;
        estado.salvoEm = new Date().toISOString();
        S.salvar(estado);
      }
    });
  }

  function iniciar() {
    var carregado = S.carregar();
    estado = carregado.estado;
    disponivelStorage = carregado.disponivel;
    $('txtDevolucoes').value = estado.textoDevolucoes || '';
    $('txtSaldos').value = estado.textoSaldos || '';
    atualizarFormDev();
    atualizarFormSaldo();
    bindEventos();
    recalcularERenderizar();
    atualizarIndicadorSalvo();
    if (carregado.corrompido) mostrarToast('O cache local estava corrompido e foi reiniciado.', 'aviso');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
