package com.example.ui.modals

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AttachMoney
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.ScheduleSend
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SignalCellularAlt
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.example.data.CapitalBaseEntity
import com.example.data.ClientNoteEntity
import com.example.data.ClientWithLoans
import com.example.data.ExpenseEntity
import com.example.data.PaymentEntity
import com.example.data.SaleEntity
import com.example.data.formatMoney
import com.example.data.todayString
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

@Composable
fun LowSignalSyncDialog(
    lowSignalMode: Boolean,
    pendingOfflinePayments: List<PaymentEntity>,
    onToggleLowSignal: (Boolean) -> Unit,
    onSyncAllPayments: () -> Unit,
    onDismiss: () -> Unit,
) {
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.SignalCellularAlt, contentDescription = null, tint = AccentGreen)
          Spacer(Modifier.width(8.dp))
          Text("Baja Señal Internet", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
          ) {
            Text("Operación Offline Local", fontWeight = FontWeight.SemiBold)
            Switch(
                checked = lowSignalMode,
                onCheckedChange = onToggleLowSignal,
                colors = SwitchDefaults.colors(checkedThumbColor = PureWhite, checkedTrackColor = AccentGreen),
            )
          }
          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Pagos en cola temporal/offline: ${pendingOfflinePayments.size}", fontWeight = FontWeight.Bold, color = CrimsonRed)
              Text(
                  text = "Total pendiente por procesar: ${formatMoney(pendingOfflinePayments.sumOf { it.amount })}",
                  style = MaterialTheme.typography.bodySmall,
                  color = SlateGray,
              )
            }
          }
          Button(
              onClick = {
                onSyncAllPayments()
                onDismiss()
              },
              enabled = pendingOfflinePayments.isNotEmpty(),
              colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
              modifier = Modifier.fillMaxWidth().testTag("sync_offline_payments_button"),
          ) {
            Text("Sincronizar Pagos Pendientes (${pendingOfflinePayments.size})")
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun CentroDescargasDialog(
    routeCode: String,
    companyName: String,
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    onToast: (String) -> Unit,
    onDismiss: () -> Unit,
) {
  val context = LocalContext.current

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Download, contentDescription = null, tint = AccentBlue)
          Spacer(Modifier.width(8.dp))
          Text("Centro Descargas", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("Exporta o comparte listados y documentos de la ruta $routeCode:", style = MaterialTheme.typography.bodySmall, color = SlateGray)

          DownloadActionButton("Exportar Listado de Clientes (CSV)", AccentBlue) {
            val sb = StringBuilder("Posicion,Nombre,Identificacion,Telefono,Grupo,Saldo\n")
            allClients.sortedBy { it.client.position }.forEach { c ->
              sb.append("${c.client.position},\"${c.client.name}\",${c.client.identification},${c.client.phone},${c.client.groupName},${c.totalBalance}\n")
            }
            shareTextFile(context, "clientes_$routeCode.csv", "text/csv", sb.toString(), "Listado de Clientes $routeCode", onToast)
          }

          DownloadActionButton("Exportar Cartera General (CSV)", CrimsonRed) {
            val sb = StringBuilder("Cliente,Cuota,Vencidas,Capital,Interes,Mora,Saldo\n")
            allClients.forEach { c ->
              val quota = c.primaryLoan?.installmentAmount ?: 0.0
              sb.append("\"${c.client.name}\",$quota,${c.totalOverdueCount},${c.totalCapital},${c.totalInterest},${c.totalMora},${c.totalBalance}\n")
            }
            shareTextFile(context, "cartera_$routeCode.csv", "text/csv", sb.toString(), "Cartera General $routeCode", onToast)
          }

          DownloadActionButton("Exportar Pagos Recientes (CSV)", AccentGreen) {
            val map = allClients.associateBy { it.client.id }
            val sb = StringBuilder("Fecha,Cliente,Monto,Metodo,Tipo,SaldoDespues\n")
            payments.filter { !it.isTemporary }.forEach { p ->
              val name = map[p.clientId]?.client?.name ?: "Cliente #${p.clientId}"
              sb.append("${p.date},\"$name\",${p.amount},${p.paymentMethod},${p.paymentType},${p.balanceAfter}\n")
            }
            shareTextFile(context, "pagos_$routeCode.csv", "text/csv", sb.toString(), "Reporte de Pagos $routeCode", onToast)
          }

          DownloadActionButton("Contrato de Préstamo en Blanco (TXT)", InkBlack) {
            val contract = buildBlankContractText(companyName, routeCode)
            shareTextFile(context, "contrato_blanco_$routeCode.txt", "text/plain", contract, "Contrato en Blanco", onToast)
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
private fun DownloadActionButton(label: String, color: androidx.compose.ui.graphics.Color, onClick: () -> Unit) {
  OutlinedButton(
      onClick = onClick,
      shape = RoundedCornerShape(8.dp),
      border = BorderStroke(1.dp, color),
      modifier = Modifier.fillMaxWidth(),
  ) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
      Icon(Icons.Default.Share, contentDescription = null, tint = color, modifier = Modifier.size(16.dp))
      Spacer(Modifier.width(8.dp))
      Text(label, color = InkBlack, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
    }
  }
}

private fun shareTextFile(
    context: Context,
    fileName: String,
    mimeType: String,
    content: String,
    subject: String,
    onToast: (String) -> Unit,
) {
  try {
    val dir = File(context.cacheDir, "reports").apply { mkdirs() }
    val outFile = File(dir, fileName)
    outFile.writeText(content)
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
    val intent =
        Intent(Intent.ACTION_SEND).apply {
          type = mimeType
          putExtra(Intent.EXTRA_STREAM, uri)
          putExtra(Intent.EXTRA_SUBJECT, subject)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    context.startActivity(Intent.createChooser(intent, subject))
  } catch (e: Exception) {
    onToast("No se pudo compartir: ${e.message ?: "error"}")
  }
}

private fun buildBlankContractText(companyName: String, routeCode: String): String =
    """
    CONTRATO DE PRÉSTAMO / PAGARÉ
    Empresa: $companyName  •  Ruta: $routeCode
    Fecha: ____ / ____ / 20____

    Yo, ________________________________________________ identificado(a) con CC/DNI N° ______________________,
    residente en ________________________________________________________, teléfono _______________________,
    declaro haber recibido a satisfacción la suma de ${'$'}_______________________ en calidad de préstamo,
    comprometiéndome a cancelar en ______ cuotas de ${'$'}_____________________ con periodicidad ________________.

    Firma Deudor: _____________________________      Huella: [       ]
    Firma Codeudor/Ref: _______________________      Teléfono: ____________________
    """.trimIndent()

@Composable
fun GananciasDialog(
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    expenses: List<ExpenseEntity>,
    sales: List<SaleEntity>,
    onDismiss: () -> Unit,
) {
  val confirmed = payments.filter { !it.isTemporary }
  val totalCapitalLent = allClients.flatMap { it.loans }.sumOf { it.capitalInitial }
  val collectedInterest = confirmed.sumOf { it.appliedInterest + it.appliedMora }
  val pendingInterest = allClients.sumOf { it.totalInterest + it.totalMora }
  val totalSalesProfitEstimate = sales.sumOf { it.total * 0.25 }
  val totalExpenses = expenses.sumOf { it.amount }
  val netProfit = collectedInterest + totalSalesProfitEstimate - totalExpenses

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.AttachMoney, contentDescription = null, tint = AccentGreen)
          Spacer(Modifier.width(8.dp))
          Text("Ganancias y Utilidad", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          StatPairRow("Capital Colocado Total", formatMoney(totalCapitalLent), InkBlack)
          StatPairRow("Interés + Mora Cobrada", formatMoney(collectedInterest), AccentGreen)
          StatPairRow("Interés + Mora Por Cobrar", formatMoney(pendingInterest), AccentBlue)
          StatPairRow("Utilidad Est. Ventas", formatMoney(totalSalesProfitEstimate), AccentAmber)
          StatPairRow("Gastos Operativos", formatMoney(totalExpenses), CrimsonRed)
          HorizontalDivider(color = DividerGray)
          StatPairRow("Utilidad Neta Realizada", formatMoney(netProfit), if (netProfit >= 0) AccentGreen else CrimsonRed)
        }
      },
      confirmButton = {
        Button(onClick = onDismiss, colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed)) {
          Text("Cerrar")
        }
      },
  )
}

