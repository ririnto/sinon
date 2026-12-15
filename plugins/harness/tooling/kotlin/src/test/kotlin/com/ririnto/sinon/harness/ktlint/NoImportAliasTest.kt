package com.ririnto.sinon.harness.ktlint

import io.github.ktlint.core.rule.engine.core.api.RuleV2Provider
import io.kotest.assertions.assertSoftly
import io.kotest.core.spec.style.FunSpec
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe

/**
 * Verifies the no import alias rule.
 */
class NoImportAliasTest :
    FunSpec({
        test("alias matching simple name is flagged") {
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, "import a.Foo as Foo\n")) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(
                        listOf(
                            KtLintRuleTestEngine.Diagnostic(
                                1,
                                17,
                                "harness:no-import-alias",
                                canBeAutoCorrected = false
                            )
                        )
                    )
                }
            }
        }

        test("alias different from simple name is allowed") {
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, "import a.Foo as Bar\n")) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(emptyList())
                }
                formattedCode shouldBe "import a.Foo as Bar\n"
            }
        }

        test("import without alias is not flagged") {
            assertSoftly(KtLintRuleTestEngine.execute(ruleProvider, "import a.Foo\n")) {
                assertSoftly(diagnostics) {
                    shouldContainExactlyInAnyOrder(emptyList())
                }
                formattedCode shouldBe "import a.Foo\n"
            }
        }
    }) {
    companion object {
        private val ruleProvider: RuleV2Provider = RuleV2Provider(::NoImportAlias)
    }
}
