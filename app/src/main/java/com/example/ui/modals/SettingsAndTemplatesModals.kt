package com.example.ui.modals

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Backup
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.BluetoothSearching
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FileOpen
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.example.data.AccountEntity
import com.example.data.DisplaySettings
import com.example.data.HolidayEntity
import com.example.data.MessageTemplateEntity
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
import kotlinx.coroutines.launch
import java.io.File

@Composable
fun AddUserPermissionsDialog(
    routeCode: String,
    existingAccount: AccountEntity? = null,
    onSaveAccount: (AccountEntity) -> Unit,
    onDismiss: () -> Unit,
) {
  var fullName by remember { mutableStateOf(existingAccount?.fullName ?: "") }
  var username by remember { mutableStateOf(existingAccount?.username ?: "") }
  var password by remember { mutableStateOf(existingAccount?.password ?: "") }
  var userRoute by remember { mutableStateOf(existingAccount?.routeCode ?: routeCode) }

  var canRegisterPayments by remember { mutableStateOf(existingAccount?.canRegisterPayments ?: true) }
  var canChangePaymentDate by remember { mutableStateOf(existingAccount?.canChangePaymentDate ?: false) }
  var canRegisterLoans by remember { mutableStateOf(existingAccount?.canRegisterLoans ?: true) }
  var canDeleteLoans by remember { mutableStateOf(existingAccount?.canDeleteLoans ?: false) }
  var canModifyClients by remember { mutableStateOf(existingAccount?.canModifyClients ?: true) }
  var canViewCash by remember { mutableStateOf(existingAccount?.canViewCash ?: true) }
  var canCreateClients by remember { mutableStateOf(existingAccount?.canCreateClients ?: true) }
  var canDeleteClients by remember { mutableStateOf(existingAccount?.canDeleteClients ?: false) }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.PersonAdd, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text(if (existingAccount == null) "Agregar Usuario" else "Editar Permisos", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Nombre completo") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = username,
                onValueChange = { username = it },
                enabled = existingAccount == null,
                label = { Text("Usuario") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Clave") }, singleLine = true, modifier = Modifier.weight(1f))
          }
          OutlinedTextField(value = userRoute, onValueChange = { userRoute = it }, label = { Text("Código Ruta") }, singleLine = true, modifier = Modifier.fillMaxWidth())

          HorizontalDivider(color = DividerGray)
          Text("Permisos del Usuario", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = CrimsonRed)

          PermissionCheckRow("Registra Pagos", canRegisterPayments) { canRegisterPayments = it }
          PermissionCheckRow("Cambiar Fecha Pagos", canChangePaymentDate) { canChangePaymentDate = it }
          PermissionCheckRow("Registra Creditos", canRegisterLoans) { canRegisterLoans = it }
          PermissionCheckRow("Elimina Creditos", canDeleteLoans) { canDeleteLoans = it }
          PermissionCheckRow("Modifica Clientes", canModifyClients) { canModifyClients = it }
          PermissionCheckRow("Ver Caja Efectivo", canViewCash) { canViewCash = it }
          PermissionCheckRow("Crea Clientes Nuevos", canCreateClients) { canCreateClients = it }
          PermissionCheckRow("Elimina Cliente", canDeleteClients) { canDeleteClients = it }
        }
      },
      confirmButton = {
        Button(
            onClick = {
              if (username.isNotBlank() && password.isNotBlank()) {
                val acc =
                    (existingAccount ?: AccountEntity(username = username, password = password, fullName = fullName))
                        .copy(
                            username = username.trim(),
                            password = password.trim(),
                            fullName = fullName.ifBlank { username.trim() },
                            routeCode = userRoute.trim().uppercase().ifBlank { routeCode },
                            canRegisterPayments = canRegisterPayments,
                            canChangePaymentDate = canChangePaymentDate,
                            canRegisterLoans = canRegisterLoans,
                            canDeleteLoans = canDeleteLoans,
                            canModifyClients = canModifyClients,
                            canViewCash = canViewCash,
                            canCreateClients = canCreateClients,
                            canDeleteClients = canDeleteClients,
                        )
                onSaveAccount(acc)
                onDismiss()
              }
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
            modifier = Modifier.testTag("save_user_permissions_button"),
        ) {
          Text("Guardar Usuario")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
private fun PermissionCheckRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
  Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
    Checkbox(
        checked = checked,
        onCheckedChange = onCheckedChange,
        colors = CheckboxDefaults.colors(checkedColor = CrimsonRed),
    )
    Text(label, style = MaterialTheme.typography.bodySmall, color = InkBlack, fontWeight = FontWeight.Medium)
  }
}

@Composable
fun BackupRestoreDialog(
    onExportJson: suspend () -> String,
    onRestoreJson: (String) -> Unit,
    onToast: (String) -> Unit,
    onDismiss: () -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var jsonInput by remember { mutableStateOf("") }

  val openDocLauncher =
      rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri?.let {
          try {
            val content = context.contentResolver.openInputStream(it)?.bufferedReader()?.use { r -> r.readText() } ?: ""
            if (content.isNotBlank()) {
              jsonInput = content
              onRestoreJson(content)
            }
          } catch (e: Exception) {
            onToast("No se pudo leer el archivo: ${e.message}")
          }
        }
      }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Backup, contentDescription = null, tint = AccentBlue)
          Spacer(Modifier.width(8.dp))
          Text("Copia de Seguridad (JSON)", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("Exporta tus clientes, préstamos, pagos, productos y gastos en JSON local o restaura desde un respaldo.", style = MaterialTheme.typography.bodySmall, color = SlateGray)

          Button(
              onClick = {
                scope.launch {
                  val json = onExportJson()
                  jsonInput = json
                  try {
                    val dir = File(context.cacheDir, "reports").apply { mkdirs() }
                    val file = File(dir, "rutacobro_backup.json")
                    file.writeText(json)
                    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                    val intent =
                        Intent(Intent.ACTION_SEND).apply {
                          type = "application/json"
                          putExtra(Intent.EXTRA_STREAM, uri)
                          putExtra(Intent.EXTRA_SUBJECT, "Copia de Seguridad RutaCobro")
                          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                    context.startActivity(Intent.createChooser(intent, "Compartir / Guardar Copia"))
                  } catch (_: Exception) {
                    copyToClipboard(context, "Backup JSON", json)
                    onToast("JSON generado y copiado al portapapeles")
                  }
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
              modifier = Modifier.fillMaxWidth().testTag("export_backup_button"),
          ) {
            Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Exportar y Compartir Copia")
          }

          OutlinedButton(
              onClick = { openDocLauncher.launch(arrayOf("application/json", "text/plain")) },
              border = BorderStroke(1.dp, AccentGreen),
              modifier = Modifier.fillMaxWidth().testTag("pick_backup_file_button"),
          ) {
            Icon(Icons.Default.FileOpen, contentDescription = null, tint = AccentGreen, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Seleccionar Archivo JSON", color = AccentGreen, fontWeight = FontWeight.Bold)
          }

          OutlinedTextField(
              value = jsonInput,
              onValueChange = { jsonInput = it },
              label = { Text("O pega aquí el texto JSON") },
              minLines = 3,
              maxLines = 5,
              modifier = Modifier.fillMaxWidth(),
          )

          Button(
              onClick = { if (jsonInput.isNotBlank()) onRestoreJson(jsonInput) },
              enabled = jsonInput.isNotBlank(),
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
              modifier = Modifier.fillMaxWidth().testTag("restore_backup_button"),
          ) {
            Text("Restaurar Desde JSON")
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun HolidaysDialog(
    holidays: List<HolidayEntity>,
    excludeHolidayMora: Boolean,
    onToggleExcludeMora: (Boolean) -> Unit,
    onLoadColombia2026: () -> Unit,
    onAddHoliday: (date: String, name: String) -> Unit,
    onDeleteHoliday: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var date by remember { mutableStateOf("") }
  var name by remember { mutableStateOf("") }
  var selectedCountry by remember { mutableStateOf("Colombia") }
  var selectedYear by remember { mutableStateOf("2026") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.CalendarMonth, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Feriados / Festivos", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Omitir mora en festivos", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodySmall)
            Switch(
                checked = excludeHolidayMora,
                onCheckedChange = onToggleExcludeMora,
                colors = SwitchDefaults.colors(checkedThumbColor = PureWhite, checkedTrackColor = CrimsonRed),
            )
          }
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("Colombia", "México", "Perú").forEach { c ->
              val sel = selectedCountry == c
              Surface(
                  onClick = { selectedCountry = c },
                  shape = RoundedCornerShape(6.dp),
                  color = if (sel) AccentBlue else SoftGrayBackground,
                  border = BorderStroke(1.dp, if (sel) AccentBlue else CardBorderGray),
                  modifier = Modifier.weight(1f),
              ) {
                Text(c, color = if (sel) PureWhite else InkBlack, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.padding(vertical = 6.dp, horizontal = 4.dp))
              }
            }
            Surface(
                onClick = { selectedYear = if (selectedYear == "2026") "2027" else "2026" },
                shape = RoundedCornerShape(6.dp),
                color = CrimsonRed,
                modifier = Modifier.weight(0.75f),
            ) {
              Text(selectedYear, color = PureWhite, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, modifier = Modifier.padding(vertical = 6.dp, horizontal = 4.dp))
            }
          }
          OutlinedButton(
              onClick = {
                if (selectedCountry == "Colombia" && selectedYear == "2026") {
                  onLoadColombia2026()
                } else {
                  val yr = selectedYear
                  when (selectedCountry) {
                    "México" -> {
                      onAddHoliday("$yr-01-01", "Año Nuevo ($selectedCountry)")
                      onAddHoliday("$yr-02-05", "Constitución Mexicana")
                      onAddHoliday("$yr-05-01", "Día del Trabajo")
                      onAddHoliday("$yr-09-16", "Independencia de México")
                      onAddHoliday("$yr-12-25", "Navidad")
                    }
                    "Perú" -> {
                      onAddHoliday("$yr-01-01", "Año Nuevo ($selectedCountry)")
                      onAddHoliday("$yr-05-01", "Día del Trabajo")
                      onAddHoliday("$yr-07-28", "Fiestas Patrias")
                      onAddHoliday("$yr-07-29", "Fiestas Patrias")
                      onAddHoliday("$yr-12-25", "Navidad")
                    }
                    else -> onLoadColombia2026()
                  }
                }
              },
              border = BorderStroke(1.dp, AccentBlue),
              modifier = Modifier.fillMaxWidth().testTag("load_colombia_holidays_button"),
          ) {
            Text("Cargar Festivos $selectedCountry $selectedYear", color = AccentBlue, fontWeight = FontWeight.Bold)
          }
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedTextField(value = date, onValueChange = { date = it }, label = { Text("AAAA-MM-DD") }, singleLine = true, modifier = Modifier.weight(1f))
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Festivo") }, singleLine = true, modifier = Modifier.weight(1.2f))
          }
          Button(
              onClick = {
                if (date.isNotBlank() && name.isNotBlank()) {
                  onAddHoliday(date, name)
                  date = ""
                  name = ""
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Text("Agregar Festivo")
          }
          LazyColumn(modifier = Modifier.fillMaxWidth().height(160.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            items(holidays, key = { it.id }) { h ->
              Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(h.name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text(h.date, style = MaterialTheme.typography.labelSmall, color = AccentBlue)
                  }
                  IconButton(onClick = { onDeleteHoliday(h.id) }, modifier = Modifier.size(30.dp)) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar festivo", tint = CrimsonRed, modifier = Modifier.size(16.dp))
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
fun ProfileDialog(
    loggedInUser: String?,
    routeCode: String,
    pinCode: String,
    onOpenLlavero: () -> Unit,
    onDismiss: () -> Unit,
) {
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Badge, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Mi Perfil", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, CardBorderGray), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Cobrador: ${loggedInUser ?: "Cobrador Principal"}", fontWeight = FontWeight.Bold)
              Text("Ruta Activa: $routeCode", color = AccentBlue, fontWeight = FontWeight.SemiBold)
              Text("PIN Llavero: $pinCode", style = MaterialTheme.typography.bodySmall, color = SlateGray)
            }
          }
          OutlinedButton(
              onClick = {
                onDismiss()
                onOpenLlavero()
              },
              border = BorderStroke(1.dp, AccentAmber),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Text("Editar Ruta / PIN en Llavero", color = AccentAmber, fontWeight = FontWeight.Bold)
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
fun FriendAccountDialog(
    routeCode: String,
    onCreateFriendAccount: (username: String, password: String, fullName: String) -> Unit,
    onDismiss: () -> Unit,
) {
  val context = LocalContext.current
  var fullName by remember { mutableStateOf("") }
  var username by remember { mutableStateOf("") }
  var password by remember { mutableStateOf("") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Crear Cuenta A Un Amig@", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = fullName, onValueChange = { fullName = it }, label = { Text("Nombre del amig@") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          OutlinedTextField(value = username, onValueChange = { username = it }, label = { Text("Usuario") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Clave temporal") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          Button(
              onClick = {
                if (username.isNotBlank() && password.isNotBlank()) {
                  onCreateFriendAccount(username, password, fullName)
                  onDismiss()
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Text("Crear Cuenta Local")
          }
          OutlinedButton(
              onClick = {
                val shareMsg = "Te invito a usar RutaCobro para controlar tu cartera y cobros diarios. Ruta ref: $routeCode"
                context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).apply {
                  type = "text/plain"
                  putExtra(Intent.EXTRA_TEXT, shareMsg)
                }, "Compartir Invitación"))
              },
              border = BorderStroke(1.dp, AccentGreen),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Icon(Icons.Default.Share, contentDescription = null, tint = AccentGreen, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Compartir Invitación", color = AccentGreen, fontWeight = FontWeight.Bold)
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = AccentBlue) }
      },
  )
}

@Composable
fun CompanyConfigDialog(
    settings: DisplaySettings,
    onSave: (
        name: String,
        nit: String,
        phone: String,
        address: String,
        receiptNote: String,
        collectSundays: Boolean,
        allowFreeDays: Boolean,
        excludeHolidayMora: Boolean,
    ) -> Unit,
    onDismiss: () -> Unit,
) {
  var name by remember { mutableStateOf(settings.companyName) }
  var nit by remember { mutableStateOf(settings.companyNit) }
  var phone by remember { mutableStateOf(settings.companyPhone) }
  var address by remember { mutableStateOf(settings.companyAddress) }
  var receiptNote by remember { mutableStateOf(settings.receiptNote) }
  var collectSundays by remember { mutableStateOf(settings.collectSundays) }
  var allowFreeDays by remember { mutableStateOf(settings.allowFreeDays) }
  var excludeHolidays by remember { mutableStateOf(settings.excludeHolidayMora) }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Business, contentDescription = null, tint = AccentBlue)
          Spacer(Modifier.width(8.dp))
          Text("Datos de Empresa", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nombre Empresa") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(value = nit, onValueChange = { nit = it }, label = { Text("NIT / RUC") }, singleLine = true, modifier = Modifier.weight(1f))
            OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Teléfono") }, singleLine = true, modifier = Modifier.weight(1f))
          }
          OutlinedTextField(value = address, onValueChange = { address = it }, label = { Text("Dirección") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          OutlinedTextField(value = receiptNote, onValueChange = { receiptNote = it }, label = { Text("Pie de recibo") }, minLines = 2, modifier = Modifier.fillMaxWidth())

          HorizontalDivider(color = DividerGray)
          SwitchRowConfig("Cobrar los Domingos", collectSundays) { collectSundays = it }
          SwitchRowConfig("Permitir Días Libres", allowFreeDays) { allowFreeDays = it }
          SwitchRowConfig("Omitir Mora en Festivos", excludeHolidays) { excludeHolidays = it }
        }
      },
      confirmButton = {
        Button(
            onClick = {
              onSave(name, nit, phone, address, receiptNote, collectSundays, allowFreeDays, excludeHolidays)
              onDismiss()
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text("Guardar")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
fun SystemConfigDialog(
    routeCode: String,
    settings: DisplaySettings,
    onSave: (
        routeCode: String,
        printerName: String,
        printerAddress: String,
        compactList: Boolean,
        trackGps: Boolean,
        helpWhatsAppNumber: String,
    ) -> Unit,
    onToast: (String) -> Unit,
    onDismiss: () -> Unit,
) {
  val context = LocalContext.current
  var route by remember { mutableStateOf(routeCode) }
  var printerName by remember { mutableStateOf(settings.printerName) }
  var printerAddress by remember { mutableStateOf(settings.printerAddress) }
  var compactList by remember { mutableStateOf(settings.compactList) }
  var trackGps by remember { mutableStateOf(settings.trackGps) }
  var helpWhatsApp by remember { mutableStateOf(settings.helpWhatsAppNumber) }
  var pairedDevices by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }

  val btLauncher =
      rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
          pairedDevices = queryPairedBluetoothPrinters(context)
          if (pairedDevices.isEmpty()) onToast("No se encontraron impresoras Bluetooth vinculadas")
        } else {
          onToast("Permiso Bluetooth denegado. Puedes escribir tu impresora manualmente.")
        }
      }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Settings, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Configuración de Ruta", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = route, onValueChange = { route = it }, label = { Text("Código Ruta") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          OutlinedTextField(value = helpWhatsApp, onValueChange = { helpWhatsApp = it }, label = { Text("WhatsApp Soporte (Ayuda)") }, singleLine = true, modifier = Modifier.fillMaxWidth())

          HorizontalDivider(color = DividerGray)
          Text("Impresora Térmica Bluetooth", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = AccentBlue)
          OutlinedButton(
              onClick = {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                  val hasBt = ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
                  if (hasBt) {
                    pairedDevices = queryPairedBluetoothPrinters(context)
                    if (pairedDevices.isEmpty()) onToast("Sin dispositivos Bluetooth emparejados")
                  } else {
                    btLauncher.launch(Manifest.permission.BLUETOOTH_CONNECT)
                  }
                } else {
                  pairedDevices = queryPairedBluetoothPrinters(context)
                  if (pairedDevices.isEmpty()) onToast("Sin dispositivos Bluetooth emparejados")
                }
              },
              border = BorderStroke(1.dp, AccentBlue),
              modifier = Modifier.fillMaxWidth().testTag("search_bt_printer_button"),
          ) {
            Icon(Icons.Default.BluetoothSearching, contentDescription = null, tint = AccentBlue, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Buscar Impresora Bluetooth", color = AccentBlue, fontWeight = FontWeight.Bold)
          }

          if (pairedDevices.isNotEmpty()) {
            pairedDevices.forEach { (name, mac) ->
              OutlinedButton(
                  onClick = {
                    printerName = name
                    printerAddress = mac
                  },
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Text("$name ($mac)", color = InkBlack)
              }
            }
          }

          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(value = printerName, onValueChange = { printerName = it }, label = { Text("Impresora") }, singleLine = true, modifier = Modifier.weight(1f))
            OutlinedTextField(value = printerAddress, onValueChange = { printerAddress = it }, label = { Text("MAC") }, singleLine = true, modifier = Modifier.weight(1f))
          }

          SwitchRowConfig("Lista Compacta", compactList) { compactList = it }
          SwitchRowConfig("Rastreo GPS de Visitas", trackGps) { trackGps = it }
        }
      },
      confirmButton = {
        Button(
            onClick = {
              onSave(route, printerName, printerAddress, compactList, trackGps, helpWhatsApp)
              onDismiss()
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text("Guardar")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@SuppressLint("MissingPermission")
private fun queryPairedBluetoothPrinters(context: Context): List<Pair<String, String>> {
  return try {
    val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    val adapter = manager?.adapter ?: return emptyList()
    adapter.bondedDevices?.map { (it.name ?: "Impresora") to (it.address ?: "") }.orEmpty()
  } catch (_: Exception) {
    emptyList()
  }
}

@Composable
private fun SwitchRowConfig(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
    Text(label, style = MaterialTheme.typography.bodySmall, color = InkBlack, fontWeight = FontWeight.Medium)
    Switch(
        checked = checked,
        onCheckedChange = onCheckedChange,
        colors = SwitchDefaults.colors(checkedThumbColor = PureWhite, checkedTrackColor = CrimsonRed),
    )
  }
}

@Composable
fun MessageTemplatesDialog(
    templates: List<MessageTemplateEntity>,
    onAddTemplate: (title: String, body: String) -> Unit,
    onUpdateTemplate: (MessageTemplateEntity) -> Unit,
    onDeleteTemplate: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var editing by remember { mutableStateOf<MessageTemplateEntity?>(null) }
  var title by remember { mutableStateOf("") }
  var body by remember { mutableStateOf("") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Chat, contentDescription = null, tint = AccentGreen)
          Spacer(Modifier.width(8.dp))
          Text("Plantilla Mensajes", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("Variables: {nombre}, {saldo}, {cuota}", style = MaterialTheme.typography.labelSmall, color = AccentBlue, fontWeight = FontWeight.Bold)
          templates.forEach { t ->
            Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, CardBorderGray), modifier = Modifier.fillMaxWidth()) {
              Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                  Text(t.title, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                  Text(t.body, style = MaterialTheme.typography.labelSmall, color = SlateGray, maxLines = 2)
                }
                IconButton(onClick = {
                  editing = t
                  title = t.title
                  body = t.body
                }) {
                  Icon(Icons.Default.Edit, contentDescription = "Editar plantilla", tint = AccentBlue, modifier = Modifier.size(18.dp))
                }
                IconButton(onClick = { onDeleteTemplate(t.id) }) {
                  Icon(Icons.Default.Delete, contentDescription = "Eliminar plantilla", tint = CrimsonRed, modifier = Modifier.size(18.dp))
                }
              }
            }
          }

          HorizontalDivider(color = DividerGray)
          Text(if (editing == null) "Nueva Plantilla" else "Editando: ${editing?.title}", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium, color = CrimsonRed)
          OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Título saludo") }, singleLine = true, modifier = Modifier.fillMaxWidth().testTag("template_title_input"))
          OutlinedTextField(value = body, onValueChange = { body = it }, label = { Text("Mensaje (usa {nombre}, {saldo}, {cuota})") }, minLines = 3, modifier = Modifier.fillMaxWidth().testTag("template_body_input"))
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (editing != null) {
              OutlinedButton(
                  onClick = {
                    editing = null
                    title = ""
                    body = ""
                  },
                  modifier = Modifier.weight(1f),
              ) {
                Text("Cancelar")
              }
            }
            Button(
                onClick = {
                  if (title.isNotBlank() && body.isNotBlank()) {
                    val target = editing
                    if (target != null) {
                      onUpdateTemplate(target.copy(title = title.trim(), body = body.trim()))
                    } else {
                      onAddTemplate(title, body)
                    }
                    editing = null
                    title = ""
                    body = ""
                  }
                },
                colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                modifier = Modifier.weight(1f).testTag("save_template_button"),
            ) {
              Text(if (editing == null) "Agregar" else "Actualizar")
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
fun ReceiptTemplatesDialog(
    currentStyle: String,
    companyName: String,
    receiptNote: String,
    onSelectStyle: (String) -> Unit,
    onDismiss: () -> Unit,
) {
  var selected by remember { mutableStateOf(currentStyle) }
  val styles =
      listOf(
          "CLÁSICO" to "Encabezado centrado, detalle capital/interés y firma.",
          "TÉRMICO" to "Formato compacto 58mm para impresora Bluetooth.",
          "MODERNO" to "Tarjeta visual con resumen destacado para WhatsApp.",
      )

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.ReceiptLong, contentDescription = null, tint = AccentBlue)
          Spacer(Modifier.width(8.dp))
          Text("Plantilla Recibos", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          styles.forEach { (style, desc) ->
            val isSel = selected == style
            Surface(
                onClick = { selected = style },
                shape = RoundedCornerShape(8.dp),
                color = if (isSel) AccentBlue.copy(alpha = 0.1f) else SoftGrayBackground,
                border = BorderStroke(1.5.dp, if (isSel) AccentBlue else CardBorderGray),
                modifier = Modifier.fillMaxWidth(),
            ) {
              Column(modifier = Modifier.padding(10.dp)) {
                Text(style, fontWeight = FontWeight.Bold, color = if (isSel) AccentBlue else InkBlack)
                Text(desc, style = MaterialTheme.typography.labelSmall, color = SlateGray)
              }
            }
          }
          Card(colors = CardDefaults.cardColors(containerColor = PureWhite), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
              Text("Vista Previa ($selected)", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = CrimsonRed)
              Text(companyName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
              Text("Abono: $12.00 • Saldo: $228.00", style = MaterialTheme.typography.labelSmall)
              Text(receiptNote, style = MaterialTheme.typography.labelSmall, color = SlateGray)
            }
          }
        }
      },
      confirmButton = {
        Button(
            onClick = {
              onSelectStyle(selected)
              onDismiss()
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text("Aplicar Estilo")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}
