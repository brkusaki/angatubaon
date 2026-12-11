# Futebol da Coruja (Android): substitui o CMakeLists.txt da raiz do motor na hora do build (ver montar.sh).
cmake_minimum_required(VERSION 3.22)
project(FutebolCoruja C CXX)

set(CMAKE_CXX_STANDARD 14)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

# Pasta com as dependencias baixadas pelo montar.sh (SDL, SDL_image, SDL_ttf, openal-soft, sqlite, boost)
set(DEPS "" CACHE PATH "dependencias")

# --- SDL2 (biblioteca compartilhada que o SDLActivity carrega) ---
set(SDL_SHARED ON CACHE BOOL "" FORCE)
set(SDL_STATIC OFF CACHE BOOL "" FORCE)
set(SDL_TEST OFF CACHE BOOL "" FORCE)
add_subdirectory(${DEPS}/SDL SDL)

# Cabecalhos no formato <SDL2/...> que o motor usa
file(GLOB SDL_HDRS ${DEPS}/SDL/include/*.h)
file(COPY ${SDL_HDRS} ${DEPS}/SDL_image/SDL_image.h ${DEPS}/SDL_ttf/SDL_ttf.h DESTINATION ${CMAKE_BINARY_DIR}/inc/SDL2)

# --- SDL_image (so decodificadores stb) e SDL_ttf (freetype junto, sem harfbuzz) ---
# SDL_image e SDL_ttf estaticos procuram o alvo SDL2::SDL2-static: apontamos para o SDL2 compartilhado
add_library(SDL2::SDL2-static ALIAS SDL2)
set(BUILD_SHARED_LIBS OFF)
set(SDL2IMAGE_SAMPLES OFF CACHE BOOL "" FORCE)
set(SDL2IMAGE_INSTALL OFF CACHE BOOL "" FORCE)
set(SDL2IMAGE_VENDORED OFF CACHE BOOL "" FORCE)
set(SDL2IMAGE_BACKEND_STB ON CACHE BOOL "" FORCE)
set(SDL2IMAGE_AVIF OFF CACHE BOOL "" FORCE)
set(SDL2IMAGE_JXL OFF CACHE BOOL "" FORCE)
set(SDL2IMAGE_TIF OFF CACHE BOOL "" FORCE)
set(SDL2IMAGE_WEBP OFF CACHE BOOL "" FORCE)
add_subdirectory(${DEPS}/SDL_image SDL_image)
set(SDL2TTF_SAMPLES OFF CACHE BOOL "" FORCE)
set(SDL2TTF_INSTALL OFF CACHE BOOL "" FORCE)
set(SDL2TTF_VENDORED ON CACHE BOOL "" FORCE)
set(SDL2TTF_HARFBUZZ OFF CACHE BOOL "" FORCE)
add_subdirectory(${DEPS}/SDL_ttf SDL_ttf)

# --- OpenAL (openal-soft estatico, saida pelo OpenSL ES) ---
set(LIBTYPE STATIC CACHE STRING "" FORCE)
set(ALSOFT_UTILS OFF CACHE BOOL "" FORCE)
set(ALSOFT_EXAMPLES OFF CACHE BOOL "" FORCE)
set(ALSOFT_INSTALL OFF CACHE BOOL "" FORCE)
set(ALSOFT_TESTS OFF CACHE BOOL "" FORCE)
add_subdirectory(${DEPS}/openal-soft openal)

# --- SQLite ---
add_library(sqlite3lib STATIC ${DEPS}/sqlite/sqlite3.c)
target_include_directories(sqlite3lib PUBLIC ${DEPS}/sqlite)

# --- Boost: cabecalhos + filesystem e thread compilados aqui ---
file(GLOB BOOST_FS_SRC ${DEPS}/boost/libs/filesystem/src/*.cpp)
list(FILTER BOOST_FS_SRC EXCLUDE REGEX "windows|win_")
add_library(boostlib STATIC ${BOOST_FS_SRC}
  ${DEPS}/boost/libs/thread/src/pthread/once.cpp
  ${DEPS}/boost/libs/thread/src/pthread/thread.cpp
  ${DEPS}/boost/libs/thread/src/future.cpp)
target_include_directories(boostlib PUBLIC ${DEPS}/boost ${DEPS}/boost/libs/filesystem/src)
target_compile_definitions(boostlib PUBLIC BOOST_FILESYSTEM_NO_LIB BOOST_THREAD_BUILD_LIB BOOST_FILESYSTEM_NO_CXX20_ATOMIC_REF BOOST_ERROR_CODE_HEADER_ONLY)
target_compile_options(boostlib PRIVATE -w)
target_compile_definitions(boostlib PRIVATE BOOST_FILESYSTEM_SOURCE)

add_library(gameplayfootball_dependencies INTERFACE)
target_include_directories(gameplayfootball_dependencies INTERFACE
  ${CMAKE_BINARY_DIR}/inc ${CMAKE_BINARY_DIR}/inc/SDL2 ${DEPS}/inc ${DEPS}/openal-soft/include ${DEPS}/openal-soft/include/AL)
target_link_libraries(gameplayfootball_dependencies INTERFACE SDL2_image SDL2_ttf SDL2 boostlib sqlite3lib OpenAL GLESv3 EGL log android OpenSLES)
add_compile_options(-DBOOST_FILESYSTEM_NO_LIB -fexceptions -w)

include_directories(${PROJECT_SOURCE_DIR}/src)
include(sources.cmake)

add_library(baselib OBJECT ${BASE_SOURCES})
add_library(systemscommonlib OBJECT ${SYSTEMS_COMMON_SOURCES})
add_library(systemsgraphicslib OBJECT ${SYSTEMS_GRAPHICS_SOURCES})
add_library(systemsaudiolib OBJECT ${SYSTEMS_AUDIO_SOURCES})
add_library(loaderslib OBJECT ${LOADERS_SOURCES})
add_library(typeslib OBJECT ${TYPES_SOURCES})
add_library(frameworklib OBJECT ${FRAMEWORK_SOURCES})
add_library(scenelib OBJECT ${SCENE_SOURCES})
add_library(managerslib OBJECT ${MANAGERS_SOURCES})
add_library(utilslib OBJECT ${UTILS_SOURCES})
add_library(gui2lib OBJECT ${UTILS_GUI2_SOURCES})
set(OWN_LIBRARIES $<TARGET_OBJECTS:baselib> $<TARGET_OBJECTS:systemscommonlib>
  $<TARGET_OBJECTS:systemsgraphicslib> $<TARGET_OBJECTS:systemsaudiolib> $<TARGET_OBJECTS:loaderslib>
  $<TARGET_OBJECTS:typeslib> $<TARGET_OBJECTS:frameworklib> $<TARGET_OBJECTS:scenelib>
  $<TARGET_OBJECTS:managerslib> $<TARGET_OBJECTS:utilslib> $<TARGET_OBJECTS:gui2lib>)
add_library(blunted2 STATIC ${BLUNTED_CORE_SOURCES} ${LIBS_SOURCES} ${OWN_LIBRARIES})
add_library(leaguelib STATIC ${LEAGUE_SOURCES})
add_library(gamelib STATIC ${GAME_SOURCES})
add_library(hidlib STATIC ${HID_SOURCES})
add_library(menulib STATIC ${MENU_SOURCES})
add_library(datalib STATIC ${DATA_SOURCES})
foreach(t baselib systemscommonlib systemsgraphicslib systemsaudiolib loaderslib typeslib frameworklib scenelib
          managerslib utilslib gui2lib blunted2 leaguelib gamelib hidlib menulib datalib)
  target_link_libraries(${t} PUBLIC gameplayfootball_dependencies)
endforeach()

add_library(match_report STATIC src/utils/match_report.cpp)
target_include_directories(match_report PUBLIC ${PROJECT_SOURCE_DIR}/src)
target_link_libraries(match_report PUBLIC gameplayfootball_dependencies)

# libmain.so: o SDLActivity carrega "SDL2" e depois "main" (que traz SDL_main)
add_library(main SHARED ${CORE_SOURCES} src/android_ponte.cpp)
target_link_libraries(main PRIVATE -Wl,--start-group gamelib hidlib menulib datalib leaguelib blunted2 match_report -Wl,--end-group gameplayfootball_dependencies)
