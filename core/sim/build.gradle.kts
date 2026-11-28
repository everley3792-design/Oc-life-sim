dependencies {
    api(project(":core:content"))
    testImplementation(project(":core:persist"))
    testImplementation(project(":core:text"))
    testImplementation(libs.kotlin.test)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}
