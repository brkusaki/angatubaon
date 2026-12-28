'use strict';

/* ══════════════════════════════════════════════════════════════
   APRENDER — banco de conteúdo (Espanhol) — Aprender/conteudo-es.js
   Carregado por Aprender/hub.js só quando a pessoa escolhe espanhol.

   Feito pra quem fala português: o vocabulário foge do que é igual nos
   dois idiomas e as dicas miram os falsos amigos (vaso, oficina, largo,
   apellido...). Espanhol da América Latina: jugo, papa, tarjeta.

   Escrito em formato curto; as funções _apr*Es abaixo montam o MESMO
   formato do conteudo.js, com as mesmas regras (ver o topo dele). Atenção:
   no formato final o texto em espanhol fica no campo "en", que no motor
   quer dizer "idioma estudado".
     lição:  _aprLicaoEs(título, bloco1, bloco2, frase)
     bloco:  _aprBlocoEs([[espanhol, português], ...], exemplo es, exemplo pt, dica?)
     frase:  _aprFraseEs(es, pt, 'distratores em português')
══════════════════════════════════════════════════════════════ */

function _aprBlocoEs(palavras, es, pt, dica) {
  var b = { tipo: 'par', palavras: palavras.map(function (p) { return { en: p[0], pt: p[1] }; }), exemplo: { en: es, pt: pt } };
  if (dica) b.dica = dica;
  return b;
}
function _aprFraseEs(es, pt, distratores) { return { en: es, pt: pt.split(' '), distratores: distratores.split(' ') }; }
function _aprLicaoEs(titulo, b1, b2, frase) { return { titulo: titulo, blocos: [b1, b2], fraseFinal: frase }; }
function _aprUnidadeEs(id, titulo, icone, licoes) {
  licoes.forEach(function (l, i) { l.id = 'l' + (i + 1); });
  return { id: id, titulo: titulo, icone: icone, licoes: licoes };
}

