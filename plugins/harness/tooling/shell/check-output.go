package main

import (
	"bytes"
	"cmp"
	"fmt"
	"os"
	"strings"

	"mvdan.cc/editorconfig"
	"mvdan.cc/sh/v3/expand"
	"mvdan.cc/sh/v3/fileutil"
	"mvdan.cc/sh/v3/syntax"
)

func main() {
	failed := false
	for _, file := range os.Args[1:] {
		if !check(file) {
			failed = true
		}
	}
	if failed {
		os.Exit(1)
	}
}

func check(file string) bool {
	source, err := os.ReadFile(file)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return false
	}
	var lang syntax.LangVariant
	if err := lang.Set(fileutil.Shebang(source)); err != nil {
		lang = syntax.LangBash
	}
	languages := []string{"shell"}
	switch lang {
	case syntax.LangBash, syntax.LangBats:
		languages = append(languages, "bash")
	case syntax.LangZsh:
		languages = append(languages, "zsh")
	}
	props, err := editorconfig.Find(file, languages)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return false
	}
	var override syntax.LangVariant
	if err := override.Set(cmp.Or(props.Get("language_dialect"), props.Get("shell_variant"))); err == nil && override != syntax.LangAuto {
		lang = override
	}
	tree, err := syntax.NewParser(syntax.Variant(lang)).Parse(bytes.NewReader(source), file)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return false
	}
	valid := true
	syntax.Walk(tree, func(node syntax.Node) bool {
		redirect, ok := node.(*syntax.Redirect)
		if ok && outputRedirect(redirect, lang) && nullDestination(redirect.Word) {
			fmt.Fprintf(os.Stderr, "%s:%s: Shell redirection discards output. Send it to a file or keep it visible.\n", file, redirect.OpPos)
			valid = false
		}
		return true
	})
	return valid
}

func outputRedirect(redirect *syntax.Redirect, lang syntax.LangVariant) bool {
	if redirect.N != nil {
		fd := strings.TrimLeft(redirect.N.Value, "0")
		if fd != "1" && fd != "2" {
			return false
		}
	}
	switch redirect.Op {
	case syntax.RdrOut, syntax.AppOut, syntax.RdrClob, syntax.AppClob,
		syntax.RdrAll, syntax.RdrAllClob, syntax.AppAll, syntax.AppAllClob:
		return true
	case syntax.RdrInOut:
		return redirect.N != nil
	case syntax.DplOut:
		return redirect.N == nil && (lang == syntax.LangBash || lang == syntax.LangBats || lang == syntax.LangZsh)
	}
	return false
}

func nullDestination(word *syntax.Word) bool {
	for i, part := range word.Parts {
		switch part := part.(type) {
		case *syntax.Lit:
			if i == 0 && strings.HasPrefix(part.Value, "~") {
				return false
			}
		case *syntax.SglQuoted:
		case *syntax.DblQuoted:
			if part.Dollar {
				return false
			}
			for _, child := range part.Parts {
				if _, ok := child.(*syntax.Lit); !ok {
					return false
				}
			}
		default:
			return false
		}
	}
	value, err := expand.Literal(nil, word)
	return err == nil && value == "/dev/null"
}
