package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.isWhiteSpace
import io.github.ktlint.core.rule.engine.core.api.nextLeaf
import io.github.ktlint.core.rule.engine.core.api.prevLeaf
import org.jetbrains.kotlin.lexer.KtTokens

/**
 * Forbids ordinary line and block comments throughout Kotlin source.
 *
 * KDoc and shebangs are outside this rule's token set.
 * Required formatter directives, suppressions, and notices remain allowed.
 */
class NoLineComment :
    RuleV2(
        ruleId = RuleId("harness:no-line-comment"),
        about = About()
    ) {
    private companion object {
        const val FORMATTER_DIRECTIVE_PREFIX: String = "@formatter:"
        const val STANDALONE_CHANGE_NOTICE: String = "This file was modified, changes are documented."
        val APACHE_COPYRIGHT_LINE: Regex = """Copyright(?: \(c\))? +[0-9]{4}(?:[,-] *[0-9]{4})* +\S.*""".toRegex(RegexOption.IGNORE_CASE)
    }

    override fun beforeVisitChildNodes(node: ASTNode) {
        if ((node.elementType == KtTokens.EOL_COMMENT || node.elementType == KtTokens.BLOCK_COMMENT) &&
            !node.isRequiredComment()
        ) {
            emit(
                node.psi.textOffset,
                "Keep required notices and tool directives. Remove ordinary line and block comments."
            )
        }
    }

    private fun ASTNode.isRequiredComment(): Boolean =
        text
            .removePrefix("//")
            .removePrefix("/*")
            .trimStart()
            .let { value ->
                value.startsWith(FORMATTER_DIRECTIVE_PREFIX) ||
                    """^(?:ktlint|noinspection)\b|^!?\s*\*?\s*(?:@license\b|@preserve\b|SPDX-License-Identifier:|\bcopyright\b)"""
                        .toRegex(
                            RegexOption.IGNORE_CASE
                        ).containsMatchIn(value) ||
                    isOpeningApacheNotice(value)
            }

    private fun ASTNode.isOpeningApacheNotice(value: String): Boolean {
        val isBlock = elementType == KtTokens.BLOCK_COMMENT
        val notice =
            if (isBlock) {
                value.removeSuffix("*/")
            } else {
                value
            }
        val isStandaloneNotice =
            notice.trim().equals(STANDALONE_CHANGE_NOTICE, ignoreCase = true) && '\n' !in text && '\r' !in text
        if ((!isStandaloneNotice && !isBlock) ||
            prevLeaf { leaf -> 0 < leaf.textLength && !leaf.isWhiteSpace && leaf.elementType != KtTokens.SHEBANG_COMMENT } !== null
        ) {
            return false
        }
        return if (isStandaloneNotice) {
            nextLeaf { leaf -> 0 < leaf.textLength && !leaf.isWhiteSpace }
                ?.takeIf { leaf -> leaf.elementType == KtTokens.BLOCK_COMMENT }
                ?.text
                ?.removePrefix("/*")
                ?.let(::hasApacheLicenseHeader) == true
        } else {
            hasApacheLicenseHeader(value)
        }
    }

    private fun hasApacheLicenseHeader(value: String): Boolean {
        if ("/*" in value) {
            return false
        }
        val lines = value.removeSuffix("*/").lineSequence().map { line -> line.trimStart().removePrefix("*").trim() }
        return lines.any(APACHE_COPYRIGHT_LINE::matches) &&
            lines.any { line -> line == """Licensed under the Apache License, Version 2.0 (the "License");""" }
    }
}
