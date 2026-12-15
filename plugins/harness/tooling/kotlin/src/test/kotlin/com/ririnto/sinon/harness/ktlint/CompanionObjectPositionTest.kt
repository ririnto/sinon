package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider
import io.kotest.assertions.assertSoftly
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe

/**
 * Verifies the companion object position rule.
 */
class CompanionObjectPositionTest :
    FunSpec({
        test("flags companion object after other declarations") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    class Example {
                        val value: String = "value"

                        companion object
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(
                                4,
                                15,
                                "harness:companion-object-position",
                                canBeAutoCorrected = false
                            )
                        )
                    )
                }
            }
        }

        test("accepts companion object at first position") {
            val source =
                """
                class Example {
                    companion object

                    val value: String = "value"
                }
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(emptyList())
                }
                formattedCode shouldBe source
            }
        }

        test("accepts class without companion object") {
            val source =
                """
                class Example {
                    val value: String = "value"
                }
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(emptyList())
                }
                formattedCode shouldBe source
            }
        }

        test("ignores enum entries when computing first position") {
            val source =
                """
                enum class Status {
                    ACTIVE;

                    companion object {
                        const val DEFAULT = "active"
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

        test("checks nested classes independently") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    class Outer {
                        val outerValue: String = "outer"

                        class Inner {
                            val innerValue: String = "inner"

                            companion object
                        }
                    }
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(
                                7,
                                19,
                                "harness:companion-object-position",
                                canBeAutoCorrected = false
                            )
                        )
                    )
                }
            }
        }
    }) {
    companion object {
        private val ruleProvider: RuleV2Provider = RuleV2Provider(::CompanionObjectPosition)
    }
}
