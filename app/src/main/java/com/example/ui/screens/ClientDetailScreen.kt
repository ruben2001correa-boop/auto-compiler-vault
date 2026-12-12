package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CalendarToday
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Contacts
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FormatSize
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Restore
import androidx.compose.material.icons.filled.ShoppingCart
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
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.TabRowDefaults
import androidx.compose.material3.TabRowDefaults.tabIndicatorOffset
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.ClientNoteEntity
import com.example.data.ClientPhotoEntity
import com.example.data.ClientReferenceEntity
import com.example.data.ClientWithLoans
import com.example.data.LoanEntity
import com.example.data.MessageTemplateEntity
import com.example.data.ProductEntity
import com.example.data.SaleEntity
import com.example.data.formatMoney
import com.example.ui.modals.AddNoteDialog
import com.example.ui.modals.AdditionalLoanAmountDialog
import com.example.ui.modals.ClientPhotosDialog
import com.example.ui.modals.MapPickerDialog
import com.example.ui.modals.NewLoanDialog
import com.example.ui.modals.QuickActionsBottomSheet
import com.example.ui.modals.ReferencesDialog
import com.example.ui.modals.ScheduleClientDialog
import com.example.ui.modals.TransferRouteDialog
import com.example.ui.modals.WhatsAppMessageDialog
import com.example.ui.modals.callClientAndCopy
import com.example.ui.modals.copyToClipboard
import com.example.ui.theme.AccentAmber
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentBlueLight
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.AccentGreenBright
import com.example.ui.theme.AccentGreenLight
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.CrimsonRedDark
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground
import com.example.ui.theme.WhatsAppGreen

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ClientDetailScreen(
    clientWithLoans: ClientWithLoans?,
    photos: List<ClientPhotoEntity>,
    references: List<ClientReferenceEntity>,
    notes: List<ClientNoteEntity>,
    products: List<ProductEntity>,
    sales: List<SaleEntity>,
    messageTemplates: List<MessageTemplateEntity> = emptyList(),
    fontScale: Float,
    onBack: () -> Unit,
    onCycleFontScale: () -> Unit,
    onRefresh: () -> Unit,
    onModifyClient: (Long) -> Unit,
    onRecoverClient: (Long) -> Unit,
    onScheduleClient: (Long, String, String) -> Unit,
    onTransferClient: (Long, String) -> Unit,
    onGeolocateSuccess: (Long, Double, Double, String?) -> Unit,
    onAddPhoto: (Long, String, String) -> Unit,
    onDeletePhoto: (Long) -> Unit,
    onAddReference: (Long, String, String, String) -> Unit,
    onDeleteReference: (Long) -> Unit,
    onAddNote: (Long, String) -> Unit,
    onAddNewLoan: (Long, Double, Double, Int, String, String) -> Unit,
    onAddAdditionalToLoan: (Long, Double, Double, String) -> Unit,
    onDeleteLoan: (Long) -> Unit,
    onPayLoan: (clientId: Long, loanId: Long) -> Unit,
    onOpenSaleScreen: (Long) -> Unit,
    onOpenCollectionReport: (Long) -> Unit,
    onAddProduct: (String, String, Double, Int) -> Unit,
    onToast: (String) -> Unit,
) {
  if (clientWithLoans == null) {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      Text("Cargando cliente...")
    }
    return
  }

  val context = LocalContext.current
  val client = clientWithLoans.client
  val loans = clientWithLoans.loans

  var selectedTab by remember { mutableIntStateOf(0) }
  var quickNoteText by remember { mutableStateOf("") }

  var showScheduleDialog by remember { mutableStateOf(false) }
  var showQuickActionsSheet by remember { mutableStateOf(false) }
  var showPhotosDialog by remember { mutableStateOf(false) }
  var showTransferDialog by remember { mutableStateOf(false) }
  var showReferencesDialog by remember { mutableStateOf(false) }
  var showAddNoteDialog by remember { mutableStateOf(false) }
  var showNewLoanDialog by remember { mutableStateOf(false) }
  var showWhatsAppDialog by remember { mutableStateOf(false) }
  var showMapPickerDialog by remember { mutableStateOf(false) }
  var additionalTargetLoan by remember { mutableStateOf<LoanEntity?>(null) }
  var deleteTargetLoan by remember { mutableStateOf<LoanEntity?>(null) }
  var showAddProductDialog by remember { mutableStateOf(false) }

  val scaleLabel =
      when {
        fontScale >= 1.45f -> "1.5X"
        fontScale >= 1.2f -> "1.25X"
        else -> "1.0X"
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
                    actionIconContentColor = PureWhite,
                ),
            navigationIcon = {
              IconButton(onClick = onBack, modifier = Modifier.testTag("detail_back_button")) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = stringResource(R.string.back_desc),
                )
              }
            },
            title = {
              Column {
                Text(
                    text = client.name,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "${client.idType}: ${client.identification} • Ruta ${client.routeCode}",
                    style = MaterialTheme.typography.labelSmall,
                    color = PureWhite.copy(alpha = 0.9f),
                )
              }
            },
            actions = {
              IconButton(
                  onClick = { showQuickActionsSheet = true },
                  modifier = Modifier.testTag("open_quick_actions_menu"),
              ) {
                Icon(
                    imageVector = Icons.Default.Menu,
                    contentDescription = stringResource(R.string.menu_desc),
                )
              }
            },
        )
      },
  ) { innerPadding ->
    Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding).navigationBarsPadding().imePadding(),
        contentAlignment = Alignment.TopCenter,
    ) {
      LazyColumn(
          modifier = Modifier.widthIn(max = 600.dp).fillMaxSize(),
          contentPadding = PaddingValues(12.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp),
      ) {
        // 1. Font Size Selector ("Tamaño Letra 1.5X") + Group tag ("GENERAL") + Agendar
        item {
          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
          ) {
            OutlinedButton(
                onClick = onCycleFontScale,
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, CardBorderGray),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = InkBlack),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                modifier = Modifier.height(36.dp).testTag("font_scale_button"),
            ) {
              Icon(Icons.Default.FormatSize, contentDescription = null, modifier = Modifier.size(16.dp), tint = CrimsonRed)
              Spacer(Modifier.width(6.dp))
              Text(
                  text = if (fontScale < 1.15f) "Tamaño Letra 1.5X" else "Tamaño Letra $scaleLabel",
                  style = MaterialTheme.typography.labelMedium,
                  fontWeight = FontWeight.SemiBold,
              )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
              Surface(
                  shape = RoundedCornerShape(6.dp),
                  color = AccentBlueLight,
                  border = BorderStroke(1.dp, AccentBlue.copy(alpha = 0.4f)),
              ) {
                Text(
                    text = client.groupName,
                    color = AccentBlue,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
              }

              Button(
                  onClick = { showScheduleDialog = true },
                  shape = RoundedCornerShape(6.dp),
                  colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                  contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                  modifier = Modifier.height(36.dp).testTag("agendar_button"),
              ) {
                Icon(Icons.Default.CalendarToday, contentDescription = null, modifier = Modifier.size(14.dp))
                Spacer(Modifier.width(4.dp))
                Text(stringResource(R.string.schedule_button), style = MaterialTheme.typography.labelMedium)
              }
            }
          }
        }

        // 2. Client Info Card + Direct WhatsApp & Llamar buttons
        item {
          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              shape = RoundedCornerShape(8.dp),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Phone, contentDescription = null, tint = AccentGreen, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    text = client.phone,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Bold,
                    color = InkBlack,
                )
                IconButton(
                    onClick = {
                      copyToClipboard(context, "Teléfono", client.phone)
                      onToast("Numero De Telefono Copiado")
                    },
                    modifier = Modifier.size(28.dp),
                ) {
                  Icon(Icons.Default.ContentCopy, contentDescription = "Copiar teléfono", tint = SlateGray, modifier = Modifier.size(14.dp))
                }
                Spacer(Modifier.weight(1f))
                Text(
                    text = client.statusLabel,
                    style = MaterialTheme.typography.labelSmall,
                    color = AccentGreen,
                    fontWeight = FontWeight.Bold,
                )
              }
              Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.LocationOn, contentDescription = null, tint = CrimsonRed, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    text = client.address,
                    style = MaterialTheme.typography.bodySmall,
                    color = SlateGray,
                )
              }
              if (!client.scheduledNote.isNullOrBlank()) {
                Text(
                    text = "Agenda (${client.scheduledDate ?: ""}): ${client.scheduledNote}",
                    style = MaterialTheme.typography.labelSmall,
                    color = AccentAmber,
                    fontWeight = FontWeight.Medium,
                )
              }

              // Direct WhatsApp & Llamar buttons right on Client Card
              Row(
                  modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                  horizontalArrangement = Arrangement.spacedBy(8.dp),
              ) {
                Button(
                    onClick = { showWhatsAppDialog = true },
                    shape = RoundedCornerShape(6.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = WhatsAppGreen, contentColor = PureWhite),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f).height(40.dp).testTag("detail_whatsapp_button"),
                ) {
                  Icon(Icons.Default.Chat, contentDescription = null, modifier = Modifier.size(16.dp))
                  Spacer(Modifier.width(6.dp))
                  Text("WHATSAPP", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                }

                Button(
                    onClick = { callClientAndCopy(context, client.phone, onToast) },
                    shape = RoundedCornerShape(6.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = AccentBlue, contentColor = PureWhite),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f).height(40.dp).testTag("detail_call_button"),
                ) {
                  Icon(Icons.Default.Call, contentDescription = null, modifier = Modifier.size(16.dp))
                  Spacer(Modifier.width(6.dp))
                  Text("LLAMAR", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                }
              }
            }
          }
        }

        // 3. Action buttons: "Actualizar", "Modificar", "Referencias", "Recuperar"
        item {
          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(6.dp),
          ) {
            DetailActionButton(
                label = stringResource(R.string.refresh_button),
                icon = Icons.Default.Refresh,
                containerColor = AccentBlue,
                modifier = Modifier.weight(1f).testTag("detail_refresh_button"),
                onClick = onRefresh,
            )
            DetailActionButton(
                label = stringResource(R.string.modify_button),
                icon = Icons.Default.Edit,
                containerColor = InkBlack,
                modifier = Modifier.weight(1f).testTag("detail_modify_button"),
                onClick = { onModifyClient(client.id) },
            )
            DetailActionButton(
                label = stringResource(R.string.references_button),
                icon = Icons.Default.Contacts,
                containerColor = AccentAmber,
                modifier = Modifier.weight(1f).testTag("detail_references_button"),
                onClick = { showReferencesDialog = true },
            )
            DetailActionButton(
                label = stringResource(R.string.recover_button),
                icon = Icons.Default.Restore,
                containerColor = AccentGreen,
                modifier = Modifier.weight(1f).testTag("detail_recover_button"),
                onClick = { onRecoverClient(client.id) },
            )
          }
        }

        // 4. Shortcut row: (E, C, +P, A, R)
        item {
          Surface(
              shape = RoundedCornerShape(8.dp),
              color = PureWhite,
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp, horizontal = 6.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
              ShortcutBadge(
                  code = "E",
                  caption = "Editar",
                  color = InkBlack,
                  testTag = "shortcut_E",
                  onClick = { onModifyClient(client.id) },
              )
              ShortcutBadge(
                  code = "C",
                  caption = "Cobrar",
                  color = AccentGreen,
                  testTag = "shortcut_C",
                  onClick = {
                    val loan = loans.firstOrNull()
                    if (loan != null) onPayLoan(client.id, loan.id)
                    else onToast("El cliente no tiene préstamos activos")
                  },
              )
              ShortcutBadge(
                  code = "+P",
                  caption = "Préstamo",
                  color = CrimsonRed,
                  testTag = "shortcut_plusP",
                  onClick = { showNewLoanDialog = true },
              )
              ShortcutBadge(
                  code = "A",
                  caption = "Agendar",
                  color = AccentBlue,
                  testTag = "shortcut_A",
                  onClick = { showScheduleDialog = true },
              )
              ShortcutBadge(
                  code = "R",
                  caption = "Reporte",
                  color = AccentAmber,
                  testTag = "shortcut_R",
                  onClick = { onOpenCollectionReport(client.id) },
              )
            }
          }
        }

        // 5. Summary Table (Saldo Total, Capital, Interés, Mora, Vencidas)
        item {
          Card(
              shape = RoundedCornerShape(8.dp),
              border = BorderStroke(1.dp, CardBorderGray),
              colors = CardDefaults.cardColors(containerColor = PureWhite),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.fillMaxWidth()) {
              Row(
                  modifier = Modifier.fillMaxWidth().background(CrimsonRed).padding(vertical = 8.dp),
                  horizontalArrangement = Arrangement.SpaceEvenly,
              ) {
                SummaryHeaderCell("Saldo Total", Modifier.weight(1.1f))
                SummaryHeaderCell("Capital", Modifier.weight(1f))
                SummaryHeaderCell("Interés", Modifier.weight(1f))
                SummaryHeaderCell("Mora", Modifier.weight(0.9f))
                SummaryHeaderCell("Vencidas", Modifier.weight(0.9f))
              }
              Row(
                  modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                  horizontalArrangement = Arrangement.SpaceEvenly,
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                SummaryValueCell(formatMoney(clientWithLoans.totalBalance), CrimsonRed, Modifier.weight(1.1f))
                SummaryValueCell(formatMoney(clientWithLoans.totalCapital), InkBlack, Modifier.weight(1f))
                SummaryValueCell(formatMoney(clientWithLoans.totalInterest), AccentBlue, Modifier.weight(1f))
                SummaryValueCell(formatMoney(clientWithLoans.totalMora), AccentAmber, Modifier.weight(0.9f))
                SummaryValueCell(
                    clientWithLoans.totalOverdueCount.toString(),
                    if (clientWithLoans.totalOverdueCount > 0) CrimsonRed else AccentGreen,
                    Modifier.weight(0.9f),
                )
              }
            }
          }
        }

        // 6. Tabs: ("Prestamos", "Notas", "Productos", "Ventas")
        item {
          val tabs =
              listOf(
                  stringResource(R.string.tab_loans),
                  stringResource(R.string.tab_notes),
                  stringResource(R.string.tab_products),
                  stringResource(R.string.tab_sales),
              )
          TabRow(
              selectedTabIndex = selectedTab,
              containerColor = SoftGrayBackground,
              contentColor = CrimsonRed,
              indicator = { tabPositions ->
                if (selectedTab < tabPositions.size) {
                  TabRowDefaults.SecondaryIndicator(
                      modifier = Modifier.tabIndicatorOffset(tabPositions[selectedTab]),
                      color = CrimsonRed,
                  )
                }
              },
              modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)),
          ) {
            tabs.forEachIndexed { index, title ->
              Tab(
                  selected = selectedTab == index,
                  onClick = { selectedTab = index },
                  text = {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = if (selectedTab == index) FontWeight.Bold else FontWeight.Normal,
                        color = if (selectedTab == index) CrimsonRed else SlateGray,
                        maxLines = 1,
                    )
                  },
                  modifier = Modifier.testTag("tab_$title"),
              )
            }
          }
        }

        when (selectedTab) {
          0 -> {
            if (loans.isEmpty()) {
              item {
                EmptyTabCard(
                    message = "Este cliente no tiene préstamos activos.",
                    actionLabel = "Crear Préstamo (+P)",
                    onAction = { showNewLoanDialog = true },
                )
              }
            } else {
              items(loans, key = { it.id }) { loan ->
                LoanDetailCard(
                    loan = loan,
                    quickNoteText = quickNoteText,
                    onQuickNoteChange = { quickNoteText = it },
                    onSendQuickNote = {
                      if (quickNoteText.isNotBlank()) {
                        onAddNote(client.id, quickNoteText)
                        quickNoteText = ""
                      }
                    },
                    onAdditional = { additionalTargetLoan = loan },
                    onDelete = { deleteTargetLoan = loan },
                    onPay = { onPayLoan(client.id, loan.id) },
                    onViewReport = { onOpenCollectionReport(client.id) },
                )
              }
            }
          }
          1 -> {
            item {
              Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.spacedBy(8.dp),
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                OutlinedTextField(
                    value = quickNoteText,
                    onValueChange = { quickNoteText = it },
                    label = { Text("Nueva nota") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    onClick = {
                      if (quickNoteText.isNotBlank()) {
                        onAddNote(client.id, quickNoteText)
                        quickNoteText = ""
                      }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                    modifier = Modifier.height(48.dp),
                ) {
                  Text("Agregar")
                }
              }
            }
            if (notes.isEmpty()) {
              item {
                EmptyTabCard(message = "Aún no hay notas registradas.", actionLabel = null, onAction = {})
              }
            } else {
              items(notes, key = { it.id }) { note ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = PureWhite),
                    border = BorderStroke(1.dp, CardBorderGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Column(modifier = Modifier.padding(12.dp)) {
                    Text(note.date, style = MaterialTheme.typography.labelSmall, color = AccentBlue)
                    Spacer(Modifier.height(2.dp))
                    Text(note.content, style = MaterialTheme.typography.bodyMedium, color = InkBlack)
                  }
                }
              }
            }
          }
          2 -> {
            item {
              Row(
                  modifier = Modifier.fillMaxWidth(),
                  horizontalArrangement = Arrangement.SpaceBetween,
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(
                    text = "Catálogo de Productos",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                )
                OutlinedButton(onClick = { showAddProductDialog = true }) {
                  Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                  Spacer(Modifier.width(4.dp))
                  Text("Nuevo Producto")
                }
              }
            }
            items(products, key = { it.id }) { product ->
              Card(
                  colors = CardDefaults.cardColors(containerColor = PureWhite),
                  border = BorderStroke(1.dp, CardBorderGray),
                  modifier = Modifier.fillMaxWidth(),
              ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text(product.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                    Text(
                        "${product.code} • Stock: ${product.stock}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SlateGray,
                    )
                  }
                  Text(
                      formatMoney(product.price),
                      style = MaterialTheme.typography.titleMedium,
                      color = AccentGreen,
                      fontWeight = FontWeight.Bold,
                  )
                }
              }
            }
          }
          3 -> {
            item {
              Button(
                  onClick = { onOpenSaleScreen(client.id) },
                  colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                  shape = RoundedCornerShape(8.dp),
                  modifier = Modifier.fillMaxWidth().height(48.dp).testTag("open_new_sale_button"),
              ) {
                Icon(Icons.Default.ShoppingCart, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Registrar Venta", fontWeight = FontWeight.Bold)
              }
            }
            if (sales.isEmpty()) {
              item {
                EmptyTabCard(
                    message = "No hay ventas registradas para este cliente.",
                    actionLabel = null,
                    onAction = {},
                )
              }
            } else {
              items(sales, key = { it.id }) { sale ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = PureWhite),
                    border = BorderStroke(1.dp, CardBorderGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                      Text(
                          "${sale.saleType} • ${sale.periodicity}",
                          style = MaterialTheme.typography.labelMedium,
                          color = AccentBlue,
                          fontWeight = FontWeight.Bold,
                      )
                      Text(
                          formatMoney(sale.total),
                          style = MaterialTheme.typography.titleSmall,
                          color = CrimsonRed,
                          fontWeight = FontWeight.ExtraBold,
                      )
                    }
                    Text(sale.itemsSummary, style = MaterialTheme.typography.bodySmall, color = InkBlack)
                    Text(
                        "Fecha: ${sale.date} • Cuotas: ${sale.installments} • Cód: ${sale.internalCode}",
                        style = MaterialTheme.typography.labelSmall,
                        color = SlateGray,
                    )
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  if (showScheduleDialog) {
    ScheduleClientDialog(
        initialDate = client.scheduledDate,
        initialNote = client.scheduledNote,
        onDismiss = { showScheduleDialog = false },
        onSave = { date, note ->
          showScheduleDialog = false
          onScheduleClient(client.id, date, note)
        },
    )
  }

  if (showQuickActionsSheet) {
    QuickActionsBottomSheet(
        clientWithLoans = clientWithLoans,
        onDismiss = { showQuickActionsSheet = false },
        onOpenPhotos = { showPhotosDialog = true },
        onOpenTransfer = { showTransferDialog = true },
        onOpenSchedule = { showScheduleDialog = true },
        onOpenAdditional = {
          val primary = loans.firstOrNull()
          if (primary != null) additionalTargetLoan = primary
          else onToast("El cliente no tiene préstamos para adicionales.")
        },
        onOpenWhatsApp = { showWhatsAppDialog = true },
        onViewNotes = { selectedTab = 1 },
        onAddNote = { showAddNoteDialog = true },
        onOpenMapPicker = { showMapPickerDialog = true },
        onGeolocateSuccess = { lat, lng, addr -> onGeolocateSuccess(client.id, lat, lng, addr) },
        onToast = onToast,
    )
  }

  if (showWhatsAppDialog) {
    WhatsAppMessageDialog(
        clientWithLoans = clientWithLoans,
        savedTemplates = messageTemplates,
        onDismiss = { showWhatsAppDialog = false },
        onToast = onToast,
    )
  }

  if (showMapPickerDialog) {
    MapPickerDialog(
        client = client,
        onDismiss = { showMapPickerDialog = false },
        onToast = onToast,
    )
  }

  if (showPhotosDialog) {
    ClientPhotosDialog(
        clientName = client.name,
        photos = photos,
        onDismiss = { showPhotosDialog = false },
        onPhotoAdded = { uri, desc -> onAddPhoto(client.id, uri, desc) },
        onDeletePhoto = onDeletePhoto,
    )
  }

  if (showTransferDialog) {
    TransferRouteDialog(
        currentRoute = client.routeCode,
        onDismiss = { showTransferDialog = false },
        onConfirm = { newRoute ->
          showTransferDialog = false
          onTransferClient(client.id, newRoute)
        },
    )
  }

  if (showReferencesDialog) {
    ReferencesDialog(
        client = client,
        references = references,
        onAddReference = { name, phone, addr -> onAddReference(client.id, name, phone, addr) },
        onDeleteReference = onDeleteReference,
        onDismiss = { showReferencesDialog = false },
        onToast = onToast,
    )
  }

  if (showAddNoteDialog) {
    AddNoteDialog(
        onDismiss = { showAddNoteDialog = false },
        onSave = { text ->
          showAddNoteDialog = false
          onAddNote(client.id, text)
        },
    )
  }

  if (showNewLoanDialog) {
    NewLoanDialog(
        clientName = client.name,
        onDismiss = { showNewLoanDialog = false },
        onSave = { cap, rate, inst, mod, note ->
          showNewLoanDialog = false
          onAddNewLoan(client.id, cap, rate, inst, mod, note)
        },
    )
  }

  additionalTargetLoan?.let { loan ->
    AdditionalLoanAmountDialog(
        loan = loan,
        onDismiss = { additionalTargetLoan = null },
        onConfirm = { amt, rate, note ->
          additionalTargetLoan = null
          onAddAdditionalToLoan(loan.id, amt, rate, note)
        },
    )
  }

  deleteTargetLoan?.let { loan ->
    AlertDialog(
        onDismissRequest = { deleteTargetLoan = null },
        containerColor = PureWhite,
        title = { Text("Eliminar crédito ${loan.code}", fontWeight = FontWeight.Bold, color = CrimsonRed) },
        text = { Text("¿Seguro que deseas eliminar este préstamo con saldo ${formatMoney(loan.totalBalance)}?") },
        confirmButton = {
          Button(
              onClick = {
                deleteTargetLoan = null
                onDeleteLoan(loan.id)
              },
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
          ) {
            Text(stringResource(R.string.delete_button))
          }
        },
        dismissButton = {
          TextButton(onClick = { deleteTargetLoan = null }) { Text("Cancelar", color = AccentBlue) }
        },
    )
  }

  if (showAddProductDialog) {
    var code by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("") }
    var stock by remember { mutableStateOf("10") }
    AlertDialog(
        onDismissRequest = { showAddProductDialog = false },
        containerColor = PureWhite,
        title = { Text("Nuevo Producto", fontWeight = FontWeight.Bold, color = CrimsonRed) },
        text = {
          Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("Código") }, singleLine = true)
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nombre") }, singleLine = true)
            OutlinedTextField(value = price, onValueChange = { price = it }, label = { Text("Precio") }, singleLine = true)
            OutlinedTextField(value = stock, onValueChange = { stock = it }, label = { Text("Stock") }, singleLine = true)
          }
        },
        confirmButton = {
          Button(
              onClick = {
                val p = price.toDoubleOrNull() ?: 0.0
                val s = stock.toIntOrNull() ?: 10
                if (name.isNotBlank() && p > 0) {
                  showAddProductDialog = false
                  onAddProduct(code, name, p, s)
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
          ) {
            Text(stringResource(R.string.save_button))
          }
        },
        dismissButton = {
          TextButton(onClick = { showAddProductDialog = false }) { Text("Cancelar") }
        },
    )
  }
}

