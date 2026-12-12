package com.example.ui.modals

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Geocoder
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.material.icons.automirrored.filled.NoteAdd
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.material.icons.filled.AddPhotoAlternate
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.ContentPaste
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.DirectionsCar
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Map
import androidx.compose.material.icons.filled.MyLocation
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PhotoLibrary
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import coil.compose.AsyncImage
import com.example.R
import java.io.File
import com.example.data.ClientEntity
import com.example.data.ClientPhotoEntity
import com.example.data.ClientReferenceEntity
import com.example.data.ClientWithLoans
import com.example.data.LoanEntity
import com.example.data.MessageTemplateEntity
import com.example.data.addDaysToToday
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
import com.example.ui.theme.WhatsAppGreen
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScheduleClientDialog(
    initialDate: String?,
    initialNote: String?,
    onDismiss: () -> Unit,
    onSave: (date: String, note: String) -> Unit,
) {
  var selectedDate by remember { mutableStateOf(initialDate ?: todayString()) }
  var note by remember { mutableStateOf(initialNote ?: "") }

  val quickOptions =
      listOf(
          "Hoy" to 0,
          "Mañana" to 1,
          "2 Días" to 2,
          "7 Días" to 7,
          "8 Días" to 8,
          "10 Días" to 10,
          "14 Días" to 14,
          "15 Días" to 15,
          "20 Días" to 20,
          "30 Días" to 30,
          "31 Días" to 31,
          "60 Días" to 60,
      )

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.CalendarMonth, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text(
              text = stringResource(R.string.schedule_button),
              fontWeight = FontWeight.Bold,
              color = InkBlack,
          )
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          Text(
              text = "Accesos rápidos",
              style = MaterialTheme.typography.labelMedium,
              color = SlateGray,
          )
          FlowRow(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(6.dp),
              verticalArrangement = Arrangement.spacedBy(6.dp),
          ) {
            quickOptions.forEach { (label, days) ->
              val targetDate = addDaysToToday(days)
              val isSelected = selectedDate == targetDate
              Surface(
                  onClick = { selectedDate = targetDate },
                  shape = RoundedCornerShape(6.dp),
                  color = if (isSelected) CrimsonRed else SoftGrayBackground,
                  border = BorderStroke(1.dp, if (isSelected) CrimsonRed else CardBorderGray),
                  modifier = Modifier.testTag("schedule_quick_$days"),
              ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isSelected) PureWhite else InkBlack,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                )
              }
            }
          }

          OutlinedTextField(
              value = selectedDate,
              onValueChange = { selectedDate = it },
              label = { Text("Fecha (AAAA-MM-DD)") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("schedule_date_input"),
          )

          OutlinedTextField(
              value = note,
              onValueChange = { note = it },
              label = { Text("Nota de agenda") },
              minLines = 2,
              maxLines = 4,
              modifier = Modifier.fillMaxWidth().testTag("schedule_note_input"),
          )
        }
      },
      confirmButton = {
        Button(
            onClick = { onSave(selectedDate, note) },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
            modifier = Modifier.testTag("schedule_save_button"),
        ) {
          Text(stringResource(R.string.save_button))
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
fun WhatsAppMessageDialog(
    clientWithLoans: ClientWithLoans,
    savedTemplates: List<MessageTemplateEntity> = emptyList(),
    onDismiss: () -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current
  val client = clientWithLoans.client
  val quota = clientWithLoans.primaryLoan?.installmentAmount ?: 0.0
  val totalBal = clientWithLoans.totalBalance

  val effectiveTemplates =
      if (savedTemplates.isNotEmpty()) {
        savedTemplates
      } else {
        listOf(
            MessageTemplateEntity(
                title = "Hola.. Buenas Noches..",
                body = "Hola.. Buenas Noches.. {nombre}, le recordamos su estado de cuenta. Saldo total: {saldo}, Valor cuota: {cuota}. ¡Gracias!",
            ),
            MessageTemplateEntity(
                title = "Hola.. Buenas Tardes..",
                body = "Hola.. Buenas Tardes.. {nombre}, le recordamos su cuota de {cuota}. Saldo actual: {saldo}. ¡Feliz tarde!",
            ),
            MessageTemplateEntity(
                title = "Hola.. Buenas Días..",
                body = "Hola.. Buenas Días.. {nombre}, pasamos a recordarle su abono de {cuota}. Saldo pendiente: {saldo}. ¡Buen día!",
            ),
        )
      }

  fun expandTemplate(template: MessageTemplateEntity): String {
    return template.body
        .replace("{nombre}", client.name, ignoreCase = true)
        .replace("{saldo}", formatMoney(totalBal), ignoreCase = true)
        .replace("{cuota}", formatMoney(quota), ignoreCase = true)
  }

  var selectedTitle by remember(effectiveTemplates) { mutableStateOf(effectiveTemplates.first().title) }
  var messageText by remember(effectiveTemplates) { mutableStateOf(expandTemplate(effectiveTemplates.first())) }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Chat, contentDescription = null, tint = WhatsAppGreen)
          Spacer(Modifier.width(8.dp))
          Text("Enviar WhatsApp", fontWeight = FontWeight.Bold, color = InkBlack)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          Text(
              text = "Cliente: ${client.name} (${client.phone})",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
              fontWeight = FontWeight.SemiBold,
          )
          Text(
              text = "Plantillas de saludo:",
              style = MaterialTheme.typography.labelMedium,
              color = InkBlack,
          )
          effectiveTemplates.forEach { tpl ->
            val isSelected = selectedTitle == tpl.title
            OutlinedButton(
                onClick = {
                  selectedTitle = tpl.title
                  messageText = expandTemplate(tpl)
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, if (isSelected) WhatsAppGreen else CardBorderGray),
                colors =
                    ButtonDefaults.outlinedButtonColors(
                        containerColor = if (isSelected) WhatsAppGreen.copy(alpha = 0.12f) else PureWhite,
                        contentColor = if (isSelected) AccentGreen else InkBlack,
                    ),
                modifier = Modifier.fillMaxWidth().testTag("whatsapp_template_${tpl.title}"),
            ) {
              Text(tpl.title, fontWeight = FontWeight.SemiBold)
            }
          }

          OutlinedTextField(
              value = messageText,
              onValueChange = { messageText = it },
              label = { Text("Mensaje editable") },
              minLines = 3,
              maxLines = 5,
              modifier = Modifier.fillMaxWidth().testTag("whatsapp_message_input"),
          )
        }
      },
      confirmButton = {
        Button(
            onClick = {
              openWhatsApp(context, client.phone, messageText, onToast)
              onDismiss()
            },
            colors = ButtonDefaults.buttonColors(containerColor = WhatsAppGreen, contentColor = PureWhite),
            modifier = Modifier.testTag("whatsapp_send_button"),
        ) {
          Icon(Icons.Default.Chat, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(Modifier.width(6.dp))
          Text("Enviar", fontWeight = FontWeight.Bold)
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = CrimsonRed) }
      },
  )
}

