# Como recompilar o port (Linux)
Base: https://github.com/VOM7HC/GameplayFootball (commit de 2026-11-08) + port-web.patch (git apply).
Emscripten 3.1.6 do apt do Ubuntu 24.04 com LLVM 15 (nao deixar misturar com o clang 18):
- copiar /usr/share/emscripten/.emscripten, definir FROZEN_CACHE=False, CACHE proprio e LLVM_ROOT numa pasta
  com links de /usr/lib/llvm-15/bin/* com e sem o sufixo -15; apontar EM_CONFIG para a copia.
Bibliotecas: libs.sh (SDL 2.26.5, SDL_image 2.6.3, SDL_ttf 2.20.2, freetype 2.12.1, boost 1.83 filesystem/thread,
sqlite 3.44.2 do pacote npm sqlite3@5.1.7; boost headers e nlohmann via apt).
../index.html e a pagina com os controles de toque.
Dados (data/): depois de mudar arquivos, apague bw/gameplayfootball.js antes do build para reempacotar.
Excecoes em WebAssembly nativo (-fwasm-exceptions), SIMD e LTO: bibliotecas e jogo precisam usar as
mesmas opcoes (ver libs.sh); misturar com -fexceptions quebra o link e deixa a partida 2x mais pesada.

Arte (pasta arte/): placas.py gera as placas de publicidade; liga.py cria a Liga Brasileira (escudos, uniformes e elencos) no banco.
Narração: alinhar.py separa a gravação do ElevenLabs (narracao-futebol.mp3) nas 43 falas de narracao/, escolhendo as pausas pelo tamanho de cada texto. Música dos menus: faixas do Ritmo da Coruja em /musicas/.
Celular (modo leve): a página chama _web_simples3d(1) — shaders sem SSAO/AA, sombra com 1 amostra e mapa de sombra 1024. Artes do menu/carregamento em futebol-teste/arte/ (Gemini).

Dez/2026: o motor do site e o do app sao o MESMO codigo: aplicar port-web.patch e depois port-android.patch (o que e
so do Android fica em #ifdef ANDROID_PORT). No ambiente do Claude: emscripten/llvm-15 do apt, links llvm/X e llvm/X-15,
dependencias via git clone (os .tar.gz de "archive" do GitHub sao bloqueados), e prefix/include com links para
/usr/include/boost e /usr/include/nlohmann + sqlite3.h.
Torcida: arte/torcida.py gera media/textures/stadium/crowd01*.png e arte/ase_torcida.py reescala as UVs das fileiras
(material "seats") do media/objects/stadiums/test/test.ase.
Teste IA x IA: "web_ia_contra_ia" "true" no football.config deixa os dois times com o computador.
Elencos: arte/elencos.py (Série A 2026 conferida em dez/2026) -> `python3 liga.py` dentro de fonte/arte (usa as fontes
/home/claude/futebol/arte/saira-condensed-800-latin.ttf e syne-800-latin.ttf: converter de /fonts/*.woff2 com fontTools).
