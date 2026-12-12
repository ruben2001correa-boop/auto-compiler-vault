package com.example.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

fun buildRutaCobroTypography(scale: Float = 1.0f): Typography {
  val s = scale.coerceIn(1.0f, 1.8f)
  return Typography(
      headlineMedium =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Bold,
              fontSize = (24f * s).sp,
              lineHeight = (30f * s).sp,
          ),
      headlineSmall =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Bold,
              fontSize = (20f * s).sp,
              lineHeight = (26f * s).sp,
          ),
      titleLarge =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Bold,
              fontSize = (18f * s).sp,
              lineHeight = (24f * s).sp,
          ),
      titleMedium =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.SemiBold,
              fontSize = (15f * s).sp,
              lineHeight = (20f * s).sp,
          ),
      titleSmall =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.SemiBold,
              fontSize = (13f * s).sp,
              lineHeight = (18f * s).sp,
          ),
      bodyLarge =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Normal,
              fontSize = (15f * s).sp,
              lineHeight = (21f * s).sp,
          ),
      bodyMedium =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Normal,
              fontSize = (13f * s).sp,
              lineHeight = (18f * s).sp,
          ),
      bodySmall =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Normal,
              fontSize = (12f * s).sp,
              lineHeight = (16f * s).sp,
          ),
      labelLarge =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Bold,
              fontSize = (13f * s).sp,
              lineHeight = (18f * s).sp,
          ),
      labelMedium =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.SemiBold,
              fontSize = (11f * s).sp,
              lineHeight = (15f * s).sp,
          ),
      labelSmall =
          TextStyle(
              fontFamily = FontFamily.SansSerif,
              fontWeight = FontWeight.Medium,
              fontSize = (10f * s).sp,
              lineHeight = (14f * s).sp,
          ),
  )
}
