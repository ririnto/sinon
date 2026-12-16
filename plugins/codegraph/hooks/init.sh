#!/usr/bin/env sh
# vim: set fileencoding=utf-8 :
set -e

if [ -z "${1-.}" ]; then
  exit 0
fi

if [ "$(git -C "${1-.}" rev-parse --is-inside-work-tree 2>&1)" != "true" ]; then
  exit 0
fi

if ! root=$(git -C "${1-.}" rev-parse --show-toplevel); then
  exit 1
fi

cd "$root"
if [ -L .codegraph ]; then
  echo "Refusing to initialize a symlinked CodeGraph index." >&2
  exit 1
fi

export NODE_USE_SYSTEM_CA=1
unset -f codegraph
if codegraph_path=$(command -v codegraph); then
  set -- "$codegraph_path"
else
  set -- bun x @colbymchenry/codegraph
fi
exec <<'EOF'
EOF
help=$("$@" init --help)
case $help in
*--yes*) set -- "$@" init --yes ;;
*) set -- "$@" init ;;
esac
exec "$@" >&2
