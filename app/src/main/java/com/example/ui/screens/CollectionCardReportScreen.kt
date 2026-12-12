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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.example.R
import com.example.data.ClientWithLoans
import com.example.data.PaymentEntity
import com.example.data.formatMoney
import com.example.ui.modals.copyToClipboard
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground
import com.example.ui.theme.WhatsAppGreen
import java.io.File
import java.io.FileOutputStream

data class ReportLedgerRow(
    val date: String,
    val label: String,
    val abono: Double,
    val saldo: Double,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CollectionCardReportScreen(
    title: String,
    clientWithLoans: ClientWithLoans?,
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    onBack: () -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current

  val rows: List<ReportLedgerRow> =
      if (clientWithLoans != null) {
        val confirmed = payments.filter { !it.isTemporary }
        if (confirmed.isNotEmpty()) {
          confirmed.map { p ->
            ReportLedgerRow(
                date = p.date,
                label = "${p.paymentMethod} (${p.paymentType})",
                abono = p.amount,
                saldo = p.balanceAfter,
            )
          }
        } else {
          clientWithLoans.loans.map { loan ->
            ReportLedgerRow(
                date = loan.nextDueDate,
                label = "${loan.code} • ${loan.paidInstallments}/${loan.totalInstallments}",
                abono = 0.0,
                saldo = loan.totalBalance,
            )
          }
        }
      } else {
        allClients.map { item ->
          ReportLedgerRow(
              date = item.client.scheduledDate ?: "-",
              label = item.client.name,
              abono = item.primaryLoan?.installmentAmount ?: 0.0,
              saldo = item.totalBalance,
          )
        }
      }

  val totalBalance =
      clientWithLoans?.totalBalance ?: allClients.sumOf { it.totalBalance }
  val totalPaid =
      if (clientWithLoans != null) payments.filter { !it.isTemporary }.sumOf { it.amount }
      else rows.sumOf { it.abono }

  val shareSummary = buildString {
    appendLine("TARJETA DE COBRO - RUTACOBRO")
    appendLine(title)
    appendLine("----------------------------")
    rows.forEach { r ->
      appendLine("${r.date} | ${r.label} | Abono: ${formatMoney(r.abono)} | Saldo: ${formatMoney(r.saldo)}")
    }
    appendLine("----------------------------")
    appendLine("Total Abonos: ${formatMoney(totalPaid)}")
    appendLine("Saldo Total: ${formatMoney(totalBalance)}")
  }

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
              IconButton(onClick = onBack, modifier = Modifier.testTag("report_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back_desc))
              }
            },
            title = {
              Text(
                  text = "Tarjeta de Cobro / Reporte",
                  fontWeight = FontWeight.Bold,
              )
            },
        )
      },
      bottomBar = {
        Row(
            modifier =
                Modifier.fillMaxWidth()
                    .background(PureWhite)
                    .navigationBarsPadding()
                    .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          OutlinedButton(
              onClick = {
                copyToClipboard(context, "Tarjeta de Cobro", shareSummary)
                onToast("Resumen copiado al portapapeles")
              },
              shape = RoundedCornerShape(8.dp),
              border = BorderStroke(1.dp, AccentBlue),
              colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentBlue),
              contentPadding = PaddingValues(horizontal = 8.dp),
              modifier = Modifier.weight(0.9f).height(48.dp).testTag("copy_report_button"),
          ) {
            Icon(Icons.Default.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text("Copiar", maxLines = 1)
          }

          Button(
              onClick = {
                shareReportViaFileProvider(
                    context = context,
                    title = title,
                    rows = rows,
                    totalPaid = totalPaid,
                    totalBalance = totalBalance,
                    shareSummary = shareSummary,
                    preferWhatsApp = true,
                    onToast = onToast,
                )
              },
              shape = RoundedCornerShape(8.dp),
              colors = ButtonDefaults.buttonColors(containerColor = WhatsAppGreen),
              contentPadding = PaddingValues(horizontal = 8.dp),
              modifier = Modifier.weight(1.1f).height(48.dp).testTag("share_report_whatsapp_button"),
          ) {
            Icon(Icons.Default.Chat, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text("WhatsApp", fontWeight = FontWeight.Bold, maxLines = 1)
          }

          Button(
              onClick = {
                shareReportViaFileProvider(
                    context = context,
                    title = title,
                    rows = rows,
                    totalPaid = totalPaid,
                    totalBalance = totalBalance,
                    shareSummary = shareSummary,
                    preferWhatsApp = false,
                    onToast = onToast,
                )
              },
              shape = RoundedCornerShape(8.dp),
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
              contentPadding = PaddingValues(horizontal = 8.dp),
              modifier = Modifier.weight(1.1f).height(48.dp).testTag("share_report_button"),
          ) {
            Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text(stringResource(R.string.share_button), fontWeight = FontWeight.Bold, maxLines = 1)
          }
        }
      },
  ) { innerPadding ->
    Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding),
        contentAlignment = Alignment.TopCenter,
    ) {
      LazyColumn(
          modifier = Modifier.widthIn(max = 600.dp).fillMaxSize(),
          contentPadding = PaddingValues(16.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp),
      ) {
        item {
          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = InkBlack)
              Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Total Abonos: ${formatMoney(totalPaid)}", color = AccentGreen, fontWeight = FontWeight.Bold)
                Text("Saldo: ${formatMoney(totalBalance)}", color = CrimsonRed, fontWeight = FontWeight.ExtraBold)
              }
            }
          }
        }

        // Table Header: Fecha | Abonos | Saldo
        item {
          Card(
              shape = RoundedCornerShape(topStart = 8.dp, topEnd = 8.dp),
              colors = CardDefaults.cardColors(containerColor = CrimsonRed),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
              Text("Fecha", color = PureWhite, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1.2f))
              Text("Abonos", color = PureWhite, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.End, modifier = Modifier.weight(0.9f))
              Text("Saldo", color = PureWhite, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.End, modifier = Modifier.weight(0.9f))
            }
          }
        }

        if (rows.isEmpty()) {
          item {
            Text(
                text = "Sin movimientos registrados todavía.",
                color = SlateGray,
                modifier = Modifier.padding(16.dp),
            )
          }
        } else {
          items(rows) { row ->
            Column(modifier = Modifier.fillMaxWidth()) {
              Row(
                  modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                Column(modifier = Modifier.weight(1.2f)) {
                  Text(row.date, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, color = InkBlack)
                  Text(row.label, style = MaterialTheme.typography.labelSmall, color = SlateGray)
                }
                Text(
                    text = formatMoney(row.abono),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = AccentGreen,
                    textAlign = TextAlign.End,
                    modifier = Modifier.weight(0.9f),
                )
                Text(
                    text = formatMoney(row.saldo),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Bold,
                    color = CrimsonRed,
                    textAlign = TextAlign.End,
                    modifier = Modifier.weight(0.9f),
                )
              }
              HorizontalDivider(color = DividerGray)
            }
          }
        }
      }
    }
  }
}

