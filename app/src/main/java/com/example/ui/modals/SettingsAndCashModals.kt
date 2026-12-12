package com.example.ui.modals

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
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.EventAvailable
import androidx.compose.material.icons.filled.MoneyOff
import androidx.compose.material.icons.filled.Restore
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Warning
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
import androidx.compose.material3.Surface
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.data.ClientWithLoans
import com.example.data.DisplaySettings
import com.example.data.ExpenseEntity
import com.example.data.PaymentEntity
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

@Composable
fun AjustePrincipalDialog(
    settings: DisplaySettings,
    onDismiss: () -> Unit,
    onToggleCompactList: (Boolean) -> Unit,
    onToggleShowIcons: (Boolean) -> Unit,
    onToggleHideClients: (Boolean) -> Unit,
    onSelectFontScale: (Float) -> Unit,
    onSelectRowHeight: (Float) -> Unit,
    onOpenRecaudoCobrador: () -> Unit,
    onOpenRecuperarCliente: () -> Unit,
    onOpenPrestamosVencidos: () -> Unit,
    onOpenMisGastos: () -> Unit,
    onOpenCancelacionesDia: () -> Unit,
) {
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Settings, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Ajuste Principal", fontWeight = FontWeight.Bold, color = InkBlack)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          SettingSwitchRow(
              label = "Lista Compacta",
              checked = settings.compactList,
              onCheckedChange = onToggleCompactList,
              testTag = "setting_compact_list",
          )
          SettingSwitchRow(
              label = "Mostrar icono",
              checked = settings.showIcons,
              onCheckedChange = onToggleShowIcons,
              testTag = "setting_show_icons",
          )
          SettingSwitchRow(
              label = "Ocultar Clientes (Saldo $0)",
              checked = settings.hideClients,
              onCheckedChange = onToggleHideClients,
              testTag = "setting_hide_clients",
          )

          HorizontalDivider(color = DividerGray)

          Text("Tamaño Letra", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("1.0X" to 1.0f, "1.25X" to 1.25f, "1.5X" to 1.5f).forEach { (lbl, value) ->
              val selected = kotlin.math.abs(settings.fontScale - value) < 0.05f
              Surface(
                  onClick = { onSelectFontScale(value) },
                  shape = RoundedCornerShape(6.dp),
                  color = if (selected) CrimsonRed else SoftGrayBackground,
                  border = BorderStroke(1.dp, if (selected) CrimsonRed else CardBorderGray),
                  modifier = Modifier.weight(1f),
              ) {
                Text(
                    text = lbl,
                    color = if (selected) PureWhite else InkBlack,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                )
              }
            }
          }

          Text("Altura Filas", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("Baja" to 0.85f, "Normal" to 1.0f, "Alta" to 1.25f).forEach { (lbl, value) ->
              val selected = kotlin.math.abs(settings.rowHeightScale - value) < 0.05f
              Surface(
                  onClick = { onSelectRowHeight(value) },
                  shape = RoundedCornerShape(6.dp),
                  color = if (selected) AccentBlue else SoftGrayBackground,
                  border = BorderStroke(1.dp, if (selected) AccentBlue else CardBorderGray),
                  modifier = Modifier.weight(1f),
              ) {
                Text(
                    text = lbl,
                    color = if (selected) PureWhite else InkBlack,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                )
              }
            }
          }

          HorizontalDivider(color = DividerGray)
          Text("Accesos de Gestión", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = CrimsonRed)

          SettingAccessButton("Recaudo Cobrador", Icons.Default.AccountBalanceWallet, AccentGreen) {
            onDismiss()
            onOpenRecaudoCobrador()
          }
          SettingAccessButton("Recuperar Cliente", Icons.Default.Restore, AccentBlue) {
            onDismiss()
            onOpenRecuperarCliente()
          }
          SettingAccessButton("Prestamos Vencidos", Icons.Default.Warning, CrimsonRed) {
            onDismiss()
            onOpenPrestamosVencidos()
          }
          SettingAccessButton("Mis Gastos", Icons.Default.MoneyOff, AccentAmber) {
            onDismiss()
            onOpenMisGastos()
          }
          SettingAccessButton("Cancelaciones x Dia", Icons.Default.EventAvailable, InkBlack) {
            onDismiss()
            onOpenCancelacionesDia()
          }
        }
      },
      confirmButton = {
        Button(
            onClick = onDismiss,
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text("Listo")
        }
      },
  )
}

@Composable
private fun SettingSwitchRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    testTag: String,
) {
  Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.SpaceBetween,
      verticalAlignment = Alignment.CenterVertically,
  ) {
    Text(label, style = MaterialTheme.typography.bodyMedium, color = InkBlack, fontWeight = FontWeight.Medium)
    Switch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        colors = SwitchDefaults.colors(checkedThumbColor = PureWhite, checkedTrackColor = CrimsonRed),
        modifier = Modifier.testTag(testTag),
    )
  }
}

