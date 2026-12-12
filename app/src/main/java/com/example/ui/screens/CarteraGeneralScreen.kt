package com.example.ui.screens

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.example.R
import com.example.data.ClientWithLoans
import com.example.data.formatMoney
import com.example.ui.modals.copyToClipboard
import com.example.ui.theme.AccentAmber
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground
import java.io.File
import java.io.FileOutputStream

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CarteraGeneralScreen(
    allClients: List<ClientWithLoans>,
    initialCompactList: Boolean,
    onBack: () -> Unit,
    onOpenClient: (Long) -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current
  val groups =
      remember(allClients) {
        (listOf("TODOS", "GENERAL") + allClients.map { it.client.groupName })
            .distinct()
            .filter { it.isNotBlank() }
      }

  var selectedGroup by remember { mutableStateOf("TODOS") }
  var nameQuery by remember { mutableStateOf("") }
  var appliedQuery by remember { mutableStateOf("") }
  var omitZeroBalances by remember { mutableStateOf(false) }
  var compactList by remember { mutableStateOf(initialCompactList) }
  var showGroupMenu by remember { mutableStateOf(false) }

  val filtered =
      remember(allClients, selectedGroup, appliedQuery, nameQuery, omitZeroBalances) {
        val q = nameQuery.ifBlank { appliedQuery }
        allClients.filter { item ->
          val matchesGroup =
              selectedGroup == "TODOS" || item.client.groupName.equals(selectedGroup, ignoreCase = true)
          val matchesName =
              q.isBlank() ||
                  item.client.name.contains(q, ignoreCase = true) ||
                  item.client.identification.contains(q, ignoreCase = true) ||
                  item.client.phone.contains(q, ignoreCase = true)
          val matchesBalance = !omitZeroBalances || item.totalBalance > 0.0
          matchesGroup && matchesName && matchesBalance
        }
      }

  val totalClientsCount = filtered.size
  val totalOverdueCount = filtered.sumOf { it.totalOverdueCount }
  val totalBalanceSum = filtered.sumOf { it.totalBalance }
  val totalCapitalSum = filtered.sumOf { it.totalCapital }

  Scaffold(
      containerColor = PureWhite,
      contentWindowInsets = WindowInsets(0, 0, 0, 0),
      topBar = {
        TopAppBar(
            colors =
                TopAppBarDefaults.topAppBarColors(
                    containerColor = CrimsonRed,
                    titleContentColor = PureWhite,
                    navigationIconContentColor = PureWhite,
                ),
            navigationIcon = {
              IconButton(onClick = onBack, modifier = Modifier.testTag("cartera_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back_desc))
              }
            },
            title = {
              Text("Cartera General", fontWeight = FontWeight.Bold)
            },
        )
      },
  ) { innerPadding ->
    Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding).navigationBarsPadding().imePadding(),
        contentAlignment = Alignment.TopCenter,
    ) {
      Column(modifier = Modifier.widthIn(max = 600.dp).fillMaxSize()) {
        // Controls Header
        Surface(
            color = SoftGrayBackground,
            border = BorderStroke(1.dp, DividerGray),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Column(
              modifier = Modifier.fillMaxWidth().padding(12.dp),
              verticalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            // Group selector + BUSCAR
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
              Box(modifier = Modifier.weight(1f)) {
                OutlinedButton(
                    onClick = { showGroupMenu = true },
                    shape = RoundedCornerShape(6.dp),
                    border = BorderStroke(1.dp, CardBorderGray),
                    colors = ButtonDefaults.outlinedButtonColors(containerColor = PureWhite, contentColor = InkBlack),
                    modifier = Modifier.fillMaxWidth().height(42.dp).testTag("cartera_group_selector"),
                ) {
                  Icon(Icons.Default.Groups, contentDescription = null, modifier = Modifier.size(16.dp), tint = AccentBlue)
                  Spacer(Modifier.width(6.dp))
                  Text("Grupo: $selectedGroup", style = MaterialTheme.typography.labelMedium, maxLines = 1)
                }
                DropdownMenu(expanded = showGroupMenu, onDismissRequest = { showGroupMenu = false }) {
                  groups.forEach { g ->
                    DropdownMenuItem(
                        text = { Text(g) },
                        onClick = {
                          selectedGroup = g
                          showGroupMenu = false
                        },
                    )
                  }
                }
              }

              Button(
                  onClick = { appliedQuery = nameQuery },
                  shape = RoundedCornerShape(6.dp),
                  colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                  modifier = Modifier.height(42.dp).testTag("cartera_buscar_button"),
              ) {
                Icon(Icons.Default.Search, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("BUSCAR", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium)
              }
            }

            // 4 Summary Cards: CLIENTES, VENCIDAS, TOTAL, CAPITAL
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
              CarteraStatCard("CLIENTES", totalClientsCount.toString(), AccentBlue, Modifier.weight(1f))
              CarteraStatCard("VENCIDAS", totalOverdueCount.toString(), CrimsonRed, Modifier.weight(1f))
              CarteraStatCard("TOTAL", formatMoney(totalBalanceSum), AccentGreen, Modifier.weight(1.1f))
              CarteraStatCard("CAPITAL", formatMoney(totalCapitalSum), InkBlack, Modifier.weight(1.1f))
            }

            // Checkboxes: Omitir Sin Saldos, Lista Compacta + Botón COMPARTIR
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
              Row(
                  verticalAlignment = Alignment.CenterVertically,
                  modifier = Modifier.clickable { omitZeroBalances = !omitZeroBalances },
              ) {
                Checkbox(
                    checked = omitZeroBalances,
                    onCheckedChange = { omitZeroBalances = it },
                    colors = CheckboxDefaults.colors(checkedColor = CrimsonRed),
                    modifier = Modifier.size(28.dp),
                )
                Text("Omitir Sin Saldos", style = MaterialTheme.typography.labelSmall, color = InkBlack)
              }

              Row(
                  verticalAlignment = Alignment.CenterVertically,
                  modifier = Modifier.clickable { compactList = !compactList },
              ) {
                Checkbox(
                    checked = compactList,
                    onCheckedChange = { compactList = it },
                    colors = CheckboxDefaults.colors(checkedColor = CrimsonRed),
                    modifier = Modifier.size(28.dp),
                )
                Text("Lista Compacta", style = MaterialTheme.typography.labelSmall, color = InkBlack)
              }

              Button(
                  onClick = {
                    shareCarteraGeneral(
                        context = context,
                        group = selectedGroup,
                        clients = filtered,
                        totalBalance = totalBalanceSum,
                        totalCapital = totalCapitalSum,
                        onToast = onToast,
                    )
                  },
                  shape = RoundedCornerShape(6.dp),
                  colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
                  contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                  modifier = Modifier.height(34.dp).testTag("cartera_compartir_button"),
              ) {
                Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(14.dp))
                Spacer(Modifier.width(4.dp))
                Text("COMPARTIR", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
              }
            }

            // Search "Nombre..."
            Row(
                modifier =
                    Modifier.fillMaxWidth()
                        .height(42.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .background(PureWhite)
                        .border(1.dp, CardBorderGray, RoundedCornerShape(8.dp))
                        .padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
              Icon(Icons.Default.Search, contentDescription = null, tint = SlateGray, modifier = Modifier.size(18.dp))
              Spacer(Modifier.width(8.dp))
              BasicTextField(
                  value = nameQuery,
                  onValueChange = { nameQuery = it },
                  singleLine = true,
                  textStyle = MaterialTheme.typography.bodyMedium.copy(color = InkBlack),
                  cursorBrush = SolidColor(CrimsonRed),
                  decorationBox = { inner ->
                    if (nameQuery.isEmpty()) {
                      Text("Nombre...", style = MaterialTheme.typography.bodyMedium, color = SlateGray)
                    }
                    inner()
                  },
                  modifier = Modifier.fillMaxWidth().testTag("cartera_name_search"),
              )
            }
          }
        }

        // Client Cards
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(if (compactList) 6.dp else 10.dp),
        ) {
          items(filtered, key = { it.client.id }) { item ->
            CarteraClientCard(
                item = item,
                compact = compactList,
                onClick = { onOpenClient(item.client.id) },
            )
          }
        }
      }
    }
  }
}

