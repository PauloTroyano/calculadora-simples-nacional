#!/usr/bin/env python3
"""Atualiza o catálogo oficial de atividades do Simples Nacional a partir da calculadora da Receita.

Monta o banco oficial (scripts Flyway de calculadora-rtc-regime-regular) em memória com o SQLite,
lê a tabela ATIVIDADE_SIMPLES_NACIONAL vigente e grava em dados/simples-nacional.json.
Também grava dados/meta.json com a data da verificação e a versão da base oficial.
As tabelas dos Anexos (LC 123) não vêm do repositório oficial e não são alteradas aqui.

Uso: python3 ferramentas/atualizar.py <pasta do calculadora-rtc-regime-regular> [AAAA-MM-DD] [HH:MM]
"""
import datetime, glob, json, os, re, sqlite3, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARQ = os.path.join(RAIZ, 'dados', 'simples-nacional.json')
META = os.path.join(RAIZ, 'dados', 'meta.json')
ROMANOS = {'I', 'II', 'III', 'IV', 'V'}


def montar_banco(repo):
    arqs = [a for a in glob.glob(os.path.join(repo, 'flyway', 'sql', '**', '*.sql'), recursive=True)
            if re.match(r'[BV]\d+__', os.path.basename(a))]
    def chave(a):
        m = re.match(r'([BV])(\d+)__', os.path.basename(a))
        return (0 if m.group(1) == 'B' else 1, int(m.group(2)))
    arqs.sort(key=chave)
    db = sqlite3.connect(':memory:')
    for a in arqs:
        sql = open(a, encoding='utf-8').read()
        # As chaves estrangeiras ficam desligadas: só lemos o resultado final das tabelas.
        sql = re.sub(r'(?im)^\s*PRAGMA\s+foreign_keys\s*=\s*\w+\s*;', '', sql)
        db.executescript(sql)
    ultima = os.path.basename(arqs[-1]).split('__')[0]
    return db, ultima


def regra_do_rotulo(rotulo):
    """'III, menos ISS, mais ICMS do I' -> (['ISS'], True). Falha se aparecer algo desconhecido."""
    menos, mais_icms = [], False
    for parte in [p.strip() for p in rotulo.split(',')[1:]]:
        p = parte.lower()
        if re.fullmatch(r'menos (o )?icms', p): menos.append('ICMS')
        elif re.fullmatch(r'menos (o )?iss', p): menos.append('ISS')
        elif re.fullmatch(r'mais (o )?icms do (anexo )?i', p): mais_icms = True
        else: raise ValueError(f'Regra de anexo desconhecida no catálogo oficial: "{parte}" (rótulo "{rotulo}")')
    return menos, mais_icms


def ler_atividades(db, hoje):
    linhas = db.execute("""
        SELECT ATSN_CATIVSN, ATSN_DESCRICAO, ATSN_ANEXO_SEM_FATOR_R, ATSN_ANEXO_COM_FATOR_R, ATSN_ROTULO, ATSN_IN_NAO_TRIBUTAVEL
          FROM ATIVIDADE_SIMPLES_NACIONAL
         WHERE ATSN_FIM_VIGENCIA IS NULL OR ATSN_FIM_VIGENCIA >= ?
         ORDER BY ATSN_ORDEM""", (hoje,)).fetchall()
    ativ, vistos = [], set()
    for cod, desc, sem, com, rotulo, nao_trib in linhas:
        if cod in vistos:  # versionamento por vigência: fica a linha mais recente
            ativ = [a for a in ativ if a['codigo'] != cod]
        vistos.add(cod)
        if nao_trib:
            ativ.append({'codigo': cod, 'descricao': desc, 'anexo': None, 'anexoFatorR': None, 'menos': [], 'maisIcmsAnexoI': False})
            continue
        if sem not in ROMANOS or (com and com not in ROMANOS):
            raise ValueError(f'Anexo inesperado na atividade {cod}: {sem}/{com}')
        menos, mais = regra_do_rotulo(rotulo)
        ativ.append({'codigo': cod, 'descricao': desc, 'anexo': sem, 'anexoFatorR': com, 'menos': menos, 'maisIcmsAnexoI': mais})
    if len(ativ) < 10:
        raise ValueError(f'Catálogo oficial com só {len(ativ)} atividades: algo mudou no repositório.')
    return ativ


def main():
    repo = sys.argv[1]
    agora = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3)))
    hoje = sys.argv[2] if len(sys.argv) > 2 else agora.strftime('%Y-%m-%d')
    hora = sys.argv[3] if len(sys.argv) > 3 else agora.strftime('%H:%M')
    db, versao = montar_banco(repo)
    atividades = ler_atividades(db, hoje)
    commit = subprocess.run(['git', '-C', repo, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()

    dados = json.load(open(ARQ, encoding='utf-8'))
    mudou = dados['atividades'] != atividades
    if mudou:
        antes = {a['codigo'] for a in dados['atividades']}
        depois = {a['codigo'] for a in atividades}
        print('Catálogo de atividades mudou.', 'Novas:', sorted(depois - antes) or 'nenhuma', 'Removidas:', sorted(antes - depois) or 'nenhuma')
        dados['atividades'] = atividades
        with open(ARQ, 'w', encoding='utf-8') as f:
            json.dump(dados, f, ensure_ascii=False, indent=1)
    else:
        print('Catálogo de atividades sem mudança.')

    meta = json.load(open(META, encoding='utf-8')) if os.path.exists(META) else {}
    if mudou or 'dataAtualizacao' not in meta or meta.get('versaoBase') != versao:
        meta['dataAtualizacao'] = hoje
    meta.update({'ultimaVerificacao': hoje, 'horaVerificacao': hora, 'versaoBase': versao, 'fonteCommit': commit})
    with open(META, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False)
    print(f'Base oficial {versao} (commit {commit[:7]}), verificada em {hoje} às {hora}.')


if __name__ == '__main__':
    main()