@Composable
private fun SettingAccessButton(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    tint: androidx.compose.ui.graphics.Color,
    onClick: () -> Unit,
) {
  OutlinedButton(
      onClick = onClick,
      shape = RoundedCornerShape(8.dp),
      border = BorderStroke(1.dp, CardBorderGray),
      modifier = Modifier.fillMaxWidth(),
  ) {
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
      Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
      Spacer(Modifier.width(10.dp))
      Text(label, color = InkBlack, fontWeight = FontWeight.SemiBold)
    }
  }
}

@Composable
fun CajaPanelDialog(
    routeCode: String,
    collectorName: String?,
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    expenses: List<ExpenseEntity>,
    onOpenExpenses: () -> Unit,
    onDismiss: () -> Unit,
) {
  val today = todayString()
  val confirmed = payments.filter { !it.isTemporary }
  val todayCollected = confirmed.filter { it.date == today }.sumOf { it.amount }
  val totalCollected = confirmed.sumOf { it.amount }
  val todayExpenses = expenses.filter { it.date == today }.sumOf { it.amount }
  val totalExpenses = expenses.sumOf { it.amount }
  val totalBalance = allClients.sumOf { it.totalBalance }
  val netCashToday = todayCollected - todayExpenses

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.AccountBalanceWallet, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Caja y Recaudo Cobrador", fontWeight = FontWeight.Bold, color = InkBlack)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
              text = "Ruta: $routeCode • Cobrador: ${collectorName ?: "Principal"}",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
          )
          CajaStatRow("Cartera Total Activa", formatMoney(totalBalance), InkBlack)
          CajaStatRow("Recaudo Hoy ($today)", formatMoney(todayCollected), AccentGreen)
          CajaStatRow("Recaudo Histórico", formatMoney(totalCollected), AccentBlue)
          CajaStatRow("Gastos Hoy", formatMoney(todayExpenses), CrimsonRed)
          CajaStatRow("Gastos Acumulados", formatMoney(totalExpenses), AccentAmber)
          HorizontalDivider(color = DividerGray)
          CajaStatRow("Neto en Caja Hoy", formatMoney(netCashToday), if (netCashToday >= 0) AccentGreen else CrimsonRed)

          OutlinedButton(
              onClick = {
                onDismiss()
                onOpenExpenses()
              },
              border = BorderStroke(1.dp, AccentAmber),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Text("Administrar Mis Gastos", color = AccentAmber, fontWeight = FontWeight.Bold)
          }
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
private fun CajaStatRow(label: String, value: String, color: androidx.compose.ui.graphics.Color) {
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
    Text(label, style = MaterialTheme.typography.bodySmall, color = SlateGray)
    Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = color)
  }
}

