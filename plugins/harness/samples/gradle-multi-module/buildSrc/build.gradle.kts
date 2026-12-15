plugins {
    kotlin("jvm") version "2.5.0"
    id("org.jlleitschuh.gradle.ktlint") version "15.0.1"
}

repositories {
    mavenCentral()
}

dependencies {
    compileOnly(platform("io.github.ktlint.core:ktlint-bom:2.0.0"))
    compileOnly("io.github.ktlint.core:ktlint-cli-ruleset-core")
    compileOnly("io.github.ktlint.core:ktlint-rule-engine-core")
    testImplementation(platform("io.github.ktlint.core:ktlint-bom:2.0.0"))
    testImplementation("io.github.ktlint.core:ktlint-cli-ruleset-core")
    testImplementation("io.github.ktlint.core:ktlint-rule-engine")
    testImplementation("io.github.ktlint.core:ktlint-rule-engine-core")
    testImplementation(platform("io.kotest:kotest-bom:6.2.7"))
    testImplementation("io.kotest:kotest-runner-junit5-jvm")
    testImplementation("io.kotest:kotest-assertions-core-jvm")
    testRuntimeOnly("org.slf4j:slf4j-simple:2.0.20")
}

kotlin {
    jvmToolchain(25)
}

ktlint {
    version.set("2.0.0")
    android.set(false)
    ignoreFailures.set(false)
    enableExperimentalRules.set(true)
}

tasks.test {
    useJUnitPlatform()
}