@Composable
private fun CarteraStatCard(
    label: String,
    value: String,
    accentColor: Color,
    modifier: Modifier = Modifier,
) {
  Card(
      colors = CardDefaults.cardColors(containerColor = PureWhite),
      border = BorderStroke(1.dp, CardBorderGray),
      shape = RoundedCornerShape(8.dp),
      modifier = modifier,
  ) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
      Text(label, style = MaterialTheme.typography.labelSmall, color = SlateGray, maxLines = 1)
      Text(
          text = value,
          style = MaterialTheme.typography.titleSmall,
          fontWeight = FontWeight.ExtraBold,
          color = accentColor,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
      )
    }
  }
}

@Composable
private fun CarteraClientCard(
    item: ClientWithLoans,
    compact: Boolean,
    onClick: () -> Unit,
) {
  val cuota = item.primaryLoan?.installmentAmount ?: 0.0
  Card(
      onClick = onClick,
      shape = RoundedCornerShape(8.dp),
      colors = CardDefaults.cardColors(containerColor = PureWhite),
      border = BorderStroke(1.dp, CardBorderGray),
      modifier = Modifier.fillMaxWidth(),
  ) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(if (compact) 8.dp else 12.dp),
        verticalArrangement = Arrangement.spacedBy(if (compact) 4.dp else 6.dp),
    ) {
      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
      ) {
        Text(
            text = item.client.name,
            style = if (compact) MaterialTheme.typography.labelLarge else MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            color = InkBlack,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = "Saldo: ${formatMoney(item.totalBalance)}",
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.ExtraBold,
            color = CrimsonRed,
        )
      }

      if (!compact) {
        Text(
            text = "${item.client.groupName} • ${item.client.phone} • Ruta ${item.client.routeCode}",
            style = MaterialTheme.typography.labelSmall,
            color = SlateGray,
        )
        HorizontalDivider(color = DividerGray)
      }

      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        CarteraMetric("Valor Cuota", formatMoney(cuota), InkBlack)
        CarteraMetric("Vencidas", item.totalOverdueCount.toString(), if (item.totalOverdueCount > 0) CrimsonRed else AccentGreen)
        CarteraMetric("Saldo Capital", formatMoney(item.totalCapital), AccentBlue)
      }
      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        CarteraMetric("Saldo Interes", formatMoney(item.totalInterest), AccentBlue)
        CarteraMetric("Saldo Mora", formatMoney(item.totalMora), AccentAmber)
        CarteraMetric("Saldo", formatMoney(item.totalBalance), CrimsonRed)
      }
    }
  }
}

