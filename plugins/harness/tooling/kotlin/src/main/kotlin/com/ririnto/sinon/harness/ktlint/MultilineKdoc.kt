package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.replaceWith
import org.jetbrains.kotlin.kdoc.psi.api.KDoc
import org.jetbrains.kotlin.psi.KtDeclaration
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtPsiFactory
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid

/**
 * Requires KDoc comments to use the multiline form.
 *
 * Delimiters occupy separate lines without changing the documented text.
 */
class MultilineKdoc :
    RuleV2(
        ruleId = RuleId("harness:multiline-kdoc"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KDoc)?.let { comment ->
            var reported = false
            comment.text.forEachIndexed { index, character ->
                if (character == '\n' || character == '\r') {
                    reported = false
                } else if (!reported && character in '\u2500'..'\u257F') {
                    emit(comment.textOffset + index, "use ASCII tree markers in KDoc")
                    reported = true
                }
            }
        }
        (node.psi as? KtFile)?.accept(DocVisitor())
    }

    private inner class DocVisitor : KtTreeVisitorVoid() {
        override fun visitDeclaration(declaration: KtDeclaration) {
            super.visitDeclaration(declaration)
            declaration.docComment?.let { comment ->
                val source = comment.containingFile.text
                if (
                    source.substring(0, comment.textOffset).substringAfterLast('\n').isNotBlank() ||
                    source.substring(comment.textOffset + comment.textLength).substringBefore('\n').isNotBlank()
                ) {
                    emit(comment.textOffset, "put KDoc delimiters on separate source lines")
                } else if (
                    comment.text
                        .lineSequence()
                        .first()
                        .trim() != "/**" ||
                    comment.text
                        .lineSequence()
                        .last()
                        .trim() != "*/"
                ) {
                    val openingDelimiterHasOwnLine = comment.text.substringBefore('\n').trim() == "/**"
                    val documentedLines =
                        comment.text
                            .substring(3, comment.text.length - 2)
                            .trimEnd()
                            .let { text ->
                                when (openingDelimiterHasOwnLine) {
                                    true -> text.trimStart()
                                    false -> text.removePrefix(" ")
                                }
                            }.lines()
                    val canCorrect =
                        (
                            openingDelimiterHasOwnLine ||
                                !documentedLines.first().takeWhile(Char::isWhitespace).contains('\t')
                        ) &&
                            documentedLines
                                .filterIndexed { index, _ -> index != 0 || openingDelimiterHasOwnLine }
                                .all { line -> line.isBlank() || line.trimStart() == "*" || line.trimStart().startsWith("* ") }
                    val message = "use multiline KDoc for this declaration"
                    if (!canCorrect) {
                        emit(comment.textOffset, message)
                    } else {
                        emit(comment.textOffset, message) {
                            comment.node.replaceWith(
                                KtPsiFactory
                                    .contextual(declaration)
                                    .createComment(
                                        """/**
${
                                            documentedLines
                                                .mapIndexed { index, line ->
                                                    when (index == 0 && !openingDelimiterHasOwnLine) {
                                                        true -> line
                                                        false -> line.trimStart().removePrefix("*").removePrefix(" ")
                                                    }
                                                }.joinToString("\n") { line ->
                                                    " *${line.takeIf(String::isNotEmpty)?.let { text ->
                                                        " $text"
                                                    }.orEmpty()}"
                                                }
                                        }
 */"""
                                    ).node
                            )
                        }
                    }
                }
            }
        }
    }
}
