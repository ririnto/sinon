package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.rule.engine.api.Code
import io.github.ktlint.core.rule.engine.api.EditorConfigOverride
import io.github.ktlint.core.rule.engine.api.KtLintRuleEngine
import io.github.ktlint.core.rule.engine.api.LintError
import io.github.ktlint.core.rule.engine.core.api.AutocorrectDecision
import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider
import io.github.ktlint.core.rule.engine.core.api.editorconfig.EXPERIMENTAL_RULES_EXECUTION_PROPERTY
import io.github.ktlint.core.rule.engine.core.api.editorconfig.RuleExecution
import io.github.ktlint.core.rule.engine.core.api.editorconfig.createRuleSetExecutionEditorConfigProperty
import java.nio.file.Path

internal object KtLintRuleTestEngine {
    fun execute(
        ruleProvider: RuleV2Provider,
        source: String,
        isKotlinScript: Boolean = false,
        editorConfigOverride: EditorConfigOverride = EditorConfigOverride.EMPTY_EDITOR_CONFIG_OVERRIDE,
        sourcePath: Path? = null
    ): Result {
        val engine =
            KtLintRuleEngine(
                ruleProviders = setOf(ruleProvider),
                editorConfigOverride = editorConfigOverride.enableRuleSet(ruleProvider)
            )
        val code = sourcePath?.let { path -> Code.fromSnippetWithPath(source, path) } ?: Code.fromSnippet(source, isKotlinScript)
        return Result(
            diagnostics =
                buildList {
                    engine.lint(code) { error -> add(Diagnostic(error)) }
                },
            formattedCode =
                engine.format(
                    code = code,
                    rerunAfterAutocorrect = false
                ) { AutocorrectDecision.ALLOW_AUTOCORRECT }
        )
    }

    private fun EditorConfigOverride.enableRuleSet(ruleProvider: RuleV2Provider): EditorConfigOverride {
        val ruleSetProperty = ruleProvider.ruleId.ruleSetId.createRuleSetExecutionEditorConfigProperty()
        return with(EditorConfigOverride) {
            this@enableRuleSet.plus(
                EXPERIMENTAL_RULES_EXECUTION_PROPERTY to RuleExecution.ENABLED,
                *listOfNotNull(
                    (ruleSetProperty to RuleExecution.ENABLED).takeIf { this@enableRuleSet.properties[ruleSetProperty] === null }
                ).toTypedArray()
            )
        }
    }

    data class Diagnostic(
        val line: Int,
        val col: Int,
        val ruleId: String,
        val canBeAutoCorrected: Boolean = true
    ) {
        var detail: String = ""
            private set

        constructor(error: LintError) : this(error.line, error.col, error.ruleId.value, error.canBeAutoCorrected) {
            detail = error.detail
        }
    }

    data class Result(
        val diagnostics: List<Diagnostic>,
        val formattedCode: String
    )
}
