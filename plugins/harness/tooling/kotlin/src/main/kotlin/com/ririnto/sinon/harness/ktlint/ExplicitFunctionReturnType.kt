package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import com.intellij.psi.PsiElement
import io.github.ktlint.core.rule.engine.core.api.ElementType
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.replaceWith
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.KtConstantExpression
import org.jetbrains.kotlin.psi.KtDeclaration
import org.jetbrains.kotlin.psi.KtDotQualifiedExpression
import org.jetbrains.kotlin.psi.KtExpression
import org.jetbrains.kotlin.psi.KtNameReferenceExpression
import org.jetbrains.kotlin.psi.KtNamedFunction
import org.jetbrains.kotlin.psi.KtPsiFactory
import org.jetbrains.kotlin.psi.KtStringTemplateExpression
import org.jetbrains.kotlin.psi.KtTypeReference
import org.jetbrains.kotlin.psi.KtUserType

/**
 * Flags named functions with missing or redundant return type declarations.
 *
 * Expression-bodied functions must declare their return type so the signature stays stable when the body changes, unless the body evaluates to `Unit`.
 * Explicit `: Unit` annotations are redundant and flagged for removal, except on an expression body that is not a `Unit` literal, where the annotation is load-bearing.
 *
 * `Unit` return types are intentionally omitted.
 */
class ExplicitFunctionReturnType :
    RuleV2(
        ruleId = RuleId("harness:explicit-function-return-type"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        if (node.elementType == ElementType.FUN) {
            (node.psi as? KtNamedFunction)?.let { function ->
                function.name?.let { functionName ->
                    when (val typeReference = function.typeReference) {
                        null -> {
                            if (!function.hasBlockBody()) {
                                val body = function.bodyExpression
                                if (body !== null &&
                                    (body is KtStringTemplateExpression || body is KtConstantExpression || !body.isUnitExpression())
                                ) {
                                    val modifierList = function.modifierList
                                    val typeName =
                                        when {
                                            modifierList?.hasModifier(KtTokens.OVERRIDE_KEYWORD) == true ||
                                                modifierList?.hasModifier(KtTokens.EXTERNAL_KEYWORD) == true ||
                                                modifierList?.hasModifier(KtTokens.SUSPEND_KEYWORD) == true ||
                                                generateSequence(function.parent, PsiElement::getParent)
                                                    .filterIsInstance<KtDeclaration>()
                                                    .any { declaration ->
                                                        declaration.modifierList?.hasModifier(KtTokens.EXPECT_KEYWORD) == true
                                                    } -> {
                                                null
                                            }

                                            else -> {
                                                with(LiteralTypeInference) { body.inferLiteralType() }
                                            }
                                        }
                                    val message = "declare an explicit return type on named function `$functionName`"
                                    if (typeName !== null) {
                                        emit(function.nameIdentifier?.textOffset ?: function.textOffset, message) {
                                            val eqNode = function.node.findChildByType(KtTokens.EQ)
                                            if (eqNode !== null) {
                                                function.text.run {
                                                    val eqIndex = eqNode.startOffset - function.node.startOffset
                                                    function.node.replaceWith(
                                                        KtPsiFactory
                                                            .contextual(function, false)
                                                            .createFunction(
                                                                "${substring(
                                                                    0,
                                                                    findInsertionPosition(eqIndex)
                                                                )}: $typeName ${substring(eqIndex)}"
                                                            ).node
                                                    )
                                                }
                                            }
                                        }
                                    } else {
                                        emit(function.nameIdentifier?.textOffset ?: function.textOffset, message)
                                    }
                                }
                            }
                        }

                        else -> {
                            if (typeReference.isUnitTypeReference() &&
                                !function.declaresUnitOnNonLiteralExpressionBody()
                            ) {
                                emit(
                                    typeReference.textOffset,
                                    "omit the redundant `Unit` return type on named function `$functionName`"
                                ) {
                                    val functionNode = function.node
                                    val nodesToRemove = typeReference.node.collectNodesThroughColon()
                                    val whitespaceNodes = nodesToRemove.lastOrNull()?.treePrev.collectWhitespaceNodes()
                                    nodesToRemove.asReversed().forEach { node -> functionNode.removeChild(node) }
                                    whitespaceNodes
                                        .asReversed()
                                        .forEach { node -> functionNode.removeChild(node) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private tailrec fun ASTNode?.collectNodesThroughColon(collected: List<ASTNode> = emptyList()): List<ASTNode> =
        when {
            this === null -> collected
            elementType == KtTokens.COLON -> collected + this
            else -> treePrev.collectNodesThroughColon(collected + this)
        }

    private tailrec fun ASTNode?.collectWhitespaceNodes(collected: List<ASTNode> = emptyList()): List<ASTNode> =
        when {
            this === null -> {
                collected
            }

            text.all(Char::isWhitespace) -> {
                treePrev.collectWhitespaceNodes(collected + this)
            }

            else -> {
                collected
            }
        }

    private tailrec fun String.findInsertionPosition(position: Int): Int =
        when (0 < position && this[position - 1].isWhitespace()) {
            true -> findInsertionPosition(position - 1)
            else -> position
        }

    private fun KtNamedFunction.declaresUnitOnNonLiteralExpressionBody(): Boolean =
        !hasBlockBody() && bodyExpression?.isUnitExpression() == false

    private fun KtExpression.isUnitExpression(): Boolean =
        when (this) {
            is KtNameReferenceExpression -> {
                getReferencedName() == "Unit"
            }

            is KtDotQualifiedExpression -> {
                val receiver = receiverExpression
                val selector = selectorExpression
                receiver is KtNameReferenceExpression &&
                    receiver.getReferencedName() == "kotlin" &&
                    selector is KtNameReferenceExpression &&
                    selector.getReferencedName() == "Unit"
            }

            else -> {
                false
            }
        }

    private fun KtTypeReference.isUnitTypeReference(): Boolean {
        val userType = typeElement as? KtUserType
        val referenceExpression = userType?.referenceExpression
        val qualifier = userType?.qualifier
        return when {
            referenceExpression !is KtNameReferenceExpression -> {
                false
            }

            referenceExpression.getReferencedName() != "Unit" -> {
                false
            }

            qualifier === null -> {
                !KotlinLexicalScope.isDeclared("Unit", referenceExpression)
            }

            else -> {
                val qualifierReferenceExpression = qualifier.referenceExpression
                qualifier.qualifier === null &&
                    qualifierReferenceExpression is KtNameReferenceExpression &&
                    qualifierReferenceExpression.getReferencedName() == "kotlin"
            }
        }
    }
}
