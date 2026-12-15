package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.replaceWith
import org.jetbrains.kotlin.psi.KtClassBody
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtObjectDeclaration
import org.jetbrains.kotlin.psi.KtProperty
import org.jetbrains.kotlin.psi.KtPsiFactory
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid

/**
 * Flags Kotlin class, object, companion object, and top-level properties without explicit type declarations.
 */
class ExplicitPropertyType :
    RuleV2(
        ruleId = RuleId("harness:explicit-property-type"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtFile)?.accept(PropertyTypeVisitor())
    }

    private inner class PropertyTypeVisitor : KtTreeVisitorVoid() {
        override fun visitProperty(property: KtProperty) {
            super.visitProperty(property)
            if (!property.isLocal && (property.parent is KtClassBody || property.parent is KtFile) && property.typeReference === null) {
                val typeName =
                    property.initializer?.let { initializer ->
                        with(LiteralTypeInference) { initializer.inferLiteralType() }
                    }
                val message = "declare an explicit type on ${
                    when {
                        property.parent is KtFile -> "top-level property"
                        (property.parent?.parent as? KtObjectDeclaration)?.isCompanion() == true -> "companion object property"
                        else -> "member property"
                    }
                } `${property.name ?: "property"}`"
                if (typeName !== null) {
                    emit(property.textOffset, message) {
                        val nameIdentifier = property.nameIdentifier
                        if (nameIdentifier !== null) {
                            property.text.run {
                                val nameEnd = (nameIdentifier.node.startOffset - property.node.startOffset) + nameIdentifier.text.length
                                property.node.replaceWith(
                                    KtPsiFactory
                                        .contextual(
                                            property,
                                            false
                                        ).createProperty(substring(0, nameEnd) + ": $typeName" + substring(nameEnd))
                                        .node
                                )
                            }
                        }
                    }
                } else {
                    emit(property.textOffset, message)
                }
            }
        }
    }
}
