package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider
import io.kotest.assertions.assertSoftly
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe

/**
 * Verifies the explicit unit branch rule.
 */
class ExplicitUnitBranchTest :
    FunSpec({
        test("flags only explicit unit results in mixed when branches") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun sample(value: Int) {
                        when (value) {
                            0 -> Unit
                            1 -> value
                            2 -> kotlin.Unit
                            3 -> value.toString()
                            4 -> kotlin . Unit
                            5 -> (Unit)
                            6 -> {
                                val ignored = value
                                Unit
                            }
                            else -> Unit
                        }
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(3, 14, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(5, 14, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(7, 14, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(8, 14, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(9, 14, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(13, 17, "harness:explicit-unit-branch", canBeAutoCorrected = false)
                        )
                    )
                }
            }
        }

        test("ignores non explicit unit branch results") {
            listOf(
                "0 -> {}",
                "0 -> value.toString()",
                "0 -> branch@ Unit",
                "0 -> return",
                "0 -> other.Unit",
                "0 -> { Unit; value }"
            ).forEach { branch ->
                val source =
                    """
                    fun sample(value: Int) {
                        when (value) {
                            $branch
                            else -> value
                        }
                    }
                    """.trimIndent() + "\n"
                assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                    assertSoftly(diagnostics) {
                        shouldContainExactlyInAnyOrder(emptyList())
                    }
                    formattedCode shouldBe source
                }
            }
        }

        test("flags unit result in if without else") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun sample(condition: Boolean) {
                        if (condition) Unit
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(KtLintRuleTestEngine.Diagnostic(2, 20, "harness:explicit-unit-branch", canBeAutoCorrected = false))
                    )
                }
            }
        }

        test("flags both branches in simple if else") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun sample(condition: Boolean) {
                        if (condition) Unit else Unit
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(2, 20, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(2, 30, "harness:explicit-unit-branch", canBeAutoCorrected = false)
                        )
                    )
                }
            }
        }

        test("flags each unit result once in else if chain") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun sample(first: Boolean, second: Boolean) {
                        if (first) Unit else if (second) Unit else Unit
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(2, 16, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(2, 38, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(2, 48, "harness:explicit-unit-branch", canBeAutoCorrected = false)
                        )
                    )
                }
            }
        }

        test("traverses nested control flow without flagging outer branches") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    fun sample(value: Int, condition: Boolean) {
                        when (value) {
                            0 -> if (condition) Unit else value
                            1 -> when (value) {
                                0 -> Unit
                                else -> value
                            }
                            else -> value
                        }
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(3, 29, "harness:explicit-unit-branch", canBeAutoCorrected = false),
                            KtLintRuleTestEngine.Diagnostic(5, 18, "harness:explicit-unit-branch", canBeAutoCorrected = false)
                        )
                    )
                }
            }
        }
    }) {
    companion object {
        private val ruleProvider: RuleV2Provider = RuleV2Provider(::ExplicitUnitBranch)
    }
}
