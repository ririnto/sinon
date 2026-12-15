package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider
import io.kotest.assertions.assertSoftly
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe

/**
 * Verifies the multiline kdoc rule.
 */
class MultilineKdocTest :
    FunSpec({
        test("reports box drawing in KDoc without changing it") {
            val source = "/**\r\n * \u251c\u2500 first\r\n * \u2514\u2500 second\r\n */\r\nclass Tree\r\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                diagnostics.shouldContainExactlyInAnyOrder(
                    listOf(
                        KtLintRuleTestEngine.Diagnostic(2, 4, "harness:multiline-kdoc", false),
                        KtLintRuleTestEngine.Diagnostic(3, 4, "harness:multiline-kdoc", false)
                    )
                )
                formattedCode shouldBe source
            }
        }

        test("allows ASCII KDoc and box drawing outside KDoc") {
            val source =
                """
                /**
                 * +-- child
                 */
                class Tree {
                    val marker = "└─"
                    // └─
                }
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                diagnostics.shouldContainExactlyInAnyOrder(emptyList())
                formattedCode shouldBe source
            }
        }

        test("reports box drawing in detached KDoc") {
            val source = "/**\n * \u2500\n */\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                diagnostics.shouldContainExactlyInAnyOrder(
                    listOf(KtLintRuleTestEngine.Diagnostic(2, 4, "harness:multiline-kdoc", false))
                )
                formattedCode shouldBe source
            }
        }

        test("expands single line kdoc") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    /** Contract. */
                    class Service
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", canBeAutoCorrected = true))
                    )
                }
                formattedCode shouldBe
                    """
                    /**
                     * Contract.
                     */
                    class Service
                    """.trimIndent() + "\n"
            }
        }

        test("preserves already multiline kdoc") {
            val source =
                """
                /**
                 * Contract.
                 */
                class Service
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(emptyList())
                }
                formattedCode shouldBe source
            }
        }

        test("expands an opening delimiter beside documented text") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    /** Contract.
                     * More detail.
                     */
                    class Service
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", canBeAutoCorrected = true))
                    )
                }
                formattedCode shouldBe
                    """
                    /**
                     * Contract.
                     * More detail.
                     */
                    class Service
                    """.trimIndent() + "\n"
            }
        }

        test("expands a closing delimiter beside documented text") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    /**
                     * Contract.
                     * More detail. */
                    class Service
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", canBeAutoCorrected = true))
                    )
                }
                formattedCode shouldBe
                    """
                    /**
                     * Contract.
                     * More detail.
                     */
                    class Service
                    """.trimIndent() + "\n"
            }
        }

        test("preserves paragraph breaks and code indentation when expanding delimiters") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    /** Contract.
                     *
                     *     example()
                     * @return the result */
                    class Service
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", canBeAutoCorrected = true))
                    )
                }
                formattedCode shouldBe
                    """
                    /**
                     * Contract.
                     *
                     *     example()
                     * @return the result
                     */
                    class Service
                    """.trimIndent() + "\n"
            }
        }

        test("preserves first line code indentation when expanding delimiters") {
            assertSoftly(
                KtLintRuleTestEngine.execute(
                    ruleProvider,
                    """
                    /**     example()
                     *     more() */
                    class Service
                    """.trimIndent() + "\n"
                )
            ) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", canBeAutoCorrected = true))
                    )
                }
                formattedCode shouldBe
                    """
                    /**
                     *     example()
                     *     more()
                     */
                    class Service
                    """.trimIndent() + "\n"
            }
        }

        test("reports first line tab indentation without changing its content") {
            listOf("\t", " \t", "    \t").forEach { indentation ->
                val source =
                    """
                    /**${indentation}example()
                     * more()
                     */
                    class Service
                    """.trimIndent() + "\n"
                assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                    assertSoftly(diagnostics) {
                        shouldContainExactlyInAnyOrder(listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", false)))
                    }
                    formattedCode shouldBe source
                }
            }
        }

        test("reports code beside the closing delimiter without moving it") {
            val source =
                """
                /**
                 * Contract.
                 */ class Service
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", false)))
                }
                formattedCode shouldBe source
            }
        }

        test("reports code beside the opening delimiter without moving it") {
            val source =
                """
                class Earlier; /**
                 * Contract.
                 */
                class Service
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(listOf(KtLintRuleTestEngine.Diagnostic(1, 16, "harness:multiline-kdoc", false)))
                }
                formattedCode shouldBe source
            }
        }

        test("preserves single line Markdown emphasis") {
            listOf("*Important* contract.", "**Bold** contract.").forEach { text ->
                assertSoftly(
                    KtLintRuleTestEngine.execute(
                        ruleProvider,
                        """
                        /** $text */
                        class Service
                        """.trimIndent() + "\n"
                    )
                ) {
                    assertSoftly(diagnostics) {
                        shouldContainExactlyInAnyOrder(listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", true)))
                    }
                    formattedCode shouldBe
                        """
                        /**
                         * $text
                         */
                        class Service
                        """.trimIndent() + "\n"
                }
            }
        }

        test("reports undecorated indented Markdown without changing its content") {
            val source =
                """
                /** Contract.

                    example()
                 */
                class Service
                """.trimIndent() + "\n"
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, source)) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(listOf(KtLintRuleTestEngine.Diagnostic(1, 1, "harness:multiline-kdoc", false)))
                }
                formattedCode shouldBe source
            }
        }
    }) {
    companion object {
        private val ruleProvider: RuleV2Provider = RuleV2Provider(::MultilineKdoc)
    }
}
