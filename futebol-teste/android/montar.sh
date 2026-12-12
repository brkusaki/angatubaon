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
git clone -q --depth 1 -b release-2.30.9 https://github.com/libsdl-org/SDL "$DEPS/SDL"
git clone -q --depth 1 -b release-2.6.3 https://github.com/libsdl-org/SDL_image "$DEPS/SDL_image"
git clone -q --depth 1 -b release-2.20.2 https://github.com/libsdl-org/SDL_ttf "$DEPS/SDL_ttf"
git -C "$DEPS/SDL_ttf" config submodule.external/freetype.url https://github.com/freetype/freetype.git
git -C "$DEPS/SDL_ttf" submodule update -q --init --depth 1 external/freetype
git clone -q --depth 1 -b 1.23.1 https://github.com/kcat/openal-soft "$DEPS/openal-soft"
curl -fSL --retry 5 --retry-all-errors -o sqlite.zip https://www.sqlite.org/2023/sqlite-amalgamation-3440200.zip
unzip -q sqlite.zip
mv sqlite-amalgamation-3440200 "$DEPS/sqlite"
curl -fSL --retry 5 --retry-all-errors -o boost.tar.gz https://archives.boost.io/release/1.83.0/source/boost_1_83_0.tar.gz
mkdir "$DEPS/boost"
tar -xzf boost.tar.gz --strip-components=1 -C "$DEPS/boost" boost_1_83_0/boost boost_1_83_0/libs/filesystem boost_1_83_0/libs/thread
ls "$DEPS/boost" "$DEPS/sqlite"
ln -s /usr/include/nlohmann "$DEPS/inc/nlohmann"
echo "::endgroup::"

echo "::group::Projeto Gradle"
cp -r "$RAIZ/futebol-teste/android/"{settings.gradle,build.gradle,gradle.properties,debug.keystore,app} "$PROJ/"
mkdir -p "$PROJ/app/src/main/java/org/libsdl/app" "$PROJ/app/src/main/assets/futebol"
cp "$DEPS/SDL/android-project/app/src/main/java/org/libsdl/app/"*.java "$PROJ/app/src/main/java/org/libsdl/app/"
python3 "$RAIZ/futebol-teste/android/extrair_data.py" "$RAIZ/futebol-teste" "$OUT/data" "$PROJ/app/src/main/assets/game.zip"
cp "$RAIZ/futebol-teste/index.html" "$PROJ/app/src/main/assets/futebol/"
cp -r "$RAIZ/futebol-teste/arte" "$RAIZ/futebol-teste/narracao" "$PROJ/app/src/main/assets/futebol/"
# músicas dos menus dentro do app (tocam sem internet): só as faixas da lista FAIXAS da página
python3 - "$RAIZ" "$PROJ/app/src/main/assets/futebol/musicas" <<'PY'
import re, sys, os, shutil
raiz, dest = sys.argv[1], sys.argv[2]
t = open(raiz + '/futebol-teste/index.html', encoding='utf-8').read()
i = t.index('const FAIXAS='); os.makedirs(dest, exist_ok=True)
for n in re.findall(r"\['([^']+)','", t[i:t.index(';', i)]): shutil.copy(raiz + '/musicas/' + n + '.mp3', dest)
print('musicas:', len(os.listdir(dest)))
PY
cp "$OUT/data/media/fonts/alegreya/AlegreyaSansSC-ExtraBold.ttf" "$PROJ/app/src/main/assets/futebol/"
echo "::endgroup::"

echo "::group::Compilar o motor (NDK)"
NDK="$ANDROID_HOME/ndk/27.3.13750724"
export PATH="$ANDROID_HOME/cmake/3.31.5/bin:$PATH"
cmake -S "$ENGINE" -B "$OUT/cmk" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-26 -DANDROID_STL=c++_shared -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_C_FLAGS_RELEASE="-O3" -DCMAKE_CXX_FLAGS_RELEASE="-O3" -DDEPS="$DEPS"
# -k 0: segue compilando depois de um erro, para listar todos de uma vez
ninja -C "$OUT/cmk" -k 0 -j"$(nproc)" 2>&1 | tee "$OUT/ninja.log" | grep -E "error:|FAILED:|undefined|ninja:" || true
test -f "$OUT/cmk/libmain.so"
JNI="$PROJ/app/src/main/jniLibs/arm64-v8a"; mkdir -p "$JNI"
cp "$OUT/cmk/libmain.so" "$OUT/libmain-simbolos.so"
cp "$OUT/cmk/libmain.so" "$OUT/cmk/SDL/libSDL2.so" "$JNI/"
"$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-strip" --strip-unneeded "$JNI/libmain.so"
cp "$NDK/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/aarch64-linux-android/libc++_shared.so" "$JNI/"
ls -la "$JNI"
echo "::endgroup::"

export VERSAO_APK="${GITHUB_RUN_NUMBER:-1}"
cd "$PROJ"
gradle assembleRelease --no-daemon --console=plain 2>&1 | tee "$OUT/gradle.log" | tail -30
cp app/build/outputs/apk/release/app-release.apk "$OUT/futebol-coruja.apk"
ls -la "$OUT/futebol-coruja.apk"