@Composable
private fun DetailActionButton(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    containerColor: Color,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
  Button(
      onClick = onClick,
      shape = RoundedCornerShape(6.dp),
      colors = ButtonDefaults.buttonColors(containerColor = containerColor, contentColor = PureWhite),
      contentPadding = PaddingValues(horizontal = 4.dp, vertical = 6.dp),
      modifier = modifier.height(44.dp),
  ) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
      Icon(icon, contentDescription = null, modifier = Modifier.size(14.dp))
      Text(
          text = label,
          style = MaterialTheme.typography.labelSmall,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis,
      )
    }
  }
}

@Composable
private fun ShortcutBadge(
    code: String,
    caption: String,
    color: Color,
    testTag: String,
    onClick: () -> Unit,
) {
  Column(
      horizontalAlignment = Alignment.CenterHorizontally,
      modifier =
          Modifier.clip(RoundedCornerShape(8.dp))
              .clickable(onClick = onClick)
              .padding(horizontal = 6.dp, vertical = 4.dp)
              .testTag(testTag),
  ) {
    Box(
        modifier = Modifier.size(38.dp).clip(CircleShape).background(color),
        contentAlignment = Alignment.Center,
    ) {
      Text(
          text = code,
          color = PureWhite,
          style = MaterialTheme.typography.labelLarge,
          fontWeight = FontWeight.ExtraBold,
      )
    }
    Spacer(Modifier.height(2.dp))
    Text(text = caption, style = MaterialTheme.typography.labelSmall, color = SlateGray)
  }
}

