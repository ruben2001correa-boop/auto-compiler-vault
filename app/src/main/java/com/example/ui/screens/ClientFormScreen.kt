package com.example.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AddPhotoAlternate
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import coil.compose.AsyncImage
import com.example.R
import com.example.data.ClientEntity
import com.example.data.DuplicateCheckResult
import com.example.data.LoanEntity
import com.example.data.todayString
import com.example.ui.modals.createCameraPhotoUri
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ClientFormScreen(
    existingClient: ClientEntity?,
    defaultRouteCode: String,
    nextPosition: Int,
    onCheckDuplicateId: suspend (identification: String, excludeId: Long?) -> DuplicateCheckResult,
    onCheckDuplicatePhone: suspend (phone: String, excludeId: Long?) -> DuplicateCheckResult,
    onSave: (
        client: ClientEntity,
        initialLoan: LoanEntity?,
        pendingPhotos: List<Pair<String, String>>,
        pendingReferences: List<Triple<String, String, String>>,
    ) -> Unit,
    onBack: () -> Unit,
) {
  val scope = rememberCoroutineScope()
  val isEdit = existingClient != null

  var name by remember(existingClient) { mutableStateOf(existingClient?.name ?: "") }
  var idType by remember(existingClient) { mutableStateOf(existingClient?.idType ?: "DNI") }
  var identification by remember(existingClient) { mutableStateOf(existingClient?.identification ?: "") }
  var phone by remember(existingClient) { mutableStateOf(existingClient?.phone ?: "") }
  var address by remember(existingClient) { mutableStateOf(existingClient?.address ?: "") }
  var city by remember(existingClient) { mutableStateOf(existingClient?.city ?: "") }
  var email by remember(existingClient) { mutableStateOf(existingClient?.email ?: "") }
  var company by remember(existingClient) { mutableStateOf(existingClient?.company ?: "") }
  var groupName by remember(existingClient) { mutableStateOf(existingClient?.groupName ?: "GENERAL") }
  var positionText by remember(existingClient) {
    mutableStateOf((existingClient?.position ?: nextPosition).toString())
  }
  var loanLimitText by remember(existingClient) {
    mutableStateOf((existingClient?.loanLimit ?: 3).toString())
  }
  var referencesText by remember(existingClient) {
    mutableStateOf(existingClient?.referencesText ?: "")
  }
  var selectedDays by remember(existingClient) {
    mutableStateOf(
        existingClient?.collectionDays?.split(",")?.filter { it.isNotBlank() }?.toSet()
            ?: setOf("LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO")
    )
  }

  // Adicionar Mas Fotos (uri + description)
  var pendingPhotos by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
  var currentPhotoUri by remember { mutableStateOf<String?>(null) }
  var currentPhotoDesc by remember { mutableStateOf("") }

  // Adicionar Referencias (name, phone, address)
  var pendingReferences by remember { mutableStateOf<List<Triple<String, String, String>>>(emptyList()) }
  var refName by remember { mutableStateOf("") }
  var refPhone by remember { mutableStateOf("") }
  var refAddress by remember { mutableStateOf("") }

  var idCheckResult by remember { mutableStateOf<DuplicateCheckResult?>(null) }
  var phoneCheckResult by remember { mutableStateOf<DuplicateCheckResult?>(null) }
  var idCheckMessage by remember { mutableStateOf<String?>(null) }
  var phoneCheckMessage by remember { mutableStateOf<String?>(null) }
  var validationError by remember { mutableStateOf<String?>(null) }

  var addInitialLoan by remember { mutableStateOf(!isEdit) }
  var initialCapital by remember { mutableStateOf("200") }
  var initialRate by remember { mutableStateOf("20") }
  var initialInstallments by remember { mutableStateOf("20") }
  var initialModality by remember { mutableStateOf("DIARIO") }

  var showIdTypeMenu by remember { mutableStateOf(false) }
  var showGroupMenu by remember { mutableStateOf(false) }

  val idTypes = listOf("DNI", "NIT", "CC", "CE", "RUC", "PASAPORTE")
  val groups = listOf("GENERAL", "VIP", "MAYORISTA", "NUEVOS")
  val allCollectionDays =
      listOf("LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO", "DOMINGO", "QUINCENAL")

  val context = LocalContext.current
  var tempCameraUri by remember { mutableStateOf<Uri?>(null) }
  var cameraStatusMsg by remember { mutableStateOf<String?>(null) }

  val photoPickerLauncher =
      rememberLauncherForActivityResult(
          contract = ActivityResultContracts.PickVisualMedia(),
          onResult = { uri ->
            uri?.let {
              currentPhotoUri = it.toString()
              cameraStatusMsg = null
            }
          },
      )

  val takePictureLauncher =
      rememberLauncherForActivityResult(
          contract = ActivityResultContracts.TakePicture(),
          onResult = { success ->
            if (success && tempCameraUri != null) {
              currentPhotoUri = tempCameraUri.toString()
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
              IconButton(onClick = onBack, modifier = Modifier.testTag("client_form_back")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back_desc))
              }
            },
            title = {
              Text(
                  text = if (isEdit) "Modificar Cliente" else "Crear Cliente",
                  fontWeight = FontWeight.Bold,
              )
            },
        )
      },
  ) { innerPadding ->
    Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding).navigationBarsPadding().imePadding(),
        contentAlignment = Alignment.TopCenter,
    ) {
      Column(
          modifier =
              Modifier.widthIn(max = 600.dp)
                  .fillMaxSize()
                  .verticalScroll(rememberScrollState())
                  .padding(16.dp),
          verticalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        OutlinedTextField(
            value = name,
            onValueChange = {
              name = it
              validationError = null
            },
            label = { Text("Nombre completo *") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("client_name_input"),
        )

        // Tipo identificación + Identificación
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
          Box {
            OutlinedButton(
                onClick = { showIdTypeMenu = true },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, CardBorderGray),
                modifier = Modifier.height(54.dp),
            ) {
              Text(idType, fontWeight = FontWeight.Bold, color = InkBlack)
            }
            DropdownMenu(expanded = showIdTypeMenu, onDismissRequest = { showIdTypeMenu = false }) {
              idTypes.forEach { t ->
                DropdownMenuItem(
                    text = { Text(t) },
                    onClick = {
                      idType = t
                      showIdTypeMenu = false
                    },
                )
              }
            }
          }

          OutlinedTextField(
              value = identification,
              onValueChange = {
                identification = it
                idCheckMessage = null
                idCheckResult = null
                validationError = null
              },
              label = { Text("Identificación *") },
              singleLine = true,
              modifier = Modifier.weight(1f).testTag("client_id_input"),
          )
        }

        // Verify duplicate by Identification (including other routes)
        OutlinedButton(
            onClick = {
              scope.launch {
                if (identification.isBlank()) {
                  idCheckResult = DuplicateCheckResult(isDuplicate = true)
                  idCheckMessage = "Ingresa una identificación para verificar."
                } else {
                  val res = onCheckDuplicateId(identification, existingClient?.id)
                  idCheckResult = res
                  idCheckMessage =
                      if (res.isDuplicate) {
                        val routeNote =
                            if (res.isInOtherRoute) "en otra ruta (${res.matchedRoute})"
                            else "en esta ruta (${res.matchedRoute})"
                        "Duplicado encontrado $routeNote: ${res.matchedName}"
                      } else {
                        "Identificación disponible en todas las rutas."
                      }
                }
              }
            },
            shape = RoundedCornerShape(6.dp),
            border = BorderStroke(1.dp, AccentBlue),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentBlue),
            modifier = Modifier.fillMaxWidth().testTag("verify_duplicate_button"),
        ) {
          Icon(Icons.Default.VerifiedUser, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(Modifier.width(6.dp))
          Text("Verificar duplicado por Identificación")
        }

        idCheckMessage?.let { msg ->
          DuplicateStatusBanner(isDuplicate = idCheckResult?.isDuplicate == true, message = msg)
        }

        OutlinedTextField(
            value = phone,
            onValueChange = {
              phone = it
              phoneCheckMessage = null
              phoneCheckResult = null
              validationError = null
            },
            label = { Text("Celular *") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("client_phone_input"),
        )

        // Verify duplicate by Celular (including other routes)
        OutlinedButton(
            onClick = {
              scope.launch {
                if (phone.isBlank()) {
                  phoneCheckResult = DuplicateCheckResult(isDuplicate = true)
                  phoneCheckMessage = "Ingresa un celular para verificar."
                } else {
                  val res = onCheckDuplicatePhone(phone, existingClient?.id)
                  phoneCheckResult = res
                  phoneCheckMessage =
                      if (res.isDuplicate) {
                        val routeNote =
                            if (res.isInOtherRoute) "en otra ruta (${res.matchedRoute})"
                            else "en esta ruta (${res.matchedRoute})"
                        "Celular duplicado $routeNote: ${res.matchedName}"
                      } else {
                        "Celular disponible en todas las rutas."
                      }
                }
              }
            },
            shape = RoundedCornerShape(6.dp),
            border = BorderStroke(1.dp, AccentBlue),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentBlue),
            modifier = Modifier.fillMaxWidth().testTag("verify_duplicate_phone_button"),
        ) {
          Icon(Icons.Default.VerifiedUser, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(Modifier.width(6.dp))
          Text("Verificar duplicado por Celular")
        }

        phoneCheckMessage?.let { msg ->
          DuplicateStatusBanner(isDuplicate = phoneCheckResult?.isDuplicate == true, message = msg)
        }

        OutlinedTextField(
            value = address,
            onValueChange = { address = it },
            label = { Text("Dirección") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("client_address_input"),
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          OutlinedTextField(
              value = city,
              onValueChange = { city = it },
              label = { Text("Ciudad") },
              singleLine = true,
              modifier = Modifier.weight(1f).testTag("client_city_input"),
          )
          OutlinedTextField(
              value = positionText,
              onValueChange = { positionText = it },
              label = { Text("Posición Lista") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
              singleLine = true,
              modifier = Modifier.weight(0.8f).testTag("client_position_input"),
          )
        }

        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Correo electronico") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("client_email_input"),
        )

        OutlinedTextField(
            value = company,
            onValueChange = { company = it },
            label = { Text("Empresa") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("client_company_input"),
        )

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
                modifier = Modifier.fillMaxWidth().height(54.dp),
            ) {
              Text("Grupo: $groupName", color = InkBlack, fontWeight = FontWeight.SemiBold)
            }
            DropdownMenu(expanded = showGroupMenu, onDismissRequest = { showGroupMenu = false }) {
              groups.forEach { g ->
                DropdownMenuItem(
                    text = { Text(g) },
                    onClick = {
                      groupName = g
                      showGroupMenu = false
                    },
                )
              }
            }
          }

          OutlinedTextField(
              value = loanLimitText,
              onValueChange = { loanLimitText = it },
              label = { Text("Valor Limite Prestamos") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
              singleLine = true,
              modifier = Modifier.weight(1.1f).testTag("client_loan_limit_input"),
          )
        }

        // Adicionar Mas Fotos (foto + descripción)
        Card(
            colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
            border = BorderStroke(1.dp, CardBorderGray),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Adicionar Mas Fotos", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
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
                  modifier = Modifier.weight(1f).testTag("form_take_photo_button"),
              ) {
                Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(16.dp), tint = CrimsonRed)
                Spacer(Modifier.width(4.dp))
                Text("Tomar Foto", color = CrimsonRed, maxLines = 1)
              }
              OutlinedButton(
                  onClick = {
                    photoPickerLauncher.launch(
                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
                    )
                  },
                  border = BorderStroke(1.dp, AccentBlue),
                  modifier = Modifier.weight(1f).testTag("form_pick_photo_button"),
              ) {
                Icon(Icons.Default.AddPhotoAlternate, contentDescription = null, modifier = Modifier.size(16.dp), tint = AccentBlue)
                Spacer(Modifier.width(4.dp))
                Text("Elegir Foto", color = AccentBlue, maxLines = 1)
              }
            }

            cameraStatusMsg?.let { msg ->
              Text(msg, style = MaterialTheme.typography.labelSmall, color = CrimsonRed)
            }

            if (currentPhotoUri != null) {
              AsyncImage(
                  model = Uri.parse(currentPhotoUri),
                  contentDescription = "Foto seleccionada",
                  contentScale = ContentScale.Crop,
                  modifier =
                      Modifier.fillMaxWidth()
                          .height(100.dp)
                          .clip(RoundedCornerShape(6.dp))
                          .border(1.dp, CardBorderGray, RoundedCornerShape(6.dp)),
              )
              OutlinedTextField(
                  value = currentPhotoDesc,
                  onValueChange = { currentPhotoDesc = it },
                  label = { Text("Descripción de la foto") },
                  singleLine = true,
                  modifier = Modifier.fillMaxWidth(),
              )
              Button(
                  onClick = {
                    val uri = currentPhotoUri ?: return@Button
                    pendingPhotos = pendingPhotos + (uri to currentPhotoDesc.trim())
                    currentPhotoUri = null
                    currentPhotoDesc = ""
                  },
                  colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Text("Agregar Foto a la Lista")
              }
            }

            pendingPhotos.forEachIndexed { idx, (uriStr, desc) ->
              Row(
                  modifier = Modifier.fillMaxWidth(),
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                AsyncImage(
                    model = Uri.parse(uriStr),
                    contentDescription = desc,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(48.dp).clip(RoundedCornerShape(6.dp)),
                )
                Spacer(Modifier.width(8.dp))
                Text(desc.ifBlank { "Foto #${idx + 1}" }, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                IconButton(onClick = { pendingPhotos = pendingPhotos.filterIndexed { i, _ -> i != idx } }) {
                  Icon(Icons.Default.Delete, contentDescription = "Quitar foto", tint = CrimsonRed)
                }
              }
            }
          }
        }

        // Adicionar Referencias (nombre, celular, dirección)
        Card(
            colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
            border = BorderStroke(1.dp, CardBorderGray),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Adicionar Referencias", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
            OutlinedTextField(
                value = refName,
                onValueChange = { refName = it },
                label = { Text("NOMBRE") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              OutlinedTextField(
                  value = refPhone,
                  onValueChange = { refPhone = it },
                  label = { Text("CELULAR") },
                  keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                  singleLine = true,
                  modifier = Modifier.weight(1f),
              )
              OutlinedTextField(
                  value = refAddress,
                  onValueChange = { refAddress = it },
                  label = { Text("DIRECCION") },
                  singleLine = true,
                  modifier = Modifier.weight(1f),
              )
            }
            OutlinedButton(
                onClick = {
                  if (refName.isNotBlank() && refPhone.isNotBlank()) {
                    pendingReferences =
                        pendingReferences + Triple(refName.trim(), refPhone.trim(), refAddress.trim())
                    val line = "${refName.trim()} - ${refPhone.trim()}" +
                        if (refAddress.isNotBlank()) " (${refAddress.trim()})" else ""
                    referencesText = if (referencesText.isBlank()) line else "$referencesText\n$line"
                    refName = ""
                    refPhone = ""
                    refAddress = ""
                  }
                },
                border = BorderStroke(1.dp, AccentBlue),
                modifier = Modifier.fillMaxWidth(),
            ) {
              Icon(Icons.Default.PersonAdd, contentDescription = null, modifier = Modifier.size(16.dp), tint = AccentBlue)
              Spacer(Modifier.width(6.dp))
              Text("Agregar Referencia", color = AccentBlue)
            }

            pendingReferences.forEachIndexed { idx, (rName, rPhone, rAddr) ->
              Row(
                  modifier = Modifier.fillMaxWidth(),
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(
                    text = "$rName • $rPhone" + if (rAddr.isNotBlank()) " • $rAddr" else "",
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = { pendingReferences = pendingReferences.filterIndexed { i, _ -> i != idx } }) {
                  Icon(Icons.Default.Delete, contentDescription = "Quitar referencia", tint = CrimsonRed)
                }
              }
            }

            OutlinedTextField(
                value = referencesText,
                onValueChange = { referencesText = it },
                label = { Text("Resumen de referencias") },
                minLines = 2,
                maxLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
          }
        }

        // Días de cobro
        Text(
            text = "Días de cobro",
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
        )
        FlowRow(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
          allCollectionDays.forEach { day ->
            val selected = selectedDays.contains(day)
            Surface(
                onClick = {
                  selectedDays =
                      if (selected) selectedDays - day else selectedDays + day
                },
                shape = RoundedCornerShape(6.dp),
                color = if (selected) CrimsonRed else PureWhite,
                border = BorderStroke(1.dp, if (selected) CrimsonRed else CardBorderGray),
                modifier = Modifier.testTag("day_chip_$day"),
            ) {
              Text(
                  text = day,
                  style = MaterialTheme.typography.labelSmall,
                  color = if (selected) PureWhite else InkBlack,
                  fontWeight = FontWeight.SemiBold,
                  modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
              )
            }
          }
        }

        if (!isEdit) {
          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
              Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.SpaceBetween,
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                Text("Agregar préstamo inicial", fontWeight = FontWeight.Bold)
                Switch(
                    checked = addInitialLoan,
                    onCheckedChange = { addInitialLoan = it },
                    colors = SwitchDefaults.colors(checkedThumbColor = PureWhite, checkedTrackColor = CrimsonRed),
                )
              }
              if (addInitialLoan) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                  OutlinedTextField(
                      value = initialCapital,
                      onValueChange = { initialCapital = it },
                      label = { Text("Capital") },
                      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                      singleLine = true,
                      modifier = Modifier.weight(1f),
                  )
                  OutlinedTextField(
                      value = initialRate,
                      onValueChange = { initialRate = it },
                      label = { Text("Interés %") },
                      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                      singleLine = true,
                      modifier = Modifier.weight(1f),
                  )
                  OutlinedTextField(
                      value = initialInstallments,
                      onValueChange = { initialInstallments = it },
                      label = { Text("Cuotas") },
                      keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                      singleLine = true,
                      modifier = Modifier.weight(1f),
                  )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                  listOf("DIARIO", "SEMANAL", "QUINCENAL").forEach { mod ->
                    Surface(
                        onClick = { initialModality = mod },
                        shape = RoundedCornerShape(6.dp),
                        color = if (initialModality == mod) AccentBlue else PureWhite,
                        border = BorderStroke(1.dp, CardBorderGray),
                    ) {
                      Text(
                          text = mod,
                          color = if (initialModality == mod) PureWhite else InkBlack,
                          style = MaterialTheme.typography.labelSmall,
                          modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                      )
                    }
                  }
                }
              }
            }
          }
        }

        validationError?.let { err ->
          Text(err, color = CrimsonRed, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold)
        }

        Button(
            onClick = {
              if (name.isBlank() || identification.isBlank() || phone.isBlank()) {
                validationError = "Nombre, identificación y celular son obligatorios."
                return@Button
              }
              val mergedPhotos =
                  ((existingClient?.photoUris?.split(",")?.filter { it.isNotBlank() } ?: emptyList()) +
                          pendingPhotos.map { it.first })
                      .distinct()
                      .joinToString(",")

              val entity =
                  ClientEntity(
                      id = existingClient?.id ?: 0L,
                      name = name.trim().uppercase(),
                      identification = identification.trim(),
                      idType = idType,
                      phone = phone.trim(),
                      address = address.trim().ifBlank { "Sin dirección" },
                      city = city.trim(),
                      email = email.trim(),
                      company = company.trim(),
                      groupName = groupName,
                      loanLimit = loanLimitText.toIntOrNull() ?: 3,
                      routeCode = existingClient?.routeCode ?: defaultRouteCode,
                      position = positionText.toIntOrNull() ?: (existingClient?.position ?: nextPosition),
                      collectionDays = selectedDays.joinToString(","),
                      referencesText = referencesText.trim(),
                      photoUris = mergedPhotos,
                      latitude = existingClient?.latitude,
                      longitude = existingClient?.longitude,
                      scheduledDate = existingClient?.scheduledDate ?: todayString(),
                      scheduledNote = existingClient?.scheduledNote,
                      statusLabel = existingClient?.statusLabel ?: "Cobrar Hoy",
                      isActive = existingClient?.isActive ?: true,
                      isFavorite = existingClient?.isFavorite ?: false,
                      isHidden = existingClient?.isHidden ?: false,
                      createdAt = existingClient?.createdAt ?: System.currentTimeMillis(),
                  )

              val initialLoan =
                  if (!isEdit && addInitialLoan) {
                    val cap = initialCapital.toDoubleOrNull() ?: 0.0
                    val rate = initialRate.toDoubleOrNull() ?: 20.0
                    val inst = (initialInstallments.toIntOrNull() ?: 20).coerceAtLeast(1)
                    if (cap > 0) {
                      val interest = cap * (rate / 100.0)
                      LoanEntity(
                          clientId = 0L,
                          code = "CR-${System.currentTimeMillis() % 10000}",
                          modality = initialModality,
                          interestRatePercent = rate,
                          capitalInitial = cap,
                          capitalRemaining = cap,
                          interestRemaining = interest,
                          moraRemaining = 0.0,
                          installmentAmount = (cap + interest) / inst,
                          totalInstallments = inst,
                          paidInstallments = 0,
                          overdueInstallments = 0,
                          daysOverdue = 0,
                          startDate = todayString(),
                          nextDueDate = todayString(),
                      )
                    } else null
                  } else null

              onSave(entity, initialLoan, pendingPhotos, pendingReferences)
            },
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("save_client_button"),
        ) {
          Text(stringResource(R.string.save_button), fontWeight = FontWeight.ExtraBold)
        }
      }
    }
  }
}

@Composable
private fun DuplicateStatusBanner(isDuplicate: Boolean, message: String) {
  Row(verticalAlignment = Alignment.CenterVertically) {
    Icon(
        imageVector = if (isDuplicate) Icons.Default.Warning else Icons.Default.CheckCircle,
        contentDescription = null,
        tint = if (isDuplicate) CrimsonRed else AccentGreen,
        modifier = Modifier.size(16.dp),
    )
    Spacer(Modifier.width(6.dp))
    Text(
        text = message,
        color = if (isDuplicate) CrimsonRed else AccentGreen,
        style = MaterialTheme.typography.bodySmall,
        fontWeight = FontWeight.SemiBold,
    )
  }
}
