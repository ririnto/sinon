package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.ElementType
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.replaceTextWith

/**
 * Requires exactly one blank line between sibling Kotest tests and lifecycle hooks.
 *
 * The rule applies only inside directly imported StringSpec and FunSpec scopes and leaves unproven lambdas, comments, and same-line registrations unchanged.
 */
class KotestSiblingSpacing :
    RuleV2(
        ruleId = RuleId("harness:kotest-sibling-spacing"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        val newlineCount = node.text.count { character -> character == '\n' }
        if (with(ElementType) { node.elementType == WHITE_SPACE } &&
            newlineCount != 0 &&
            newlineCount != 2 &&
            KotestRegistrations.isRegistrationSeparator(node)
        ) {
            emit(
                node.startOffset,
                "use exactly one blank line between sibling Kotest tests and lifecycle hooks"
            ) {
                node.replaceTextWith("\n\n${node.text.substringAfterLast('\n')}")
            }
        }
    }
}
