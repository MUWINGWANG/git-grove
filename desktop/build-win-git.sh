#!/usr/bin/env bash
# Run inside the 64-bit MSYS2 UCRT64 build shell before npm run package.
# Both archives are unmodified upstream releases. Users need neither MSYS2
# nor Git for Windows, including for non-ASCII project paths.
set -euo pipefail
export LC_ALL=C
[[ ${MSYSTEM:-} == UCRT64 && $(gcc -dumpmachine) == x86_64-w64-mingw32 ]] || {
  echo 'Build Git in the MSYS2 UCRT64 shell with its native GCC toolchain.' >&2
  exit 1
}
cd "$(dirname "$0")"
mkdir -p .cache
tmp=$(mktemp -d "$PWD/.cache/build-win-git.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
dest="$PWD/.cache/windows-git"
cd "$tmp"

git_src=git-2.56.1.tar.xz
zlib_src=zlib-1.4.tar.xz
download() {
  local filename=$1 expected=$2 mirror
  shift 2
  for mirror in "$@"; do
    if curl --disable --fail --show-error --silent --location --proto '=https' \
        --proto-redir '=https' --connect-timeout 20 --max-time 150 --retry 1 \
        --output "$filename" "$mirror/$filename"; then
      if printf '%s  %s\n' "$expected" "$filename" | sha256sum --check -; then
        tar -xJf "$filename" || return 1
        return 0
      fi
      echo "Rejected unexpected contents for $filename from $mirror" >&2
      rm -f -- "$filename"
    fi
  done
  return 1
}
download "$git_src" f0b0bf89264b9bd2e1c640363e7529643989da76281600473c50745cd34a607f \
  https://mirrors.edge.kernel.org/pub/software/scm/git https://www.kernel.org/pub/software/scm/git
download "$zlib_src" 4f11c512053d7bab8d9e9b89bde3575add3e4c50a383b42ef6cb837035fc5a7c \
  https://github.com/madler/zlib/releases/download/v1.4 https://zlib.net https://zlib.net/fossils

# Build the upstream CLI and static zlib only. No network transports, external
# Git programs, shell, package manager, SSH client or system installation.
make -C zlib-1.4 -j4 -s -f win32/Makefile.gcc libz.a
make -C git-2.56.1 -j4 -s git.exe uname_S=MINGW CC=gcc \
  CFLAGS='-O2 -I../zlib-1.4' LDFLAGS='-static -s -L../zlib-1.4' \
  NO_RUST=1 NO_GETTEXT=1 NO_OPENSSL=1 NO_ICONV=1 USE_LIBPCRE= \
  NO_CURL=1 NO_EXPAT=1 NO_PERL=1 NO_TCLTK=1 NO_PYTHON=1 NO_UNIX_SOCKETS=1

program=git-2.56.1/git.exe
objdump -p "$program" | awk '/DLL Name:/{print tolower($3)}' > imports.txt
test -s imports.txt
echo 'Git executable imports:'
cat imports.txt
while read -r dll; do
  case "$dll" in
    api-ms-win-*.dll|kernel32.dll|ntdll.dll|advapi32.dll|user32.dll|ws2_32.dll|ucrtbase.dll|msvcrt.dll) ;;
    shell32.dll|shlwapi.dll|bcrypt.dll|crypt32.dll|ole32.dll|secur32.dll|userenv.dll|version.dll) ;;
    *) echo "Unexpected Git dependency: $dll" >&2; exit 1 ;;
  esac
done < imports.txt

mkdir -p "$dest/mingw64/bin"
cp "$program" "$dest/mingw64/bin/git.exe"
cp git-2.56.1/COPYING "$dest/COPYING"
cp zlib-1.4/LICENSE "$dest/LICENSE-zlib.txt"
cp "$zlib_src" "$dest/$zlib_src"