private fun shareReportViaFileProvider(
    context: Context,
    title: String,
    rows: List<ReportLedgerRow>,
    totalPaid: Double,
    totalBalance: Double,
    shareSummary: String,
    preferWhatsApp: Boolean = false,
    onToast: (String) -> Unit,
) {
  try {
    val uri = generateCollectionCardImageUri(context, title, rows, totalPaid, totalBalance)
    val shareIntent =
        Intent(Intent.ACTION_SEND).apply {
          type = "image/png"
          putExtra(Intent.EXTRA_STREAM, uri)
          putExtra(Intent.EXTRA_SUBJECT, "Tarjeta de Cobro - $title")
          putExtra(Intent.EXTRA_TEXT, shareSummary)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    if (preferWhatsApp) {
      val pm = context.packageManager
      val targetPkg =
          listOf("com.whatsapp", "com.whatsapp.w4b").firstOrNull { pkg ->
            try {
              pm.getPackageInfo(pkg, 0)
              true
            } catch (_: Exception) {
              false
            }
          }
      if (targetPkg != null) {
        shareIntent.setPackage(targetPkg)
        context.startActivity(shareIntent)
        return
      }
    }
    context.startActivity(Intent.createChooser(shareIntent, "Compartir Tarjeta de Cobro"))
  } catch (_: Exception) {
    try {
      val fallbackIntent =
          Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "Tarjeta de Cobro - $title")
            putExtra(Intent.EXTRA_TEXT, shareSummary)
          }
      context.startActivity(Intent.createChooser(fallbackIntent, "Compartir Tarjeta de Cobro"))
    } catch (_: Exception) {
      copyToClipboard(context, "Tarjeta de Cobro", shareSummary)
      onToast("Resumen copiado al portapapeles")
    }
  }
}

