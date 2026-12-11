# Cria a Liga Brasileira no banco do jogo: times, escudos, uniformes e elencos com nomes "parecidos".
import sqlite3, random, unicodedata, hashlib, os, shutil, re
from PIL import Image, ImageDraw, ImageFont
from times import TIMES
from elencos import ELENCOS
import gerar

DADOS = '/home/claude/futebol/web/data/databases/default'
PASTA = 'images_teams/brasileirao'

def sem_acento(s):
    return ''.join(ch for ch in unicodedata.normalize('NFD', s) if unicodedata.category(ch) != 'Mn')

# Trocas no estilo PES antigo: uma mudança pequena que mantém o nome reconhecível.
TROCAS = [('ss', 's'), ('rr', 'r'), ('ll', 'l'), ('tt', 't'), ('nn', 'n'), ('ch', 'x'), ('qu', 'k'), ('ph', 'f'), ('th', 't'),
          ('ão', 'aum'), ('nh', 'ni'), ('lh', 'li'), ('ç', 'ss'), ('ca', 'ka'), ('co', 'ko'), ('cu', 'ku'),
          ('v', 'b'), ('z', 's'), ('y', 'i'), ('w', 'u'), ('k', 'c'), ('i', 'y'), ('s', 'z'), ('ei', 'ey'), ('ou', 'ow')]
FINAIS = [('o', 'u'), ('e', 'i'), ('i', 'y'), ('a', 'ah'), ('r', 'rr'), ('s', 'z'), ('z', 's'), ('l', 'll'), ('n', 'nn'), ('m', 'n'), ('x', 'ks'), ('k', 'ck'), ('d', 'dd'), ('t', 'tt'), ('u', 'o'), ('y', 'i')]

def parodia(palavra):
    h = int(hashlib.md5(palavra.encode()).hexdigest(), 16)
    base = palavra
    low = base.lower()
    # trocas no meio da palavra (nunca na primeira letra, para continuar reconhecível)
    opcoes = []
    for a, b in TROCAS:
        i = low.find(a, 1)
        if i > 0: opcoes.append((i, a, b))
    if opcoes and (h % 3 or len(low) < 4):
        i, a, b = opcoes[h % len(opcoes)]
        return base[:i] + b + base[i + len(a):]
    for a, b in FINAIS:
        if low.endswith(a): return base[:-len(a)] + b
    if opcoes:
        i, a, b = opcoes[h % len(opcoes)]
        return base[:i] + b + base[i + len(a):]
    return base + 'h'

def nome_parodia(nome):
    partes = nome.split()
    if len(partes) == 1: return '', parodia(partes[0])
    # tira partículas ("de", "da") do sobrenome mostrado
    primeiro = partes[0]
    resto = ' '.join(partes[1:])
    ult = partes[-1]
    resto = resto[:len(resto) - len(ult)] + parodia(ult)
    return primeiro, resto

FUNCOES = ['GK', 'D/WB L', 'D C', 'D C', 'D/WB R', 'DM', 'M C', 'AM L', 'AM C', 'AM R', 'ST',
           'GK', 'D C', 'D/WB R', 'M C', 'AM RLC', 'ST', 'AM L, ST']
def grupo(f):
    if f == 'GK': return 'GK'
    if f.startswith('D'): return 'D' if not f.startswith('DM') else 'M'
    if f.startswith('AM'): return 'AM'
    if f.startswith('M'): return 'M'
    return 'ST'

