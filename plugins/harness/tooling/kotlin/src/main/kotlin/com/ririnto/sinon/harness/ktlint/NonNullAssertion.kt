package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.ElementType
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.lexer.KtTokens

/**
 * Flags every Kotlin non-null assertion operator (`!!`) without rewriting it.
 *
 * Guard replacements can change the exception type, and syntax alone cannot prove a guard call's identity or return type.
 */
class NonNullAssertion :
    RuleV2(
        ruleId = RuleId("harness:non-null-assertion"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        if (with(ElementType) { node.elementType == OPERATION_REFERENCE } && node.firstChildNode?.elementType == KtTokens.EXCLEXCL) {
            emit(
                node.startOffset,
                "avoid non-null assertion `${KtTokens.EXCLEXCL.value}`; use safe call (${KtTokens.SAFE_ACCESS.value}), " +
                    "Elvis (${KtTokens.ELVIS.value}), or an explicit `requireNotNull` or `checkNotNull` guard"
            )
        }
    }
}
