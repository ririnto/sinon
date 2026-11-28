#!/usr/bin/env sh
# vim: set fileencoding=utf-8 :
set -e

fallback=$1
tool=$2
shift 2

if executable=$(command -v "$tool"); then
  if [ "$fallback" = go-path ]; then
    printf '%s\n' "$executable"
    exit 0
  fi
  exec "$executable" "$@"
fi

case "$fallback" in
go-task)
  exec go tool -modfile=go.mod github.com/go-task/task/v3/cmd/task "$@"
  ;;
go-path)
  GOWORK=off exec go -C "$HARNESS_GO_MODULE" tool -modfile=go.mod -n "$@"
  ;;
go-shfmt)
  exec go tool -modfile=go.mod mvdan.cc/sh/v3/cmd/shfmt "$@"
  ;;
go-shfmt-default)
  exec go tool mvdan.cc/sh/v3/cmd/shfmt "$@"
  ;;
pnpm)
  exec pnpm exec "$tool" "$@"
  ;;
uv)
  exec uv run "$tool" "$@"
  ;;
uv-docs)
  exec uv run --group docs "$tool" "$@"
  ;;
uv-workspace-docs)
  exec uv run --all-packages --group docs "$tool" "$@"
  ;;
*)
  printf 'Unknown tool fallback: %s\n' "$fallback" >&2
  exit 2
  ;;
esac