@Composable
private fun CarteraMetric(label: String, value: String, color: Color) {
  Column {
    Text(label, style = MaterialTheme.typography.labelSmall, color = SlateGray)
    Text(value, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, color = color)
  }
}

private fun shareCarteraGeneral(
    context: Context,
    group: String,
    clients: List<ClientWithLoans>,
    totalBalance: Double,
    totalCapital: Double,
    onToast: (String) -> Unit,
) {
  val summary = buildString {
    appendLine("CARTERA GENERAL - RUTACOBRO ($group)")
    appendLine("Clientes: ${clients.size} | Capital: ${formatMoney(totalCapital)} | Saldo Total: ${formatMoney(totalBalance)}")
    appendLine("--------------------------------")
    clients.forEach {
      appendLine("${it.client.name} | Cuota: ${formatMoney(it.primaryLoan?.installmentAmount ?: 0.0)} | Venc: ${it.totalOverdueCount} | Saldo: ${formatMoney(it.totalBalance)}")
    }
  }

  try {
    val width = 920
    val visible = clients.take(25)
    val height = (260 + visible.size * 64).coerceAtLeast(380)
    val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    canvas.drawColor(android.graphics.Color.WHITE)

    val redBg = Paint().apply { color = android.graphics.Color.parseColor("#C62828") }
    val whiteBold =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = android.graphics.Color.WHITE
          textSize = 32f
          typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    val whiteSmall =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = android.graphics.Color.WHITE
          textSize = 22f
        }
    val darkText =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = android.graphics.Color.parseColor("#14171A")
          textSize = 22f
        }
    val redText =
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
          color = android.graphics.Color.parseColor("#C62828")
          textSize = 22f
          typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    val linePaint =
        Paint().apply {
          color = android.graphics.Color.parseColor("#E5E7EB")
          strokeWidth = 2f
        }

    canvas.drawRect(0f, 0f, width.toFloat(), 116f, redBg)
    canvas.drawText("CARTERA GENERAL ($group)", 32f, 52f, whiteBold)
    canvas.drawText(
        "Clientes: ${clients.size}  •  Capital: ${formatMoney(totalCapital)}  •  Total: ${formatMoney(totalBalance)}",
        32f,
        92f,
        whiteSmall,
    )

    var y = 165f
    visible.forEach { item ->
      canvas.drawText(item.client.name.take(26), 32f, y, darkText)
      canvas.drawText("Venc: ${item.totalOverdueCount}", 470f, y, darkText)
      canvas.drawText("Cap: ${formatMoney(item.totalCapital)}", 600f, y, darkText)
      canvas.drawText(formatMoney(item.totalBalance), 770f, y, redText)
      canvas.drawLine(32f, y + 18f, (width - 32).toFloat(), y + 18f, linePaint)
      y += 58f
    }

    val dir = File(context.cacheDir, "reports").apply { mkdirs() }
    val outFile = File(dir, "cartera_general_${System.currentTimeMillis()}.png")
    FileOutputStream(outFile).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
    val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)

    val intent =
        Intent(Intent.ACTION_SEND).apply {
          type = "image/png"
          putExtra(Intent.EXTRA_STREAM, uri)
          putExtra(Intent.EXTRA_TEXT, summary)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    context.startActivity(Intent.createChooser(intent, "Compartir Cartera General"))
  } catch (_: Exception) {
    copyToClipboard(context, "Cartera General", summary)
    onToast("Resumen de Cartera General copiado al portapapeles")
  }
}