@Composable
fun DailyConsultationDialog(
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var queryDate by remember { mutableStateOf(todayString()) }
  val dayPayments = payments.filter { !it.isTemporary && it.date == queryDate }
  val dayScheduled = allClients.filter { it.client.scheduledDate == queryDate }
  val clientById = remember(allClients) { allClients.associateBy { it.client.id } }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.CalendarMonth, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Consulta Diaria por Fecha", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          OutlinedTextField(
              value = queryDate,
              onValueChange = { queryDate = it },
              label = { Text("Fecha (AAAA-MM-DD)") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )

          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Pagos recibidos: ${dayPayments.size} • Total: ${formatMoney(dayPayments.sumOf { it.amount })}", fontWeight = FontWeight.Bold, color = AccentGreen)
              Text("Clientes agendados para esta fecha: ${dayScheduled.size}", style = MaterialTheme.typography.bodySmall, color = AccentBlue)
            }
          }

          if (dayPayments.isNotEmpty()) {
            Text("Cobros del día:", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
            dayPayments.forEach { p ->
              val name = clientById[p.clientId]?.client?.name ?: "Cliente #${p.clientId}"
              Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(name, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                Text(formatMoney(p.amount), style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, color = AccentGreen)
              }
            }
          }

          if (dayScheduled.isNotEmpty()) {
            HorizontalDivider(color = DividerGray)
            Text("Agendados:", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
            dayScheduled.forEach { item ->
              TextButton(
                  onClick = {
                    onDismiss()
                    onOpenClient(item.client.id)
                  },
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Text("${item.client.name} (${formatMoney(item.totalBalance)})", color = InkBlack)
              }
            }
          }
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
fun ExpensesDialog(
    expenses: List<ExpenseEntity>,
    onAddExpense: (description: String, amount: Double, category: String, photoUri: String) -> Unit,
    onDeleteExpense: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val context = androidx.compose.ui.platform.LocalContext.current
  var desc by remember { mutableStateOf("") }
  var amountText by remember { mutableStateOf("") }
  var category by remember { mutableStateOf("Gasolina / Ruta") }
  var pendingPhotoUri by remember { mutableStateOf("") }
  var tempCameraUri by remember { mutableStateOf<android.net.Uri?>(null) }

  val pickerLauncher =
      androidx.activity.compose.rememberLauncherForActivityResult(
          androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia()
      ) { uri ->
        if (uri != null) pendingPhotoUri = uri.toString()
      }

  val takePictureLauncher =
      androidx.activity.compose.rememberLauncherForActivityResult(
          androidx.activity.result.contract.ActivityResultContracts.TakePicture()
      ) { ok ->
        if (ok && tempCameraUri != null) pendingPhotoUri = tempCameraUri.toString()
      }

  val cameraPermissionLauncher =
      androidx.activity.compose.rememberLauncherForActivityResult(
          androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
      ) { granted ->
        if (granted) {
          val dir = java.io.File(context.filesDir, "photos").apply { mkdirs() }
          val file = java.io.File(dir, "exp_${System.currentTimeMillis()}.jpg")
          val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
          tempCameraUri = uri
          takePictureLauncher.launch(uri)
        }
      }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Mis Gastos / Registre Gastos", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = desc,
              onValueChange = { desc = it },
              label = { Text("Descripción del gasto") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = amountText,
                onValueChange = { amountText = it },
                label = { Text("Monto") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = category,
                onValueChange = { category = it },
                label = { Text("Categoría") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
          }

          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(
                onClick = {
                  val granted =
                      androidx.core.content.ContextCompat.checkSelfPermission(
                          context,
                          android.Manifest.permission.CAMERA,
                      ) == android.content.pm.PackageManager.PERMISSION_GRANTED
                  if (granted) {
                    val dir = java.io.File(context.filesDir, "photos").apply { mkdirs() }
                    val file = java.io.File(dir, "exp_${System.currentTimeMillis()}.jpg")
                    val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                    tempCameraUri = uri
                    takePictureLauncher.launch(uri)
                  } else {
                    cameraPermissionLauncher.launch(android.Manifest.permission.CAMERA)
                  }
                },
                modifier = Modifier.weight(1f),
            ) {
              Text(if (pendingPhotoUri.isBlank()) "Foto Cámara" else "Foto Lista ✓", color = CrimsonRed, maxLines = 1)
            }
            OutlinedButton(
                onClick = {
                  pickerLauncher.launch(
                      androidx.activity.result.PickVisualMediaRequest(
                          androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly
                      )
                  )
                },
                modifier = Modifier.weight(1f),
            ) {
              Text("Galería", color = AccentBlue, maxLines = 1)
            }
          }

          Button(
              onClick = {
                val amt = amountText.toDoubleOrNull() ?: 0.0
                if (desc.isNotBlank() && amt > 0) {
                  onAddExpense(desc, amt, category, pendingPhotoUri)
                  desc = ""
                  amountText = ""
                  pendingPhotoUri = ""
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text("Registrar Gasto")
          }

          HorizontalDivider(color = DividerGray)
          Text(
              text = "Total Gastos: ${formatMoney(expenses.sumOf { it.amount })}",
              fontWeight = FontWeight.Bold,
              color = CrimsonRed,
          )
          LazyColumn(modifier = Modifier.fillMaxWidth().height(170.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(expenses, key = { it.id }) { exp ->
              Card(
                  colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                  border = BorderStroke(1.dp, DividerGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                  if (exp.photoUri.isNotBlank()) {
                    coil.compose.AsyncImage(
                        model = android.net.Uri.parse(exp.photoUri),
                        contentDescription = "Foto gasto",
                        contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                        modifier = Modifier.size(38.dp).padding(end = 6.dp),
                    )
                  }
                  Column(modifier = Modifier.weight(1f)) {
                    Text(exp.description, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text("${exp.date} • ${exp.category}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  Text(formatMoney(exp.amount), fontWeight = FontWeight.Bold, color = CrimsonRed)
                  IconButton(onClick = { onDeleteExpense(exp.id) }) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar gasto", tint = CrimsonRed)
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
fun RecoverAndCancellationsDialog(
    modeTitle: String,
    clients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    showCancellationsMode: Boolean,
    onRecoverClient: (Long) -> Unit,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val today = todayString()
  val itemsToShow =
      if (showCancellationsMode) {
        clients.filter { c -> c.loans.any { it.totalBalance <= 0.01 } || payments.any { it.clientId == c.client.id && it.date == today && it.paymentType == "Liquidación" } }
      } else {
        clients
      }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text(modeTitle, fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        if (itemsToShow.isEmpty()) {
          Text(
              text =
                  if (showCancellationsMode) "No hay cancelaciones registradas hoy ($today)."
                  else "No hay clientes disponibles.",
              style = MaterialTheme.typography.bodyMedium,
              color = SlateGray,
          )
        } else {
          LazyColumn(modifier = Modifier.fillMaxWidth().height(260.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(itemsToShow, key = { it.client.id }) { item ->
              Card(
                  colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                  border = BorderStroke(1.dp, CardBorderGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(item.client.name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text("Saldo: ${formatMoney(item.totalBalance)} • ${item.client.statusLabel}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  if (!showCancellationsMode) {
                    TextButton(onClick = { onRecoverClient(item.client.id) }) {
                      Text("Recuperar", color = AccentGreen, fontWeight = FontWeight.Bold)
                    }
                  }
                  TextButton(
                      onClick = {
                        onDismiss()
                        onOpenClient(item.client.id)
                      }
                  ) {
                    Text("Abrir", color = AccentBlue)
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