@Composable
fun MapPickerDialog(
    client: ClientEntity,
    onDismiss: () -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current
  val lat = client.latitude ?: 4.60971
  val lng = client.longitude ?: -74.08175
  val label = Uri.encode("${client.name} (${client.address})")

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Map, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Ver en Mapa", fontWeight = FontWeight.Bold, color = InkBlack)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          Text(
              text = client.address,
              style = MaterialTheme.typography.bodyMedium,
              fontWeight = FontWeight.SemiBold,
              color = InkBlack,
          )
          Text(
              text = "Coordenadas: $lat, $lng",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
          )

          Button(
              onClick = {
                val gmapsUri = Uri.parse("geo:$lat,$lng?q=$lat,$lng($label)")
                val fallbackWebUri = Uri.parse("https://www.google.com/maps/search/?api=1&query=$lat,$lng")
                try {
                  val intent = Intent(Intent.ACTION_VIEW, gmapsUri)
                  context.startActivity(intent)
                } catch (_: Exception) {
                  try {
                    context.startActivity(Intent(Intent.ACTION_VIEW, fallbackWebUri))
                  } catch (_: Exception) {
                    onToast("Ubicación: $lat, $lng")
                  }
                }
                onDismiss()
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
              modifier = Modifier.fillMaxWidth().height(46.dp).testTag("open_google_maps_button"),
          ) {
            Icon(Icons.Default.LocationOn, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Abrir en Google Maps", fontWeight = FontWeight.Bold)
          }

          Button(
              onClick = {
                val wazeUri = Uri.parse("https://waze.com/ul?ll=$lat,$lng&navigate=yes")
                try {
                  context.startActivity(Intent(Intent.ACTION_VIEW, wazeUri))
                } catch (_: Exception) {
                  onToast("Waze no disponible. Coordenadas: $lat, $lng")
                }
                onDismiss()
              },
              colors = ButtonDefaults.buttonColors(containerColor = InkBlack),
              modifier = Modifier.fillMaxWidth().height(46.dp).testTag("open_waze_button"),
          ) {
            Icon(Icons.Default.DirectionsCar, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text("Abrir en Waze", fontWeight = FontWeight.Bold)
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuickActionsBottomSheet(
    clientWithLoans: ClientWithLoans,
    onDismiss: () -> Unit,
    onOpenPhotos: () -> Unit,
    onOpenTransfer: () -> Unit,
    onOpenSchedule: () -> Unit,
    onOpenAdditional: () -> Unit,
    onOpenWhatsApp: () -> Unit,
    onViewNotes: () -> Unit,
    onAddNote: () -> Unit,
    onOpenMapPicker: () -> Unit,
    onGeolocateSuccess: (Double, Double, String?) -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  val client = clientWithLoans.client

  val locationLauncher =
      rememberLauncherForActivityResult(
          contract = ActivityResultContracts.RequestMultiplePermissions()
      ) { grants ->
        val granted =
            grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
                grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
          fetchCurrentLocationWithAddress(
              context = context,
              scope = scope,
              fallbackLat = client.latitude ?: 4.60971,
              fallbackLng = client.longitude ?: -74.08175,
              onLocation = { lat, lng, addr ->
                onGeolocateSuccess(lat, lng, addr)
                onDismiss()
              },
          )
        } else {
          onToast("Permiso de ubicación denegado.")
        }
      }

  ModalBottomSheet(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
  ) {
    Column(
        modifier =
            Modifier.fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
      Text(
          text = "Acciones Rápidas • ${client.name}",
          style = MaterialTheme.typography.titleMedium,
          fontWeight = FontWeight.Bold,
          color = CrimsonRed,
      )
      HorizontalDivider(color = DividerGray)

      QuickActionRow(
          icon = Icons.Default.PhotoLibrary,
          title = stringResource(R.string.photos_action),
          subtitle = "Adicionar más fotos y descripción",
          tint = AccentBlue,
          testTag = "action_fotos",
          onClick = {
            onDismiss()
            onOpenPhotos()
          },
      )

      QuickActionRow(
          icon = Icons.Default.SwapHoriz,
          title = stringResource(R.string.transfer_action),
          subtitle = "Ruta actual: ${client.routeCode}",
          tint = InkBlack,
          testTag = "action_trasladar",
          onClick = {
            onDismiss()
            onOpenTransfer()
          },
      )

      QuickActionRow(
          icon = Icons.Default.CalendarMonth,
          title = "AGENDAR",
          subtitle = "Programar fecha de cobro y nota",
          tint = CrimsonRed,
          testTag = "action_agendar",
          onClick = {
            onDismiss()
            onOpenSchedule()
          },
      )

      QuickActionRow(
          icon = Icons.Default.AddCircle,
          title = "ADICIONALES",
          subtitle = "Agregar monto adicional al crédito",
          tint = AccentBlue,
          testTag = "action_adicionales",
          onClick = {
            onDismiss()
            onOpenAdditional()
          },
      )

      QuickActionRow(
          icon = Icons.Default.Chat,
          title = stringResource(R.string.whatsapp_action),
          subtitle = "Plantillas de saludo y mensaje con saldo/cuota",
          tint = WhatsAppGreen,
          testTag = "action_whatsapp",
          onClick = {
            onDismiss()
            onOpenWhatsApp()
          },
      )

      QuickActionRow(
          icon = Icons.Default.Call,
          title = stringResource(R.string.call_action),
          subtitle = "${client.phone} (Abrir marcador y copiar)",
          tint = AccentGreen,
          testTag = "action_llamar",
          onClick = {
            callClientAndCopy(context, client.phone, onToast)
            onDismiss()
          },
      )

      QuickActionRow(
          icon = Icons.Default.Description,
          title = stringResource(R.string.view_notes_action),
          subtitle = "Ir al historial de notas del cliente",
          tint = AccentBlue,
          testTag = "action_ver_notas",
          onClick = {
            onDismiss()
            onViewNotes()
          },
      )

      QuickActionRow(
          icon = Icons.AutoMirrored.Filled.NoteAdd,
          title = stringResource(R.string.add_note_action),
          subtitle = "Registrar nueva observación",
          tint = AccentAmber,
          testTag = "action_agregar_nota",
          onClick = {
            onDismiss()
            onAddNote()
          },
      )

      QuickActionRow(
          icon = Icons.Default.Map,
          title = stringResource(R.string.view_map_action),
          subtitle = "Abrir ruta en Google Maps o Waze",
          tint = CrimsonRed,
          testTag = "action_ver_mapa",
          onClick = {
            onDismiss()
            onOpenMapPicker()
          },
      )

      QuickActionRow(
          icon = Icons.Default.MyLocation,
          title = stringResource(R.string.geolocate_action),
          subtitle = "Obtener y guardar coordenadas y dirección GPS",
          tint = InkBlack,
          testTag = "action_geolocalizar",
          onClick = {
            val hasFine =
                ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED
            val hasCoarse =
                ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
                    PackageManager.PERMISSION_GRANTED
            if (hasFine || hasCoarse) {
              fetchCurrentLocationWithAddress(
                  context = context,
                  scope = scope,
                  fallbackLat = client.latitude ?: 4.60971,
                  fallbackLng = client.longitude ?: -74.08175,
                  onLocation = { lat, lng, addr ->
                    onGeolocateSuccess(lat, lng, addr)
                    onDismiss()
                  },
              )
            } else {
              locationLauncher.launch(
                  arrayOf(
                      Manifest.permission.ACCESS_COARSE_LOCATION,
                      Manifest.permission.ACCESS_FINE_LOCATION,
                  )
              )
            }
          },
      )
    }
  }
}

@Composable
private fun QuickActionRow(
    icon: ImageVector,
    title: String,
    subtitle: String,
    tint: Color,
    testTag: String,
    onClick: () -> Unit,
) {
  Surface(
      onClick = onClick,
      shape = RoundedCornerShape(8.dp),
      color = SoftGrayBackground,
      border = BorderStroke(1.dp, DividerGray),
      modifier = Modifier.fillMaxWidth().testTag(testTag),
  ) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
      Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(22.dp))
      Spacer(Modifier.width(12.dp))
      Column(modifier = Modifier.weight(1f)) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            color = InkBlack,
        )
        Text(
            text = subtitle,
            style = MaterialTheme.typography.bodySmall,
            color = SlateGray,
        )
      }
    }
  }
}

