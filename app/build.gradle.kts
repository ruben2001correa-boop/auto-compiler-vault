import java.io.File
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

fun readWompiEnvValue(vararg keys: String): String {
    val envMap = mutableMapOf<String, String>()
    val dotEnv = rootProject.file(".env")
    if (dotEnv.exists()) {
        dotEnv.readLines().forEach { line ->
            val trimmed = line.trim()
            if (trimmed.isNotEmpty() && !trimmed.startsWith("#") && trimmed.contains("=")) {
                val idx = trimmed.indexOf('=')
                val k = trimmed.substring(0, idx).trim()
                var v = trimmed.substring(idx + 1).trim()
                if ((v.startsWith("\"") && v.endsWith("\"")) || (v.startsWith("'") && v.endsWith("'"))) {
                    if (v.length >= 2) v = v.substring(1, v.length - 1)
                }
                envMap[k] = v
            }
        }
    }
    for (key in keys) {
        val fromFile = envMap[key]?.trim().orEmpty()
        if (fromFile.isNotEmpty()) return fromFile
        val fromSys = System.getenv(key)?.trim().orEmpty()
        if (fromSys.isNotEmpty()) return fromSys
        val fromProp = project.findProperty(key)?.toString()?.trim().orEmpty()
        if (fromProp.isNotEmpty()) return fromProp
    }
    return ""
}

fun asBuildConfigLiteral(value: String): String {
    val escaped = value.replace("\\", "\\\\").replace("\"", "\\\"")
    return "\"$escaped\""
}

val versionProps = Properties().apply {
    val file: File = rootProject.file("version.properties")
    if (file.exists()) {
        file.inputStream().use { stream -> load(stream) }
    }
}
val resolvedAppId = versionProps.getProperty("APP_ID")?.trim().orEmpty().ifEmpty { "com.autobuilder.rutacobro" }
val resolvedVersionCode = versionProps.getProperty("VERSION_CODE")?.trim()?.toIntOrNull() ?: 87
val resolvedVersionName = versionProps.getProperty("VERSION_NAME")?.trim().orEmpty().ifEmpty { "1.0.0" }

android {
    namespace = "com.example"
    compileSdk = 36

    defaultConfig {
        applicationId = resolvedAppId
        minSdk = 24
        targetSdk = 36
        versionCode = resolvedVersionCode
        versionName = resolvedVersionName
        val envPublicKey = readWompiEnvValue("VITE_WOMPI_PUBLIC_KEY", "WOMPI_PUBLIC_KEY")
            .takeIf { key ->
                val lower = key.lowercase()
                key.startsWith("pub_") &&
                    key.length >= 12 &&
                    !lower.contains("tu_llave") &&
                    !lower.contains("pega_aqui") &&
                    !lower.contains("placeholder")
            } ?: "pub_prod_b7bHH7zlwvKLEdKKuLueXYmluDMf1DLi"
        val envPaymentLink = readWompiEnvValue("VITE_WOMPI_PAYMENT_LINK", "WOMPI_PAYMENT_LINK")
            .takeIf { url ->
                val lower = url.lowercase()
                url.startsWith("https://", ignoreCase = true) &&
                    !url.contains("](") &&
                    !lower.contains("tu_url") &&
                    !lower.contains("pega_aqui") &&
                    !lower.contains("placeholder") &&
                    !lower.contains("/estado") &&
                    !lower.contains("/crear-pago") &&
                    !lower.contains("/sync-cartera") &&
                    !lower.contains("/respaldo")
            }.orEmpty()
        buildConfigField(
            "String",
            "WOMPI_PUBLIC_KEY",
            asBuildConfigLiteral(envPublicKey)
        )
        buildConfigField(
            "String",
            "WOMPI_PAYMENT_LINK",
            asBuildConfigLiteral(envPaymentLink)
        )
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

val syncWebDist = tasks.register<Sync>("syncWebDist") {
    val distDir = rootProject.layout.projectDirectory.dir("dist")
    onlyIf { distDir.file("index.html").asFile.exists() }
    from(distDir)
    into(layout.projectDirectory.dir("src/main/assets/public"))
}

tasks.named("preBuild").configure {
    dependsOn(syncWebDist)
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.material3)
}

// AutoBuilder Release Default Signing
android {
    buildTypes {
        getByName("release") {
            if (signingConfig == null) {
                signingConfig = signingConfigs.findByName("debug")
            }
        }
    }
}