var APRENDER_CONTEUDO_ES = {
  idioma: 'es',
  unidades: [
    _aprUnidadeEs('u1', 'Cumprimentos', '👋', [
      _aprLicaoEs('Olá e tchau',
        _aprBlocoEs([['Hola', 'Olá'], ['Chau', 'Tchau']], '¡Hola, Ana! ¡Chau, Paulo!', 'Olá, Ana! Tchau, Paulo!', '“Adiós” também é tchau, mas soa mais definitivo.'),
        _aprBlocoEs([['Buenos días', 'Bom dia'], ['Buenas noches', 'Boa noite']], '¡Buenos días! ¡Buenas noches!', 'Bom dia! Boa noite!', 'Em espanhol é no plural: “buenos días”, “buenas tardes”, “buenas noches”.'),
        _aprFraseEs('Hola, buenas tardes', 'Olá, boa tarde', 'noite dia')),
      _aprLicaoEs('Como você está',
        _aprBlocoEs([['¿Cómo estás?', 'Como você está?'], ['Muy bien', 'Muito bem']], '¿Cómo estás? Muy bien.', 'Como você está? Muito bem.', '“Muy” vem antes de qualidade: “muy bien”. Para quantidade é “mucho”: “mucho trabajo”.'),
        _aprBlocoEs([['Gracias', 'Obrigado'], ['Más o menos', 'Mais ou menos']], 'Más o menos, gracias.', 'Mais ou menos, obrigado.', '“Gracias” não muda: serve para obrigado e para obrigada.'),
        _aprFraseEs('Estoy muy bien, gracias', 'Estou muito bem, obrigado', 'menos você')),
      _aprLicaoEs('Apresentações',
        _aprBlocoEs([['¿Cómo te llamas?', 'Como você se chama?'], ['Me llamo', 'Eu me chamo']], '¿Cómo te llamas? Me llamo Ana.', 'Como você se chama? Eu me chamo Ana.', 'O “ll” não é som de L: parece “i” ou “dj”, dependendo do país.'),
        _aprBlocoEs([['Mucho gusto', 'Muito prazer'], ['¿De dónde eres?', 'De onde você é?']], 'Mucho gusto. ¿De dónde eres?', 'Muito prazer. De onde você é?'),
        _aprFraseEs('Me llamo Ana y soy de Angatuba', 'Eu me chamo Ana e sou de Angatuba', 'onde prazer')),
      _aprLicaoEs('Com educação',
        _aprBlocoEs([['Disculpa', 'Desculpa'], ['Con permiso', 'Com licença']], 'Con permiso. ¡Disculpa!', 'Com licença. Desculpa!'),
        _aprBlocoEs([['No entiendo', 'Não entendo'], ['¿Puedes repetir?', 'Você pode repetir?']], 'No entiendo. ¿Puedes repetir?', 'Não entendo. Você pode repetir?', 'A pergunta começa com “¿”, de cabeça para baixo, e termina com o ponto normal.'),
        _aprFraseEs('¿Puedes repetir, por favor?', 'Você pode repetir, por favor?', 'entendo licença')),
      _aprLicaoEs('Despedidas',
        _aprBlocoEs([['Hasta mañana', 'Até amanhã'], ['Hasta luego', 'Até logo']], 'Hasta luego, Ana. ¡Hasta mañana!', 'Até logo, Ana. Até amanhã!'),
        _aprBlocoEs([['Nos vemos', 'A gente se vê'], ['Cuídate', 'Se cuida']], 'Nos vemos. ¡Cuídate!', 'A gente se vê. Se cuida!'),
        _aprFraseEs('Nos vemos mañana', 'A gente se vê amanhã', 'logo até'))
    ]),
    _aprUnidadeEs('u2', 'Números e quantidade', '🔢', [
      _aprLicaoEs('Números de 1 a 7',
        _aprBlocoEs([['Uno', 'Um'], ['Dos', 'Dois'], ['Tres', 'Três']], 'Uno, dos, tres.', 'Um, dois, três.', 'Antes de palavra masculina, “uno” vira “un”: “un café”.'),
        _aprBlocoEs([['Cuatro', 'Quatro'], ['Siete', 'Sete']], 'Cuatro, cinco, seis, siete.', 'Quatro, cinco, seis, sete.', '“Cinco” e “seis” se escrevem igual ao português.'),
        _aprFraseEs('Cuatro o cinco, por favor', 'Quatro ou cinco, por favor', 'sete três')),
      _aprLicaoEs('Números de 8 a 20',
        _aprBlocoEs([['Ocho', 'Oito'], ['Nueve', 'Nove'], ['Diez', 'Dez']], 'Ocho, nueve, diez.', 'Oito, nove, dez.'),
        _aprBlocoEs([['Quince', 'Quinze'], ['Veinte', 'Vinte']], '¿Quince o veinte?', 'Quinze ou vinte?'),
        _aprFraseEs('Nueve o diez, por favor', 'Nove ou dez, por favor', 'oito vinte')),
      _aprLicaoEs('Quantos?',
        _aprBlocoEs([['¿Cuántos?', 'Quantos?'], ['Muchos', 'Muitos']], '¿Cuántos? ¡Muchos!', 'Quantos? Muitos!'),
        _aprBlocoEs([['Pocos', 'Poucos'], ['Solo uno', 'Só um']], 'Son pocos. Solo uno, gracias.', 'São poucos. Só um, obrigado.'),
        _aprFraseEs('¿Cuántos quieres?', 'Quantos você quer?', 'muitos poucos')),
      _aprLicaoEs('Quantidade na compra',
        _aprBlocoEs([['Medio kilo', 'Meio quilo'], ['Una docena', 'Uma dúzia']], 'Medio kilo de pan y una docena de huevos.', 'Meio quilo de pão e uma dúzia de ovos.'),
        _aprBlocoEs([['Un poco más', 'Um pouco mais'], ['Nada más', 'Só isso']], 'Un poco más. Nada más, gracias.', 'Um pouco mais. Só isso, obrigado.', '“Nada más” é o que se diz para fechar o pedido: “só isso”.'),
        _aprFraseEs('Quiero una docena de huevos', 'Eu quero uma dúzia de ovos', 'quilo meio')),
      _aprLicaoEs('Dinheiro na mão',
        _aprBlocoEs([['Cien', 'Cem'], ['El cambio', 'O troco']], 'Cien pesos. Aquí está el cambio.', 'Cem pesos. Aqui está o troco.'),
        _aprBlocoEs([['El billete', 'A nota'], ['La moneda', 'A moeda']], 'Tengo un billete y una moneda.', 'Eu tenho uma nota e uma moeda.', '“Billete” é nota de dinheiro. Em alguns países também é passagem.'),
        _aprFraseEs('Aquí está tu cambio', 'Aqui está o seu troco', 'nota moeda'))
    ]),
    _aprUnidadeEs('u3', 'Comida e bebida', '🍽️', [
      _aprLicaoEs('Comidas do dia a dia',
        _aprBlocoEs([['El pan', 'O pão'], ['El pollo', 'O frango']], 'Quiero pan y pollo.', 'Eu quero pão e frango.', 'Falso amigo: “polvo” é pó. O polvo do mar é “pulpo”.'),
        _aprBlocoEs([['El queso', 'O queijo'], ['El huevo', 'O ovo']], 'Pan con queso y huevo.', 'Pão com queijo e ovo.'),
        _aprFraseEs('Quiero pan con queso', 'Eu quero pão com queijo', 'frango ovo')),
      _aprLicaoEs('Bebidas',
        _aprBlocoEs([['El jugo', 'O suco'], ['La leche', 'O leite']], '¿Jugo o leche?', 'Suco ou leite?', 'Em espanhol, leite é feminino: “la leche”.'),
        _aprBlocoEs([['El vaso', 'O copo'], ['La taza', 'A xícara']], 'Un vaso de agua y una taza de café.', 'Um copo de água e uma xícara de café.', 'Falso amigo: “vaso” é copo. Vaso de planta é “maceta”.'),
        _aprFraseEs('Un vaso de jugo, por favor', 'Um copo de suco, por favor', 'leite xícara')),
      _aprLicaoEs('Frutas e verduras',
        _aprBlocoEs([['La manzana', 'A maçã'], ['La naranja', 'A laranja']], 'Una manzana y una naranja, por favor.', 'Uma maçã e uma laranja, por favor.'),
        _aprBlocoEs([['La papa', 'A batata'], ['La cebolla', 'A cebola']], 'Papas con cebolla.', 'Batatas com cebola.', 'Na Espanha, batata é “patata”.'),
        _aprFraseEs('La manzana está muy rica', 'A maçã está muito gostosa', 'laranja batata')),
      _aprLicaoEs('No restaurante',
        _aprBlocoEs([['El menú', 'O cardápio'], ['La cuenta', 'A conta']], 'El menú, por favor. La cuenta, por favor.', 'O cardápio, por favor. A conta, por favor.'),
        _aprBlocoEs([['¡Qué rico!', 'Que delícia!'], ['La propina', 'A gorjeta']], '¡Qué rico! Aquí está la propina.', 'Que delícia! Aqui está a gorjeta.', 'Falso amigo: “propina” é só a gorjeta do garçom.'),
        _aprFraseEs('La cuenta, por favor', 'A conta, por favor', 'cardápio gorjeta')),
      _aprLicaoEs('Pedindo comida',
        _aprBlocoEs([['Para llevar', 'Para viagem'], ['Para comer aquí', 'Para comer aqui']], '¿Para comer aquí o para llevar?', 'Para comer aqui ou para viagem?', '“Llevar” é levar: “para llevar” é o pedido que vai embora com você.'),
        _aprBlocoEs([['Quisiera', 'Eu gostaria de'], ['Sin cebolla', 'Sem cebola']], 'Quisiera una pizza sin cebolla.', 'Eu gostaria de uma pizza sem cebola.', '“Quisiera” é mais educado que “quiero”.'),
        _aprFraseEs('¿Para comer aquí o para llevar?', 'Para comer aqui ou para viagem?', 'gostaria sem'))
    ]),
    _aprUnidadeEs('u4', 'No comércio', '🏪', [
      _aprLicaoEs('Perguntando preço',
        _aprBlocoEs([['¿Cuánto cuesta?', 'Quanto custa?'], ['Es muy caro', 'É muito caro']], '¿Cuánto cuesta? ¡Es muy caro!', 'Quanto custa? É muito caro!'),
        _aprBlocoEs([['El descuento', 'O desconto'], ['En efectivo', 'Em dinheiro']], '¿Hay descuento en efectivo?', 'Tem desconto em dinheiro?', '“Hay” é o nosso “tem” ou “há”: “hay descuento”.'),
        _aprFraseEs('¿Cuánto cuesta el pan?', 'Quanto custa o pão?', 'caro desconto')),
      _aprLicaoEs('Atendendo o cliente',
        _aprBlocoEs([['¿En qué puedo ayudarte?', 'Em que posso ajudar?'], ['Bienvenido', 'Bem-vindo']], '¡Bienvenido! ¿En qué puedo ayudarte?', 'Bem-vindo! Em que posso ajudar?'),
        _aprBlocoEs([['Abierto', 'Aberto'], ['Cerrado', 'Fechado']], '¿Está abierto o cerrado?', 'Está aberto ou fechado?', '“Cerrar” é fechar: “cerramos a las seis”.'),
        _aprFraseEs('La tienda está abierta', 'A loja está aberta', 'fechado bem-vindo')),
      _aprLicaoEs('A loja',
        _aprBlocoEs([['La tienda', 'A loja'], ['El dueño', 'O dono']], 'El dueño de la tienda es Paulo.', 'O dono da loja é o Paulo.', 'O “ñ” tem o som do nosso “nh”.'),
        _aprBlocoEs([['¿Hacen envíos?', 'Vocês fazem entrega?'], ['Envío gratis', 'Entrega grátis']], '¿Hacen envíos? Sí, envío gratis.', 'Vocês fazem entrega? Sim, entrega grátis.'),
        _aprFraseEs('¿La tienda hace envíos?', 'A loja faz entrega?', 'dono grátis')),
      _aprLicaoEs('Formas de pagamento',
        _aprBlocoEs([['La tarjeta', 'O cartão'], ['En cuotas', 'Em parcelas']], 'Con tarjeta, en tres cuotas.', 'No cartão, em três parcelas.'),
        _aprBlocoEs([['La factura', 'A nota fiscal'], ['¿Algo más?', 'Mais alguma coisa?']], '¿Algo más? Aquí está la factura.', 'Mais alguma coisa? Aqui está a nota fiscal.'),
        _aprFraseEs('¿Puedo pagar con tarjeta?', 'Posso pagar com cartão?', 'parcelas nota')),
      _aprLicaoEs('Resolvendo problemas',
        _aprBlocoEs([['Se acabó', 'Acabou'], ['Ahora vuelvo', 'Já volto']], 'Se acabó el pan. Ahora vuelvo.', 'Acabou o pão. Já volto.'),
        _aprBlocoEs([['No funciona', 'Não funciona'], ['Quiero cambiarlo', 'Eu quero trocar']], 'No funciona. Quiero cambiarlo.', 'Não funciona. Eu quero trocar.'),
        _aprFraseEs('Se acabó el descuento', 'Acabou o desconto', 'volto trocar'))
    ]),
    _aprUnidadeEs('u5', 'Lugares na cidade', '🗺️', [
      _aprLicaoEs('Onde fica?',
        _aprBlocoEs([['¿Dónde está?', 'Onde fica?'], ['Allí', 'Ali']], '¿Dónde está? ¡Allí!', 'Onde fica? Ali!'),
        _aprBlocoEs([['La calle', 'A rua'], ['La plaza', 'A praça']], 'La calle está cerca de la plaza.', 'A rua fica perto da praça.'),
        _aprFraseEs('¿Dónde está la plaza?', 'Onde fica a praça?', 'rua ali')),
      _aprLicaoEs('Lugares do centro',
        _aprBlocoEs([['La panadería', 'A padaria'], ['La iglesia', 'A igreja']], 'La panadería está al lado de la iglesia.', 'A padaria fica ao lado da igreja.'),
        _aprBlocoEs([['La escuela', 'A escola'], ['La oficina', 'O escritório']], 'La oficina está cerca de la escuela.', 'O escritório fica perto da escola.', 'Falso amigo: “oficina” é escritório. Oficina de carro é “taller”.'),
        _aprFraseEs('La iglesia está en la plaza', 'A igreja fica na praça', 'padaria escola')),
      _aprLicaoEs('Perto e longe',
        _aprBlocoEs([['Cerca', 'Perto'], ['Lejos', 'Longe']], '¿Está cerca o lejos?', 'Fica perto ou longe?', 'Falso amigo: “cerca” é perto. O “j” de “lejos” tem som de R forte.'),
        _aprBlocoEs([['Al lado de', 'Ao lado de'], ['Enfrente de', 'Em frente a']], 'Al lado de la escuela, enfrente de la plaza.', 'Ao lado da escola, em frente à praça.'),
        _aprFraseEs('La panadería está cerca de aquí', 'A padaria fica perto daqui', 'longe lado')),
      _aprLicaoEs('Direita e esquerda',
        _aprBlocoEs([['La derecha', 'A direita'], ['La izquierda', 'A esquerda']], '¿A la derecha o a la izquierda?', 'À direita ou à esquerda?'),
        _aprBlocoEs([['Todo recto', 'Sempre em frente'], ['La cuadra', 'O quarteirão']], 'Todo recto, dos cuadras.', 'Sempre em frente, dois quarteirões.'),
        _aprFraseEs('La tienda está a la derecha', 'A loja fica à direita', 'esquerda quarteirão')),
      _aprLicaoEs('Como chegar',
        _aprBlocoEs([['¿Cómo llego?', 'Como eu chego?'], ['Dobla a la izquierda', 'Vire à esquerda']], '¿Cómo llego? Dobla a la izquierda.', 'Como eu chego? Vire à esquerda.'),
        _aprBlocoEs([['Cruza la calle', 'Atravesse a rua'], ['La parada de autobús', 'O ponto de ônibus']], 'Cruza la calle. La parada de autobús está allí.', 'Atravesse a rua. O ponto de ônibus fica ali.'),
        _aprFraseEs('¿Cómo llego a la plaza?', 'Como eu chego na praça?', 'rua ponto'))
    ]),
    _aprUnidadeEs('u6', 'Família e pessoas', '👪', [
      _aprLicaoEs('Minha família',
        _aprBlocoEs([['Mi madre', 'Minha mãe'], ['Mi padre', 'Meu pai']], 'Mi madre y mi padre están aquí.', 'Minha mãe e meu pai estão aqui.', '“Mi” serve para meu e para minha.'),
        _aprBlocoEs([['Mi hijo', 'Meu filho'], ['Mi hija', 'Minha filha']], 'Mi hijo y mi hija están en casa.', 'Meu filho e minha filha estão em casa.', 'O “h” é mudo e o “j” tem som de R forte.'),
        _aprFraseEs('Mi hija está en casa', 'Minha filha está em casa', 'filho mãe')),
      _aprLicaoEs('Irmãos e avós',
        _aprBlocoEs([['Mi hermano', 'Meu irmão'], ['Mi hermana', 'Minha irmã']], 'Mi hermano y mi hermana trabajan aquí.', 'Meu irmão e minha irmã trabalham aqui.'),
        _aprBlocoEs([['Mi abuelo', 'Meu avô'], ['Mi abuela', 'Minha avó']], 'Mi abuelo y mi abuela viven en Angatuba.', 'Meu avô e minha avó moram em Angatuba.'),
        _aprFraseEs('Mi hermana vive en Angatuba', 'Minha irmã mora em Angatuba', 'avó irmão')),
      _aprLicaoEs('Ele, ela, nós',
        _aprBlocoEs([['Él', 'Ele'], ['Ella', 'Ela']], 'Él es mi hijo y ella es mi hija.', 'Ele é meu filho e ela é minha filha.', '“Él” com acento é ele. Sem acento, “el” é o artigo “o”.'),
        _aprBlocoEs([['Nosotros', 'Nós'], ['Ellos', 'Eles']], 'Nosotros estamos aquí y ellos están en la plaza.', 'Nós estamos aqui e eles estão na praça.'),
        _aprFraseEs('Ella es mi hermana', 'Ela é minha irmã', 'ele nós')),
      _aprLicaoEs('Apresentando alguém',
        _aprBlocoEs([['Mi novio', 'Meu namorado'], ['Mi vecino', 'Meu vizinho']], 'Mi novio conoce a mi vecino.', 'Meu namorado conhece meu vizinho.', '“Novio” é namorado. No dia do casamento, também é o noivo.'),
        _aprBlocoEs([['Mi jefe', 'Meu chefe'], ['Los niños', 'As crianças']], 'Mi jefe juega con los niños.', 'Meu chefe brinca com as crianças.'),
        _aprFraseEs('Te presento a mi vecino', 'Te apresento o meu vizinho', 'chefe crianças')),
      _aprLicaoEs('Dados pessoais',
        _aprBlocoEs([['El apellido', 'O sobrenome'], ['La edad', 'A idade']], 'Nombre, apellido y edad, por favor.', 'Nome, sobrenome e idade, por favor.', 'Falso amigo: “apellido” é sobrenome. Apelido é “apodo”.'),
        _aprBlocoEs([['¿Cuántos años tienes?', 'Quantos anos você tem?'], ['El cumpleaños', 'O aniversário']], '¿Cuántos años tienes? Hoy es mi cumpleaños.', 'Quantos anos você tem? Hoje é meu aniversário.'),
        _aprFraseEs('Hoy es mi cumpleaños', 'Hoje é meu aniversário', 'idade sobrenome'))
    ]),
    _aprUnidadeEs('u7', 'Rotina e tempo', '⏰', [
      _aprLicaoEs('Hoje e amanhã',
        _aprBlocoEs([['Hoy', 'Hoje'], ['Mañana', 'Amanhã']], '¿Hoy o mañana?', 'Hoje ou amanhã?', '“Mañana” é amanhã, e “la mañana” é a manhã.'),
        _aprBlocoEs([['Ayer', 'Ontem'], ['Ahora', 'Agora']], 'Ayer no, ¡ahora!', 'Ontem não, agora!'),
        _aprFraseEs('Hoy no puedo', 'Hoje eu não posso', 'ontem agora')),
      _aprLicaoEs('Partes do dia',
        _aprBlocoEs([['Por la mañana', 'De manhã'], ['Por la tarde', 'À tarde']], 'Trabajo por la mañana y por la tarde.', 'Eu trabalho de manhã e à tarde.'),
        _aprBlocoEs([['Por la noche', 'À noite'], ['Todos los días', 'Todo dia']], 'Estudio todos los días, por la noche.', 'Eu estudo todo dia, à noite.'),
        _aprFraseEs('Abrimos por la mañana', 'A gente abre de manhã', 'tarde noite')),
      _aprLicaoEs('Dias da semana',
        _aprBlocoEs([['El lunes', 'Segunda-feira'], ['El viernes', 'Sexta-feira']], 'Trabajo de lunes a viernes.', 'Eu trabalho de segunda a sexta-feira.', 'Os nomes vêm do céu: “lunes” da Lua, “martes” de Marte, “viernes” de Vênus.'),
        _aprBlocoEs([['El miércoles', 'Quarta-feira'], ['El jueves', 'Quinta-feira']], '¿El miércoles o el jueves?', 'Quarta-feira ou quinta-feira?'),
        _aprFraseEs('Cerramos el lunes', 'A gente fecha na segunda-feira', 'sexta-feira quinta-feira')),
      _aprLicaoEs('Que horas são',
        _aprBlocoEs([['¿Qué hora es?', 'Que horas são?'], ['Son las ocho', 'São oito horas']], '¿Qué hora es? Son las ocho.', 'Que horas são? São oito horas.', 'Uma hora é “es la una”. As outras são “son las dos”, “son las tres”.'),
        _aprBlocoEs([['Temprano', 'Cedo'], ['Es tarde', 'Está tarde']], 'Es tarde. Mañana abro temprano.', 'Está tarde. Amanhã eu abro cedo.'),
        _aprFraseEs('Son las ocho de la noche', 'São oito horas da noite', 'cedo tarde')),
      _aprLicaoEs('Minha rotina',
        _aprBlocoEs([['Trabajo', 'Eu trabalho'], ['Vivo', 'Eu moro']], 'Vivo y trabajo en Angatuba.', 'Eu moro e trabalho em Angatuba.', 'Quase nunca se diz o “yo” (eu): o verbo já mostra quem é.'),
        _aprBlocoEs([['Me despierto', 'Eu acordo'], ['Me acuesto', 'Eu vou dormir']], 'Me despierto a las seis y me acuesto a las diez.', 'Eu acordo às seis e vou dormir às dez.'),
        _aprFraseEs('Me despierto a las siete', 'Eu acordo às sete', 'moro dormir'))
    ]),
    _aprUnidadeEs('u8', 'Compras e serviços', '🛍️', [
      _aprLicaoEs('Tamanho e cor',
        _aprBlocoEs([['La talla', 'O tamanho'], ['El color', 'A cor']], '¿Qué talla y qué color?', 'Que tamanho e que cor?', 'Em espanhol, cor é masculino: “el color”.'),
        _aprBlocoEs([['Rojo', 'Vermelho'], ['Amarillo', 'Amarelo']], '¿Rojo o amarillo?', 'Vermelho ou amarelo?', 'Falso amigo: “rojo” é vermelho. Roxo é “morado”.'),
        _aprFraseEs('Quiero una camisa roja', 'Eu quero uma camisa vermelha', 'amarelo tamanho')),
      _aprLicaoEs('Provando a roupa',
        _aprBlocoEs([['¿Puedo probármelo?', 'Posso experimentar?'], ['El probador', 'O provador']], '¿Puedo probármelo? El probador está allí.', 'Posso experimentar? O provador fica ali.'),
        _aprBlocoEs([['Me queda bien', 'Ficou bom em mim'], ['Es muy largo', 'É muito comprido']], 'Es muy largo, pero me queda bien.', 'É muito comprido, mas ficou bom em mim.', 'Falso amigo: “largo” é comprido. Largo é “ancho”.'),
        _aprFraseEs('Es muy largo para mí', 'É muito comprido para mim', 'provador bom')),
      _aprLicaoEs('Do que eu preciso',
        _aprBlocoEs([['Necesito', 'Eu preciso de'], ['Estoy buscando', 'Estou procurando']], 'Necesito ayuda. Estoy buscando una farmacia.', 'Eu preciso de ajuda. Estou procurando uma farmácia.', '“Necesito” vai sem “de”: “necesito ayuda”.'),
        _aprBlocoEs([['¿Tienen?', 'Vocês têm?'], ['Un regalo', 'Um presente']], '¿Tienen papel de regalo?', 'Vocês têm papel de presente?'),
        _aprFraseEs('Estoy buscando un regalo', 'Estou procurando um presente', 'preciso têm')),
      _aprLicaoEs('Marcando um horário',
        _aprBlocoEs([['Una cita', 'Um horário marcado'], ['¿Puedo reservar?', 'Posso reservar?']], '¿Puedo reservar? Tengo una cita a las tres.', 'Posso reservar? Eu tenho um horário marcado às três.', '“Cita” é hora marcada, e também encontro de namoro.'),
        _aprBlocoEs([['Está listo', 'Está pronto'], ['La peluquería', 'O salão de beleza']], 'Está listo. Voy a la peluquería.', 'Está pronto. Eu vou ao salão de beleza.'),
        _aprFraseEs('Tu pedido está listo', 'Seu pedido está pronto', 'horário salão')),
      _aprLicaoEs('Entrega e retirada',
        _aprBlocoEs([['La dirección', 'O endereço'], ['Llega mañana', 'Chega amanhã']], 'Llega mañana a tu dirección.', 'Chega amanhã no seu endereço.', '“Dirección” é endereço, e também direção.'),
        _aprBlocoEs([['El paquete', 'O pacote'], ['Voy a buscarlo', 'Eu vou buscar']], 'El paquete llegó. Voy a buscarlo.', 'O pacote chegou. Eu vou buscar.'),
        _aprFraseEs('El paquete llega mañana', 'O pacote chega amanhã', 'endereço buscar'))
    ]),
    _aprUnidadeEs('u9', 'No trabalho e no dia a dia', '💼', [
      _aprLicaoEs('No trabalho',
        _aprBlocoEs([['La reunión', 'A reunião'], ['El equipo', 'A equipe']], 'La reunión con el equipo es hoy.', 'A reunião com a equipe é hoje.'),
        _aprBlocoEs([['Tengo prisa', 'Estou com pressa'], ['Más tarde', 'Mais tarde']], 'Tengo prisa. Hablamos más tarde.', 'Estou com pressa. A gente conversa mais tarde.'),
        _aprFraseEs('La reunión es más tarde', 'A reunião é mais tarde', 'equipe pressa')),
      _aprLicaoEs('No telefone e no WhatsApp',
        _aprBlocoEs([['Llámame', 'Me liga'], ['Mándame un mensaje', 'Me manda uma mensagem']], 'Llámame o mándame un mensaje.', 'Me liga ou me manda uma mensagem.', 'Mensagem é masculino: “el mensaje”. O mesmo vale para viagem: “el viaje”.'),
        _aprBlocoEs([['¿Me escuchas?', 'Você está me ouvindo?'], ['No hay señal', 'Não tem sinal']], '¿Me escuchas? No hay señal.', 'Você está me ouvindo? Não tem sinal.'),
        _aprFraseEs('Llámame más tarde', 'Me liga mais tarde', 'sinal mensagem')),
      _aprLicaoEs('Resolvendo um problema',
        _aprBlocoEs([['Hay un problema', 'Tem um problema'], ['Está roto', 'Está quebrado']], 'Hay un problema: está roto.', 'Tem um problema: está quebrado.'),
        _aprBlocoEs([['Voy a arreglarlo', 'Eu vou consertar'], ['No te preocupes', 'Não se preocupe']], 'No te preocupes, voy a arreglarlo.', 'Não se preocupe, eu vou consertar.'),
        _aprFraseEs('No te preocupes, voy a arreglarlo', 'Não se preocupe, eu vou consertar', 'quebrado problema')),
      _aprLicaoEs('Combinando',
        _aprBlocoEs([['De acuerdo', 'Combinado'], ['Avísame', 'Me avisa']], 'De acuerdo. ¡Avísame!', 'Combinado. Me avisa!'),
        _aprBlocoEs([['Estoy en camino', 'Estou a caminho'], ['Ya llegué', 'Já cheguei']], 'Estoy en camino. ¡Ya llegué!', 'Estou a caminho. Já cheguei!'),
        _aprFraseEs('Avísame cuando llegues', 'Me avisa quando você chegar', 'combinado caminho')),
      _aprLicaoEs('Dando sua opinião',
        _aprBlocoEs([['Creo que sí', 'Acho que sim'], ['Creo que no', 'Acho que não']], '¿Está abierto? Creo que sí.', 'Está aberto? Acho que sim.'),
        _aprBlocoEs([['Me gusta', 'Eu gosto'], ['No me gusta', 'Eu não gosto']], 'Me gusta el café. No me gusta la leche.', 'Eu gosto de café. Eu não gosto de leite.', '“Me gusta” vai sem “de”: “me gusta el café”.'),
        _aprFraseEs('Me gusta mucho esta ciudad', 'Eu gosto muito desta cidade', 'acho sim'))
    ]),
    _aprUnidadeEs('u10', 'Conversas reais', '💬', [
      _aprLicaoEs('Ontem eu saí',
        _aprBlocoEs([['Salí', 'Eu saí'], ['Compré', 'Eu comprei']], 'Ayer salí y compré pan.', 'Ontem eu saí e comprei pão.'),
        _aprBlocoEs([['Me encantó', 'Eu adorei'], ['La pasé bien', 'Eu me diverti']], 'La pasé bien. ¡Me encantó!', 'Eu me diverti. Eu adorei!'),
        _aprFraseEs('Ayer compré un regalo', 'Ontem eu comprei um presente', 'saí adorei')),
      _aprLicaoEs('O que aconteceu',
        _aprBlocoEs([['¿Qué pasó?', 'O que aconteceu?'], ['Me olvidé', 'Eu esqueci']], '¿Qué pasó? Me olvidé.', 'O que aconteceu? Eu esqueci.'),
        _aprBlocoEs([['Perdí', 'Eu perdi'], ['Encontré', 'Eu encontrei']], 'Perdí el celular, pero lo encontré.', 'Eu perdi o celular, mas encontrei.'),
        _aprFraseEs('Me olvidé de tu cumpleaños', 'Eu esqueci do seu aniversário', 'perdi encontrei')),
      _aprLicaoEs('Planos',
        _aprBlocoEs([['Voy a viajar', 'Eu vou viajar'], ['Quiero conocer', 'Eu quero conhecer']], 'Voy a viajar. Quiero conocer Buenos Aires.', 'Eu vou viajar. Eu quero conhecer Buenos Aires.', 'O futuro leva um “a” no meio: “voy a viajar”.'),
        _aprBlocoEs([['La próxima semana', 'Semana que vem'], ['Las vacaciones', 'As férias']], 'La próxima semana empiezan las vacaciones.', 'Semana que vem começam as férias.'),
        _aprFraseEs('Voy a viajar la próxima semana', 'Eu vou viajar semana que vem', 'férias conhecer')),
      _aprLicaoEs('Como eu me sinto',
        _aprBlocoEs([['Tengo hambre', 'Estou com fome'], ['Tengo sueño', 'Estou com sono']], 'Tengo hambre y tengo sueño.', 'Estou com fome e estou com sono.', 'Em espanhol a gente “tem” fome e sono: “tengo hambre”.'),
        _aprBlocoEs([['Estoy enojado', 'Estou bravo'], ['Estoy contento', 'Estou feliz']], 'No estoy enojado, estoy contento.', 'Não estou bravo, estou feliz.'),
        _aprFraseEs('Tengo mucha hambre', 'Estou com muita fome', 'sono feliz')),
      _aprLicaoEs('Falsos amigos',
        _aprBlocoEs([['Exquisito', 'Delicioso'], ['Un rato', 'Um tempinho']], 'Espera un rato. El pollo está exquisito.', 'Espera um tempinho. O frango está delicioso.', 'Falso amigo: “exquisito” é elogio. Esquisito é “raro”.'),
        _aprBlocoEs([['Embarazada', 'Grávida'], ['El pelo', 'O cabelo']], 'Ella está embarazada y tiene el pelo largo.', 'Ela está grávida e tem o cabelo comprido.', 'Falso amigo: “embarazada” não é envergonhada, é grávida.'),
        _aprFraseEs('Espera un rato, por favor', 'Espera um tempinho, por favor', 'delicioso cabelo'))
    ])
  ],

  // Quase sinônimos: nunca são opção errada um do outro (ver APR_PARECIDOS
  // em Aprender/hub.js).
  parecidos: [
    ['Chau', 'Hasta luego', 'Nos vemos', 'Hasta mañana', 'Cuídate'], ['Disculpa', 'Con permiso'], ['Por la tarde', 'Más tarde', 'Es tarde'],
    ['¡Qué rico!', 'Exquisito'], ['Me encantó', 'Me gusta', 'La pasé bien'], ['Se acabó', 'Nada más'], ['Está roto', 'No funciona', 'Hay un problema'],
    ['De acuerdo', 'Creo que sí'], ['Un rato', 'Ahora vuelvo', 'Más tarde'], ['Enfrente de', 'Cerca', 'Al lado de'], ['Buenas noches', 'Por la noche'],
    ['Quisiera', 'Necesito', 'Estoy buscando'], ['Mañana', 'Por la mañana'], ['Muy bien', 'Me queda bien', 'De acuerdo'], ['Hola', 'Bienvenido']
  ],

  // Teste de nível: 2 por unidade, na ordem. Foge das palavras que dá pra
  // adivinhar só por saber português.
  placement: [
    { id: 'p1', unidade: 'u1', pergunta: 'Obrigado', opcoes: ['Gracias', 'Disculpa', 'Hola', 'Mucho gusto'], correta: 0 },
    { id: 'p2', unidade: 'u1', pergunta: 'Até amanhã', opcoes: ['Buenas noches', 'Hasta mañana', '¿Cómo estás?', 'Muy bien'], correta: 1 },
    { id: 'p3', unidade: 'u2', pergunta: 'Vinte', opcoes: ['Quince', 'Nueve', 'Veinte', 'Siete'], correta: 2 },
    { id: 'p4', unidade: 'u2', pergunta: 'O troco', opcoes: ['El cambio', 'El billete', 'La moneda', 'Una docena'], correta: 0 },
    { id: 'p5', unidade: 'u3', pergunta: 'O copo', opcoes: ['La taza', 'La leche', 'El vaso', 'El queso'], correta: 2 },
    { id: 'p6', unidade: 'u3', pergunta: 'A gorjeta', opcoes: ['La cuenta', 'La propina', 'El menú', 'La manzana'], correta: 1 },
    { id: 'p7', unidade: 'u4', pergunta: 'Fechado', opcoes: ['Abierto', 'Bienvenido', 'En efectivo', 'Cerrado'], correta: 3 },
    { id: 'p8', unidade: 'u4', pergunta: 'Em parcelas', opcoes: ['En cuotas', 'La tarjeta', 'La factura', 'Envío gratis'], correta: 0 },
    { id: 'p9', unidade: 'u5', pergunta: 'Longe', opcoes: ['Cerca', 'Lejos', 'Allí', 'Al lado de'], correta: 1 },
    { id: 'p10', unidade: 'u5', pergunta: 'O escritório', opcoes: ['La escuela', 'La iglesia', 'La oficina', 'La panadería'], correta: 2 },
    { id: 'p11', unidade: 'u6', pergunta: 'Minha irmã', opcoes: ['Mi hermana', 'Mi hija', 'Mi abuela', 'Mi madre'], correta: 0 },
    { id: 'p12', unidade: 'u6', pergunta: 'O sobrenome', opcoes: ['La edad', 'El cumpleaños', 'Mi jefe', 'El apellido'], correta: 3 },
    { id: 'p13', unidade: 'u7', pergunta: 'Ontem', opcoes: ['Hoy', 'Ayer', 'Ahora', 'Mañana'], correta: 1 },
    { id: 'p14', unidade: 'u7', pergunta: 'Cedo', opcoes: ['Temprano', 'Es tarde', 'Todos los días', 'Por la noche'], correta: 0 },
    { id: 'p15', unidade: 'u8', pergunta: 'Vermelho', opcoes: ['Amarillo', 'El color', 'Rojo', 'La talla'], correta: 2 },
    { id: 'p16', unidade: 'u8', pergunta: 'Está pronto', opcoes: ['Me queda bien', 'Está listo', 'Es muy largo', 'Llega mañana'], correta: 1 },
    { id: 'p17', unidade: 'u9', pergunta: 'Eu vou consertar', opcoes: ['Avísame', 'Está roto', 'No te preocupes', 'Voy a arreglarlo'], correta: 3 },
    { id: 'p18', unidade: 'u9', pergunta: 'Estou com pressa', opcoes: ['Tengo prisa', 'Estoy en camino', 'Ya llegué', 'No hay señal'], correta: 0 },
    { id: 'p19', unidade: 'u10', pergunta: 'Eu esqueci', opcoes: ['Perdí', 'Me olvidé', 'Encontré', 'Salí'], correta: 1 },
    { id: 'p20', unidade: 'u10', pergunta: 'Estou com sono', opcoes: ['Tengo hambre', 'Estoy contento', 'Tengo sueño', 'Estoy enojado'], correta: 2 }
  ],

  // Figura de cada palavra (Aprender/img/figuras/<nome>.webp). "*" = clara o
  // bastante pro exercício de escolher a figura.
  figuras: {
    "Hola": '1f44b*', "Buenos días": '1f305*', "Buenas noches": '1f319*', "¿Cómo estás?": '1f642', "Muy bien": '1f604', "Gracias": '1f490',
    "Más o menos": '1f610', "Mucho gusto": '1f91d*', "Disculpa": '1f614', "No entiendo": '1f615*', "¿Puedes repetir?": '1f501*',
    "Hasta mañana": '1f4c5', "Cuídate": '1faf6', "Uno": '31-fe0f-20e3', "Dos": '32-fe0f-20e3', "Tres": '33-fe0f-20e3', "Cuatro": '34-fe0f-20e3',
    "Siete": '37-fe0f-20e3', "Ocho": '38-fe0f-20e3', "Nueve": '39-fe0f-20e3', "Diez": '1f51f', "¿Cuántos?": '1f9ee', "Medio kilo": '2696-fe0f*',
    "Una docena": '1f95a*', "El cambio": '1fa99', "El billete": '1f4b5*', "La moneda": '1fa99*', "El pan": '1f35e*', "El pollo": '1f357*',
    "El queso": '1f9c0*', "El huevo": '1f95a*', "El jugo": '1f9c3*', "La leche": '1f95b*', "La taza": '2615*', "La manzana": '1f34e*',
    "La naranja": '1f34a*', "La papa": '1f954*', "La cebolla": '1f9c5*', "El menú": '1f4cb*', "La cuenta": '1f9fe*', "¡Qué rico!": '1f60b*',
    "La propina": '1f4b0', "Para llevar": '1f961*', "Para comer aquí": '1f37d-fe0f*', "¿Cuánto cuesta?": '1f4b2', "Es muy caro": '1f4b8*',
    "El descuento": '1f3f7-fe0f*', "En efectivo": '1f4b5*', "¿En qué puedo ayudarte?": '1f64b', "Bienvenido": '1f917', "Abierto": '1f513*',
    "Cerrado": '1f512*', "La tienda": '1f3ea*', "¿Hacen envíos?": '1f6f5*', "Envío gratis": '1f381', "La tarjeta": '1f4b3*', "La factura": '1f9fe',
    "¿Algo más?": '2795', "Se acabó": '1f4ed', "No funciona": '1f6ab*', "Ahora vuelvo": '23f3', "¿Dónde está?": '1f4cd', "Allí": '1f449*',
    "La calle": '1f6e3-fe0f*', "La plaza": '26f2*', "La panadería": '1f956*', "La iglesia": '26ea*', "La escuela": '1f3eb*', "La oficina": '1f3e2*',
    "La derecha": '27a1-fe0f*', "La izquierda": '2b05-fe0f*', "Todo recto": '2b06-fe0f*', "La cuadra": '1f3d8-fe0f', "¿Cómo llego?": '1f5fa-fe0f*',
    "Dobla a la izquierda": '21a9-fe0f*', "La parada de autobús": '1f68f*', "Mi madre": '1f469', "Mi padre": '1f468', "Mi hijo": '1f466',
    "Mi hija": '1f467', "Mi abuelo": '1f474*', "Mi abuela": '1f475*', "Nosotros": '1f465', "Mi novio": '1f491', "Mi vecino": '1f3e1',
    "Mi jefe": '1f454', "Los niños": '1f9d2*', "El apellido": '1faaa', "El cumpleaños": '1f382*', "Hoy": '1f4c6', "Mañana": '1f304',
    "Por la mañana": '1f305*', "Por la tarde": '1f324-fe0f*', "Por la noche": '1f303*', "Todos los días": '1f5d3-fe0f', "¿Qué hora es?": '1f550*',
    "Son las ocho": '1f557*', "Temprano": '23f0*', "Es tarde": '1f31c', "Trabajo": '1f9d1-200d-1f4bb*', "Vivo": '1f3e0*', "Me despierto": '1f971',
    "Me acuesto": '1f6cc*', "La talla": '1f4cf*', "El color": '1f3a8*', "Rojo": '1f534*', "Amarillo": '1f7e1*', "¿Puedo probármelo?": '1f457*',
    "Me queda bien": '1f455', "Necesito": '1f6df', "Estoy buscando": '1f50e*', "Un regalo": '1f381*', "Una cita": '1f4c5*', "Está listo": '2705*',
    "La peluquería": '1f488*', "La dirección": '1f3d8-fe0f', "El paquete": '1f4e6*', "Voy a buscarlo": '1f6cd-fe0f*', "La reunión": '1f4ca*',
    "El equipo": '1f465*', "Tengo prisa": '1f3c3*', "Llámame": '1f4de*', "Mándame un mensaje": '1f4ac*', "¿Me escuchas?": '1f442*',
    "No hay señal": '1f4f6*', "Hay un problema": '26a0-fe0f*', "Está roto": '1f528', "Voy a arreglarlo": '1f527*', "No te preocupes": '1f60c',
    "De acuerdo": '1f44d*', "Avísame": '1f514*', "Estoy en camino": '1f697*', "Ya llegué": '1f3c1*', "Creo que sí": '1f914', "Me gusta": '2764-fe0f*',
    "No me gusta": '1f44e*', "Compré": '1f6cd-fe0f', "Me encantó": '1f60d*', "La pasé bien": '1f389*', "¿Qué pasó?": '2753', "Perdí": '1f622',
    "Encontré": '1f50d', "Voy a viajar": '1f9f3*', "Las vacaciones": '1f3d6-fe0f*', "Tengo hambre": '1f374', "Tengo sueño": '1f634*',
    "Estoy enojado": '1f620*', "Estoy contento": '1f604*', "Exquisito": '1f44c', "Un rato": '23f1-fe0f', "Embarazada": '1f930*'
  }
};

window.APRENDER_CONTEUDO_ES = APRENDER_CONTEUDO_ES;
