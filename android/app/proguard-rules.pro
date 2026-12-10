# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.

# Capacitor: 保留桥接类与 JS 接口，避免混淆导致 WebView 与原生通信失败
-keep class com.getcapacitor.** { *; }
-keep class * implements com.getcapacitor.Plugin { *; }
-keepclassmembers class * {
    @com.getcapacitor.JavascriptInterface <methods>;
}
-keepclassmembers class com.getcapacitor.JSObject { *; }

# 保留 WebView JS 接口类
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# 保留应用包名下的类（含 MainActivity 等）
-keep class com.mosejianghu.local.** { *; }

# Cordova 插件
-keep class org.apache.cordova.** { *; }

# 保留原生方法
-keepclasseswithmembernames class * {
    native <methods>;
}

# 保留 Parcelable
-keepclassmembers class * implements android.os.Parcelable {
    public static final ** CREATOR;
}

# 保留枚举
-keepclassmembers enum * {
    public static **[] values();
    public static ** valueOf(java.lang.String);
}
