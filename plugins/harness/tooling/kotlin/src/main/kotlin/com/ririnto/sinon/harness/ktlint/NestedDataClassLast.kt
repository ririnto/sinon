package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.psi.KtClass
import org.jetbrains.kotlin.psi.KtClassOrObject

/**
 * Flags nested data classes that are not placed at the bottom of their enclosing class.
 *
 * Keep value models together after behavior so the reader sees operations first.
 */
class NestedDataClassLast :
    RuleV2(
        ruleId = RuleId("harness:nested-data-class-last"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        val owner = node.psi as? KtClassOrObject ?: return
        if (owner !is KtClass || !owner.isEnum()) {
            val members = owner.declarations
            val lastOtherMember = members.indexOfLast { member -> member !is KtClass || !member.isData() }
            members.forEachIndexed { index, member ->
                if (index < lastOtherMember && member is KtClass && member.isData()) {
                    emit(
                        member.textOffset,
                        "move the nested data class `${member.name ?: "data class"}` to the bottom of its enclosing class"
                    )
                }
            }
        }
    }
}
