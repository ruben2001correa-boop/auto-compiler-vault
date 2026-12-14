# ProGuard / R8 rules for Ruta Cobro
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.example.MainActivity$* {
    *;
}
