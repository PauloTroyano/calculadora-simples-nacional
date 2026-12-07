# Calculadora do Simples Nacional

Calcula o **DAS do mês** de uma empresa do Simples Nacional e, a partir de 2027, as **alíquotas de CBS e IBS dentro do DAS**
(pCBSSN e pIBSSN) que vão na nota fiscal. Roda inteira no navegador, publicada no GitHub Pages:
**https://paulotroyano.github.io/calculadora-simples-nacional/**

Mesmo layout da [Calculadora CBS/IBS](https://paulotroyano.github.io/calculadora-cbs-ibs/).

## Campos

| Campo | Para que serve |
|---|---|
| Competência | Escolhe a tabela: LC 155/2016 até 2026, LC 214/2025 a partir de 2027, transição do IBS de 2029 a 2033 |
| Tempo de atividade | Empresa nova: RBT12 proporcional (1º mês = receita do mês × 12; depois, média × 12) |
| RBT12 | Receita bruta dos 12 meses anteriores: define a faixa e a alíquota efetiva |
| Folha de 12 meses | Fator R (folha ÷ RBT12): 28% ou mais leva a atividade 09 do Anexo V para o III |
| Receita do mês por atividade | Uma linha por atividade do catálogo oficial (cAtivSN 01 a 14 e 90), que define o anexo |
| ISS retido, ICMS-ST, monofásico, exportação | Segregação de receitas: tira da linha os tributos que não vão no DAS |
| Sublimite | Acima de R$ 3,6 milhões (ou se marcado), ICMS/ISS (e IBS, a partir de 2027) saem do DAS |
| CBS/IBS por fora | A partir de 2027 (LC 214/2025, art. 41): a CBS/IBS sai do DAS e vai para o regime regular |

## Como calcula

1. Faixa pela RBT12; alíquota efetiva = (RBT12 × nominal − parcela a deduzir) ÷ RBT12.
2. Repartição da faixa entre os tributos. O ISS fica limitado a 5% (4,5%, 4%, 3,5% e 3% de 2029 a 2032) e o excesso vai para os outros tributos,
   na proporção deles. Com o ISS fora do DAS, nada é redistribuído (o "par sem redistribuição do ISS" da calculadora oficial).
3. Tira os tributos segregados e multiplica pela receita do mês.

A saída traz a linha `aliquotasEfetivas` no formato da
[calculadora oficial do Simples](https://github.com/ReceitaFederal/calculadora-rtc-simples-nacional), que recebe as alíquotas prontas
(do PGDAS) e não calcula o DAS.

## Fontes

- **Atividades:** catálogo oficial `ATIVIDADE_SIMPLES_NACIONAL` (NT 2026.005), migrações V0049 e V0068 de
  [calculadora-rtc-regime-regular](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular) (MIT).
- **Até 2026:** LC 123/2006, Anexos I a V, redação da LC 155/2016.
- **A partir de 2027:** Anexos com a redação da LC 214/2025 / LC 227/2026, conferidos em
  [Mentor Fiscal](https://mentorfiscal.com.br/tabelas-simples-nacional-2027-2028/) e
  [Conntador](https://www.conntador.com.br/post/novas-al%C3%ADquotas-e-partilha-do-simples-nacional). Todas as faixas somam 100%.
- **2029 a 2033:** projeção pela transição da EC 132/2023 (IBS assume 10% a 40% da parcela do ICMS/ISS, e tudo em 2033).

## Limitações

Não considera ISS fixo municipal, benefícios estaduais e municipais, ICMS por estimativa, multas e juros.
Nas atividades "sem ICMS"/"sem ISS" tira só esse tributo (o IBS continua).

## Atualização diária

O workflow `.github/workflows/atualizar-tabelas.yml` roda todo dia às 04:43 de Brasília (o GitHub costuma atrasar algumas horas)
e pode ser disparado à mão em Actions. Ele baixa a calculadora oficial, monta o banco a partir dos scripts Flyway com o SQLite
(`ferramentas/atualizar.py`), atualiza o catálogo de atividades e `dados/meta.json`, roda os testes e publica.
Se o catálogo oficial trouxer uma regra de anexo desconhecida ou os testes falharem, nada é publicado e o workflow falha.
As tabelas dos Anexos (LC 123) não estão no repositório oficial e continuam sendo mantidas à mão.

## Testes

```
node ferramentas/testar.js
```
