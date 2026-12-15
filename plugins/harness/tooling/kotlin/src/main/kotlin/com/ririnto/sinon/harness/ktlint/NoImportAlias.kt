package com.ririnto.sinon.harness.ktlint

import com.intellij.lang.ASTNode
import io.github.ktlint.core.rule.engine.core.api.RuleId
import io.github.ktlint.core.rule.engine.core.api.RuleV2
import io.github.ktlint.core.rule.engine.core.api.RuleV2.About
import org.jetbrains.kotlin.psi.KtImportAlias
import org.jetbrains.kotlin.psi.KtImportDirective
import org.jetbrains.kotlin.psi.psiUtil.getChildOfType

/**
 * Flags `import ... as Foo` directives where the alias text matches the imported simple name (e.g. `import a.Foo as Foo`).
 *
 * The alias is redundant and should be removed.
 * Collision detection across same-package declarations or sibling imports is intentionally omitted because a single-file rule cannot reliably resolve same-package symbols that are reachable without an explicit import.
 */
class NoImportAlias :
    RuleV2(
        ruleId = RuleId("harness:no-import-alias"),
        about = About()
    ) {
    override fun beforeVisitChildNodes(node: ASTNode) {
        (node.psi as? KtImportDirective)?.let { directive ->
            directive.aliasName?.let { text ->
                directive.importedFqName?.shortName()?.asString()?.let { name ->
                    directive.getChildOfType<KtImportAlias>()?.let { alias ->
                        if (text == name) {
                            emit(
                                alias.textOffset,
                                "remove the import alias `$text` that duplicates the imported simple name"
                            )
                        }
                    }
                }
            }
        }
    }
}
