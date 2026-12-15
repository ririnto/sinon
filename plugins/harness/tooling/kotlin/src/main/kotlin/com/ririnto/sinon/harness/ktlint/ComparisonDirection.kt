package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.KtBinaryExpression
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid

/**
 * Flags comparison operators `>` and `>=`.
 *
 * Prefer `<` and `<=` with the operands swapped so the smaller value stays on the left (e.g. `a > b` -> `b < a`, `a >= b` -> `b <= a`).
 * This rule is diagnostic-only because operand swapping is not generally equivalent for asymmetric or custom `Comparable` implementations.
 */
class ComparisonDirection :
    RuleV2(
        ruleId = RuleId("harness:comparison-direction"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtFile)?.accept(ComparisonVisitor())
    }

    private inner class ComparisonVisitor : KtTreeVisitorVoid() {
        override fun visitBinaryExpression(expression: KtBinaryExpression) {
            super.visitBinaryExpression(expression)
            when (expression.operationToken) {
                KtTokens.GT -> {
                    emit(
                        expression.operationReference.textOffset,
                        "avoid `>` in comparisons; prefer `<` with operands swapped"
                    )
                }

                KtTokens.GTEQ -> {
                    emit(
                        expression.operationReference.textOffset,
                        "avoid `>=` in comparisons; prefer `<=` with operands swapped"
                    )
                }
            }
        }
    }
}
