package com.example

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import org.json.JSONObject
import java.io.IOException

class MainActivity : ComponentActivity() {

    private var webView: WebView? = null
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingExportContent: String? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.OpenMultipleDocuments()
    ) { uris ->
        fileUploadCallback?.onReceiveValue(uris.toTypedArray())
        fileUploadCallback = null
    }

    private val createDocumentLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("*/*")
    ) { uri ->
        val content = pendingExportContent
        pendingExportContent = null
        if (uri != null && content != null) {
            try {
                contentResolver.openOutputStream(uri)?.use { out ->
                    out.write(content.toByteArray(Charsets.UTF_8))
                }
            } catch (_: Exception) {
                // Ignored if user cancelled or storage failed
            }
        }
    }

    inner class AndroidFileBridge {
        @JavascriptInterface
        fun saveTextFile(filename: String, content: String, @Suppress("UNUSED_PARAMETER") mimeType: String) {
            runOnUiThread {
                pendingExportContent = content
                try {
                    createDocumentLauncher.launch(filename.ifBlank { "rutacobro-respaldo.json" })
                } catch (_: Exception) {
                    pendingExportContent = null
                }
            }
        }
    }

    inner class AndroidExternalBridge {
        @JavascriptInterface
        fun getWompiConfigJson(): String {
            return JSONObject()
                .put("wompiPublicKey", BuildConfig.WOMPI_PUBLIC_KEY)
                .put("wompiPaymentLink", BuildConfig.WOMPI_PAYMENT_LINK)
                .toString()
        }

        @JavascriptInterface
        fun openExternalUrl(rawUrl: String): Boolean {
            val trimmed = rawUrl.trim()
            if (!trimmed.startsWith("https://", ignoreCase = true)) {
                return false
            }
            val uri = try {
                Uri.parse(trimmed)
            } catch (_: Exception) {
                return false
            }
            return try {
                val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                    addCategory(Intent.CATEGORY_BROWSABLE)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                this@MainActivity.startActivity(intent)
                true
            } catch (_: Exception) {
                try {
                    val fallbackIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    this@MainActivity.startActivity(fallbackIntent)
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#C62828")),
            navigationBarStyle = SystemBarStyle.light(
                AndroidColor.parseColor("#F5F5F5"),
                AndroidColor.parseColor("#F5F5F5")
            )
        )

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    val currentWebView = webView
                    if (currentWebView == null) {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                        return
                    }
                    currentWebView.evaluateJavascript(
                        "(function(){var e=new CustomEvent('backbutton',{cancelable:true});document.dispatchEvent(e);return e.defaultPrevented;})()"
                    ) { result ->
                        if (result != "true") {
                            isEnabled = false
                            onBackPressedDispatcher.onBackPressed()
                        }
                    }
                }
            }
        )

        setContent {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0xFFC62828))
                    .statusBarsPadding()
                    .navigationBarsPadding()
            ) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { context ->
                        WebView(context).apply {
                            layoutParams = ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT
                            )
                            setBackgroundColor(AndroidColor.WHITE)
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.databaseEnabled = true
                            settings.allowFileAccess = true
                            settings.allowContentAccess = true
                            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                            settings.useWideViewPort = true
                            settings.loadWithOverviewMode = false
                            settings.setSupportZoom(false)
                            settings.javaScriptCanOpenWindowsAutomatically = true
                            settings.setSupportMultipleWindows(true)
                            settings.cacheMode = WebSettings.LOAD_DEFAULT
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                settings.safeBrowsingEnabled = false
                            }

                            addJavascriptInterface(AndroidFileBridge(), "AndroidFileBridge")
                            addJavascriptInterface(AndroidExternalBridge(), "AndroidExternalBridge")

                            webViewClient = object : WebViewClient() {
                                override fun shouldInterceptRequest(
                                    view: WebView?,
                                    request: WebResourceRequest?
                                ): WebResourceResponse? {
                                    val uri = request?.url ?: return null
                                    if (uri.host != LOCAL_ASSET_HOST) return null

                                    val rawPath = uri.path?.trimStart('/').orEmpty()
                                    val assetSubPath = if (rawPath.isEmpty()) "index.html" else rawPath
                                    val direct = openAssetResponse("public/$assetSubPath")
                                    if (direct != null) return direct

                                    return if (!assetSubPath.contains('.')) {
                                        openAssetResponse("public/index.html")
                                    } else {
                                        WebResourceResponse(
                                            "text/plain",
                                            "UTF-8",
                                            404,
                                            "Not Found",
                                            emptyMap(),
                                            java.io.ByteArrayInputStream(ByteArray(0))
                                        )
                                    }
                                }

                                override fun shouldOverrideUrlLoading(
                                    view: WebView?,
                                    request: WebResourceRequest?
                                ): Boolean {
                                    val uri = request?.url ?: return false
                                    val host = uri.host.orEmpty()
                                    if (host == LOCAL_ASSET_HOST || host.endsWith("wompi.co")) {
                                        return false
                                    }

                                    val intentAction = if (uri.scheme == "tel") {
                                        Intent.ACTION_DIAL
                                    } else {
                                        Intent.ACTION_VIEW
                                    }
                                    return try {
                                        startActivity(
                                            Intent(intentAction, uri).apply {
                                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                            }
                                        )
                                        true
                                    } catch (_: Exception) {
                                        true
                                    }
                                }

                                override fun onPageFinished(view: WebView?, url: String?) {
                                    super.onPageFinished(view, url)
                                    val cfgJson = JSONObject()
                                        .put("wompiPublicKey", BuildConfig.WOMPI_PUBLIC_KEY)
                                        .put("wompiPaymentLink", BuildConfig.WOMPI_PAYMENT_LINK)
                                        .toString()
                                    view?.evaluateJavascript(
                                        "window.__RUTACOBRO_CONFIG__ = Object.assign({}, window.__RUTACOBRO_CONFIG__ || {}, $cfgJson);",
                                        null
                                    )
                                }
                            }

                            webChromeClient = object : WebChromeClient() {
                                override fun onCreateWindow(
                                    view: WebView?,
                                    isDialog: Boolean,
                                    isUserGesture: Boolean,
                                    resultMsg: android.os.Message?
                                ): Boolean {
                                    val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                                    val tempWebView = WebView(this@MainActivity)
                                    tempWebView.webViewClient = object : WebViewClient() {
                                        override fun shouldOverrideUrlLoading(
                                            v: WebView?,
                                            request: WebResourceRequest?
                                        ): Boolean {
                                            val targetUri = request?.url
                                            if (targetUri != null) {
                                                try {
                                                    startActivity(
                                                        Intent(Intent.ACTION_VIEW, targetUri).apply {
                                                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                                        }
                                                    )
                                                } catch (_: Exception) {
                                                    // Ignore if no browser available
                                                }
                                            }
                                            v?.destroy()
                                            return true
                                        }
                                    }
                                    transport.webView = tempWebView
                                    resultMsg.sendToTarget()
                                    return true
                                }

                                override fun onShowFileChooser(
                                    webView: WebView?,
                                    filePathCallback: ValueCallback<Array<Uri>>?,
                                    fileChooserParams: FileChooserParams?
                                ): Boolean {
                                    fileUploadCallback?.onReceiveValue(null)
                                    fileUploadCallback = filePathCallback
                                    return try {
                                        fileChooserLauncher.launch(arrayOf("*/*"))
                                        true
                                    } catch (_: Exception) {
                                        fileUploadCallback = null
                                        false
                                    }
                                }
                            }

                            loadUrl("https://$LOCAL_ASSET_HOST/index.html")
                            webView = this
                        }
                    }
                )
            }
        }
    }

    private fun openAssetResponse(assetPath: String): WebResourceResponse? {
        return try {
            val stream = assets.open(assetPath)
            val mimeType = when {
                assetPath.endsWith(".html", ignoreCase = true) -> "text/html"
                assetPath.endsWith(".js", ignoreCase = true) -> "application/javascript"
                assetPath.endsWith(".mjs", ignoreCase = true) -> "application/javascript"
                assetPath.endsWith(".css", ignoreCase = true) -> "text/css"
                assetPath.endsWith(".svg", ignoreCase = true) -> "image/svg+xml"
                assetPath.endsWith(".png", ignoreCase = true) -> "image/png"
                assetPath.endsWith(".jpg", ignoreCase = true) -> "image/jpeg"
                assetPath.endsWith(".jpeg", ignoreCase = true) -> "image/jpeg"
                assetPath.endsWith(".json", ignoreCase = true) -> "application/json"
                assetPath.endsWith(".woff2", ignoreCase = true) -> "font/woff2"
                else -> "application/octet-stream"
            }
            WebResourceResponse(
                mimeType,
                "UTF-8",
                200,
                "OK",
                mapOf("Access-Control-Allow-Origin" to "*"),
                stream
            )
        } catch (_: IOException) {
            null
        }
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
    }

    override fun onPause() {
        webView?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    companion object {
        private const val LOCAL_ASSET_HOST = "localhost"
    }
}
