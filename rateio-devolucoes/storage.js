(function (global) {
  'use strict';

  var CHAVE = 'mais_controle.rateio_devolucoes.v1';

  function obterRateio() {
    return global.Rateio;
  }

  function estadoPadrao() {
    return {
      versao: 1,
      devolucoes: [],
      saldos: [],
      textoDevolucoes: '',
      textoSaldos: '',
      abaAtiva: 'resumo',
      filtros: { texto: '', item: '', contrato: '' },
      dadosAbertos: true,
      salvoEm: null
    };
  }

  function normalizarEstado(bruto) {
    var base = estadoPadrao();
    if (!bruto || typeof bruto !== 'object') return base;
    var r = obterRateio();

    var devolucoes = [];
    var mapaDev = new Map();
    if (Array.isArray(bruto.devolucoes)) {
      bruto.devolucoes.forEach(function (d) {
        if (!d || typeof d !== 'object') return;
        var codigo = r.normalizarCodigo(d.codigo);
        if (!codigo) return;
        var qtd = Number(d.qtd);
        if (!Number.isFinite(qtd) || qtd <= 0) return;
        qtd = Math.floor(qtd);
        if (qtd <= 0) return;
        var material = r.normalizarEspacos(d.material || '');
        if (mapaDev.has(codigo)) {
          var existente = mapaDev.get(codigo);
          existente.qtd += qtd;
          if (!existente.material && material) existente.material = material;
        } else {
          var item = { codigo: codigo, material: material, qtd: qtd };
          mapaDev.set(codigo, item);
          devolucoes.push(item);
        }
      });
    }
    base.devolucoes = devolucoes;

    var saldos = [];
    var mapaSal = new Map();
    if (Array.isArray(bruto.saldos)) {
      bruto.saldos.forEach(function (s) {
        if (!s || typeof s !== 'object') return;
        var codigo = r.normalizarCodigo(s.codigo);
        var contrato = r.normalizarEspacos(s.contrato || '');
        if (!codigo || !contrato) return;
        var estoque = Number(s.estoque);
        if (!Number.isFinite(estoque) || estoque < 0) return;
        estoque = Math.floor(estoque);
        var insumo = r.normalizarEspacos(s.insumo || '');
        var chave = r.chaveSaldo({ codigo: codigo, contrato: contrato });
        if (mapaSal.has(chave)) {
          var existente = mapaSal.get(chave);
          existente.estoque += estoque;
          if (!existente.insumo && insumo) existente.insumo = insumo;
        } else {
          var saldo = { codigo: codigo, insumo: insumo, contrato: contrato, estoque: estoque };
          mapaSal.set(chave, saldo);
          saldos.push(saldo);
        }
      });
    }
    base.saldos = saldos;

    base.textoDevolucoes = typeof bruto.textoDevolucoes === 'string' ? bruto.textoDevolucoes : '';
    base.textoSaldos = typeof bruto.textoSaldos === 'string' ? bruto.textoSaldos : '';
    base.abaAtiva = ['resumo', 'detalhado', 'matriz'].indexOf(bruto.abaAtiva) >= 0 ? bruto.abaAtiva : 'resumo';

    var f = bruto.filtros && typeof bruto.filtros === 'object' ? bruto.filtros : {};
    base.filtros = {
      texto: typeof f.texto === 'string' ? f.texto : '',
      item: typeof f.item === 'string' ? f.item : '',
      contrato: typeof f.contrato === 'string' ? f.contrato : ''
    };
    base.dadosAbertos = bruto.dadosAbertos !== false;
    base.salvoEm = typeof bruto.salvoEm === 'string' ? bruto.salvoEm : null;
    return base;
  }

  function obterStorage(storage) {
    if (storage === null) return null;
    if (storage) return storage;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
    } catch (erro) {
      return null;
    }
    return null;
  }

  function carregar(storage) {
    var alvo = obterStorage(storage);
    if (!alvo) return { estado: estadoPadrao(), disponivel: false, existia: false };
    var bruto;
    try {
      bruto = alvo.getItem(CHAVE);
    } catch (erroLeitura) {
      return { estado: estadoPadrao(), disponivel: false, existia: false };
    }
    if (!bruto) return { estado: estadoPadrao(), disponivel: true, existia: false };
    try {
      return { estado: normalizarEstado(JSON.parse(bruto)), disponivel: true, existia: true };
    } catch (erro) {
      return { estado: estadoPadrao(), disponivel: true, existia: false, corrompido: true };
    }
  }

  function salvar(estado, storage) {
    var alvo = obterStorage(storage);
    if (!alvo) return { ok: false, erro: 'localStorage indisponível' };
    try {
      alvo.setItem(CHAVE, JSON.stringify(estado));
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro: erro && erro.message ? erro.message : 'falha ao salvar' };
    }
  }

  function limpar(storage) {
    var alvo = obterStorage(storage);
    if (!alvo) return { ok: false, erro: 'localStorage indisponível' };
    try {
      alvo.removeItem(CHAVE);
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro: erro && erro.message ? erro.message : 'falha ao limpar' };
    }
  }

  var api = {
    CHAVE: CHAVE,
    estadoPadrao: estadoPadrao,
    normalizarEstado: normalizarEstado,
    carregar: carregar,
    salvar: salvar,
    limpar: limpar
  };

  global.RateioStorage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
