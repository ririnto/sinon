package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.replaceWith
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.KtBlockExpression
import org.jetbrains.kotlin.psi.KtDoWhileExpression
import org.jetbrains.kotlin.psi.KtExpression
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtForExpression
import org.jetbrains.kotlin.psi.KtIfExpression
import org.jetbrains.kotlin.psi.KtPsiFactory
import org.jetbrains.kotlin.psi.KtStringTemplateExpression
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid
import org.jetbrains.kotlin.psi.KtWhileExpression
import org.jetbrains.kotlin.psi.psiUtil.collectDescendantsOfType

/**
 * Requires braces around every control-flow branch and loop body.
 *
 * The rule avoids changing multiline raw-string expressions because their indentation and trailing newline are value-bearing.
 */
class ControlFlowBraces :
    RuleV2(
        ruleId = RuleId("harness:control-flow-braces"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtFile)?.accept(ControlFlowBracesVisitor())
    }

    private inner class ControlFlowBracesVisitor : KtTreeVisitorVoid() {
        override fun visitIfExpression(expression: KtIfExpression) {
            expression.`else`
                ?.takeIf { branch -> branch !is KtBlockExpression }
                ?.takeIf { branch -> branch !is KtIfExpression }
                ?.let { branch -> wrap(branch, "else") }
            expression.then
                ?.takeIf { branch -> branch !is KtBlockExpression }
                ?.let { branch -> wrap(branch, "if") }
            super.visitIfExpression(expression)
        }

        override fun visitForExpression(expression: KtForExpression) {
            expression.body
                ?.takeIf { body -> body !is KtBlockExpression }
                ?.let { body -> wrap(body, "for") }
            super.visitForExpression(expression)
        }

        override fun visitWhileExpression(expression: KtWhileExpression) {
            expression.body
                ?.takeIf { body -> body !is KtBlockExpression }
                ?.let { body -> wrap(body, "while") }
            super.visitWhileExpression(expression)
        }

        override fun visitDoWhileExpression(expression: KtDoWhileExpression) {
            expression.body
                ?.takeIf { body -> body !is KtBlockExpression }
                ?.let { body -> wrap(body, "do-while") }
            super.visitDoWhileExpression(expression)
        }

        private fun wrap(
            expression: KtExpression,
            keyword: String
        ) {
            val canAutocorrect = !containsMultilineRawString(expression)
            val kind =
                when (keyword) {
                    "if", "else" -> "branch"
                    else -> "body"
                }
            val message = "wrap the `$keyword` $kind in `{ ... }`"
            if (!canAutocorrect) {
                emit(expression.textOffset, message)
            } else {
                emit(expression.textOffset, message) {
                    expression.node.replaceWith(blockNode(expression))
                }
            }
        }

        private fun blockNode(expression: KtExpression): ASTNode {
            val lineIndentation =
                expression.containingFile.text
                    .substring(
                        expression.containingFile.text.lastIndexOf('\n', expression.textOffset - 1) + 1,
                        expression.textOffset
                    ).takeWhile { character -> character == ' ' || character == '\t' }
            val factory = KtPsiFactory.contextual(expression, false)
            return factory
                .createBlock(
                    "$lineIndentation    ${expression.text}"
                ).node
                .also { node ->
                    lineIndentation.takeIf(String::isNotEmpty)?.let { indentation ->
                        node.addChild(
                            factory.createWhiteSpace(indentation).node,
                            checkNotNull(node.findChildByType(KtTokens.RBRACE))
                        )
                    }
                }
        }

        private fun containsMultilineRawString(expression: KtExpression): Boolean =
            (
                listOfNotNull(expression as? KtStringTemplateExpression) +
                    expression.collectDescendantsOfType<KtStringTemplateExpression>()
            ).any { template ->
                template.node.findChildByType(KtTokens.OPEN_QUOTE)?.text == "\"\"\"" &&
                    template.text.contains('\n')
            }
    }
}