@Composable
private fun StatPairRow(label: String, value: String, color: androidx.compose.ui.graphics.Color) {
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
    Text(label, style = MaterialTheme.typography.bodySmall, color = SlateGray)
    Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = color)
  }
}

@Composable
fun BasesDialog(
    routeCode: String,
    bases: List<CapitalBaseEntity>,
    startInNewMode: Boolean = false,
    onAddBase: (amount: Double, description: String, date: String) -> Unit,
    onDeleteBase: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var amountText by remember { mutableStateOf("") }
  var description by remember { mutableStateOf(if (startInNewMode) "Entrega de base del día" else "") }
  var date by remember { mutableStateOf(todayString()) }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.AccountBalance, contentDescription = null, tint = AccentBlue)
          Spacer(Modifier.width(8.dp))
          Text(if (startInNewMode) "Nueva Base" else "Bases de Ruta ($routeCode)", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = amountText,
              onValueChange = { amountText = it },
              label = { Text("Monto de base ($)") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("base_amount_input"),
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                label = { Text("Descripción") },
                singleLine = true,
                modifier = Modifier.weight(1.4f),
            )
            OutlinedTextField(
                value = date,
                onValueChange = { date = it },
                label = { Text("Fecha") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
          }
          Button(
              onClick = {
                val amt = amountText.toDoubleOrNull() ?: 0.0
                if (amt > 0) {
                  onAddBase(amt, description, date)
                  amountText = ""
                  description = ""
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
              modifier = Modifier.fillMaxWidth().testTag("add_base_button"),
          ) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text("Registrar Base")
          }

          HorizontalDivider(color = DividerGray)
          Text("Total Bases: ${formatMoney(bases.sumOf { it.amount })}", fontWeight = FontWeight.Bold, color = AccentBlue)
          LazyColumn(modifier = Modifier.fillMaxWidth().height(170.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(bases, key = { it.id }) { b ->
              Card(
                  colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                  border = BorderStroke(1.dp, DividerGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(b.description, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text("${b.date} • ${b.routeCode}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  Text(formatMoney(b.amount), fontWeight = FontWeight.Bold, color = AccentGreen)
                  IconButton(onClick = { onDeleteBase(b.id) }) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar base", tint = CrimsonRed)
                  }
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun AllNotesDialog(
    notes: List<ClientNoteEntity>,
    clients: List<ClientWithLoans>,
    onDeleteNote: (Long) -> Unit,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val clientMap = remember(clients) { clients.associateBy { it.client.id } }
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Notas de Clientes (${notes.size})", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        if (notes.isEmpty()) {
          Text("No hay notas registradas aún.", color = SlateGray)
        } else {
          LazyColumn(modifier = Modifier.fillMaxWidth().height(300.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(notes, key = { it.id }) { note ->
              val name = clientMap[note.clientId]?.client?.name ?: "Cliente #${note.clientId}"
              Card(
                  onClick = {
                    onDismiss()
                    onOpenClient(note.clientId)
                  },
                  colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                  border = BorderStroke(1.dp, CardBorderGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall, color = AccentBlue)
                    Text(note.content, style = MaterialTheme.typography.bodySmall, color = InkBlack)
                    Text(note.date, style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  IconButton(onClick = { onDeleteNote(note.id) }) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar nota", tint = CrimsonRed)
                  }
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun HiddenClientsDialog(
    allClients: List<ClientWithLoans>,
    onSetHidden: (clientId: Long, hidden: Boolean) -> Unit,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val hiddenList = allClients.filter { it.client.isHidden }
  val activeList = allClients.filter { !it.client.isHidden }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.VisibilityOff, contentDescription = null, tint = SlateGray)
          Spacer(Modifier.width(8.dp))
          Text("Clientes Ocultos (${hiddenList.size})", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          if (hiddenList.isEmpty()) {
            Text("No tienes clientes ocultos.", style = MaterialTheme.typography.bodySmall, color = SlateGray)
          } else {
            Text("Ocultos (toca Mostrar para devolver a ruta):", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = CrimsonRed)
            hiddenList.forEach { item ->
              Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, CardBorderGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(item.client.name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text(formatMoney(item.totalBalance), style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  TextButton(onClick = { onSetHidden(item.client.id, false) }) {
                    Icon(Icons.Default.Visibility, contentDescription = null, modifier = Modifier.size(16.dp), tint = AccentGreen)
                    Spacer(Modifier.width(4.dp))
                    Text("Mostrar", color = AccentGreen)
                  }
                }
              }
            }
          }

          if (activeList.isNotEmpty()) {
            HorizontalDivider(color = DividerGray)
            Text("Ocultar un cliente activo:", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
            activeList.take(10).forEach { item ->
              Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                TextButton(
                    onClick = {
                      onDismiss()
                      onOpenClient(item.client.id)
                    },
                    modifier = Modifier.weight(1f),
                ) {
                  Text(item.client.name, color = InkBlack, modifier = Modifier.fillMaxWidth())
                }
                TextButton(onClick = { onSetHidden(item.client.id, true) }) {
                  Text("Ocultar", color = CrimsonRed)
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun PaymentMethodsReportDialog(
    payments: List<PaymentEntity>,
    onDismiss: () -> Unit,
) {
  val confirmed = payments.filter { !it.isTemporary }
  val grouped = confirmed.groupBy { it.paymentMethod.ifBlank { "Efectivo" } }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Reporte por Medio de Pago", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          if (grouped.isEmpty()) {
            Text("No hay pagos confirmados.", color = SlateGray)
          } else {
            grouped.entries.forEach { (method, list) ->
              Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, CardBorderGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                  Column {
                    Text(method, fontWeight = FontWeight.Bold, color = InkBlack)
                    Text("${list.size} movimiento(s)", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  Text(formatMoney(list.sumOf { it.amount }), fontWeight = FontWeight.ExtraBold, color = AccentGreen)
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun DailyPaymentsReportDialog(
    payments: List<PaymentEntity>,
    onDismiss: () -> Unit,
) {
  val grouped = payments.filter { !it.isTemporary }.groupBy { it.date }.toList().sortedByDescending { it.first }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Abono por Día", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        if (grouped.isEmpty()) {
          Text("No hay abonos registrados.", color = SlateGray)
        } else {
          LazyColumn(modifier = Modifier.fillMaxWidth().height(260.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(grouped, key = { it.first }) { (date, list) ->
              Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, CardBorderGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(10.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                  Column {
                    Text(date, fontWeight = FontWeight.Bold, color = InkBlack)
                    Text("${list.size} abono(s)", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  Text(formatMoney(list.sumOf { it.amount }), fontWeight = FontWeight.ExtraBold, color = AccentGreen)
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun TemporaryPaymentsDialog(
    temporaryPayments: List<PaymentEntity>,
    clients: List<ClientWithLoans>,
    onProcessAll: () -> Unit,
    onConfirmOne: (Long) -> Unit,
    onDeleteOne: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val clientMap = remember(clients) { clients.associateBy { it.client.id } }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.ScheduleSend, contentDescription = null, tint = AccentAmber)
          Spacer(Modifier.width(8.dp))
          Text("Registrados Temporariamente", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          if (temporaryPayments.isEmpty()) {
            Text("No hay pagos temporales pendientes.", color = SlateGray)
          } else {
            Button(
                onClick = onProcessAll,
                colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
                modifier = Modifier.fillMaxWidth().testTag("process_temp_payments_button"),
            ) {
              Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp))
              Spacer(Modifier.width(6.dp))
              Text("Procesar estos pagos (${temporaryPayments.size})", fontWeight = FontWeight.Bold)
            }
            LazyColumn(modifier = Modifier.fillMaxWidth().height(230.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              items(temporaryPayments, key = { it.id }) { p ->
                val name = clientMap[p.clientId]?.client?.name ?: "Cliente #${p.clientId}"
                Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
                  Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                      Text(name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                      Text("${p.date} • ${formatMoney(p.amount)} (${p.paymentMethod})", style = MaterialTheme.typography.labelSmall, color = AccentBlue)
                    }
                    IconButton(onClick = { onConfirmOne(p.id) }) {
                      Icon(Icons.Default.Check, contentDescription = "Confirmar", tint = AccentGreen)
                    }
                    IconButton(onClick = { onDeleteOne(p.id) }) {
                      Icon(Icons.Default.Delete, contentDescription = "Eliminar", tint = CrimsonRed)
                    }
                  }
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun AdditionalChargesReportDialog(
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val clientMap = remember(allClients) { allClients.associateBy { it.client.id } }
  val loansWithExtra =
      allClients.flatMap { c ->
        c.loans.filter { it.moraRemaining > 0.0 || it.note.contains("+Adicional", ignoreCase = true) }
            .map { c.client to it }
      }
  val moraPayments = payments.filter { !it.isTemporary && it.appliedMora > 0.0 }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Cobros Adicionales y Mora", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        LazyColumn(modifier = Modifier.fillMaxWidth().height(280.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          if (loansWithExtra.isEmpty() && moraPayments.isEmpty()) {
            item { Text("No hay cobros adicionales ni moras pendientes.", color = SlateGray) }
          } else {
            items(loansWithExtra, key = { it.second.id }) { (client, loan) ->
              Card(
                  onClick = {
                    onDismiss()
                    onOpenClient(client.id)
                  },
                  colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                  border = BorderStroke(1.dp, CardBorderGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Column(modifier = Modifier.padding(8.dp)) {
                  Text("${client.name} • ${loan.code}", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                  Text("Mora pendiente: ${formatMoney(loan.moraRemaining)} • Saldo: ${formatMoney(loan.totalBalance)}", style = MaterialTheme.typography.labelSmall, color = AccentAmber)
                }
              }
            }
            items(moraPayments, key = { "pm_${it.id}" }) { p ->
              val name = clientMap[p.clientId]?.client?.name ?: "Cliente #${p.clientId}"
              Card(colors = CardDefaults.cardColors(containerColor = PureWhite), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                  Text("$name (${p.date})", style = MaterialTheme.typography.labelSmall)
                  Text("Mora pagada: ${formatMoney(p.appliedMora)}", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = AccentGreen)
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}