@Composable
private fun SummaryHeaderCell(text: String, modifier: Modifier = Modifier) {
  Text(
      text = text,
      color = PureWhite,
      style = MaterialTheme.typography.labelSmall,
      fontWeight = FontWeight.Bold,
      textAlign = TextAlign.Center,
      modifier = modifier,
  )
}

@Composable
private fun SummaryValueCell(text: String, color: Color, modifier: Modifier = Modifier) {
  Text(
      text = text,
      color = color,
      style = MaterialTheme.typography.bodyMedium,
      fontWeight = FontWeight.ExtraBold,
      textAlign = TextAlign.Center,
      modifier = modifier,
  )
}

@Composable
private fun LoanDetailCard(
    loan: LoanEntity,
    quickNoteText: String,
    onQuickNoteChange: (String) -> Unit,
    onSendQuickNote: () -> Unit,
    onAdditional: () -> Unit,
    onDelete: () -> Unit,
    onPay: () -> Unit,
    onViewReport: () -> Unit,
) {
  Card(
      shape = RoundedCornerShape(10.dp),
      colors = CardDefaults.cardColors(containerColor = PureWhite),
      border = BorderStroke(1.dp, CardBorderGray),
      elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
      modifier = Modifier.fillMaxWidth().testTag("loan_card_${loan.id}"),
  ) {
    Column(modifier = Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
      ) {
        Column {
          Text(
              text = "${loan.code} • ${loan.modality} al ${loan.interestRatePercent.toInt()}%",
              style = MaterialTheme.typography.titleSmall,
              fontWeight = FontWeight.Bold,
              color = InkBlack,
          )
          Text(
              text = "${loan.paidInstallments}/${loan.totalInstallments} pagadas • Cuota ${formatMoney(loan.installmentAmount)}",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
          )
        }

        Column(horizontalAlignment = Alignment.End) {
          Text(
              text = formatMoney(loan.totalBalance),
              style = MaterialTheme.typography.titleMedium,
              color = CrimsonRed,
              fontWeight = FontWeight.ExtraBold,
          )
          if (loan.daysOverdue > 0) {
            Text(
                text = "Días atraso: ${loan.daysOverdue}",
                style = MaterialTheme.typography.labelSmall,
                color = CrimsonRedDark,
                fontWeight = FontWeight.Bold,
            )
          }
        }
      }

      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        Text("Capital: ${formatMoney(loan.capitalRemaining)}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
        Text("Interés: ${formatMoney(loan.interestRemaining)}", style = MaterialTheme.typography.labelSmall, color = AccentBlue)
        Text("Mora: ${formatMoney(loan.moraRemaining)}", style = MaterialTheme.typography.labelSmall, color = AccentAmber)
      }

      HorizontalDivider(color = DividerGray)

      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        OutlinedButton(
            onClick = onAdditional,
            shape = RoundedCornerShape(6.dp),
            border = BorderStroke(1.dp, AccentBlue),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentBlue),
            contentPadding = PaddingValues(horizontal = 6.dp),
            modifier = Modifier.weight(1f).height(42.dp).testTag("loan_additional_button"),
        ) {
          Text(
              text = stringResource(R.string.additional_button),
              style = MaterialTheme.typography.labelSmall,
              fontWeight = FontWeight.Bold,
              maxLines = 1,
          )
        }

        Button(
            onClick = onDelete,
            shape = RoundedCornerShape(6.dp),
            colors = ButtonDefaults.buttonColors(containerColor = InkBlack, contentColor = PureWhite),
            contentPadding = PaddingValues(horizontal = 6.dp),
            modifier = Modifier.weight(1f).height(42.dp).testTag("loan_delete_button"),
        ) {
          Icon(Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(14.dp))
          Spacer(Modifier.width(3.dp))
          Text(
              text = stringResource(R.string.delete_button),
              style = MaterialTheme.typography.labelSmall,
              fontWeight = FontWeight.Bold,
              maxLines = 1,
          )
        }

        Button(
            onClick = onPay,
            shape = RoundedCornerShape(6.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AccentGreenBright, contentColor = PureWhite),
            contentPadding = PaddingValues(horizontal = 6.dp),
            modifier = Modifier.weight(1.1f).height(42.dp).testTag("loan_pay_button"),
        ) {
          Icon(Icons.Default.Payments, contentDescription = null, modifier = Modifier.size(14.dp))
          Spacer(Modifier.width(4.dp))
          Text(
              text = stringResource(R.string.pay_button),
              style = MaterialTheme.typography.labelMedium,
              fontWeight = FontWeight.ExtraBold,
              maxLines = 1,
          )
        }
      }

      Row(
          modifier = Modifier.fillMaxWidth(),
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(6.dp),
      ) {
        OutlinedTextField(
            value = quickNoteText,
            onValueChange = onQuickNoteChange,
            placeholder = { Text("Nota rápida...", style = MaterialTheme.typography.bodySmall) },
            singleLine = true,
            modifier = Modifier.weight(1f).testTag("loan_quick_note_input"),
        )
        IconButton(
            onClick = onSendQuickNote,
            modifier =
                Modifier.size(48.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(CrimsonRed)
                    .testTag("loan_quick_note_send"),
        ) {
          Icon(
              imageVector = Icons.AutoMirrored.Filled.Send,
              contentDescription = "Guardar nota rápida",
              tint = PureWhite,
          )
        }
      }

      TextButton(
          onClick = onViewReport,
          contentPadding = PaddingValues(0.dp),
          modifier = Modifier.align(Alignment.End),
      ) {
        Text("Ver Tarjeta de Cobro / Reporte →", color = AccentBlue, style = MaterialTheme.typography.labelMedium)
      }
    }
  }
}

@Composable
private fun EmptyTabCard(
    message: String,
    actionLabel: String?,
    onAction: () -> Unit,
) {
  Card(
      colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
      border = BorderStroke(1.dp, CardBorderGray),
      modifier = Modifier.fillMaxWidth(),
  ) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
      Text(text = message, style = MaterialTheme.typography.bodyMedium, color = SlateGray, textAlign = TextAlign.Center)
      if (actionLabel != null) {
        Button(onClick = onAction, colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed)) {
          Text(actionLabel)
        }
      }
    }
  }
}
