package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.cli.ruleset.core.api.RuleSetV2Provider
import io.github.ktlint.core.rule.engine.core.api.RuleSetId
import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider

/**
 * Provides the Harness Kotlin rules to ktlint through ServiceLoader discovery.
 */
class RuleSetProvider : RuleSetV2Provider(RuleSetId("harness")) {
    override fun getRuleProviders(): Set<RuleV2Provider> =
        setOf(
            RuleV2Provider(::CompanionObjectPosition),
            RuleV2Provider(::ComparisonDirection),
            RuleV2Provider(::ControlFlowBraces),
            RuleV2Provider(::ExplicitFunctionReturnType),
            RuleV2Provider(::ExplicitPropertyType),
            RuleV2Provider(::ExplicitUnitBranch),
            RuleV2Provider(::FunctionBodyBlankLines),
            RuleV2Provider(::ImportOverFqn),
            RuleV2Provider(::KotestSiblingSpacing),
            RuleV2Provider(::KotestTestAssertions),
            RuleV2Provider(::KotlinTopLevelDeclarationCount),
            RuleV2Provider(::LeadingUnderscore),
            RuleV2Provider(::MultilineKdoc),
            RuleV2Provider(::NestedDataClassLast),
            RuleV2Provider(::NoImportAlias),
            RuleV2Provider(::NoJavaPathApi),
            RuleV2Provider(::NoLineComment),
            RuleV2Provider(::NonNullAssertion),
            RuleV2Provider(::NullComparisonIdentity),
            RuleV2Provider(::SlfDirectLogging),
            RuleV2Provider(::TerminalBranchWhen),
            RuleV2Provider(::UncheckedCastSuppression),
            RuleV2Provider(::UnstructuredLogging)
        )
}
