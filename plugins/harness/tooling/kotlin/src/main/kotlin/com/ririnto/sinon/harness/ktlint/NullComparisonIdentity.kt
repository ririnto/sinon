package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.psi.KtBinaryExpression
import org.jetbrains.kotlin.psi.KtConstantExpression
import org.jetbrains.kotlin.psi.KtExpression
import org.jetbrains.kotlin.psi.KtParenthesizedExpression

/**
 * Requires referential equality operators for comparisons with the null literal.
 */
class NullComparisonIdentity :
    RuleV2(
        ruleId = RuleId("harness:null-comparison-identity"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtBinaryExpression)
            ?.takeIf { expression -> expression.comparesNullStructurally() }
            ?.let { expression -> emit(expression.textOffset, "use `===` or `!==` for comparisons with null") }
    }

    private fun KtBinaryExpression.comparesNullStructurally(): Boolean =
        when (operationReference.text) {
            "==", "!=" -> left.isNullLiteral() || right.isNullLiteral()
            else -> false
        }

    private fun KtExpression?.isNullLiteral(): Boolean =
        when (this) {
            is KtConstantExpression -> text == "null"
            is KtParenthesizedExpression -> expression.isNullLiteral()
            else -> false
        }
}
