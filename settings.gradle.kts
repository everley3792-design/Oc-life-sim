pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "oc-life-sim"

include(
    ":core:model",
    ":core:content",
    ":core:text",
    ":core:sim",
    ":core:persist",
    ":engine:render2d",
    ":app",
)
