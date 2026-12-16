#!/usr/bin/env sh
# vim: set fileencoding=utf-8 :
set -e

export GOWORK=off
nilaway=$(go list -modfile=go.mod -m -e -f '{{.Path}}/cmd/nilaway{{with .Version}}@{{.}}{{end}}' go.uber.org/nilaway)
go get -modfile=go.mod -tool \
  github.com/go-task/task/v3/cmd/task@v3.54.0 \
  github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0 \
  "$nilaway" \
  golang.org/x/pkgsite/cmd/pkgsite@v0.8.0 \
  "$@"
