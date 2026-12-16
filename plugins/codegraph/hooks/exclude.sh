#!/usr/bin/env sh
# vim: set fileencoding=utf-8 :
set -e

if [ -z "${1-.}" ]; then
  exit 0
fi

if [ "$(git -C "${1-.}" rev-parse --is-inside-work-tree 2>&1)" != "true" ]; then
  exit 0
fi

common=$(git -C "${1-.}" rev-parse --path-format=absolute --git-common-dir)
exclude=$common/info/exclude

if [ -L "$exclude" ] || [ -L "${exclude%/*}" ]; then
  echo "Refusing to follow a Git exclude symlink." >&2
  exit 1
fi

if [ -f "$exclude" ] && grep -qxE '[.]codegraph[[:space:]]*' "$exclude"; then
  exit 0
fi

if ! mkdir -p "${exclude%/*}"; then
  exit 1
fi

echo >>"$exclude"
echo .codegraph >>"$exclude"
