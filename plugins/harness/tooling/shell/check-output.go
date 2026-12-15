package main

import (
	"bytes"
	"fmt"
	"os"
	"path"
	"strings"

	"mvdan.cc/sh/v3/expand"
	"mvdan.cc/sh/v3/fileutil"
	"mvdan.cc/sh/v3/syntax"
)

const nullDevice = "/dev/null"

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
	tree, err := syntax.NewParser(syntax.Variant(lang)).Parse(bytes.NewReader(source), file)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return false
	}
	valid := true
	report := func(pos syntax.Pos, source string) {
		fmt.Fprintf(os.Stderr, "%s:%s: %s discards output. Send it to a file or keep it visible.\n", file, pos, source)
		valid = false
	}
	syntax.Walk(tree, func(node syntax.Node) bool {
		switch node := node.(type) {
		case *syntax.Redirect:
			if outputRedirect(node, lang) && literalWord(node.Word) == nullDevice {
				report(node.OpPos, "Shell redirection")
			}
		case *syntax.CallExpr:
			for _, position := range curlDiscards(node.Args) {
				report(position, "curl option")
			}
		}
		return true
	})
	return valid
}

func outputRedirect(redirect *syntax.Redirect, lang syntax.LangVariant) bool {
	switch redirect.Op {
	case syntax.RdrOut, syntax.AppOut, syntax.RdrClob, syntax.AppClob,
		syntax.RdrAll, syntax.RdrAllClob, syntax.AppAll, syntax.AppAllClob:
		return true
	case syntax.DplOut:
		return redirect.N == nil && (lang == syntax.LangBash || lang == syntax.LangBats || lang == syntax.LangZsh)
	}
	return false
}

func literalWord(word *syntax.Word) string {
	for i, part := range word.Parts {
		switch part := part.(type) {
		case *syntax.Lit:
			if i == 0 && strings.HasPrefix(part.Value, "~") {
				return ""
			}
			if strings.ContainsAny(part.Value, "*?[{") {
				return ""
			}
		case *syntax.SglQuoted:
		case *syntax.DblQuoted:
			if part.Dollar {
				return ""
			}
			for _, child := range part.Parts {
				if _, ok := child.(*syntax.Lit); !ok {
					return ""
				}
			}
		default:
			return ""
		}
	}
	value, err := expand.Literal(nil, word)
	if err != nil {
		return ""
	}
	return value
}

func curlDiscards(args []*syntax.Word) []syntax.Pos {
	if len(args) == 0 {
		return nil
	}
	if _, command := path.Split(literalWord(args[0])); command != "curl" {
		return nil
	}
	var positions []syntax.Pos
	for i := 1; i < len(args); i++ {
		option := literalWord(args[i])
		if option == "--" {
			break
		}
		position := args[i].Pos()
		if option == "--out-null" {
			positions = append(positions, position)
			continue
		}
		name, value, attached := strings.Cut(option, "=")
		if strings.HasPrefix(option, "--") {
			if !curlLongTakesValue(name) {
				continue
			}
		} else {
			if !strings.HasPrefix(option, "-") {
				continue
			}
			short := strings.TrimLeft(option[1:], "#012346:BGIJLMNORSVZafgijklnpqsv")
			if len(short) == 0 || !strings.ContainsRune("ACDEFHKPQTUXYbcdehmortuwxyz", rune(short[0])) {
				continue
			}
			name, value, attached = short[:1], short[1:], len(short) > 1
		}
		if !attached && i+1 < len(args) {
			i++
			value = literalWord(args[i])
		}
		switch name {
		case "o", "D", "--output", "--stderr", "--dump-header":
			if value == nullDevice {
				positions = append(positions, position)
			}
		}
	}
	return positions
}

func curlLongTakesValue(option string) bool {
	switch strings.TrimPrefix(strings.TrimPrefix(option, "--"), "expand-") {
	case "abstract-unix-socket", "alt-svc", "aws-sigv4", "cacert", "capath", "cert", "cert-type",
		"ciphers", "config", "connect-timeout", "connect-to", "continue-at", "cookie", "cookie-jar",
		"create-file-mode", "crlfile", "curves", "data", "data-ascii", "data-binary", "data-raw",
		"data-urlencode", "delegation", "dns-interface", "dns-ipv4-addr", "dns-ipv6-addr", "dns-servers",
		"doh-url", "dump-header", "ech", "egd-file", "engine", "etag-compare", "etag-save",
		"expect100-timeout", "form", "form-string", "ftp-account", "ftp-alternative-to-user", "ftp-method",
		"ftp-port", "ftp-ssl-ccc-mode", "haproxy-clientip", "happy-eyeballs-timeout-ms", "header", "help",
		"hostpubmd5", "hostpubsha256", "hsts", "interface", "ip-tos", "ipfs-gateway", "json", "keepalive-cnt",
		"keepalive-time", "key", "key-type", "krb", "krb4", "libcurl", "limit-rate", "local-port", "login-options",
		"mail-auth", "mail-from", "mail-rcpt", "max-filesize", "max-redirs", "max-time", "netrc-file",
		"noproxy", "oauth2-bearer", "output", "output-dir", "parallel-max", "parallel-max-host", "pass", "pinnedpubkey", "preproxy",
		"proto", "proto-default", "proto-redir", "proxy", "proxy-cacert", "proxy-capath", "proxy-cert",
		"proxy-cert-type", "proxy-ciphers", "proxy-crlfile", "proxy-header", "proxy-key", "proxy-key-type",
		"proxy-pass", "proxy-pinnedpubkey", "proxy-service-name", "proxy-tls13-ciphers", "proxy-tlsauthtype",
		"proxy-tlspassword", "proxy-tlsuser", "proxy-user", "proxy1.0", "pubkey", "quote", "random-file",
		"range", "rate", "referer", "request", "request-target", "resolve", "retry", "retry-delay",
		"retry-max-time", "sasl-authzid", "service-name", "sigalgs", "socks4", "socks4a", "socks5",
		"socks5-gssapi-service", "socks5-hostname", "speed-limit", "speed-time", "ssl-sessions", "stderr",
		"telnet-option", "tftp-blksize", "time-cond", "tls-max", "tls13-ciphers", "tlsauthtype", "tlspassword",
		"tlsuser", "trace", "trace-ascii", "trace-config", "unix-socket", "upload-file", "upload-flags",
		"url", "url-query", "user", "user-agent", "variable", "vlan-priority", "write-out":
		return true
	}
	return false
}
