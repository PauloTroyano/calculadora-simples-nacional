// Testes do motor (node ferramentas/testar.js). Valores conferidos à mão com as tabelas da LC 123.
const path = require('path');
const SN = require(path.join(__dirname, '..', 'sn.js'));
const d = require(path.join(__dirname, '..', 'dados', 'simples-nacional.json'));
let falhas = 0;
const perto = (a, b, tol = 0.0001) => Math.abs(a - b) <= tol;
function ok(nome, cond) { console.log(`${cond ? 'ok  ' : 'FALHA'} ${nome}`); if (!cond) falhas++; }
const calc = (e) => SN.calcular(d, e);

for (const t of d.tabelas) for (const [a, x] of Object.entries(t.anexos)) x.reparticao.forEach((r, i) => {
  const s = Object.values(r).reduce((p, v) => p + v, 0);
  if (Math.abs(s - 100) > 0.005) ok(`repartição ${t.id} Anexo ${a} faixa ${i + 1} soma 100`, false);
});
ok('todas as repartições somam 100%', true);

let r = calc({ competencia: '2026-05', rbt12: 360000, linhas: [{ atividade: '07', valor: 10000 }] });
ok('Anexo III 2026, RBT12 360 mil: efetiva 8,60%', perto(r.efetivas.III, 8.6));
ok('DAS 860,00', r.total === 860);

r = calc({ competencia: '2026-05', rbt12: 500000, linhas: [{ atividade: '01', valor: 20000 }] });
ok('Anexo I 2026, RBT12 500 mil: efetiva 6,728%', perto(r.efetivas.I, 6.728));

r = calc({ competencia: '2027-03', rbt12: 3000000, linhas: [{ atividade: '07', valor: 10000 }] });
ok('Anexo III 2027 5ª faixa: ISS limitado a 5%', r.porTributo.ISS === 500);
ok('pCBSSN Anexo III com redistribuição 2,7407 (15,43% + excesso × 23,20%)', r.aliquotasEfetivas.anexoIII.pCBSSN === '2.7407');
ok('pCBSSN Anexo III sem redistribuição 2,5941', r.aliquotasEfetivas.anexoIII.semRedistribuicaoISS.pCBSSN === '2.5941');

r = calc({ competencia: '2027-03', rbt12: 600000, folha12: 200000, linhas: [{ atividade: '09', valor: 10000 }] });
ok('Fator R 33% leva a atividade 09 ao Anexo III', r.linhas[0].anexo === 'III');
r = calc({ competencia: '2027-03', rbt12: 600000, folha12: 100000, linhas: [{ atividade: '09', valor: 10000 }] });
ok('Fator R 16,7% leva a atividade 09 ao Anexo V', r.linhas[0].anexo === 'V');

r = calc({ competencia: '2026-05', rbt12: 500000, linhas: [{ atividade: '01', valor: 10000, st: true }] });
ok('ICMS-ST tira o ICMS', !('ICMS' in r.porTributo));
r = calc({ competencia: '2026-05', rbt12: 500000, linhas: [{ atividade: '07', valor: 10000, issRetido: true }] });
ok('ISS retido tira o ISS', !('ISS' in r.porTributo));
r = calc({ competencia: '2027-05', rbt12: 500000, linhas: [{ atividade: '01', valor: 10000, exportacao: true }] });
ok('Exportação tira CBS, IBS e ICMS', !('CBS' in r.porTributo) && !('IBS' in r.porTributo) && !('ICMS' in r.porTributo));

r = calc({ competencia: '2027-05', rbt12: 4000000, linhas: [{ atividade: '01', valor: 10000 }] });
ok('Acima do sublimite: sem ICMS e impedido', r.ctx.impedido && !('ICMS' in r.porTributo));
r = calc({ competencia: '2027-05', rbt12: 5000000, linhas: [{ atividade: '01', valor: 10000 }] });
ok('Acima de 4,8 milhões: excluída', !!r.erro);

r = calc({ competencia: '2027-05', meses: 0, folhaMes: 3000, linhas: [{ atividade: '09', valor: 10000 }] });
ok('1º mês: RBT12 = receita × 12 e Fator R 30%', r.ctx.rbt12 === 120000 && perto(r.ctx.fatorR, 30));
r = calc({ competencia: '2027-05', meses: 6, rbt12: 60000, linhas: [{ atividade: '01', valor: 10000 }] });
ok('6 meses: RBT12 = média × 12 = 120 mil', r.ctx.rbt12 === 120000);

r = calc({ competencia: '2030-05', rbt12: 500000, linhas: [{ atividade: '01', valor: 10000 }] });
const rep = SN.reparticaoDoAno(d.tabelas[1].anexos.I.reparticao[2], 'I', 2, 0.2);
ok('2030 Anexo I: CBS 15,50%, IBS 6,70%, ICMS 26,80%', rep.CBS === 15.5 && rep.IBS === 6.7 && rep.ICMS === 26.8);
r = calc({ competencia: '2033-05', rbt12: 500000, linhas: [{ atividade: '07', valor: 10000 }] });
ok('2033: sem ISS no DAS', !('ISS' in r.porTributo));

r = calc({ competencia: '2027-05', rbt12: 500000, porFora: true, linhas: [{ atividade: '01', valor: 10000 }] });
ok('Por fora: DAS sem CBS/IBS', !('CBS' in r.porTributo) && !('IBS' in r.porTributo));

console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo.');
process.exit(falhas ? 1 : 0);
