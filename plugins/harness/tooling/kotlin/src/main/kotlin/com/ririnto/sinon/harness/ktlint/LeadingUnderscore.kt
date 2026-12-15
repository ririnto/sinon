package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import com.intellij.psi.util.PsiTreeUtil
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import io.github.ktlint.core.rule.engine.core.api.replaceTextWith
import org.jetbrains.kotlin.lexer.KtTokens
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtClass
import org.jetbrains.kotlin.psi.KtClassOrObject
import org.jetbrains.kotlin.psi.KtFile
import org.jetbrains.kotlin.psi.KtLambdaExpression
import org.jetbrains.kotlin.psi.KtNameReferenceExpression
import org.jetbrains.kotlin.psi.KtNamedDeclaration
import org.jetbrains.kotlin.psi.KtNamedFunction
import org.jetbrains.kotlin.psi.KtParameter
import org.jetbrains.kotlin.psi.KtTreeVisitorVoid

/**
 * Flags leading underscores in Kotlin declarations, including parameters.
 */
class LeadingUnderscore :
    RuleV2(
        ruleId = RuleId("harness:leading-underscore"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtFile)?.accept(LeadingUnderscoreVisitor())
    }

    private inner class LeadingUnderscoreVisitor : KtTreeVisitorVoid() {
        override fun visitNamedDeclaration(declaration: KtNamedDeclaration) {
            super.visitNamedDeclaration(declaration)
            declaration.name?.let { name ->
                if (
                    name.isForbidden() &&
                    !declaration.isOverrideOrInterfaceDeclaration()
                ) {
                    val canBeAutoCorrected =
                        (declaration as? KtParameter)?.let { parameter ->
                            PsiTreeUtil.getParentOfType(parameter, KtNamedFunction::class.java)?.let { function ->
                                function.valueParameters.none { functionParameter -> functionParameter === parameter } &&
                                    parameter.canAutocorrectWithoutSibling(function) &&
                                    function.valueParameters.none { sibling ->
                                        sibling != parameter &&
                                            sibling.name.orEmpty().isForbidden() &&
                                            sibling.canAutocorrectWithoutSibling(function)
                                    }
                            }
                        } ?: false
                    val message = "remove the leading underscore from declaration `$name`"
                    if (canBeAutoCorrected) {
                        emit(declaration.textOffset, message) {
                            declaration.nameIdentifier?.node?.replaceTextWith("_")
                        }
                    } else {
                        emit(declaration.textOffset, message)
                    }
                }
            }
        }

        private fun KtNamedDeclaration.isOverrideOrInterfaceDeclaration(): Boolean =
            modifierList?.let { modifiers ->
                modifiers.hasModifier(KtTokens.OVERRIDE_KEYWORD) ||
                    modifiers.hasModifier(KtTokens.OPEN_KEYWORD) ||
                    modifiers.hasModifier(KtTokens.ABSTRACT_KEYWORD)
            } == true ||
                PsiTreeUtil.getParentOfType(this, KtNamedFunction::class.java)?.let { function ->
                    function.modifierList?.let { modifiers ->
                        modifiers.hasModifier(KtTokens.OVERRIDE_KEYWORD) ||
                            modifiers.hasModifier(KtTokens.OPEN_KEYWORD) ||
                            modifiers.hasModifier(KtTokens.ABSTRACT_KEYWORD)
                    }
                } == true ||
                (PsiTreeUtil.getParentOfType(this, KtClassOrObject::class.java) as? KtClass)
                    ?.isInterface() == true

        private fun KtParameter.canAutocorrectWithoutSibling(function: KtNamedFunction): Boolean {
            val lambdaExpression = PsiTreeUtil.getParentOfType(this, KtLambdaExpression::class.java) ?: return false
            val name = name ?: return false
            val modifiers = function.modifierList
            return lambdaExpression.valueParameters.any { lambdaParameter -> lambdaParameter === this } &&
                annotationEntries.isEmpty() &&
                !hasValOrVar() &&
                modifiers?.hasModifier(KtTokens.PRIVATE_KEYWORD) == true &&
                !modifiers.hasModifier(KtTokens.OVERRIDE_KEYWORD) &&
                !modifiers.hasModifier(KtTokens.OPEN_KEYWORD) &&
                !modifiers.hasModifier(KtTokens.EXTERNAL_KEYWORD) &&
                !modifiers.hasModifier(KtTokens.EXPECT_KEYWORD) &&
                PsiTreeUtil
                    .findChildrenOfType(lambdaExpression, KtNameReferenceExpression::class.java)
                    .none { reference -> reference.getReferencedName() == name } &&
                PsiTreeUtil
                    .findChildrenOfType(containingFile, KtCallExpression::class.java)
                    .none { call ->
                        (call.calleeExpression as? KtNameReferenceExpression)?.getReferencedName() == function.name &&
                            call.valueArguments.any { argument -> argument.getArgumentName()?.asName?.asString() == name }
                    } &&
                PsiTreeUtil
                    .findChildrenOfType(function, KtNameReferenceExpression::class.java)
                    .none { reference -> reference.getReferencedName() == this.name }
        }

        private fun String.isForbidden(): Boolean = startsWith("_") && this != "_"
    }
}
