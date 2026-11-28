dependencies {
    api(project(":core:content"))
    testImplementation(project(":core:sim"))
    testImplementation(libs.kotlin.test)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}
