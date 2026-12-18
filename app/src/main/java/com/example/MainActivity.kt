package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Message
import android.provider.CalendarContract
import android.provider.ContactsContract
import android.view.ViewGroup
import android.webkit.ConsoleMessage
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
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
import androidx.annotation.Keep
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.Calendar
import java.util.TimeZone

class MainActivity : ComponentActivity() {

    private data class PendingCalendarReminder(
        val dateIso: String,
        val title: String,
        val description: String
    )

    private var webView: WebView? = null
    private val popupStack = mutableStateListOf<WebView>()
    private var popupLoading by mutableStateOf(false)
    private var popupRequestedUrl by mutableStateOf("")
    private var popupCurrentUrl by mutableStateOf("")
    private val popupUrlTrace = mutableStateListOf<String>()
    private var popupErrorMessage by mutableStateOf<String?>(null)
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var pendingExportContent: String? = null
    private var pendingExportBytes: ByteArray? = null
    private var pendingContactPickAfterPermission = false
    private var pendingCalendarReminder: PendingCalendarReminder? = null
    private var pendingGeolocationOrigin: String? = null
    private var pendingGeolocationCallback: GeolocationPermissions.Callback? = null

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
        val binaryBytes = pendingExportBytes
        pendingExportContent = null
        pendingExportBytes = null
        if (uri != null) {
            try {
                contentResolver.openOutputStream(uri)?.use { out ->
                    when {
                        binaryBytes != null -> out.write(binaryBytes)
                        content != null -> out.write(content.toByteArray(Charsets.UTF_8))
                    }
                }
            } catch (_: Exception) {
                // Ignored if user cancelled or storage failed
            }
        }
    }

    private val requestPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { results ->
        if (pendingContactPickAfterPermission) {
            pendingContactPickAfterPermission = false
            val granted = results[Manifest.permission.READ_CONTACTS] == true ||
                hasPermission(Manifest.permission.READ_CONTACTS)
            if (granted) {
                launchContactPickerSafe()
            } else {
                notifyJs("window.__onAndroidPermissionDenied && window.__onAndroidPermissionDenied('contacts');")
            }
        }

        val pendingReminder = pendingCalendarReminder
        if (pendingReminder != null) {
            pendingCalendarReminder = null
            val granted = (results[Manifest.permission.WRITE_CALENDAR] == true ||
                hasPermission(Manifest.permission.WRITE_CALENDAR)) &&
                (results[Manifest.permission.READ_CALENDAR] == true ||
                    hasPermission(Manifest.permission.READ_CALENDAR))
            if (granted) {
                val saved = insertCalendarReminder(
                    pendingReminder.dateIso,
                    pendingReminder.title,
                    pendingReminder.description
                )
                val safeTitle = JSONObject.quote(pendingReminder.title)
                notifyJs("window.__onAndroidCalendarSaved && window.__onAndroidCalendarSaved($saved, $safeTitle);")
            } else {
                notifyJs("window.__onAndroidCalendarSaved && window.__onAndroidCalendarSaved(false, '');")
            }
        }

        val geoCallback = pendingGeolocationCallback
        val geoOrigin = pendingGeolocationOrigin
        if (geoCallback != null && geoOrigin != null) {
            pendingGeolocationCallback = null
            pendingGeolocationOrigin = null
            val granted = results[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                results[Manifest.permission.ACCESS_COARSE_LOCATION] == true ||
                hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
            geoCallback.invoke(geoOrigin, granted, false)
        }
    }

    private val pickContactLauncher = registerForActivityResult(
        ActivityResultContracts.PickContact()
    ) { contactUri ->
        if (contactUri == null) return@registerForActivityResult
        val picked = extractContactDetails(contactUri)
        if (picked != null) {
            val json = JSONObject()
                .put("name", picked.first)
                .put("phone", picked.second)
                .toString()
            notifyJs("window.__onAndroidContactPicked && window.__onAndroidContactPicked($json);")
        }
    }

    @Keep
    inner class AndroidFileBridge {
        @Keep
        @JavascriptInterface
        fun saveTextFile(filename: String, content: String, @Suppress("UNUSED_PARAMETER") mimeType: String) {
            runOnUiThread {
                pendingExportBytes = null
                pendingExportContent = content
                try {
                    createDocumentLauncher.launch(filename.ifBlank { "rutacobro-respaldo.json" })
                } catch (_: Exception) {
                    pendingExportContent = null
                }
            }
        }

        @Keep
        @JavascriptInterface
        fun savePngFile(filename: String, base64Data: String): Boolean {
            val bytes = decodePngBase64(base64Data) ?: return false
            val safeName = sanitizePngFileName(filename)
            runOnUiThread {
                pendingExportContent = null
                pendingExportBytes = bytes
                try {
                    createDocumentLauncher.launch(safeName)
                } catch (_: Exception) {
                    pendingExportBytes = null
                }
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun sharePngFile(
            filename: String,
            base64Data: String,
            captionText: String,
            targetMode: String
        ): Boolean {
            return sharePngFromCache(filename, base64Data, captionText, targetMode)
        }

        @Keep
        @JavascriptInterface
        fun writeInternalBackupFile(filename: String, content: String): Boolean {
            return try {
                val cleanName = filename
                    .substringAfterLast('/')
                    .substringAfterLast('\\')
                    .replace(Regex("[^a-zA-Z0-9._-]"), "_")
                val finalName = if (cleanName.endsWith(".rcbak", ignoreCase = true)) {
                    cleanName
                } else {
                    "$cleanName.rcbak"
                }
                if (finalName.isBlank() || content.isBlank()) return false
                val dir = File(filesDir, "rcbak")
                if (!dir.exists()) dir.mkdirs()
                val outFile = File(dir, finalName)
                outFile.writeText(content, Charsets.UTF_8)

                // Retain last 10 .rcbak files per account prefix
                val ownerMatch = Regex("^rutacobro_(3\\d{9})_").find(finalName)?.groupValues?.getOrNull(1)
                if (!ownerMatch.isNullOrEmpty()) {
                    val accountFiles = dir.listFiles { f ->
                        f.isFile && f.name.startsWith("rutacobro_${ownerMatch}_") && f.name.endsWith(".rcbak")
                    }?.sortedByDescending { it.lastModified() }.orEmpty()
                    accountFiles.drop(10).forEach { old -> runCatching { old.delete() } }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @Keep
        @JavascriptInterface
        fun readInternalBackupFile(filename: String): String {
            return try {
                val cleanName = filename
                    .substringAfterLast('/')
                    .substringAfterLast('\\')
                    .replace(Regex("[^a-zA-Z0-9._-]"), "_")
                if (cleanName.isBlank()) return ""
                val file = File(File(filesDir, "rcbak"), cleanName)
                if (!file.exists() || !file.isFile) "" else file.readText(Charsets.UTF_8)
            } catch (_: Exception) {
                ""
            }
        }

        @Keep
        @JavascriptInterface
        fun listInternalBackupFiles(ownerPhone: String): String {
            return try {
                val digits = ownerPhone.replace(Regex("\\D"), "")
                val cleanPhone = if (digits.length > 10) digits.takeLast(10) else digits
                val dir = File(filesDir, "rcbak")
                if (!dir.exists()) return "[]"
                val files = dir.listFiles { f ->
                    f.isFile &&
                        f.name.endsWith(".rcbak") &&
                        (cleanPhone.isEmpty() || f.name.startsWith("rutacobro_${cleanPhone}_"))
                }?.sortedByDescending { it.lastModified() }.orEmpty()
                val arr = org.json.JSONArray()
                for (f in files) {
                    arr.put(
                        JSONObject()
                            .put("name", f.name)
                            .put("size", f.length())
                            .put("modifiedAt", f.lastModified())
                    )
                }
                arr.toString()
            } catch (_: Exception) {
                "[]"
            }
        }

        @Keep
        @JavascriptInterface
        fun clearInternalBackupFiles(ownerPhone: String): Boolean {
            return try {
                val digits = ownerPhone.replace(Regex("\\D"), "")
                val cleanPhone = if (digits.length > 10) digits.takeLast(10) else digits
                val dir = File(filesDir, "rcbak")
                if (!dir.exists()) return true
                val files = dir.listFiles { f ->
                    f.isFile &&
                        f.name.endsWith(".rcbak") &&
                        (cleanPhone.isEmpty() || f.name.startsWith("rutacobro_${cleanPhone}_"))
                }.orEmpty()
                files.forEach { file -> runCatching { file.delete() } }
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    @Keep
    inner class AndroidExternalBridge {
        @Keep
        @JavascriptInterface
        fun getWompiConfigJson(): String {
            return JSONObject()
                .put("wompiPublicKey", BuildConfig.WOMPI_PUBLIC_KEY)
                .put("wompiPaymentLink", BuildConfig.WOMPI_PAYMENT_LINK)
                .toString()
        }

        @Keep
        @JavascriptInterface
        fun openInAppCheckout(rawUrl: String): Boolean {
            val trimmed = rawUrl.trim()
            android.util.Log.i("RutaCobroWompi", "[openInAppCheckout] rawUrl=$trimmed")
            if (!trimmed.startsWith("https://", ignoreCase = true) || hasUndefinedOrNullUrlToken(trimmed)) {
                android.util.Log.e("RutaCobroWompi", "[openInAppCheckout] URL rechazada: $trimmed")
                dispatchWebViewUrlTrace("rejected_bridge", trimmed)
                return false
            }
            val parsed = try {
                Uri.parse(trimmed)
            } catch (_: Exception) {
                return false
            }
            if (parsed.scheme?.equals("https", ignoreCase = true) != true) {
                return false
            }
            val hostLower = parsed.host.orEmpty().lowercase()
            if (hostLower == "wompi.co" || hostLower.endsWith(".wompi.co")) {
                val sig = runCatching { parsed.getQueryParameter("signature:integrity")?.trim().orEmpty() }.getOrDefault("")
                if (sig.isEmpty() || sig.equals("undefined", ignoreCase = true) || sig.equals("null", ignoreCase = true)) {
                    android.util.Log.e("RutaCobroWompi", "[openInAppCheckout] URL Wompi bloqueada por falta de signature:integrity: $trimmed")
                    dispatchWebViewUrlTrace("rejected_missing_signature", trimmed)
                    return false
                }
            }
            runOnUiThread {
                openUrlInPopupStack(trimmed, resetStack = true)
            }
            return true
        }

        @Keep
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
            return openExternalUri(uri)
        }
    }

    @Keep
    inner class AndroidDeviceBridge {
        @Keep
        @JavascriptInterface
        fun hasContactsPermission(): Boolean {
            return hasPermission(Manifest.permission.READ_CONTACTS)
        }

        @Keep
        @JavascriptInterface
        fun hasCalendarPermission(): Boolean {
            return hasPermission(Manifest.permission.READ_CALENDAR) &&
                hasPermission(Manifest.permission.WRITE_CALENDAR)
        }

        @Keep
        @JavascriptInterface
        fun pickContact(): Boolean {
            runOnUiThread {
                if (hasPermission(Manifest.permission.READ_CONTACTS)) {
                    launchContactPickerSafe()
                } else {
                    pendingContactPickAfterPermission = true
                    requestPermissionsLauncher.launch(arrayOf(Manifest.permission.READ_CONTACTS))
                }
            }
            return true
        }

        @Keep
        @JavascriptInterface
        fun addCalendarReminder(dateIso: String, title: String, description: String): Boolean {
            runOnUiThread {
                val hasCal = hasPermission(Manifest.permission.READ_CALENDAR) &&
                    hasPermission(Manifest.permission.WRITE_CALENDAR)
                if (hasCal) {
                    val saved = insertCalendarReminder(dateIso, title, description)
                    val safeTitle = JSONObject.quote(title)
                    notifyJs("window.__onAndroidCalendarSaved && window.__onAndroidCalendarSaved($saved, $safeTitle);")
                } else {
                    pendingCalendarReminder = PendingCalendarReminder(dateIso, title, description)
                    requestPermissionsLauncher.launch(
                        arrayOf(
                            Manifest.permission.READ_CALENDAR,
                            Manifest.permission.WRITE_CALENDAR
                        )
                    )
                }
            }
            return true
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
                    val activePopup = popupStack.lastOrNull()
                    if (activePopup != null) {
                        if (activePopup.canGoBack()) {
                            activePopup.goBack()
                        } else {
                            popSpecificPopupWebView(activePopup)
                        }
                        return
                    }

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

        requestInitialContactsAndCalendarOnce()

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
                            configureWebViewSettings(
                                target = this,
                                allowMultipleWindows = true,
                                isPopup = false
                            )

                            addJavascriptInterface(AndroidFileBridge(), "AndroidFileBridge")
                            addJavascriptInterface(AndroidExternalBridge(), "AndroidExternalBridge")
                            addJavascriptInterface(AndroidDeviceBridge(), "AndroidDeviceBridge")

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
                                    val scheme = uri.scheme.orEmpty().lowercase()
                                    if (host == LOCAL_ASSET_HOST) {
                                        return false
                                    }
                                    if (isInAppPaymentHost(host)) {
                                        val targetUrl = uri.toString()
                                        if (hasUndefinedOrNullUrlToken(targetUrl)) {
                                            android.util.Log.e("RutaCobroWompi", "[main.shouldOverrideUrlLoading] URL Wompi bloqueada por undefined/null: $targetUrl")
                                            dispatchWebViewUrlTrace("blocked_main_redirect", targetUrl)
                                            return true
                                        }
                                        if (request?.isForMainFrame == true &&
                                            (scheme == "https" || scheme == "http")
                                        ) {
                                            android.util.Log.i("RutaCobroWompi", "[main.shouldOverrideUrlLoading] Redirigiendo a popup: $targetUrl")
                                            openUrlInPopupStack(targetUrl, resetStack = true)
                                            return true
                                        }
                                        return false
                                    }
                                    if (scheme == "intent") {
                                        return handleIntentUriInPopup(view, uri.toString())
                                    }

                                    val intentAction = if (scheme == "tel") {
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

                                override fun onPageStarted(
                                    view: WebView?,
                                    url: String?,
                                    favicon: android.graphics.Bitmap?
                                ) {
                                    super.onPageStarted(view, url, favicon)
                                    val pageHost = url?.let { runCatching { Uri.parse(it).host }.getOrNull() }
                                    if (pageHost == null || pageHost == LOCAL_ASSET_HOST) {
                                        injectWompiConfig(view)
                                    }
                                }

                                override fun onPageFinished(view: WebView?, url: String?) {
                                    super.onPageFinished(view, url)
                                    val pageHost = url?.let { runCatching { Uri.parse(it).host }.getOrNull() }
                                    if (pageHost == null || pageHost == LOCAL_ASSET_HOST) {
                                        injectWompiConfig(view)
                                    }
                                }
                            }

                            webChromeClient = object : WebChromeClient() {
                                override fun onCreateWindow(
                                    view: WebView?,
                                    isDialog: Boolean,
                                    isUserGesture: Boolean,
                                    resultMsg: Message?
                                ): Boolean {
                                    val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                                    val popup = createPopupWebView()
                                    pushPopupWebView(popup, resetStack = true)
                                    transport.webView = popup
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

                                override fun onGeolocationPermissionsShowPrompt(
                                    origin: String?,
                                    callback: GeolocationPermissions.Callback?
                                ) {
                                    if (callback == null) return
                                    val resolvedOrigin = origin.orEmpty()
                                    val hasLocation =
                                        hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                                            hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                                    if (hasLocation) {
                                        callback.invoke(resolvedOrigin, true, false)
                                    } else {
                                        pendingGeolocationCallback?.invoke(
                                            pendingGeolocationOrigin.orEmpty(),
                                            false,
                                            false
                                        )
                                        pendingGeolocationOrigin = resolvedOrigin
                                        pendingGeolocationCallback = callback
                                        requestPermissionsLauncher.launch(
                                            arrayOf(
                                                Manifest.permission.ACCESS_FINE_LOCATION,
                                                Manifest.permission.ACCESS_COARSE_LOCATION
                                            )
                                        )
                                    }
                                }
                            }

                            clearCache(true)
                            loadUrl("https://$LOCAL_ASSET_HOST/index.html")
                            webView = this
                        }
                    }
                )

                val currentPopup = popupStack.lastOrNull()
                if (currentPopup != null) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.White)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color(0xFF141821))
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                text = "Pasarela Segura Wompi",
                                color = Color.White,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                if (popupCurrentUrl.startsWith("https://", ignoreCase = true)) {
                                    TextButton(
                                        onClick = {
                                            try {
                                                openExternalUri(Uri.parse(popupCurrentUrl))
                                            } catch (_: Exception) {
                                            }
                                        }
                                    ) {
                                        Text(
                                            text = "Navegador",
                                            color = Color(0xFF94A3B8),
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }
                                TextButton(
                                    onClick = { closeAllPopupWebViews(notifyClosed = true) }
                                ) {
                                    Text(
                                        text = "Volver a Ruta Cobro",
                                        color = Color(0xFF38BDF8),
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        var showUrlDetails by remember { mutableStateOf(false) }
                        val displayedUrl = popupCurrentUrl.ifBlank { popupRequestedUrl }
                        if (displayedUrl.isNotBlank()) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(Color(0xFF0F172A))
                                    .clickable { showUrlDetails = !showUrlDetails }
                                    .padding(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    text = if (showUrlDetails) {
                                        "URL WebView (toca para contraer): $displayedUrl"
                                    } else {
                                        "URL WebView (toca para ver completa): $displayedUrl"
                                    },
                                    color = Color(0xFFCBD5E1),
                                    fontSize = 10.sp,
                                    fontFamily = FontFamily.Monospace,
                                    maxLines = if (showUrlDetails) Int.MAX_VALUE else 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                if (showUrlDetails) {
                                    Column(
                                        modifier = Modifier
                                            .padding(top = 4.dp)
                                            .heightIn(max = 120.dp)
                                            .verticalScroll(rememberScrollState())
                                    ) {
                                        if (popupRequestedUrl.isNotBlank() && popupRequestedUrl != displayedUrl) {
                                            Text(
                                                text = "Inicial: $popupRequestedUrl",
                                                color = Color(0xFF38BDF8),
                                                fontSize = 10.sp,
                                                fontFamily = FontFamily.Monospace
                                            )
                                        }
                                        popupUrlTrace.forEach { entry ->
                                            Text(
                                                text = entry,
                                                color = Color(0xFF94A3B8),
                                                fontSize = 9.sp,
                                                fontFamily = FontFamily.Monospace
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        if (popupLoading) {
                            LinearProgressIndicator(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(3.dp),
                                color = Color(0xFF22C55E),
                                trackColor = Color(0xFFE2E8F0)
                            )
                        }

                        val popupErr = popupErrorMessage
                        if (popupErr != null) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(Color(0xFFFEF2F2))
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = popupErr,
                                    color = Color(0xFF991B1B),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f)
                                )
                                TextButton(
                                    onClick = {
                                        popupErrorMessage = null
                                        currentPopup.reload()
                                    }
                                ) {
                                    Text(
                                        text = "Reintentar",
                                        color = Color(0xFFB91C1C),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        key(currentPopup) {
                            AndroidView(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .weight(1f),
                                factory = { currentPopup }
                            )
                        }
                    }
                }
            }
        }
    }

    private fun requestInitialContactsAndCalendarOnce() {
        val prefs = getSharedPreferences("rutacobro_prefs", Context.MODE_PRIVATE)
        if (prefs.getBoolean("asked_contacts_calendar_v1", false)) return

        val missing = mutableListOf<String>()
        if (!hasPermission(Manifest.permission.READ_CONTACTS)) {
            missing.add(Manifest.permission.READ_CONTACTS)
        }
        if (!hasPermission(Manifest.permission.READ_CALENDAR)) {
            missing.add(Manifest.permission.READ_CALENDAR)
        }
        if (!hasPermission(Manifest.permission.WRITE_CALENDAR)) {
            missing.add(Manifest.permission.WRITE_CALENDAR)
        }
        if (missing.isEmpty()) return

        prefs.edit().putBoolean("asked_contacts_calendar_v1", true).apply()
        requestPermissionsLauncher.launch(missing.toTypedArray())
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun sanitizePngFileName(rawName: String): String {
        val cleaned = rawName
            .trim()
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .ifBlank { "comprobante_rutacobro.png" }
        return if (cleaned.endsWith(".png", ignoreCase = true)) cleaned else "$cleaned.png"
    }

    private fun decodePngBase64(rawBase64: String): ByteArray? {
        return try {
            val trimmed = rawBase64.trim()
            val payload = trimmed.substringAfter("base64,", trimmed)
            val bytes = Base64.decode(payload, Base64.DEFAULT)
            if (bytes.isNotEmpty()) bytes else null
        } catch (_: Exception) {
            null
        }
    }

    private fun isPackageAvailable(pkg: String): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(pkg, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun sharePngFromCache(
        filename: String,
        base64Data: String,
        captionText: String,
        targetMode: String
    ): Boolean {
        val bytes = decodePngBase64(base64Data) ?: return false
        val safeName = sanitizePngFileName(filename)
        return try {
            val receiptsDir = File(cacheDir, "receipts").apply { mkdirs() }
            receiptsDir.listFiles()?.forEach { old ->
                if (System.currentTimeMillis() - old.lastModified() > 24 * 60 * 60 * 1000L) {
                    old.delete()
                }
            }
            val outFile = File(receiptsDir, safeName)
            outFile.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(
                this,
                "$packageName.fileprovider",
                outFile
            )

            val baseIntent = Intent(Intent.ACTION_SEND).apply {
                type = "image/png"
                putExtra(Intent.EXTRA_STREAM, uri)
                if (captionText.isNotBlank()) {
                    putExtra(Intent.EXTRA_TEXT, captionText)
                }
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                clipData = android.content.ClipData.newRawUri("Comprobante PNG", uri)
            }

            runOnUiThread {
                try {
                    if (targetMode.equals("whatsapp", ignoreCase = true)) {
                        val hasWa = isPackageAvailable("com.whatsapp")
                        val hasWaBiz = isPackageAvailable("com.whatsapp.w4b")
                        if (hasWa && !hasWaBiz) {
                            grantUriPermission("com.whatsapp", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            baseIntent.`package` = "com.whatsapp"
                            startActivity(baseIntent)
                            return@runOnUiThread
                        }
                        if (hasWaBiz && !hasWa) {
                            grantUriPermission("com.whatsapp.w4b", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            baseIntent.`package` = "com.whatsapp.w4b"
                            startActivity(baseIntent)
                            return@runOnUiThread
                        }
                        if (hasWa && hasWaBiz) {
                            grantUriPermission("com.whatsapp", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            grantUriPermission("com.whatsapp.w4b", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            val waIntent = Intent(baseIntent).apply { `package` = "com.whatsapp" }
                            val waBizIntent = Intent(baseIntent).apply { `package` = "com.whatsapp.w4b" }
                            val chooser = Intent.createChooser(waIntent, "Enviar comprobante por WhatsApp").apply {
                                putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(waBizIntent))
                                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            startActivity(chooser)
                            return@runOnUiThread
                        }
                    }

                    val chooser = Intent.createChooser(baseIntent, "Compartir comprobante PNG").apply {
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(chooser)
                } catch (_: Exception) {
                    // Ignored if no share receiver available
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun launchContactPickerSafe() {
        try {
            pickContactLauncher.launch(null)
        } catch (_: Exception) {
            notifyJs("window.__onAndroidPermissionDenied && window.__onAndroidPermissionDenied('contacts_picker');")
        }
    }

    private fun extractContactDetails(contactUri: Uri): Pair<String, String>? {
        return try {
            var displayName = ""
            var contactId: String? = null
            contentResolver.query(
                contactUri,
                arrayOf(
                    ContactsContract.Contacts._ID,
                    ContactsContract.Contacts.DISPLAY_NAME_PRIMARY
                ),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idIdx = cursor.getColumnIndex(ContactsContract.Contacts._ID)
                    val nameIdx = cursor.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY)
                    if (idIdx >= 0) contactId = cursor.getString(idIdx)
                    if (nameIdx >= 0) displayName = cursor.getString(nameIdx).orEmpty().trim()
                }
            }

            var phoneNumber = ""
            if (!contactId.isNullOrBlank()) {
                contentResolver.query(
                    ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                    arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER),
                    "${ContactsContract.CommonDataKinds.Phone.CONTACT_ID} = ?",
                    arrayOf(contactId),
                    null
                )?.use { phoneCursor ->
                    if (phoneCursor.moveToFirst()) {
                        val numIdx = phoneCursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                        if (numIdx >= 0) {
                            phoneNumber = phoneCursor.getString(numIdx).orEmpty()
                        }
                    }
                }
            }

            val cleanDigits = phoneNumber.replace(Regex("[^0-9]"), "")
            val normalizedPhone = if (cleanDigits.length > 10 && cleanDigits.startsWith("57")) {
                cleanDigits.takeLast(10)
            } else {
                cleanDigits
            }
            Pair(displayName, normalizedPhone)
        } catch (_: Exception) {
            null
        }
    }

    private fun insertCalendarReminder(dateIso: String, title: String, description: String): Boolean {
        return try {
            val parts = dateIso.trim().split("-")
            if (parts.size != 3) return false
            val year = parts[0].toIntOrNull() ?: return false
            val month = (parts[1].toIntOrNull() ?: return false) - 1
            val day = parts[2].toIntOrNull() ?: return false

            var calendarId = 1L
            contentResolver.query(
                CalendarContract.Calendars.CONTENT_URI,
                arrayOf(
                    CalendarContract.Calendars._ID,
                    CalendarContract.Calendars.IS_PRIMARY
                ),
                "${CalendarContract.Calendars.VISIBLE} = 1",
                null,
                "${CalendarContract.Calendars.IS_PRIMARY} DESC"
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idIdx = cursor.getColumnIndex(CalendarContract.Calendars._ID)
                    if (idIdx >= 0) {
                        calendarId = cursor.getLong(idIdx)
                    }
                }
            }

            val startCal = Calendar.getInstance().apply {
                set(year, month, day, 9, 0, 0)
                set(Calendar.MILLISECOND, 0)
            }
            val startMillis = startCal.timeInMillis
            val endMillis = startMillis + (30 * 60 * 1000L)

            val values = ContentValues().apply {
                put(CalendarContract.Events.DTSTART, startMillis)
                put(CalendarContract.Events.DTEND, endMillis)
                put(CalendarContract.Events.TITLE, title.ifBlank { "Cobro Ruta Cobro" })
                put(CalendarContract.Events.DESCRIPTION, description)
                put(CalendarContract.Events.CALENDAR_ID, calendarId)
                put(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().id)
            }
            val inserted = contentResolver.insert(CalendarContract.Events.CONTENT_URI, values)
            inserted != null
        } catch (_: Exception) {
            false
        }
    }

    private fun notifyJs(script: String) {
        runOnUiThread {
            webView?.evaluateJavascript(script, null)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebViewSettings(
        target: WebView,
        allowMultipleWindows: Boolean = true,
        isPopup: Boolean = false
    ) {
        target.settings.javaScriptEnabled = true
        target.settings.domStorageEnabled = true
        target.settings.databaseEnabled = true
        target.settings.allowFileAccess = true
        target.settings.allowContentAccess = true
        target.settings.setGeolocationEnabled(!isPopup)
        target.settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        target.settings.useWideViewPort = true
        target.settings.loadWithOverviewMode = isPopup
        target.settings.setSupportZoom(isPopup)
        target.settings.builtInZoomControls = false
        target.settings.javaScriptCanOpenWindowsAutomatically = true
        target.settings.setSupportMultipleWindows(allowMultipleWindows)
        target.settings.cacheMode = if (isPopup) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_NO_CACHE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            target.settings.safeBrowsingEnabled = false
        }
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(target, true)
    }

    private fun injectWompiConfig(view: WebView?) {
        val cfgJson = JSONObject()
            .put("wompiPublicKey", BuildConfig.WOMPI_PUBLIC_KEY)
            .put("wompiPaymentLink", BuildConfig.WOMPI_PAYMENT_LINK)
            .toString()
        view?.evaluateJavascript(
            "window.__RUTACOBRO_CONFIG__ = Object.assign({}, window.__RUTACOBRO_CONFIG__ || {}, $cfgJson);",
            null
        )
    }

    private fun hasUndefinedOrNullUrlToken(rawUrl: String): Boolean {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) return true
        if (trimmed.contains("undefined", ignoreCase = true)) return true
        val parsed = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return true
        val segments = parsed.pathSegments.orEmpty()
        if (segments.any { seg ->
                val lower = seg.trim().lowercase()
                lower == "undefined" || lower == "null" || lower == "nan"
            }
        ) {
            return true
        }
        val names = runCatching { parsed.queryParameterNames }.getOrNull().orEmpty()
        for (name in names) {
            val value = runCatching { parsed.getQueryParameter(name) }.getOrNull()?.trim()?.lowercase().orEmpty()
            if (value == "undefined" || value == "null" || value == "nan") {
                return true
            }
        }
        return false
    }

    private fun recordPopupTrace(stage: String, url: String) {
        val entry = "[$stage] $url"
        android.util.Log.i("RutaCobroWompi", entry)
        if (popupUrlTrace.lastOrNull() != entry) {
            if (popupUrlTrace.size >= 25) {
                popupUrlTrace.removeAt(0)
            }
            popupUrlTrace.add(entry)
        }
        dispatchWebViewUrlTrace(stage, url)
    }

    private fun dispatchWebViewUrlTrace(stage: String, url: String) {
        val detailJson = JSONObject()
            .put("stage", stage)
            .put("url", url)
            .toString()
        notifyJs("window.dispatchEvent(new CustomEvent('rc-wompi-webview-trace', { detail: $detailJson }));")
    }

    private fun openUrlInPopupStack(rawUrl: String, resetStack: Boolean = true) {
        if (hasUndefinedOrNullUrlToken(rawUrl)) {
            android.util.Log.e("RutaCobroWompi", "[openUrlInPopupStack] Bloqueada por undefined/null: $rawUrl")
            popupRequestedUrl = rawUrl
            popupCurrentUrl = rawUrl
            popupErrorMessage = "Se bloqueó la carga en Wompi porque la URL contenía undefined/null: $rawUrl"
            recordPopupTrace("blocked_loadUrl", rawUrl)
            return
        }
        if (resetStack) {
            closeAllPopupWebViews(notifyClosed = false)
        }
        val popup = createPopupWebView()
        popupErrorMessage = null
        popupRequestedUrl = rawUrl
        popupCurrentUrl = rawUrl
        popupUrlTrace.clear()
        recordPopupTrace("loadUrl", rawUrl)
        popupLoading = true
        popupStack.add(popup)
        popup.loadUrl(rawUrl)
    }

    private fun pushPopupWebView(popup: WebView, resetStack: Boolean) {
        if (resetStack) {
            closeAllPopupWebViews(notifyClosed = false)
            popupRequestedUrl = ""
            popupCurrentUrl = ""
            popupUrlTrace.clear()
        }
        popupErrorMessage = null
        popupLoading = true
        popupStack.add(popup)
    }

    private fun createPopupWebView(): WebView {
        return WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(AndroidColor.WHITE)
            configureWebViewSettings(
                target = this,
                allowMultipleWindows = true,
                isPopup = true
            )
            webViewClient = object : WebViewClient() {
                override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    popupLoading = true
                    popupErrorMessage = null
                    if (!url.isNullOrBlank() && url.startsWith("http", ignoreCase = true)) {
                        if (hasUndefinedOrNullUrlToken(url)) {
                            view?.stopLoading()
                            popupLoading = false
                            popupCurrentUrl = url
                            popupErrorMessage = "Wompi intentó cargar una URL con undefined/null: $url"
                            recordPopupTrace("blocked_onPageStarted", url)
                            return
                        }
                        popupCurrentUrl = url
                        recordPopupTrace("onPageStarted", url)
                    }
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    popupLoading = false
                    if (!url.isNullOrBlank() && url.startsWith("http", ignoreCase = true)) {
                        popupCurrentUrl = url
                        recordPopupTrace("onPageFinished", url)
                    }
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    super.onReceivedError(view, request, error)
                    if (request?.isForMainFrame == true) {
                        val code = error?.errorCode ?: 0
                        if (code == ERROR_UNSUPPORTED_SCHEME) return
                        popupLoading = false
                        val failingUrl = request.url?.toString().orEmpty()
                        recordPopupTrace("onReceivedError($code)", failingUrl)
                        popupErrorMessage = "No se pudo cargar la pasarela (${error?.description ?: code}). URL: $failingUrl"
                    }
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val urlString = uri.toString()
                    val host = uri.host.orEmpty()
                    if (host == LOCAL_ASSET_HOST) {
                        recordPopupTrace("return_local", urlString)
                        val txId = runCatching { uri.getQueryParameter("id")?.trim().orEmpty() }.getOrDefault("")
                        val ref = runCatching { uri.getQueryParameter("reference")?.trim().orEmpty() }.getOrDefault("")
                        closeAllPopupWebViews(
                            notifyClosed = true,
                            transactionId = txId,
                            reference = ref
                        )
                        return true
                    }
                    val scheme = uri.scheme.orEmpty().lowercase()
                    if (scheme == "http" || scheme == "https") {
                        if (hasUndefinedOrNullUrlToken(urlString)) {
                            recordPopupTrace("blocked_override", urlString)
                            popupLoading = false
                            popupCurrentUrl = urlString
                            popupErrorMessage = "Se bloqueó redirección con parámetro undefined/null: $urlString"
                            return true
                        }
                        popupCurrentUrl = urlString
                        recordPopupTrace("override", urlString)
                        return false
                    }
                    if (scheme == "intent") {
                        recordPopupTrace("intent", urlString)
                        val handled = handleIntentUriInPopup(view, urlString)
                        if (view != null && view.url.isNullOrBlank() && popupStack.size > 1) {
                            popSpecificPopupWebView(view)
                        }
                        return handled
                    }
                    recordPopupTrace("external_scheme", urlString)
                    openExternalUri(uri)
                    if (view != null && view.url.isNullOrBlank() && popupStack.size > 1) {
                        popSpecificPopupWebView(view)
                    }
                    return true
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                    if (consoleMessage != null) {
                        android.util.Log.d(
                            "RutaCobroWompi",
                            "[popup.console:${consoleMessage.messageLevel()}] ${consoleMessage.message()} (${consoleMessage.sourceId()}:${consoleMessage.lineNumber()})"
                        )
                    }
                    return super.onConsoleMessage(consoleMessage)
                }

                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    super.onProgressChanged(view, newProgress)
                    if (newProgress >= 85) {
                        popupLoading = false
                    }
                }

                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?
                ): Boolean {
                    val transport = resultMsg?.obj as? WebView.WebViewTransport ?: return false
                    recordPopupTrace("onCreateWindow", view?.url ?: popupCurrentUrl)
                    val childPopup = createPopupWebView()
                    pushPopupWebView(childPopup, resetStack = false)
                    transport.webView = childPopup
                    resultMsg.sendToTarget()
                    return true
                }

                override fun onCloseWindow(window: WebView?) {
                    if (window != null) {
                        popSpecificPopupWebView(window)
                    } else {
                        closeAllPopupWebViews(notifyClosed = true)
                    }
                }
            }
        }
    }

    private fun handleIntentUriInPopup(view: WebView?, rawIntentUri: String): Boolean {
        return try {
            val intent = Intent.parseUri(rawIntentUri, Intent.URI_INTENT_SCHEME).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(packageManager) != null) {
                startActivity(intent)
                true
            } else {
                val fallback = intent.getStringExtra("browser_fallback_url")
                if (!fallback.isNullOrBlank() && fallback.startsWith("http", ignoreCase = true)) {
                    popupCurrentUrl = fallback
                    view?.loadUrl(fallback)
                }
                true
            }
        } catch (_: Exception) {
            true
        }
    }

    private fun destroyWebViewSafe(target: WebView) {
        try {
            (target.parent as? ViewGroup)?.removeView(target)
            target.stopLoading()
            target.destroy()
        } catch (_: Exception) {
            // Ignore WebView cleanup exceptions
        }
    }

    private fun dispatchCheckoutClosed(transactionId: String = "", reference: String = "") {
        val currentUri = if (popupCurrentUrl.isNotBlank()) runCatching { Uri.parse(popupCurrentUrl) }.getOrNull() else null
        val resolvedTxId = transactionId.ifBlank {
            currentUri?.let { runCatching { it.getQueryParameter("id")?.trim().orEmpty() }.getOrDefault("") }.orEmpty()
        }
        val resolvedRef = reference.ifBlank {
            currentUri?.let { runCatching { it.getQueryParameter("reference")?.trim().orEmpty() }.getOrDefault("") }.orEmpty()
        }
        val detailJson = JSONObject()
            .put("transactionId", resolvedTxId)
            .put("reference", resolvedRef)
            .toString()
        notifyJs("window.dispatchEvent(new CustomEvent('rc-checkout-closed', { detail: $detailJson }));")
    }

    private fun popSpecificPopupWebView(target: WebView) {
        val lastUrl = target.url.orEmpty()
        if (lastUrl.isNotBlank()) {
            popupCurrentUrl = lastUrl
        }
        val removed = popupStack.remove(target)
        if (removed) {
            destroyWebViewSafe(target)
        }
        if (popupStack.isEmpty()) {
            dispatchCheckoutClosed()
            popupLoading = false
            popupCurrentUrl = ""
            popupErrorMessage = null
        } else {
            val top = popupStack.lastOrNull()
            popupLoading = false
            popupErrorMessage = null
            popupCurrentUrl = top?.url.orEmpty()
        }
    }

    private fun closeAllPopupWebViews(
        notifyClosed: Boolean,
        transactionId: String = "",
        reference: String = ""
    ) {
        if (notifyClosed) {
            dispatchCheckoutClosed(transactionId = transactionId, reference = reference)
        }
        val existing = popupStack.toList()
        popupStack.clear()
        popupLoading = false
        popupCurrentUrl = ""
        popupErrorMessage = null
        existing.forEach { destroyWebViewSafe(it) }
    }

    private fun isInAppPaymentHost(host: String): Boolean {
        val lower = host.lowercase()
        val allowed = listOf(
            "wompi.co",
            "wompi.com",
            "pse.com.co",
            "bancolombia.com",
            "nequi.com",
            "daviplata.com"
        )
        return allowed.any { domain -> lower == domain || lower.endsWith(".$domain") }
    }

    private fun openExternalUri(uri: Uri): Boolean {
        return try {
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                addCategory(Intent.CATEGORY_BROWSABLE)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
            true
        } catch (_: Exception) {
            try {
                startActivity(
                    Intent(Intent.ACTION_VIEW, uri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                )
                true
            } catch (_: Exception) {
                false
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
                mapOf(
                    "Access-Control-Allow-Origin" to "*",
                    "Cache-Control" to "no-store, no-cache, must-revalidate"
                ),
                stream
            )
        } catch (_: IOException) {
            null
        }
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
        popupStack.forEach { it.onResume() }
    }

    override fun onPause() {
        popupStack.forEach { it.onPause() }
        webView?.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        closeAllPopupWebViews(notifyClosed = false)
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    companion object {
        private const val LOCAL_ASSET_HOST = "localhost"
    }
}
