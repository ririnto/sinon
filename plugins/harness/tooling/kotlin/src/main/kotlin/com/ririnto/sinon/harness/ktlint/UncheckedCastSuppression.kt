package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import com.intellij.psi.PsiElement
import io.github.ktlint.core.rule.engine.core.api.ElementType
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.editorconfig.EditorConfig
import io.github.ktlint.core.rule.engine.core.api.editorconfig.EditorConfigProperty
import org.ec4j.core.model.PropertyType
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.KtAnnotationEntry
import org.jetbrains.kotlin.psi.KtCollectionLiteralExpression
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtLiteralStringTemplateEntry
import org.jetbrains.kotlin.psi.KtStringTemplateExpression
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid
import org.jetbrains.kotlin.psi.ValueArgument

/**
 * Verifies that @Suppress annotations do not use forbidden suppression tokens.
 */
class UncheckedCastSuppression :
    RuleV2(
        ruleId = RuleId("harness:unchecked-cast-suppression"),
        about = About(),
        usesEditorConfigProperties = setOf(FORBIDDEN_SUPPRESSIONS, ALLOWED_SUPPRESSIONS)
    ) {
    companion object {
        /**
         * Names the comma separated suppression tokens that `@Suppress` must not use.
         */
        val FORBIDDEN_SUPPRESSIONS: EditorConfigProperty<String> =
            EditorConfigProperty(
                type =
                    PropertyType(
                        "ktlint_unchecked_cast_suppression_forbidden",
                        "Comma separated forbidden suppression tokens",
                        PropertyType.PropertyValueParser.IDENTITY_VALUE_PARSER
                    ),
                defaultValue = "UNCHECKED_CAST"
            )

        /**
         * Names the comma separated suppression tokens exempted from the forbidden list.
         */
        val ALLOWED_SUPPRESSIONS: EditorConfigProperty<String> =
            EditorConfigProperty(
                type =
                    PropertyType(
                        "ktlint_unchecked_cast_suppression_allowed",
                        "Comma separated allowed suppression tokens",
                        PropertyType.PropertyValueParser.IDENTITY_VALUE_PARSER
                    ),
                defaultValue = ""
            )
    }

    private var forbiddenTokens: Set<String> = emptySet()
    private var allowedTokens: Set<String> = emptySet()

    override fun beforeFirstNode(editorConfig: EditorConfig) {
        forbiddenTokens = editorConfig[FORBIDDEN_SUPPRESSIONS].parseTokens()
        allowedTokens = editorConfig[ALLOWED_SUPPRESSIONS].parseTokens()
    }

    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtFile)?.accept(SuppressAnnotationVisitor(forbiddenTokens - allowedTokens))
    }

    private fun String.parseTokens(): Set<String> = split(",").map(String::trim).filter(String::isNotEmpty).toSet()

    private inner class SuppressAnnotationVisitor(
        private val forbiddenTokens: Set<String>
    ) : KtTreeVisitorVoid() {
        private val castRelatedTokens: Set<String> =
            setOf(
                "UNCHECKED_CAST",
                "USELESS_CAST",
                "CAST_NEVER_SUCCEEDS",
                "UNCHECKED_CAST_IN_SUSPEND"
            )

        override fun visitAnnotationEntry(annotation: KtAnnotationEntry) {
            super.visitAnnotationEntry(annotation)
            val calleeText = annotation.calleeExpression?.text
            if (calleeText == Suppress::class.simpleName || calleeText == "kotlin.${Suppress::class.simpleName}") {
                annotation.suppressedTokens().firstOrNull { token -> token in forbiddenTokens }?.let { detectedToken ->
                    val message =
                        "avoid suppression of forbidden tokens (`${annotation.text}`); refactor to type-safe cast or explicit handling"
                    if (annotation.valueArguments
                            .singleOrNull()
                            ?.getArgumentExpression()
                            ?.let { argument ->
                                (argument as? KtStringTemplateExpression)?.extractStringValue()
                            } == detectedToken &&
                        detectedToken in castRelatedTokens &&
                        annotation.parent?.parent?.let { scopeOwner ->
                            scopeOwner.node.containsCastToken().not()
                        } == true
                    ) {
                        emit(annotation.textOffset, message) {
                            val annotationNode = annotation.node
                            val parent = annotationNode.treeParent
                            val nextSibling = annotationNode.treeNext
                            if (nextSibling !== null &&
                                nextSibling.elementType == ElementType.WHITE_SPACE &&
                                nextSibling.text.contains("\n")
                            ) {
                                parent.removeChild(nextSibling)
                            }
                            parent.removeChild(annotationNode)
                            if (parent.getChildren(null).all { child -> child.elementType == ElementType.WHITE_SPACE }) {
                                val parentParent = parent.treeParent
                                val parentNextSibling = parent.treeNext
                                if (parentNextSibling !== null &&
                                    parentNextSibling.elementType == ElementType.WHITE_SPACE &&
                                    parentNextSibling.text.contains("\n")
                                ) {
                                    parentParent.removeChild(parentNextSibling)
                                }
                                parentParent.removeChild(parent)
                            }
                        }
                    } else {
                        emit(annotation.textOffset, message)
                    }
                }
            }
        }

        private fun KtAnnotationEntry.suppressedTokens(): Set<String> =
            valueArguments
                .mapNotNull(ValueArgument::getArgumentExpression)
                .flatMap { expression ->
                    when (expression) {
                        is KtStringTemplateExpression -> {
                            listOfNotNull(expression.extractStringValue())
                        }

                        is KtCollectionLiteralExpression -> {
                            expression.children
                                .toList()
                                .filterIsInstance<KtStringTemplateExpression>()
                                .mapNotNull { template -> template.extractStringValue() }
                        }

                        else -> {
                            emptyList()
                        }
                    }
                }.toSet()

        private fun ASTNode.containsCastToken(): Boolean =
            elementType == KtTokens.AS_KEYWORD ||
                elementType == KtTokens.AS_SAFE ||
                getChildren(null).any { child -> child.containsCastToken() }

        private fun KtStringTemplateExpression.extractStringValue(): String? =
            entries
                .joinToString("", transform = PsiElement::getText)
                .takeIf { entries.all { entry -> entry is KtLiteralStringTemplateEntry } }
    }
}
