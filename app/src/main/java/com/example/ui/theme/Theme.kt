package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.shape.RoundedCornerShape

private val RutaCobroColorScheme =
    lightColorScheme(
        primary = CrimsonRed,
        onPrimary = PureWhite,
        primaryContainer = CrimsonRedLight,
        onPrimaryContainer = CrimsonRedDark,
        secondary = AccentBlue,
        onSecondary = PureWhite,
        secondaryContainer = AccentBlueLight,
        onSecondaryContainer = AccentBlue,
        tertiary = AccentGreen,
        onTertiary = PureWhite,
        tertiaryContainer = AccentGreenLight,
        onTertiaryContainer = AccentGreen,
        background = PureWhite,
        onBackground = InkBlack,
        surface = PureWhite,
        onSurface = InkBlack,
        surfaceVariant = SoftGrayBackground,
        onSurfaceVariant = SlateGray,
        outline = CardBorderGray,
        outlineVariant = DividerGray,
        error = ActionRed,
        onError = PureWhite,
    )

val RutaCobroShapes =
    Shapes(
        extraSmall = RoundedCornerShape(4.dp),
        small = RoundedCornerShape(8.dp),
        medium = RoundedCornerShape(10.dp),
        large = RoundedCornerShape(14.dp),
        extraLarge = RoundedCornerShape(20.dp),
    )

@Composable
fun RutaCobroTheme(
    fontScaleMultiplier: Float = 1.0f,
    content: @Composable () -> Unit,
) {
  MaterialTheme(
      colorScheme = RutaCobroColorScheme,
      typography = buildRutaCobroTypography(fontScaleMultiplier),
      shapes = RutaCobroShapes,
      content = content,
  )
}
