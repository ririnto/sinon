package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider
import io.kotest.assertions.assertSoftly
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe

/**
 * Verifies the null comparison identity rule.
 */
class NullComparisonIdentityTest :
    FunSpec({
        test("flags structural null comparisons on either side including parentheses") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun inspect(value: Any?) {
                        value == null
                        null != value
                        (value) == ((null))
                        ((null)) != (value)
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(2, 5, "harness:null-comparison-identity", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(3, 5, "harness:null-comparison-identity", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(4, 5, "harness:null-comparison-identity", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(5, 5, "harness:null-comparison-identity", canBeAutoCorrected = false)
                        )
                    )
                }
            }
        }

        test("allows identity comparisons and structural comparisons without null literal") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun inspect(value: Any?) {
                        value === null
                        null !== value
                        value == "null"
                        value != "other"
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(emptyList())
                }
                formattedCode shouldBe
                    """
                    fun inspect(value: Any?) {
                        value === null
                        null !== value
                        value == "null"
                        value != "other"
                    }
                    """.trimIndent() + "\n"
            }
        }
    }) {
    companion object {
        private val ruleProvider: RuleV2Provider = RuleV2Provider(::NullComparisonIdentity)
    }
}