@Composable
fun ClientPhotosDialog(
    clientName: String,
    photos: List<ClientPhotoEntity>,
    onDismiss: () -> Unit,
    onPhotoAdded: (uri: String, description: String) -> Unit,
    onDeletePhoto: (Long) -> Unit,
) {
  val context = LocalContext.current
  var pendingUri by remember { mutableStateOf<String?>(null) }
  var description by remember { mutableStateOf("") }
  var tempCameraUri by remember { mutableStateOf<Uri?>(null) }
  var cameraStatusMsg by remember { mutableStateOf<String?>(null) }

  val photoPickerLauncher =
      rememberLauncherForActivityResult(
          contract = ActivityResultContracts.PickVisualMedia(),
          onResult = { uri ->
            uri?.let {
              pendingUri = it.toString()
              cameraStatusMsg = null
            }
          },
      )

  val takePictureLauncher =
      rememberLauncherForActivityResult(
          contract = ActivityResultContracts.TakePicture(),
          onResult = { success ->
            if (success && tempCameraUri != null) {
              pendingUri = tempCameraUri.toString()
              cameraStatusMsg = null
            }
          },
      )

  val cameraPermissionLauncher =
      rememberLauncherForActivityResult(
          contract = ActivityResultContracts.RequestPermission(),
          onResult = { granted ->
            if (granted) {
              val uri = createCameraPhotoUri(context)
              tempCameraUri = uri
              takePictureLauncher.launch(uri)
            } else {
              cameraStatusMsg = "Permiso de cámara denegado. Puedes usar Galería."
            }
          },
      )

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Fotos • $clientName", fontWeight = FontWeight.Bold) },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          if (photos.isEmpty()) {
            Text(
                text = "No hay fotos adjuntas para este cliente.",
                style = MaterialTheme.typography.bodyMedium,
                color = SlateGray,
            )
          } else {
            LazyColumn(
                modifier = Modifier.fillMaxWidth().height(180.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              items(photos, key = { it.id }) { item ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                    border = BorderStroke(1.dp, CardBorderGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Row(
                      modifier = Modifier.fillMaxWidth().padding(8.dp),
                      verticalAlignment = Alignment.CenterVertically,
                  ) {
                    AsyncImage(
                        model = Uri.parse(item.uri),
                        contentDescription = item.description.ifBlank { "Foto cliente" },
                        contentScale = ContentScale.Crop,
                        modifier =
                            Modifier.size(64.dp)
                                .clip(RoundedCornerShape(6.dp))
                                .border(1.dp, CardBorderGray, RoundedCornerShape(6.dp)),
                    )
                    Spacer(Modifier.width(10.dp))
                    Text(
                        text = item.description.ifBlank { "Sin descripción" },
                        style = MaterialTheme.typography.bodySmall,
                        color = InkBlack,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(onClick = { onDeletePhoto(item.id) }) {
                      Icon(Icons.Default.Delete, contentDescription = "Eliminar foto", tint = CrimsonRed)
                    }
                  }
                }
              }
            }
          }

          HorizontalDivider(color = DividerGray)
          Text(
              text = "Adicionar Mas Fotos",
              style = MaterialTheme.typography.titleSmall,
              fontWeight = FontWeight.Bold,
              color = CrimsonRed,
          )

          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            OutlinedButton(
                onClick = {
                  val hasCamera =
                      ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                          PackageManager.PERMISSION_GRANTED
                  if (hasCamera) {
                    val uri = createCameraPhotoUri(context)
                    tempCameraUri = uri
                    takePictureLauncher.launch(uri)
                  } else {
                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                  }
                },
                border = BorderStroke(1.dp, CrimsonRed),
                modifier = Modifier.weight(1f).testTag("take_photo_button"),
            ) {
              Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(16.dp), tint = CrimsonRed)
              Spacer(Modifier.width(4.dp))
              Text("Cámara", color = CrimsonRed, maxLines = 1)
            }

            OutlinedButton(
                onClick = {
                  photoPickerLauncher.launch(
                      PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                  )
                },
                border = BorderStroke(1.dp, AccentBlue),
                modifier = Modifier.weight(1f).testTag("pick_photo_button"),
            ) {
              Icon(Icons.Default.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(16.dp), tint = AccentBlue)
              Spacer(Modifier.width(4.dp))
              Text(if (pendingUri == null) "Galería" else "Lista ✓", color = AccentBlue, maxLines = 1)
            }
          }

          cameraStatusMsg?.let { msg ->
            Text(msg, style = MaterialTheme.typography.labelSmall, color = CrimsonRed)
          }

          if (pendingUri != null) {
            AsyncImage(
                model = Uri.parse(pendingUri),
                contentDescription = "Vista previa",
                contentScale = ContentScale.Crop,
                modifier =
                    Modifier.fillMaxWidth()
                        .height(100.dp)
                        .clip(RoundedCornerShape(8.dp))
                        .border(1.dp, CardBorderGray, RoundedCornerShape(8.dp)),
            )
            OutlinedTextField(
                value = description,
                onValueChange = { description = it },
                label = { Text("Descripción de la foto") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("photo_description_input"),
            )
            Button(
                onClick = {
                  val u = pendingUri ?: return@Button
                  onPhotoAdded(u, description)
                  pendingUri = null
                  description = ""
                },
                colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                modifier = Modifier.fillMaxWidth().testTag("save_photo_button"),
            ) {
              Text("Guardar Foto")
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
fun TransferRouteDialog(
    currentRoute: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit,
) {
  val context = LocalContext.current
  var routeCode by remember { mutableStateOf(currentRoute) }
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Trasladar Cliente", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          Text(
              text = "Ingresa o pega el código de la ruta destino:",
              style = MaterialTheme.typography.bodyMedium,
              color = SlateGray,
          )
          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(6.dp),
              verticalAlignment = Alignment.CenterVertically,
          ) {
            OutlinedTextField(
                value = routeCode,
                onValueChange = { routeCode = it },
                label = { Text("Codigo Ruta") },
                singleLine = true,
                modifier = Modifier.weight(1f).testTag("transfer_route_input"),
            )
            OutlinedButton(
                onClick = {
                  val pasted = pasteFromClipboard(context)
                  if (!pasted.isNullOrBlank()) {
                    routeCode = pasted.trim()
                  }
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, AccentBlue),
                contentPadding = PaddingValues(horizontal = 10.dp),
                modifier = Modifier.height(54.dp).testTag("transfer_paste_button"),
            ) {
              Icon(Icons.Default.ContentPaste, contentDescription = "Pegar código", tint = AccentBlue, modifier = Modifier.size(16.dp))
              Spacer(Modifier.width(4.dp))
              Text("Pegar", color = AccentBlue, style = MaterialTheme.typography.labelSmall)
            }
          }
        }
      },
      confirmButton = {
        Button(
            onClick = { if (routeCode.isNotBlank()) onConfirm(routeCode) },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
            modifier = Modifier.testTag("transfer_confirm_button"),
        ) {
          Text("Confirmar Traslado")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
fun ReferencesDialog(
    client: ClientEntity,
    references: List<ClientReferenceEntity>,
    onAddReference: (name: String, phone: String, address: String) -> Unit,
    onDeleteReference: (Long) -> Unit,
    onDismiss: () -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current
  var refName by remember { mutableStateOf("") }
  var refPhone by remember { mutableStateOf("") }
  var refAddress by remember { mutableStateOf("") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Referencias • ${client.name}", fontWeight = FontWeight.Bold) },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          if (references.isEmpty()) {
            Text(
                text = client.referencesText.ifBlank { "Sin referencias registradas." },
                style = MaterialTheme.typography.bodyMedium,
                color = SlateGray,
            )
          } else {
            references.forEach { ref ->
              Card(
                  colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                  border = BorderStroke(1.dp, CardBorderGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(ref.name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text("Cel: ${ref.phone}", style = MaterialTheme.typography.labelSmall, color = AccentBlue)
                    if (ref.address.isNotBlank()) {
                      Text("Dir: ${ref.address}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                    }
                  }
                  IconButton(onClick = { callClientAndCopy(context, ref.phone, onToast) }) {
                    Icon(Icons.Default.Call, contentDescription = "Llamar referencia", tint = AccentGreen)
                  }
                  IconButton(onClick = { onDeleteReference(ref.id) }) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar referencia", tint = CrimsonRed)
                  }
                }
              }
            }
          }

          HorizontalDivider(color = DividerGray)
          Text(
              text = "Adicionar Referencias",
              style = MaterialTheme.typography.titleSmall,
              fontWeight = FontWeight.Bold,
              color = CrimsonRed,
          )
          OutlinedTextField(
              value = refName,
              onValueChange = { refName = it },
              label = { Text("Nombre completo") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("ref_name_input"),
          )
          OutlinedTextField(
              value = refPhone,
              onValueChange = { refPhone = it },
              label = { Text("Celular") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("ref_phone_input"),
          )
          OutlinedTextField(
              value = refAddress,
              onValueChange = { refAddress = it },
              label = { Text("Dirección") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("ref_address_input"),
          )
          Button(
              onClick = {
                if (refName.isNotBlank() && refPhone.isNotBlank()) {
                  onAddReference(refName, refPhone, refAddress)
                  refName = ""
                  refPhone = ""
                  refAddress = ""
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
              modifier = Modifier.fillMaxWidth().testTag("add_reference_button"),
          ) {
            Icon(Icons.Default.PersonAdd, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Guardar Referencia")
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun AddNoteDialog(
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
  var text by remember { mutableStateOf("") }
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Agregar Nota", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        OutlinedTextField(
            value = text,
            onValueChange = { text = it },
            label = { Text("Escribe la nota") },
            minLines = 3,
            modifier = Modifier.fillMaxWidth(),
        )
      },
      confirmButton = {
        Button(
            onClick = { if (text.isNotBlank()) onSave(text) },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text(stringResource(R.string.save_button))
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
fun AdditionalLoanAmountDialog(
    loan: LoanEntity,
    onDismiss: () -> Unit,
    onConfirm: (amount: Double, interestPercent: Double, note: String) -> Unit,
) {
  var amountText by remember { mutableStateOf("50") }
  var interestText by remember { mutableStateOf(loan.interestRatePercent.toInt().toString()) }
  var note by remember { mutableStateOf("") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("+ Adicional a ${loan.code}", fontWeight = FontWeight.Bold, color = AccentBlue) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          Text(
              text = "Saldo actual: ${formatMoney(loan.totalBalance)}",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
          )
          OutlinedTextField(
              value = amountText,
              onValueChange = { amountText = it },
              label = { Text("Monto adicional") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
          OutlinedTextField(
              value = interestText,
              onValueChange = { interestText = it },
              label = { Text("Interés (%)") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
          OutlinedTextField(
              value = note,
              onValueChange = { note = it },
              label = { Text("Motivo / Nota") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
        }
      },
      confirmButton = {
        Button(
            onClick = {
              val amt = amountText.toDoubleOrNull() ?: 0.0
              val rate = interestText.toDoubleOrNull() ?: 20.0
              if (amt > 0) onConfirm(amt, rate, note)
            },
            colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
        ) {
          Text("Aplicar")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = CrimsonRed) }
      },
  )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NewLoanDialog(
    clientName: String,
    onDismiss: () -> Unit,
    onSave: (capital: Double, interestRate: Double, installments: Int, modality: String, note: String) -> Unit,
) {
  var capitalText by remember { mutableStateOf("200") }
  var rateText by remember { mutableStateOf("20") }
  var installmentsText by remember { mutableStateOf("20") }
  var modality by remember { mutableStateOf("DIARIO") }
  var note by remember { mutableStateOf("") }

  val modalities = listOf("DIARIO", "CADA 5 DÍAS", "SEMANAL", "QUINCENAL", "MENSUAL")

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text("Nuevo Préstamo • $clientName", fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(
            modifier = Modifier.verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          OutlinedTextField(
              value = capitalText,
              onValueChange = { capitalText = it },
              label = { Text("Capital") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = rateText,
                onValueChange = { rateText = it },
                label = { Text("Interés %") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = installmentsText,
                onValueChange = { installmentsText = it },
                label = { Text("Cuotas") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
          }
          Text("Modalidad:", style = MaterialTheme.typography.labelMedium, color = SlateGray)
          FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            modalities.forEach { mod ->
              Surface(
                  onClick = { modality = mod },
                  shape = RoundedCornerShape(6.dp),
                  color = if (modality == mod) CrimsonRed else SoftGrayBackground,
                  border = BorderStroke(1.dp, if (modality == mod) CrimsonRed else CardBorderGray),
              ) {
                Text(
                    text = mod,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (modality == mod) PureWhite else InkBlack,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
              }
            }
          }
          OutlinedTextField(
              value = note,
              onValueChange = { note = it },
              label = { Text("Nota") },
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
        }
      },
      confirmButton = {
        Button(
            onClick = {
              val cap = capitalText.toDoubleOrNull() ?: 0.0
              val rate = rateText.toDoubleOrNull() ?: 20.0
              val inst = installmentsText.toIntOrNull() ?: 20
              if (cap > 0) onSave(cap, rate, inst, modality, note)
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text(stringResource(R.string.save_button))
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

fun callClientAndCopy(context: Context, phone: String, onToast: (String) -> Unit) {
  val clean = phone.filter { it.isDigit() || it == '+' }.ifBlank { phone }
  copyToClipboard(context, "Teléfono", clean)
  onToast("Numero De Telefono Copiado")
  try {
    context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$clean")))
  } catch (_: Exception) {}
}

@SuppressLint("MissingPermission")
private fun fetchCurrentLocationWithAddress(
    context: Context,
    scope: kotlinx.coroutines.CoroutineScope,
    fallbackLat: Double,
    fallbackLng: Double,
    onLocation: (Double, Double, String?) -> Unit,
) {
  try {
    val client = LocationServices.getFusedLocationProviderClient(context)
    client
        .getCurrentLocation(Priority.PRIORITY_BALANCED_POWER_ACCURACY, null)
        .addOnSuccessListener { location ->
          val lat = location?.latitude ?: fallbackLat
          val lng = location?.longitude ?: fallbackLng
          scope.launch {
            val address = reverseGeocodeAddress(context, lat, lng)
            onLocation(lat, lng, address)
          }
        }
        .addOnFailureListener {
          scope.launch {
            val address = reverseGeocodeAddress(context, fallbackLat, fallbackLng)
            onLocation(fallbackLat, fallbackLng, address)
          }
        }
  } catch (_: Exception) {
    onLocation(fallbackLat, fallbackLng, null)
  }
}

@Suppress("DEPRECATION")
private suspend fun reverseGeocodeAddress(
    context: Context,
    lat: Double,
    lng: Double,
): String? =
    withContext(Dispatchers.IO) {
      try {
        if (!Geocoder.isPresent()) return@withContext null
        val geocoder = Geocoder(context, Locale.getDefault())
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          null
        } else {
          geocoder.getFromLocation(lat, lng, 1)?.firstOrNull()?.getAddressLine(0)
        }
      } catch (_: Exception) {
        null
      }
    }

fun openWhatsApp(
    context: Context,
    phone: String,
    message: String,
    onToast: (String) -> Unit,
) {
  val cleanPhone = phone.filter { it.isDigit() }
  val url = "https://wa.me/$cleanPhone?text=${Uri.encode(message)}"
  try {
    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
  } catch (_: Exception) {
    copyToClipboard(context, "WhatsApp", message)
    onToast("Mensaje copiado para WhatsApp: $message")
  }
}

fun copyToClipboard(context: Context, label: String, text: String) {
  val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
  clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
}

fun pasteFromClipboard(context: Context): String? {
  val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
  val clip = clipboard.primaryClip ?: return null
  if (clip.itemCount == 0) return null
  return clip.getItemAt(0).coerceToText(context)?.toString()
}

fun createCameraPhotoUri(context: Context): Uri {
  val dir = File(context.filesDir, "photos").apply { mkdirs() }
  val photoFile = File(dir, "photo_${System.currentTimeMillis()}.jpg")
  return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", photoFile)
}
