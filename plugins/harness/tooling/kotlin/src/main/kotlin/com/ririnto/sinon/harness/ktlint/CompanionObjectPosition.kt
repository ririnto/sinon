package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.psi.KtClassOrObject
import org.jetbrains.kotlin.psi.KtEnumEntry
import org.jetbrains.kotlin.psi.KtObjectDeclaration

/**
 * Flags companion objects that are not the first non-enum-entry declaration in their class or object body.
 */
class CompanionObjectPosition :
    RuleV2(
        ruleId = RuleId("harness:companion-object-position"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtClassOrObject)
            ?.declarations
            ?.filterNot { declaration -> declaration is KtEnumEntry }
            ?.let { declarations ->
                declarations
                    .filterIsInstance<KtObjectDeclaration>()
                    .filter(KtObjectDeclaration::isCompanion)
                    .filter { declaration -> declarations.firstOrNull() != declaration }
                    .forEach { declaration ->
                        emit(
                            declaration.textOffset,
                            "place the companion object before other class members"
                        )
                    }
            }
    }
}
