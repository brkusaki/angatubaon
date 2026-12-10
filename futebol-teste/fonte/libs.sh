set -e
cd /home/claude/futebol; . ./env.sh; P=$PWD/prefix; rm -f $P/lib/*.a
cd deps; rm -rf */bw bo
F="-DCMAKE_INSTALL_PREFIX=$P -DCMAKE_PREFIX_PATH=$P -DCMAKE_FIND_ROOT_PATH=$P -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF "
C="-pthread -msimd128 -flto -sSUPPORT_LONGJMP=wasm"; CXX="$C -fwasm-exceptions"
b(){ n=$1; shift; (emcmake cmake -S $n -B $n/bw $F -DCMAKE_C_FLAGS="$C" -DCMAKE_CXX_FLAGS="$CXX" "$@" && cmake --build $n/bw -j3 && cmake --install $n/bw) >$n.log 2>&1 && echo "$n OK" || { echo "$n FALHOU"; grep -i error $n.log | head -8; }; }
b SDL -DSDL_PTHREADS=ON -DSDL_SHARED=OFF -DSDL_TEST=OFF
b freetype -DFT_DISABLE_HARFBUZZ=ON -DFT_DISABLE_BZIP2=ON -DFT_DISABLE_BROTLI=ON -DFT_DISABLE_PNG=ON -DFT_DISABLE_ZLIB=ON
b SDL_image -DSDL2IMAGE_SAMPLES=OFF -DSDL2IMAGE_TESTS=OFF -DSDL2IMAGE_BACKEND_STB=ON
b SDL_ttf -DSDL2TTF_SAMPLES=OFF
emcc -O3 $C -c sqlite-autoconf-3440200/sqlite3.c -o sqlite3.o && emar rcs $P/lib/libsqlite3.a sqlite3.o && echo sqlite OK
mkdir -p bo && cd bo
for f in ../boost-filesystem/src/{codecvt_error_category,directory,exception,operations,path,path_traits,portability,unique_path,utf8_codecvt_facet}.cpp ../boost-thread/src/pthread/{once,thread}.cpp ../boost-thread/src/future.cpp; do em++ -std=c++14 -O3 $CXX -w -DBOOST_FILESYSTEM_NO_CXX20_ATOMIC_REF -DBOOST_FILESYSTEM_NO_LIB -DBOOST_THREAD_BUILD_LIB -DBOOST_FILESYSTEM_SOURCE -I$P/include -I../boost-filesystem/src -c $f -o $(basename $f .cpp).o; done; emar rcs $P/lib/libboost.a *.o; echo boost OK
cd /home/claude/futebol/web; rm -rf bw; emcmake cmake -S . -B bw -DCMAKE_BUILD_TYPE=Release >/tmp/cfg.log 2>&1; cmake --build bw -j3 >/tmp/build.log 2>&1 || true; grep -E 'error' /tmp/build.log | head -15; ls -la bw/gameplayfootball*
