package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.psi.KtBlockExpression
import org.jetbrains.kotlin.psi.KtDotQualifiedExpression
import org.jetbrains.kotlin.psi.KtExpression
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtIfExpression
import org.jetbrains.kotlin.psi.KtNameReferenceExpression
import org.jetbrains.kotlin.psi.KtParenthesizedExpression
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid
import org.jetbrains.kotlin.psi.KtWhenExpression

/**
 * Flags explicit `Unit` results in when entries and if/else branches.
 */
class ExplicitUnitBranch :
    RuleV2(
        ruleId = RuleId("harness:explicit-unit-branch"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtFile)?.accept(ExplicitUnitBranchVisitor())
    }

    private inner class ExplicitUnitBranchVisitor : KtTreeVisitorVoid() {
        override fun visitWhenExpression(expression: KtWhenExpression) {
            super.visitWhenExpression(expression)
            expression.entries.forEach { entry ->
                entry.expression?.reportIfExplicitUnit()
            }
        }

        override fun visitIfExpression(expression: KtIfExpression) {
            super.visitIfExpression(expression)
            expression.then?.reportIfExplicitUnit()
            expression.`else`
                ?.takeUnless { branch -> branch is KtIfExpression }
                ?.reportIfExplicitUnit()
        }

        private fun KtExpression.reportIfExplicitUnit() {
            if (isExplicitUnitBranch()) {
                emit(textOffset, "explicit Unit branch result is forbidden")
            }
        }

        private fun KtExpression.isExplicitUnitBranch(): Boolean =
            when (this) {
                is KtParenthesizedExpression -> {
                    expression?.isExplicitUnitBranch() == true
                }

                is KtBlockExpression -> {
                    statements.lastOrNull()?.isExplicitUnitBranch() == true
                }

                is KtNameReferenceExpression -> {
                    getReferencedName() == "Unit"
                }

                is KtDotQualifiedExpression -> {
                    (receiverExpression as? KtNameReferenceExpression)?.getReferencedName() == "kotlin" &&
                        (selectorExpression as? KtNameReferenceExpression)?.getReferencedName() == "Unit"
                }

                else -> {
                    false
                }
            }
    }
}
