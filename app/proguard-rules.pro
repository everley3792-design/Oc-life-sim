# kotlinx.serialization：保留序列化器
-keepattributes *Annotation*, InnerClasses
-keepclassmembers class oc.core.** { *** Companion; }
-keepclasseswithmembers class oc.core.** { kotlinx.serialization.KSerializer serializer(...); }
-keep class oc.core.**$$serializer { *; }
