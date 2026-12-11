# Times da "Liga Brasileira" (paródia no estilo PES antigo): nomes, cores, uniformes e escudos.
# cores: (principal, secundária, terceira) em RGB
B = (255, 255, 255)
P = (20, 20, 20)
TIMES = [
  # chave, nome, sigla, cores, padrão camisa, calção, meião, mangas, forma escudo, iniciais, estrelas, força
  dict(k='mengao', nome='Mengão RJ', sigla='FLA', cores=[(200, 16, 30), P], camisa='aros', calcao=B, meiao=P, escudo='classico', ini='MRJ', est=1, forca=.72),
  dict(k='verdao', nome='Verdão Paulista', sigla='PAL', cores=[(0, 110, 60), B], camisa='liso', calcao=B, meiao=(0, 110, 60), escudo='redondo', ini='VP', est=0, forca=.715),
  dict(k='furacao', nome='Furacão PR', sigla='CAP', cores=[(200, 16, 30), P], camisa='listras', calcao=P, meiao=P, escudo='pontudo', ini='FPR', est=0, forca=.66),
  dict(k='flu', nome='Flu Tricolor', sigla='FLU', cores=[(120, 20, 40), (0, 110, 60), B], camisa='tres', calcao=B, meiao=B, escudo='frances', ini='FT', est=0, forca=.675),
  dict(k='tricolorbaiano', nome='Tricolor Baiano', sigla='BAH', cores=[B, (20, 60, 160), (210, 20, 30)], camisa='faixa', calcao=(20, 60, 160), meiao=B, escudo='redondo', ini='TB', est=0, forca=.665),
  dict(k='raposa', nome='Raposa Celeste', sigla='CRU', cores=[(20, 60, 170), B], camisa='liso', calcao=B, meiao=B, escudo='redondo', ini='RC', est=5, forca=.68),
  dict(k='galo', nome='Galo Mineiro', sigla='CAM', cores=[P, B], camisa='listras', calcao=P, meiao=B, escudo='classico', ini='GM', est=1, forca=.675),
  dict(k='peixe', nome='Peixe Praiano', sigla='SAN', cores=[B, P], camisa='liso', calcao=B, meiao=B, escudo='pontudo', ini='PP', est=0, forca=.655),
  dict(k='coxa', nome='Coxa Branca PR', sigla='CFC', cores=[B, (0, 120, 70)], camisa='aros_finos', calcao=P, meiao=B, escudo='classico', ini='CB', est=0, forca=.635),
  dict(k='massabruta', nome='Massa Bruta SP', sigla='MBR', cores=[B, (210, 20, 40)], camisa='faixa', calcao=B, meiao=B, escudo='pontudo', ini='MB', est=0, forca=.645),
  dict(k='tricolorpaulista', nome='Tricolor Paulista', sigla='SPF', cores=[B, (210, 20, 30), P], camisa='faixa', calcao=B, meiao=B, escudo='pontudo', ini='TP', est=3, forca=.665),
  dict(k='fogao', nome='Fogão RJ', sigla='BOT', cores=[P, B], camisa='listras', calcao=P, meiao=P, escudo='estrela', ini='FRJ', est=0, forca=.665),
  dict(k='leaobarra', nome='Leão da Barra', sigla='VIT', cores=[(200, 16, 30), P], camisa='aros', calcao=B, meiao=P, escudo='frances', ini='LB', est=0, forca=.625),
  dict(k='timao', nome='Timão Paulista', sigla='COR', cores=[B, P], camisa='liso', calcao=P, meiao=P, escudo='redondo', ini='TP', est=0, forca=.665),
  dict(k='leaocaipira', nome='Leão Caipira', sigla='MIR', cores=[(250, 210, 20), (0, 120, 60)], camisa='liso', calcao=(0, 120, 60), meiao=(250, 210, 20), escudo='classico', ini='LC', est=0, forca=.62),
  dict(k='colina', nome='Gigante da Colina', sigla='VAS', cores=[P, B], camisa='diagonal', calcao=P, meiao=P, escudo='frances', ini='GC', est=0, forca=.645),
  dict(k='imortal', nome='Imortal Gaúcho', sigla='GRE', cores=[(60, 140, 220), P, B], camisa='tres', calcao=P, meiao=B, escudo='classico', ini='IG', est=0, forca=.65),
  dict(k='colorado', nome='Colorado Gaúcho', sigla='INT', cores=[(210, 20, 30), B], camisa='liso', calcao=B, meiao=(210, 20, 30), escudo='redondo', ini='CG', est=0, forca=.65),
  dict(k='leaoazul', nome='Leão Azul PA', sigla='REM', cores=[(15, 30, 90), B], camisa='liso', calcao=B, meiao=(15, 30, 90), escudo='pontudo', ini='LA', est=0, forca=.6),
  dict(k='chapeverde', nome='Chapecó Verde', sigla='CHA', cores=[(0, 140, 70), B], camisa='liso', calcao=B, meiao=(0, 140, 70), escudo='redondo', ini='CV', est=0, forca=.6),
]
