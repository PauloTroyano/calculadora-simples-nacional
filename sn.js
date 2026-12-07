// Motor de cálculo do Simples Nacional (DAS), rodando no navegador.
// Tabelas: Anexos I a V da LC 123/2006 (dados/simples-nacional.json), com a redação vigente na
// competência: LC 155/2016 até 2026 e LC 214/2025 a partir de 2027 (CBS no lugar de PIS/Cofins,
// IBS entrando no lugar do ICMS/ISS de 2029 a 2033).
// Atividades: catálogo oficial cAtivSN da Receita Federal (calculadora-rtc-regime-regular, MIT).
// A saída inclui as alíquotas efetivas de CBS/IBS por anexo (pCBSSN/pIBSSN), no formato que a
// calculadora oficial do Simples (calculadora-rtc-simples-nacional) recebe em "aliquotasEfetivas".
(function (raiz) {
  const ANEXOS = ['I', 'II', 'III', 'IV', 'V'];
  const LOCAL = { I: 'ICMS', II: 'ICMS', III: 'ISS', IV: 'ISS', V: 'ISS' };
  const arred = (n, casas) => { const f = 10 ** casas; return Math.round((n + Number.EPSILON) * f) / f; };

  function tabelaVigente(dados, data) {
    return dados.tabelas.find((t) => (!t.inicio || t.inicio <= data) && (!t.fim || t.fim >= data));
  }

  // Fração da parcela do ICMS/ISS que já virou IBS no ano (0 até 2028, 1 a partir de 2033).
  function fracaoIbs(dados, ano) {
    let f = 0;
    for (const [a, v] of Object.entries(dados.transicaoIbs)) if (ano >= Number(a)) f = v;
    return f;
  }

  // Repartição do ano: na transição a CBS fica com toda a antiga parcela de PIS/Cofins
  // e o IBS assume a fração do ano da parcela do ICMS/ISS.
  function reparticaoDoAno(rep, anexo, faixa, f) {
    const r = { ...rep };
    if (f > 0 && faixa < 5 && 'IBS' in r) {
      const local = LOCAL[anexo];
      r.CBS = arred(r.CBS + r.IBS, 4);
      const p = r[local] || 0;
      r.IBS = arred(p * f, 4);
      if (f >= 1) delete r[local]; else r[local] = arred(p - r.IBS, 4);
    }
    return r;
  }

  function faixaDe(dados, rbt12) { return dados.limites.findIndex((l) => rbt12 <= l); }

  // Alíquota efetiva do anexo e quanto dela é de cada tributo.
  // semRedistribuicao: o ISS não entra no DAS (retido, sublimite, atividade sem ISS), então
  // o teto do ISS não é aplicado e nada é repassado aos demais tributos.
  function parcelasAnexo(ctx, anexo, semRedistribuicao) {
    const t = ctx.tabela.anexos[anexo];
    const { faixa, rbt12 } = ctx;
    const efetiva = faixa === 0 || rbt12 <= 0 ? t.nominal[0] : (rbt12 * t.nominal[faixa] / 100 - t.deduzir[faixa]) / rbt12 * 100;
    const rep = reparticaoDoAno(t.reparticao[faixa], anexo, faixa, ctx.f);
    const parte = {};
    for (const [trib, p] of Object.entries(rep)) parte[trib] = efetiva * p / 100;
    let excessoIss = 0;
    if (!semRedistribuicao && parte.ISS > ctx.issMaximo) {
      excessoIss = parte.ISS - ctx.issMaximo;
      parte.ISS = ctx.issMaximo;
      const outros = Object.keys(parte).filter((k) => k !== 'ISS');
      const soma = outros.reduce((s, k) => s + rep[k], 0);
      outros.forEach((k) => { parte[k] += excessoIss * rep[k] / soma; });
    }
    return { efetiva, rep, parte, excessoIss };
  }

  const tirar = (parte, lista) => lista.forEach((k) => { delete parte[k]; });

  function contexto(dados, entrada) {
    const data = `${entrada.competencia}-01`;
    const ano = Number(entrada.competencia.slice(0, 4));
    const tabela = tabelaVigente(dados, data);
    const reforma = tabela.id !== '2018';
    const f = fracaoIbs(dados, ano);
    const meses = entrada.meses ?? 12;
    const receitaMes = (entrada.linhas || []).reduce((s, l) => s + (Number(l.valor) || 0), 0);
    let rbt12 = Number(entrada.rbt12) || 0;
    let folha12 = Number(entrada.folha12) || 0;
    let proporcional = null;
    // Início de atividade (LC 123, art. 18, §§ 1º e 2º): no 1º mês usa a receita do mês × 12;
    // depois, a média dos meses anteriores × 12. A folha segue a mesma regra no Fator R.
    if (meses === 0) { rbt12 = receitaMes * 12; folha12 = (Number(entrada.folhaMes) || 0) * 12; proporcional = 'primeiro mês: receita do mês × 12'; }
    else if (meses < 12) { rbt12 = rbt12 / meses * 12; folha12 = folha12 / meses * 12; proporcional = `${meses} meses de atividade: média × 12`; }
    const faixa = faixaDe(dados, rbt12);
    const fatorR = rbt12 > 0 ? folha12 / rbt12 * 100 : null;
    const sublimite = rbt12 > dados.sublimite;
    return {
      data, ano, tabela, reforma, f, rbt12, folha12, proporcional, faixa, fatorR, receitaMes,
      issMaximo: dados.issMaximo * (1 - f),
      impedido: sublimite || !!entrada.impedidoSublimite,
      sublimite,
      porFora: reforma && !!entrada.porFora,
    };
  }

  function anexoDaAtividade(at, ctx, dados) {
    if (!at.anexo) return null;
    if (at.anexoFatorR && ctx.fatorR !== null && ctx.fatorR >= dados.fatorRMinimo) return at.anexoFatorR;
    return at.anexo;
  }

  function calcularLinha(dados, ctx, linha) {
    const at = dados.atividades.find((a) => a.codigo === linha.atividade);
    const valor = Number(linha.valor) || 0;
    if (!at) return { erro: 'Atividade não encontrada.', valor };
    const anexo = anexoDaAtividade(at, ctx, dados);
    if (!anexo) return { at, anexo: null, valor, aliquota: 0, parte: {}, das: 0, porTributo: {}, avisos: ['Operação não tributável: não entra no DAS.'] };
    const avisos = [];
    const local = LOCAL[anexo];
    const issFora = local === 'ISS' && (at.menos.includes('ISS') || linha.issRetido || ctx.impedido || linha.exportacao);
    const base = parcelasAnexo(ctx, anexo, issFora);
    const parte = { ...base.parte };
    tirar(parte, at.menos);
    if (at.maisIcmsAnexoI && !ctx.impedido) {
      const i = parcelasAnexo(ctx, 'I', true);
      if (i.parte.ICMS) { parte.ICMS = (parte.ICMS || 0) + i.parte.ICMS; avisos.push('Soma a parcela de ICMS do Anexo I.'); }
    }
    if (ctx.impedido) { tirar(parte, ['ICMS', 'ISS']); if (ctx.reforma) tirar(parte, ['IBS']); }
    if (linha.issRetido) tirar(parte, ['ISS']);
    if (linha.st) tirar(parte, ['ICMS']);
    if (linha.monofasico) tirar(parte, ctx.reforma ? ['CBS', 'IBS'] : ['PIS', 'Cofins']);
    if (linha.exportacao) tirar(parte, ['PIS', 'Cofins', 'CBS', 'IBS', 'ICMS', 'ISS', 'IPI']);
    const notaCbs = parte.CBS ?? 0;
    const notaIbs = parte.IBS ?? 0;
    if (ctx.porFora) tirar(parte, ['CBS', 'IBS']);
    const aliquota = Object.values(parte).reduce((s, v) => s + v, 0);
    const porTributo = {};
    for (const [k, v] of Object.entries(parte)) porTributo[k] = arred(valor * v / 100, 2);
    const das = Object.values(porTributo).reduce((s, v) => s + v, 0);
    if (anexo === 'IV') avisos.push('Anexo IV: a CPP (20% sobre a folha) é paga fora do DAS, na GPS/DCTFWeb.');
    if (at.anexoFatorR) avisos.push(`Fator R ${ctx.fatorR === null ? 'não calculado' : `${arred(ctx.fatorR, 2).toLocaleString('pt-BR')}%`}: ${anexo === at.anexoFatorR ? 'Anexo III (28% ou mais)' : 'Anexo V (abaixo de 28%)'}.`);
    if (base.excessoIss > 0 && !issFora) avisos.push(`ISS limitado a ${arred(ctx.issMaximo, 2).toLocaleString('pt-BR')}%; o excesso foi repassado aos demais tributos.`);
    return { at, anexo, valor, efetivaAnexo: base.efetiva, aliquota, parte, das: arred(das, 2), porTributo, notaCbs, notaIbs, avisos };
  }

  // Linha de alíquotas efetivas no formato "aliquotasEfetivas" da API oficial do Simples.
  function aliquotasEfetivas(dados, ctx) {
    if (!ctx.reforma) return null;
    const txt = (n) => (n === null || n === undefined ? null : arred(n, 4).toFixed(4));
    const par = (p) => ({ pCBSSN: txt(p.CBS ?? 0), pIBSSN: ctx.impedido ? null : txt(p.IBS ?? 0) });
    const saida = { fatorR: ctx.fatorR !== null && ctx.fatorR >= dados.fatorRMinimo, impedimentoSublimite: ctx.impedido };
    for (const a of ANEXOS) {
      const com = parcelasAnexo(ctx, a, ctx.impedido).parte;
      const p = par(com);
      if (LOCAL[a] === 'ISS') p.semRedistribuicaoISS = par(parcelasAnexo(ctx, a, true).parte);
      saida[`anexo${a}`] = p;
    }
    return saida;
  }

  function calcular(dados, entrada) {
    if (!/^\d{4}-\d{2}$/.test(entrada.competencia || '')) return { erro: 'Informe a competência (mês e ano).' };
    const ctx = contexto(dados, entrada);
    if (!ctx.tabela) return { erro: 'Não há tabela vigente para essa competência.' };
    if (ctx.faixa < 0) return { erro: `Receita bruta dos últimos 12 meses acima de R$ 4,8 milhões: a empresa é excluída do Simples Nacional.`, ctx };
    const linhas = (entrada.linhas || []).filter((l) => Number(l.valor) > 0).map((l) => calcularLinha(dados, ctx, l));
    const porTributo = {};
    let total = 0;
    for (const l of linhas) {
      for (const [k, v] of Object.entries(l.porTributo || {})) porTributo[k] = arred((porTributo[k] || 0) + v, 2);
      total += l.das || 0;
    }
    total = arred(total, 2);
    const receita = linhas.reduce((s, l) => s + l.valor, 0);
    const efetivas = {};
    for (const a of ANEXOS) efetivas[a] = parcelasAnexo(ctx, a, false).efetiva;
    return { ctx, linhas, porTributo, total, receita, aliquotaMedia: receita > 0 ? total / receita * 100 : 0, efetivas, aliquotasEfetivas: aliquotasEfetivas(dados, ctx) };
  }

  const api = { calcular, parcelasAnexo, contexto, tabelaVigente, fracaoIbs, reparticaoDoAno, ANEXOS, LOCAL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.SN = api;
})(typeof window !== 'undefined' ? window : globalThis);