private fun generateCollectionCardImageUri(
    context: Context,
    title: String,
    rows: List<ReportLedgerRow>,
    totalPaid: Double,
    totalBalance: Double,
): Uri {
  val width = 900
  val rowHeight = 68
  val visibleRows = rows.take(25)
  val height = (300 + visibleRows.size * rowHeight).coerceAtLeast(420)

  val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
  val canvas = Canvas(bitmap)
  canvas.drawColor(android.graphics.Color.WHITE)

  val redPaint = Paint().apply { color = android.graphics.Color.parseColor("#C62828") }
  val headerTextPaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.WHITE
        textSize = 36f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      }
  val subHeaderPaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.WHITE
        textSize = 24f
      }
  val titlePaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.parseColor("#14171A")
        textSize = 28f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      }
  val rowPaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.parseColor("#14171A")
        textSize = 22f
      }
  val mutedPaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.parseColor("#536471")
        textSize = 18f
      }
  val greenPaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.parseColor("#2E7D32")
        textSize = 24f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      }
  val redTextPaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = android.graphics.Color.parseColor("#C62828")
        textSize = 24f
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      }
  val linePaint =
      Paint().apply {
        color = android.graphics.Color.parseColor("#E5E7EB")
        strokeWidth = 2f
      }

  // Top Header
  canvas.drawRect(0f, 0f, width.toFloat(), 130f, redPaint)
  canvas.drawText("TARJETA DE COBRO - RUTACOBRO", 36f, 58f, headerTextPaint)
  canvas.drawText(title, 36f, 102f, subHeaderPaint)

  // Summary bar
  canvas.drawText("Total Abonos: ${formatMoney(totalPaid)}", 36f, 178f, greenPaint)
  canvas.drawText("Saldo Total: ${formatMoney(totalBalance)}", 500f, 178f, redTextPaint)

  // Table header
  canvas.drawRect(36f, 204f, (width - 36).toFloat(), 252f, redPaint)
  canvas.drawText("FECHA", 54f, 236f, subHeaderPaint)
  canvas.drawText("ABONOS", 490f, 236f, subHeaderPaint)
  canvas.drawText("SALDO", 720f, 236f, subHeaderPaint)

  var y = 290f
  visibleRows.forEach { r ->
    canvas.drawText(r.date, 54f, y, titlePaint.apply { textSize = 22f })
    canvas.drawText(r.label.take(30), 54f, y + 26f, mutedPaint)
    canvas.drawText(formatMoney(r.abono), 490f, y + 10f, greenPaint.apply { textSize = 22f })
    canvas.drawText(formatMoney(r.saldo), 720f, y + 10f, redTextPaint.apply { textSize = 22f })
    canvas.drawLine(36f, y + 40f, (width - 36).toFloat(), y + 40f, linePaint)
    y += rowHeight
  }

  val reportsDir = File(context.cacheDir, "reports").apply { mkdirs() }
  val outFile = File(reportsDir, "tarjeta_cobro_${System.currentTimeMillis()}.png")
  FileOutputStream(outFile).use { stream -> bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream) }
  return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
}
