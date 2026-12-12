package com.example.ui.screens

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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Assessment
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.FilterList
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Sort
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.StarBorder
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.ClientWithLoans
import com.example.data.DisplaySettings
import com.example.data.formatMoney
import com.example.ui.components.AppNavigationDrawerContent
import com.example.ui.components.DrawerMenuAction
import com.example.ui.theme.AccentAmber
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentBlueLight
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.AccentGreenLight
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.CrimsonRedLight
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground
import com.example.viewmodel.DrawerFilterMode
import com.example.viewmodel.PositionSort
import com.example.viewmodel.RouteUiState
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RouteScreen(
    uiState: RouteUiState,
    displaySettings: DisplaySettings,
    routeCode: String,
    loggedInUser: String?,
    onSearchQueryChange: (String) -> Unit,
    onToggleShowAll: (Boolean) -> Unit,
    onSelectGroup: (String) -> Unit,
    onSelectPositionSort: (PositionSort) -> Unit,
    onRefresh: () -> Unit,
    onOpenClient: (Long) -> Unit,
    onToggleFavorite: (Long) -> Unit,
    onAddClient: () -> Unit,
    onOpenVoiceCreator: () -> Unit,
    onOpenAjustePrincipal: () -> Unit,
    onOpenCajaPanel: () -> Unit,
    onOpenDailyConsultation: () -> Unit,
    onOpenTempPayments: () -> Unit,
    onOpenReport: () -> Unit,
    onDrawerAction: (DrawerMenuAction) -> Unit,
) {
  var showGroupMenu by remember { mutableStateOf(false) }
  var showPositionMenu by remember { mutableStateOf(false) }
  var showQuickShortcutsMenu by remember { mutableStateOf(false) }
  val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
  val scope = rememberCoroutineScope()

  val selectedDrawerAction =
      when (uiState.drawerFilterMode) {
        DrawerFilterMode.ALL -> DrawerMenuAction.PRINCIPAL
        DrawerFilterMode.FAVORITES -> DrawerMenuAction.TM_FAVORITOS
        DrawerFilterMode.VISIT_BY_DAY -> DrawerMenuAction.VISITA_X_DIA
        DrawerFilterMode.NO_PAY_DAYS -> DrawerMenuAction.HACE_X_DIAS_NO_PAGAN
        DrawerFilterMode.ABOUT_TO_FINISH -> DrawerMenuAction.POR_TERMINAR_DE_PAGAR
        DrawerFilterMode.OVERDUE -> DrawerMenuAction.CON_CUOTAS_ATRASADAS
        DrawerFilterMode.SCHEDULED -> DrawerMenuAction.AGENDADOS
        DrawerFilterMode.NEW_CLIENTS -> DrawerMenuAction.CLIENTES_NUEVOS
        DrawerFilterMode.RENEWED_CLIENTS -> DrawerMenuAction.CLIENTES_RENOVADOS
      }

  ModalNavigationDrawer(
      drawerState = drawerState,
      drawerContent = {
        AppNavigationDrawerContent(
            routeCode = routeCode,
            loggedInUser = loggedInUser,
            lowSignalMode = displaySettings.lowSignalMode,
            pendingOfflineCount = uiState.tempPaymentsCount,
            selectedAction = selectedDrawerAction,
            onSelectAction = { action ->
              scope.launch { drawerState.close() }
              onDrawerAction(action)
            },
        )
      },
  ) {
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
                IconButton(
                    onClick = { scope.launch { drawerState.open() } },
                    modifier = Modifier.testTag("open_drawer_button"),
                ) {
                  Icon(Icons.Default.Menu, contentDescription = "Abrir menú lateral")
                }
              },
              title = {
                Column {
                  Text(
                      text =
                          if (uiState.drawerFilterMode == DrawerFilterMode.ALL)
                              "${stringResource(R.string.app_name)} • $routeCode"
                          else uiState.drawerFilterMode.title,
                      style = MaterialTheme.typography.titleMedium,
                      fontWeight = FontWeight.Bold,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis,
                  )
                  Text(
                      text =
                          "${loggedInUser ?: "Cobrador"} • ${uiState.totalClientsCount} clientes • ${formatMoney(uiState.totalPortfolioBalance)}" +
                              if (displaySettings.lowSignalMode) " • Baja Señal" else "",
                      style = MaterialTheme.typography.labelSmall,
                      color = PureWhite.copy(alpha = 0.9f),
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis,
                  )
                }
              },
              actions = {
                if (uiState.tempPaymentsCount > 0) {
                  Surface(
                      shape = RoundedCornerShape(12.dp),
                      color = AccentAmber,
                      modifier =
                          Modifier.padding(end = 4.dp)
                              .clickable(onClick = onOpenTempPayments)
                              .testTag("temp_payments_badge"),
                  ) {
                    Text(
                        text = "Temp (${uiState.tempPaymentsCount})",
                        color = PureWhite,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                  }
                }
                IconButton(onClick = onOpenReport, modifier = Modifier.testTag("route_report_button")) {
                  Icon(Icons.Default.Assessment, contentDescription = "Tarjeta de cobro / Reporte")
                }
              },
          )
        },
        bottomBar = {
          Surface(
              color = PureWhite,
              shadowElevation = 6.dp,
              border = BorderStroke(1.dp, DividerGray),
              modifier = Modifier.fillMaxWidth().navigationBarsPadding(),
          ) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
              IconButton(
                  onClick = onOpenAjustePrincipal,
                  modifier = Modifier.testTag("bottom_ajuste_button"),
              ) {
                Icon(Icons.Default.Settings, contentDescription = "Ajuste Principal", tint = InkBlack)
              }

              IconButton(
                  onClick = onOpenCajaPanel,
                  modifier = Modifier.testTag("bottom_caja_button"),
              ) {
                Icon(Icons.Default.AccountBalanceWallet, contentDescription = "Caja y Cartera", tint = AccentBlue)
              }

              IconButton(
                  onClick = onOpenDailyConsultation,
                  modifier = Modifier.testTag("bottom_fecha_button"),
              ) {
                Icon(Icons.Default.CalendarMonth, contentDescription = "Consulta diaria por fecha", tint = AccentGreen)
              }

              IconButton(
                  onClick = onOpenVoiceCreator,
                  modifier = Modifier.testTag("bottom_voice_button"),
              ) {
                Icon(Icons.Default.Mic, contentDescription = "Crear clientes usando su voz", tint = CrimsonRed)
              }

              Box {
                IconButton(
                    onClick = { showQuickShortcutsMenu = true },
                    modifier = Modifier.testTag("bottom_shortcuts_button"),
                ) {
                  Icon(Icons.Default.Bolt, contentDescription = "Accesos rápidos", tint = AccentAmber)
                }
                DropdownMenu(
                    expanded = showQuickShortcutsMenu,
                    onDismissRequest = { showQuickShortcutsMenu = false },
                ) {
                  DropdownMenuItem(
                      text = { Text("Cartera General") },
                      onClick = {
                        showQuickShortcutsMenu = false
                        onDrawerAction(DrawerMenuAction.CARTERA_GENERAL)
                      },
                  )
                  DropdownMenuItem(
                      text = { Text("Crea Clientes Usando Su Voz") },
                      onClick = {
                        showQuickShortcutsMenu = false
                        onOpenVoiceCreator()
                      },
                  )
                  DropdownMenuItem(
                      text = { Text("Calculadora") },
                      onClick = {
                        showQuickShortcutsMenu = false
                        onDrawerAction(DrawerMenuAction.CALCULADORA)
                      },
                  )
                  DropdownMenuItem(
                      text = { Text("Abono Cliente") },
                      onClick = {
                        showQuickShortcutsMenu = false
                        onDrawerAction(DrawerMenuAction.ABONO_CLIENTE)
                      },
                  )
                  DropdownMenuItem(
                      text = { Text("Venta Articulos") },
                      onClick = {
                        showQuickShortcutsMenu = false
                        onDrawerAction(DrawerMenuAction.REGISTRAR_VENTA)
                      },
                  )
                  DropdownMenuItem(
                      text = { Text("Resumen / Reporte") },
                      onClick = {
                        showQuickShortcutsMenu = false
                        onOpenReport()
                      },
                  )
                }
              }

              FloatingActionButton(
                  onClick = onAddClient,
                  containerColor = CrimsonRed,
                  contentColor = PureWhite,
                  shape = CircleShape,
                  modifier = Modifier.size(48.dp).testTag("add_client_fab"),
              ) {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = stringResource(R.string.add_client_desc),
                )
              }
            }
          }
        },
    ) { innerPadding ->
      Box(
          modifier = Modifier.fillMaxSize().padding(innerPadding),
          contentAlignment = Alignment.TopCenter,
      ) {
        Column(modifier = Modifier.widthIn(max = 600.dp).fillMaxSize()) {
          // Search & Filter Bar
          Surface(
              color = SoftGrayBackground,
              border = BorderStroke(1.dp, DividerGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              Row(
                  modifier = Modifier.fillMaxWidth(),
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(8.dp),
              ) {
                Row(
                    modifier =
                        Modifier.weight(1f)
                            .height(44.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(PureWhite)
                            .border(1.dp, CardBorderGray, RoundedCornerShape(8.dp))
                            .padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                  BasicTextField(
                      value = uiState.searchQuery,
                      onValueChange = onSearchQueryChange,
                      singleLine = true,
                      textStyle = MaterialTheme.typography.bodyMedium.copy(color = InkBlack),
                      cursorBrush = SolidColor(CrimsonRed),
                      decorationBox = { innerTextField ->
                        if (uiState.searchQuery.isEmpty()) {
                          Text(
                              text = stringResource(R.string.search_placeholder),
                              style = MaterialTheme.typography.bodyMedium,
                              color = SlateGray,
                              maxLines = 1,
                              overflow = TextOverflow.Ellipsis,
                          )
                        }
                        innerTextField()
                      },
                      modifier = Modifier.fillMaxWidth().testTag("route_search_input"),
                  )
                }

                Button(
                    onClick = onRefresh,
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                    contentPadding = PaddingValues(0.dp),
                    modifier = Modifier.size(46.dp).testTag("search_button"),
                ) {
                  Icon(
                      imageVector = Icons.Default.Search,
                      contentDescription = stringResource(R.string.search_button_desc),
                      tint = PureWhite,
                  )
                }
              }

              Row(
                  modifier = Modifier.fillMaxWidth(),
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(6.dp),
              ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier =
                        Modifier.clip(RoundedCornerShape(6.dp))
                            .clickable { onToggleShowAll(!uiState.showAllClients) }
                            .padding(end = 4.dp)
                            .testTag("checkbox_todos"),
                ) {
                  Checkbox(
                      checked = uiState.showAllClients,
                      onCheckedChange = onToggleShowAll,
                      colors = CheckboxDefaults.colors(checkedColor = CrimsonRed),
                      modifier = Modifier.size(30.dp),
                  )
                  Text(
                      text = stringResource(R.string.all_checkbox),
                      style = MaterialTheme.typography.labelMedium,
                      color = InkBlack,
                      fontWeight = FontWeight.SemiBold,
                  )
                }

                Box(modifier = Modifier.weight(1f)) {
                  OutlinedButton(
                      onClick = { showPositionMenu = true },
                      shape = RoundedCornerShape(6.dp),
                      border = BorderStroke(1.dp, CardBorderGray),
                      colors =
                          ButtonDefaults.outlinedButtonColors(
                              containerColor = PureWhite,
                              contentColor = InkBlack,
                          ),
                      contentPadding = PaddingValues(horizontal = 6.dp, vertical = 4.dp),
                      modifier = Modifier.fillMaxWidth().height(38.dp).testTag("position_filter_button"),
                  ) {
                    Icon(Icons.Default.Sort, contentDescription = null, modifier = Modifier.size(14.dp), tint = AccentBlue)
                    Spacer(Modifier.width(3.dp))
                    Text(
                        text = stringResource(R.string.position_filter),
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                  }
                  DropdownMenu(
                      expanded = showPositionMenu,
                      onDismissRequest = { showPositionMenu = false },
                  ) {
                    DropdownMenuItem(
                        text = { Text("Por Posición (Ruta)") },
                        onClick = {
                          showPositionMenu = false
                          onSelectPositionSort(PositionSort.POSITION_ASC)
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Mayor Saldo") },
                        onClick = {
                          showPositionMenu = false
                          onSelectPositionSort(PositionSort.BALANCE_DESC)
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Más Vencidas") },
                        onClick = {
                          showPositionMenu = false
                          onSelectPositionSort(PositionSort.OVERDUE_DESC)
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Nombre A-Z") },
                        onClick = {
                          showPositionMenu = false
                          onSelectPositionSort(PositionSort.NAME_ASC)
                        },
                    )
                  }
                }

                Box(modifier = Modifier.weight(1f)) {
                  OutlinedButton(
                      onClick = { showGroupMenu = true },
                      shape = RoundedCornerShape(6.dp),
                      border = BorderStroke(1.dp, AccentBlue),
                      colors =
                          ButtonDefaults.outlinedButtonColors(
                              containerColor = PureWhite,
                              contentColor = AccentBlue,
                          ),
                      contentPadding = PaddingValues(horizontal = 6.dp, vertical = 4.dp),
                      modifier = Modifier.fillMaxWidth().height(38.dp).testTag("groups_button"),
                  ) {
                    Icon(Icons.Default.Groups, contentDescription = null, modifier = Modifier.size(14.dp))
                    Spacer(Modifier.width(3.dp))
                    Text(
                        text =
                            if (uiState.selectedGroup == "TODOS") stringResource(R.string.groups_button)
                            else uiState.selectedGroup,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                  }
                  DropdownMenu(
                      expanded = showGroupMenu,
                      onDismissRequest = { showGroupMenu = false },
                  ) {
                    uiState.availableGroups.forEach { group ->
                      DropdownMenuItem(
                          text = { Text(group) },
                          onClick = {
                            showGroupMenu = false
                            onSelectGroup(group)
                          },
                      )
                    }
                  }
                }

                Button(
                    onClick = onRefresh,
                    shape = RoundedCornerShape(6.dp),
                    colors =
                        ButtonDefaults.buttonColors(
                            containerColor = AccentBlue,
                            contentColor = PureWhite,
                        ),
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                    modifier = Modifier.height(38.dp).testTag("refresh_route_button"),
                ) {
                  Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(14.dp))
                  Spacer(Modifier.width(3.dp))
                  Text(
                      text = stringResource(R.string.refresh_button),
                      style = MaterialTheme.typography.labelSmall,
                      maxLines = 1,
                  )
                }
              }
            }
          }

          if (uiState.clients.isEmpty()) {
            Column(
                modifier = Modifier.fillMaxSize().padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
              Icon(
                  imageVector = Icons.Default.FilterList,
                  contentDescription = null,
                  tint = SlateGray,
                  modifier = Modifier.size(48.dp),
              )
              Spacer(Modifier.height(12.dp))
              Text(
                  text = "No hay clientes que coincidan con el filtro",
                  style = MaterialTheme.typography.titleMedium,
                  color = InkBlack,
              )
              Spacer(Modifier.height(6.dp))
              Text(
                  text = "Pulsa '+' para agregar o cambia de sección en el menú.",
                  style = MaterialTheme.typography.bodySmall,
                  color = SlateGray,
              )
            }
          } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(if (displaySettings.compactList) 6.dp else 10.dp),
            ) {
              items(uiState.clients, key = { it.client.id }) { item ->
                ClientRouteCard(
                    item = item,
                    settings = displaySettings,
                    onToggleFavorite = { onToggleFavorite(item.client.id) },
                    onClick = { onOpenClient(item.client.id) },
                )
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun ClientRouteCard(
    item: ClientWithLoans,
    settings: DisplaySettings,
    onToggleFavorite: () -> Unit,
    onClick: () -> Unit,
) {
  val loan = item.primaryLoan
  val client = item.client
  val cardPadding = (12f * settings.rowHeightScale).dp

  Card(
      onClick = onClick,
      shape = RoundedCornerShape(10.dp),
      colors = CardDefaults.cardColors(containerColor = PureWhite),
      border = BorderStroke(1.dp, CardBorderGray),
      elevation = CardDefaults.cardElevation(defaultElevation = if (settings.compactList) 1.dp else 2.dp),
      modifier = Modifier.fillMaxWidth().testTag("client_card_${client.id}"),
  ) {
    Column(modifier = Modifier.fillMaxWidth().padding(cardPadding)) {
      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically,
      ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.weight(1f),
        ) {
          if (settings.showIcons) {
            Surface(
                shape = CircleShape,
                color = CrimsonRedLight,
                modifier = Modifier.size(32.dp),
            ) {
              Box(contentAlignment = Alignment.Center) {
                Text(
                    text = "#${client.position}",
                    color = CrimsonRed,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                )
              }
            }
            Spacer(Modifier.width(8.dp))
          }
          Column(modifier = Modifier.weight(1f)) {
            Text(
                text = client.name,
                style = MaterialTheme.typography.titleMedium,
                color = InkBlack,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (!settings.compactList) {
              Row(verticalAlignment = Alignment.CenterVertically) {
                if (settings.showIcons) {
                  Icon(
                      imageVector = Icons.Default.Phone,
                      contentDescription = null,
                      tint = SlateGray,
                      modifier = Modifier.size(12.dp),
                  )
                  Spacer(Modifier.width(4.dp))
                }
                Text(
                    text = "${client.phone} • ${client.groupName}",
                    style = MaterialTheme.typography.bodySmall,
                    color = SlateGray,
                )
              }
            }
          }
        }

        IconButton(
            onClick = onToggleFavorite,
            modifier = Modifier.size(32.dp),
        ) {
          Icon(
              imageVector = if (client.isFavorite) Icons.Default.Star else Icons.Default.StarBorder,
              contentDescription = "Favorito",
              tint = if (client.isFavorite) AccentAmber else SlateGray,
              modifier = Modifier.size(18.dp),
          )
        }

        Column(horizontalAlignment = Alignment.End) {
          if (!settings.compactList) {
            Text(
                text = "Saldo",
                style = MaterialTheme.typography.labelSmall,
                color = SlateGray,
            )
          }
          Text(
              text = formatMoney(item.totalBalance),
              style = MaterialTheme.typography.titleMedium,
              color = CrimsonRed,
              fontWeight = FontWeight.ExtraBold,
          )
        }
      }

      if (!settings.compactList) {
        Spacer(Modifier.height(8.dp))
        HorizontalDivider(color = DividerGray)
        Spacer(Modifier.height(8.dp))
      } else {
        Spacer(Modifier.height(4.dp))
      }

      Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
      ) {
        InfoMiniCell(
            label = "Modalidad",
            value =
                if (loan != null) "${loan.modality} ${loan.interestRatePercent.toInt()}%"
                else "Sin crédito",
        )
        InfoMiniCell(
            label = "Cuota",
            value = if (loan != null) formatMoney(loan.installmentAmount) else "$0",
        )
        InfoMiniCell(
            label = "Abonos",
            value = if (loan != null) "${loan.paidInstallments}/${loan.totalInstallments}" else "0/0",
        )
      }

      if (!settings.compactList) {
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
          Surface(
              shape = RoundedCornerShape(6.dp),
              color = AccentGreenLight,
              border = BorderStroke(1.dp, AccentGreen.copy(alpha = 0.35f)),
          ) {
            Text(
                text = client.statusLabel,
                color = AccentGreen,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
            )
          }

          if (item.totalOverdueCount > 0) {
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = CrimsonRedLight,
                border = BorderStroke(1.dp, CrimsonRed.copy(alpha = 0.4f)),
            ) {
              Text(
                  text = "Vencidas ${item.totalOverdueCount}",
                  color = CrimsonRed,
                  style = MaterialTheme.typography.labelSmall,
                  fontWeight = FontWeight.Bold,
                  modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
              )
            }
          } else {
            Surface(
                shape = RoundedCornerShape(6.dp),
                color = AccentBlueLight,
            ) {
              Text(
                  text = "Al día",
                  color = AccentBlue,
                  style = MaterialTheme.typography.labelSmall,
                  fontWeight = FontWeight.SemiBold,
                  modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
              )
            }
          }
        }
      }
    }
  }
}

@Composable
private fun InfoMiniCell(label: String, value: String) {
  Column {
    Text(
        text = label,
        style = MaterialTheme.typography.labelSmall,
        color = SlateGray,
    )
    Text(
        text = value,
        style = MaterialTheme.typography.bodyMedium,
        color = InkBlack,
        fontWeight = FontWeight.Bold,
    )
  }
}
