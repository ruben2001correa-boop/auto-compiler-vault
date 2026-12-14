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

val versionPropsMap = mutableMapOf<String, String>().apply {
    val file = rootProject.file("version.properties")
    if (file.exists()) {
        file.readLines().forEach { line ->
            val trimmed = line.trim()
            if (trimmed.isNotEmpty() && !trimmed.startsWith("#") && trimmed.contains("=")) {
                val idx = trimmed.indexOf('=')
                val k = trimmed.substring(0, idx).trim()
                val v = trimmed.substring(idx + 1).trim()
                put(k, v)
            }
        }
    }
}
val resolvedAppId = versionPropsMap["APP_ID"]?.trim().orEmpty().ifEmpty { "com.autobuilder.rutacobro" }
val resolvedVersionCode = versionPropsMap["VERSION_CODE"]?.trim()?.toIntOrNull() ?: 87
val resolvedVersionName = versionPropsMap["VERSION_NAME"]?.trim().orEmpty().ifEmpty { "1.0.0" }

android {
    namespace = "com.example"
    compileSdk = 36

    defaultConfig {
        applicationId = resolvedAppId
        minSdk = 24
        targetSdk = 36
        versionCode = resolvedVersionCode
        versionName = resolvedVersionName
        buildConfigField(
            "String",
            "WOMPI_PUBLIC_KEY",
            asBuildConfigLiteral(readWompiEnvValue("VITE_WOMPI_PUBLIC_KEY", "WOMPI_PUBLIC_KEY"))
        )
        buildConfigField(
            "String",
            "WOMPI_PAYMENT_LINK",
            asBuildConfigLiteral(readWompiEnvValue("VITE_WOMPI_PAYMENT_LINK", "WOMPI_PAYMENT_LINK"))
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

// AutoBuilder APK Versioning & Signing
android {
    val ksPropsFile = file("../keystore.properties")
    val ksProps = java.util.Properties()
    if (ksPropsFile.exists()) { ksPropsFile.inputStream().use { ksProps.load(it) } }
    var envKsPath = System.getenv("ANDROID_KEYSTORE_PATH") ?: ksProps.getProperty("storeFile", "")
    if (envKsPath.isBlank() && file("../autobuilder-release.jks").exists()) { envKsPath = "autobuilder-release.jks" }
    val ksFile = if (envKsPath.isNotBlank()) {
        val direct = java.io.File(envKsPath)
        if (direct.isAbsolute) direct else file("../" + envKsPath)
    } else null
    if (ksFile != null && ksFile.exists()) {
        val releaseSigning = signingConfigs.maybeCreate("release")
        releaseSigning.storeFile = ksFile
        releaseSigning.storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ksProps.getProperty("storePassword", "")
        releaseSigning.keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: ksProps.getProperty("keyAlias", "autobuilder")
        releaseSigning.keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: (System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ksProps.getProperty("keyPassword", ""))
        releaseSigning.enableV1Signing = true
        releaseSigning.enableV2Signing = true
        buildTypes.getByName("release").signingConfig = releaseSigning
    }
}
