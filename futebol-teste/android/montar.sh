#!/usr/bin/env bash
# Monta tudo para compilar o app Android do futebol (roda no GitHub Actions, em .github/workflows/android.yml).
# 1) baixa o motor e aplica os patches  2) baixa as bibliotecas  3) monta o projeto Gradle  4) compila o APK.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$RAIZ/_build"; DEPS="$OUT/deps"; ENGINE="$OUT/engine"; PROJ="$OUT/proj"
rm -rf "$OUT"; mkdir -p "$DEPS/inc" "$PROJ"
cd "$OUT"

echo "::group::Motor (Gameplay Football) + patches"
git clone -q https://github.com/VOM7HC/GameplayFootball "$ENGINE"
git -C "$ENGINE" checkout -q 07d7153015b7ede6708461f0a4ea5424a8d14c20
git -C "$ENGINE" apply --whitespace=nowarn "$RAIZ/futebol-teste/fonte/port-web.patch"
git -C "$ENGINE" apply --whitespace=nowarn "$RAIZ/futebol-teste/fonte/port-android.patch"
cp "$RAIZ/futebol-teste/android/CMakeLists.txt" "$ENGINE/CMakeLists.txt"
cp "$RAIZ/futebol-teste/android/ponte.cpp" "$ENGINE/src/android_ponte.cpp"
echo "::endgroup::"

echo "::group::Bibliotecas"
git clone -q --depth 1 -b release-2.26.5 https://github.com/libsdl-org/SDL "$DEPS/SDL"
git clone -q --depth 1 -b release-2.6.3 https://github.com/libsdl-org/SDL_image "$DEPS/SDL_image"
git clone -q --depth 1 -b release-2.20.2 https://github.com/libsdl-org/SDL_ttf "$DEPS/SDL_ttf"
git -C "$DEPS/SDL_ttf" config submodule.external/freetype.url https://github.com/freetype/freetype.git
git -C "$DEPS/SDL_ttf" submodule update -q --init --depth 1 external/freetype
git clone -q --depth 1 -b 1.23.1 https://github.com/kcat/openal-soft "$DEPS/openal-soft"
curl -fSL --retry 5 --retry-all-errors -o sqlite.zip https://www.sqlite.org/2023/sqlite-autoconf-3440200.zip && unzip -q sqlite.zip && mv sqlite-autoconf-3440200 "$DEPS/sqlite"
curl -fSL --retry 5 --retry-all-errors -o boost.tar.xz https://github.com/boostorg/boost/releases/download/boost-1.83.0/boost-1.83.0.tar.xz
ls -la boost.tar.xz
TOPO="$(tar -tf boost.tar.xz 2>/dev/null | head -1 | cut -d/ -f1 || true)"; echo "pasta raiz do boost: $TOPO"
mkdir "$DEPS/boost" && tar -xJf boost.tar.xz --strip-components=1 -C "$DEPS/boost" "$TOPO/boost" "$TOPO/libs/filesystem" "$TOPO/libs/thread"
ln -s /usr/include/nlohmann "$DEPS/inc/nlohmann"
echo "::endgroup::"

echo "::group::Projeto Gradle"
cp -r "$RAIZ/futebol-teste/android/"{settings.gradle,build.gradle,gradle.properties,debug.keystore,app} "$PROJ/"
mkdir -p "$PROJ/app/src/main/java/org/libsdl/app" "$PROJ/app/src/main/assets/futebol"
cp "$DEPS/SDL/android-project/app/src/main/java/org/libsdl/app/"*.java "$PROJ/app/src/main/java/org/libsdl/app/"
python3 "$RAIZ/futebol-teste/android/extrair_data.py" "$RAIZ/futebol-teste" "$OUT/data" "$PROJ/app/src/main/assets/game.zip"
cp "$RAIZ/futebol-teste/index.html" "$PROJ/app/src/main/assets/futebol/"
cp -r "$RAIZ/futebol-teste/arte" "$RAIZ/futebol-teste/narracao" "$PROJ/app/src/main/assets/futebol/"
cp "$OUT/data/media/fonts/alegreya/AlegreyaSansSC-ExtraBold.ttf" "$PROJ/app/src/main/assets/futebol/"
echo "::endgroup::"

export ENGINE_DIR="$ENGINE" DEPS_DIR="$DEPS" VERSAO_APK="${GITHUB_RUN_NUMBER:-1}"
cd "$PROJ"
gradle assembleRelease --no-daemon --console=plain 2>&1 | tee "$OUT/gradle.log"
cp app/build/outputs/apk/release/app-release.apk "$OUT/futebol-coruja.apk"
ls -la "$OUT/futebol-coruja.apk"