def main():
    random.seed(2026)
    db = sqlite3.connect(DADOS + '/database.sqlite')
    cur = db.cursor()
    # já existe? recria do zero
    cur.execute("select id from leagues where name='liga brasileira'")
    r = cur.fetchone()
    if r:
        cur.execute("delete from players where team_id in (select id from teams where league_id=?)", r)
        cur.execute("delete from teams where league_id=?", r)
        cur.execute("delete from leagues where id=?", r)
    # perfil médio de cada grupo de posição (diferença para o base_stat), tirado dos jogadores originais
    soma = {}
    for role, base, prof in cur.execute("select role, base_stat, profile_xml from players").fetchall():
        g = grupo(role.split(',')[0].strip())
        for k, v in re.findall(r'<(\w+)>([\d.]+)</\1>', prof):
            soma.setdefault(g, {}).setdefault(k, []).append(float(v) - base)
    perfil = {g: {k: sum(v) / len(v) for k, v in d.items()} for g, d in soma.items()}
    perfil['GK'] = perfil.get('GK') or perfil['D']
    # país e liga
    cur.execute("select id from countries where name='brasil'")
    r = cur.fetchone()
    if r: pais = r[0]
    else:
        cur.execute("insert into countries(region_id, name) values(1, 'brasil')"); pais = cur.lastrowid
    cur.execute("insert into leagues(country_id, name, logo_url) values(?, 'liga brasileira', 'images_competitions/brasil.png')", (pais,))
    liga = cur.lastrowid
    modelo = cur.execute("select formation_xml, formation_factory_xml, tactics_xml, tactics_factory_xml from teams where id=2").fetchone()
    os.makedirs(f'{DADOS}/{PASTA}', exist_ok=True)
    cabelos = ['short01', 'short02', 'medium01', 'medium02', 'long01', 'bald']
    for t in TIMES:
        gerar.escudo(t).save(f"{DADOS}/{PASTA}/{t['k']}_logo.png")
        gerar.uniforme(t).save(f"{DADOS}/{PASTA}/{t['k']}_kit_01.png")
        gerar.uniforme(t, True).save(f"{DADOS}/{PASTA}/{t['k']}_kit_02.png")
        c1 = ', '.join(str(v) for v in t['cores'][0]); c2 = ', '.join(str(v) for v in t['cores'][1])
        cur.execute("insert into teams(league_id, name, logo_url, kit_url, formation_xml, formation_factory_xml, tactics_xml, tactics_factory_xml, shortname, color1, color2) values(?,?,?,?,?,?,?,?,?,?,?)",
                    (liga, t['nome'], f"{PASTA}/{t['k']}_logo.png", f"{PASTA}/{t['k']}", *modelo, t['sigla'], c1, c2))
        time_id = cur.lastrowid
        for ordem, nome in enumerate(ELENCOS[t['k']]):
            funcao = FUNCOES[ordem]; g = grupo(funcao)
            base = t['forca'] + (0.015 if ordem <= 10 else -0.02) + (0.02 if ordem in (8, 10) else 0) + random.uniform(-0.025, 0.025)
            prof = ''
            for k, off in perfil[g].items():
                v = min(0.95, max(0.15, base + off + random.uniform(-0.04, 0.04)))
                prof += f'<{k}>{v:.6f}</{k}>\n'
            pn, sn = nome_parodia(nome)
            alt = random.uniform(1.86, 1.96) if g == 'GK' else random.uniform(1.78, 1.92) if g == 'D' else random.uniform(1.66, 1.86)
            cur.execute("insert into players(team_id, nationalteam_id, firstname, lastname, role, age, base_stat, profile_xml, skincolor, hairstyle, haircolor, height, weight, formationorder, nationalteamformationorder) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                        (time_id, -1, pn, sn, funcao, random.randint(19, 34), base, prof, random.choices([1, 2, 3, 4], [3, 3, 3, 2])[0],
                         random.choice(cabelos), random.choices(['black', 'darkblonde', 'blonde'], [8, 2, 1])[0], round(alt, 2), round(alt * 41, 1), ordem, -1))
    db.commit()
    # logo da liga
    im = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.ellipse([8, 8, 248, 248], fill=(0, 140, 60), outline=(250, 210, 20), width=10)
    d.polygon([(128, 40), (222, 128), (128, 216), (34, 128)], fill=(250, 210, 20))
    d.ellipse([78, 78, 178, 178], fill=(20, 60, 170))
    f = ImageFont.truetype(gerar.SA, 34)
    d.text((128, 128), 'LIGA', font=f, fill='white', anchor='mm')
    im.save(f'{DADOS}/images_competitions/brasil.png')
    for t in TIMES[:3]:
        print(t['nome'], [' '.join(x for x in r if x) for r in cur.execute("select firstname, lastname from players where team_id=(select id from teams where name=?) order by formationorder", (t['nome'],))])

if __name__ == '__main__':
    main()
