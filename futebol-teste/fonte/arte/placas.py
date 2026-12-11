from PIL import Image, ImageDraw, ImageFont, ImageFilter
W,H=2048,128
SY='syne-800-latin.ttf'; SA='saira-condensed-800-latin.ttf'
WEB='/home/claude/angatubaon/webp/'
def coruja(nome, altura, corte=None):
    im=Image.open(WEB+nome).convert('RGBA')
    bb=im.getbbox(); im=im.crop(bb)
    if corte: im=im.crop((0,0,im.width,int(im.height*corte)))
    im=im.resize((int(im.width*altura/im.height),altura),Image.LANCZOS); return im
def texto(d,xy,s,fonte,tam,cor,anchor='lm',contorno=None):
    f=ImageFont.truetype(fonte,tam)
    d.text(xy,s,font=f,fill=cor,anchor=anchor,stroke_width=contorno[0] if contorno else 0,stroke_fill=contorno[1] if contorno else None)
    return d.textlength(s,font=f)
def logo(d,x,y,tam,cor1=(255,255,255),cor2=(0,208,132),anchor='lm'):
    f=ImageFont.truetype(SY,tam); w1=d.textlength('Angatuba',font=f); w2=d.textlength('ON',font=f)
    if anchor=='mm': x-= (w1+w2)/2
    d.text((x,y),'Angatuba',font=f,fill=cor1,anchor='lm'); d.text((x+w1,y),'ON',font=f,fill=cor2,anchor='lm'); return w1+w2
def placa(nome,fundo,desenha):
    im=Image.new('RGB',(W,H),fundo); d=ImageDraw.Draw(im); desenha(im,d); im.save(nome); return im
saida=[]
# A: escuro, coruja e logo, site
def A(im,d):
    o=coruja('owl-confident.webp',150,.62); im.paste(o,(30,-8),o)
    w=logo(d,30+o.width+24,64,84)
    texto(d,(W-40,64),'angatubaon.com.br',SA,60,(154,154,154),'rm')
saida.append(placa('ad_angatubaon01.png',(13,13,13),A))
# B: verde, jogos da coruja
def B(im,d):
    for i,x in enumerate([60,W-60-150]):
        o=coruja('owl-celebrate-flying.webp',124); im.paste(o,(x if i==0 else W-60-o.width,2),o)
    texto(d,(W/2,64),'JOGOS DA CORUJA',SA,96,(13,13,13),'mm')
saida.append(placa('ad_angatubaon02.png',(0,208,132),B))
# C: amarelo, guia
def C(im,d):
    o=coruja('owl-point.webp',124); im.paste(o,(40,2),o)
    texto(d,(40+o.width+30,64),'O QUE ESTÁ ABERTO AGORA?',SA,80,(13,13,13),'lm')
    w=logo(ImageDraw.Draw(Image.new('RGB',(1,1))),0,0,70); logo(d,W-50-w,64,70,(13,13,13),(255,255,255))
saida.append(placa('ad_angatubaon03.png',(255,210,31),C))
# D: logo repetido
def D(im,d):
    for i in range(2):
        x0=W*i/2+50
        o=coruja('owl-confident.webp',118,.62); im.paste(o,(int(x0),6),o)
        logo(d,x0+o.width+20,64,74)
saida.append(placa('ad_angatubaon04.png',(13,13,13),D))
# E: branco com site
def E(im,d):
    texto(d,(W/2,64),'angatubaon.com.br',SY,92,(0,150,95),'mm')
    for x in (50,W-50-140):
        o=coruja('owl-marching.webp',120); im.paste(o,(x,4),o)
saida.append(placa('ad_angatubaon05.png',(245,245,240),E))
f=Image.new('RGB',(W,(H+10)*len(saida)),(80,0,80))
for i,im in enumerate(saida): f.paste(im,(0,i*(H+10)))
f.resize((1024,f.height//2)).save('/tmp/placas.png')
