package com.example

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.example.data.AccountEntity
import com.example.ui.components.DrawerMenuAction
import com.example.ui.modals.AddUserPermissionsDialog
import com.example.ui.modals.AdditionalChargesReportDialog
import com.example.ui.modals.AjustePrincipalDialog
import com.example.ui.modals.AllNotesDialog
import com.example.ui.modals.BackupRestoreDialog
import com.example.ui.modals.BasesDialog
import com.example.ui.modals.CajaPanelDialog
import com.example.ui.modals.CatalogMetaCrudDialog
import com.example.ui.modals.CentroDescargasDialog
import com.example.ui.modals.ClientPickerDialog
import com.example.ui.modals.CompanyConfigDialog
import com.example.ui.modals.DailyConsultationDialog
import com.example.ui.modals.DailyPaymentsReportDialog
import com.example.ui.modals.ExpensesDialog
import com.example.ui.modals.FriendAccountDialog
import com.example.ui.modals.GananciasDialog
import com.example.ui.modals.HiddenClientsDialog
import com.example.ui.modals.HolidaysDialog
import com.example.ui.modals.LlaveroDialog
import com.example.ui.modals.LowSignalSyncDialog
import com.example.ui.modals.MessageTemplatesDialog
import com.example.ui.modals.PaymentMethodsReportDialog
import com.example.ui.modals.PaymentsReportAndLogsDialog
import com.example.ui.modals.ProductCatalogAndRestockDialog
import com.example.ui.modals.ProfileDialog
import com.example.ui.modals.PurchaseDialog
import com.example.ui.modals.RafflesDialog
import com.example.ui.modals.ReceiptTemplatesDialog
import com.example.ui.modals.RecoverAndCancellationsDialog
import com.example.ui.modals.SoldProductsAndSalesReportDialog
import com.example.ui.modals.SystemConfigDialog
import com.example.ui.modals.TemporaryPaymentsDialog
import com.example.ui.modals.UsersManagementDialog
import com.example.ui.modals.VoiceClientDialog
import com.example.ui.modals.openWhatsApp
import com.example.ui.screens.AveriguarInteresDialog
import com.example.ui.screens.CalculatorScreen
import com.example.ui.screens.CarteraGeneralScreen
import com.example.ui.screens.ClientDetailScreen
import com.example.ui.screens.ClientFormScreen
import com.example.ui.screens.CollectionCardReportScreen
import com.example.ui.screens.LoginScreen
import com.example.ui.screens.PaymentScreen
import com.example.ui.screens.RouteScreen
import com.example.ui.screens.RoutingOrderScreen
import com.example.ui.screens.SaleScreen
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.RutaCobroTheme
import com.example.viewmodel.DrawerFilterMode
import com.example.viewmodel.PortfolioViewModel

object Routes {
  const val LOGIN = "login"
  const val ROUTE = "route"
  const val CARTERA_GENERAL = "cartera_general"
  const val CALCULATOR = "calculator"
  const val ROUTING_ORDER = "routing_order/{mode}"
  const val CLIENT_DETAIL = "client_detail/{clientId}"
  const val CLIENT_FORM = "client_form?clientId={clientId}"
  const val PAYMENT = "payment/{clientId}/{loanId}"
  const val SALE = "sale/{clientId}"
  const val REPORT = "report?clientId={clientId}"

  fun routingOrder(mode: Int) = "routing_order/$mode"

  fun clientDetail(clientId: Long) = "client_detail/$clientId"

  fun clientForm(clientId: Long? = null) =
      if (clientId == null) "client_form" else "client_form?clientId=$clientId"

  fun payment(clientId: Long, loanId: Long) = "payment/$clientId/$loanId"

  fun sale(clientId: Long) = "sale/$clientId"

  fun report(clientId: Long? = null) =
      if (clientId == null) "report" else "report?clientId=$clientId"
}

class MainActivity : ComponentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    enableEdgeToEdge(
        statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
        navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
    )
    setContent {
      val vm: PortfolioViewModel = viewModel()
      val fontScale by vm.fontScale.collectAsStateWithLifecycle()

      RutaCobroTheme(fontScaleMultiplier = fontScale) {
        RutaCobroApp(vm = vm, fontScale = fontScale)
      }
    }
  }
}

@Composable
fun RutaCobroApp(vm: PortfolioViewModel, fontScale: Float) {
  val context = LocalContext.current
  val navController = rememberNavController()
  val snackbarHostState = remember { SnackbarHostState() }

  val loggedInUser by vm.loggedInUser.collectAsStateWithLifecycle()
  val loginError by vm.loginError.collectAsStateWithLifecycle()
  val routeCode by vm.routeCode.collectAsStateWithLifecycle()
  val routeUiState by vm.routeUiState.collectAsStateWithLifecycle()
  val displaySettings by vm.displaySettings.collectAsStateWithLifecycle()
  val allClients by vm.allClientsWithLoans.collectAsStateWithLifecycle()
  val tempPayments by vm.temporaryPayments.collectAsStateWithLifecycle()
  val allConfirmedPayments by vm.allConfirmedPayments.collectAsStateWithLifecycle()
  val allProducts by vm.allProducts.collectAsStateWithLifecycle()
  val allAccounts by vm.allAccounts.collectAsStateWithLifecycle()
  val allExpenses by vm.allExpenses.collectAsStateWithLifecycle()
  val allRaffles by vm.allRaffles.collectAsStateWithLifecycle()
  val allNotes by vm.allNotes.collectAsStateWithLifecycle()
  val allSales by vm.allSales.collectAsStateWithLifecycle()
  val messageTemplates by vm.messageTemplates.collectAsStateWithLifecycle()
  val holidays by vm.holidays.collectAsStateWithLifecycle()
  val capitalBases by vm.capitalBases.collectAsStateWithLifecycle()
  val catalogMeta by vm.catalogMeta.collectAsStateWithLifecycle()
  val inventoryPurchases by vm.inventoryPurchases.collectAsStateWithLifecycle()

  var showTempPaymentsFromRoute by remember { mutableStateOf(false) }
  var showVoiceDialog by remember { mutableStateOf(false) }
  var showAjusteDialog by remember { mutableStateOf(false) }
  var showCajaDialog by remember { mutableStateOf(false) }
  var showDailyConsultDialog by remember { mutableStateOf(false) }
  var showExpensesDialog by remember { mutableStateOf(false) }
  var showUsersDialog by remember { mutableStateOf(false) }
  var showAddUserPermDialog by remember { mutableStateOf(false) }
  var editingUserPermissions by remember { mutableStateOf<AccountEntity?>(null) }
  var showLlaveroDialog by remember { mutableStateOf(false) }
  var showRafflesDialog by remember { mutableStateOf(false) }
  var paymentsReportTitle by remember { mutableStateOf<String?>(null) }
  var recoverDialogMode by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
  var clientPickerMode by remember { mutableStateOf<String?>(null) }
  var showGroupsDialog by remember { mutableStateOf(false) }
  var showNoPayDaysDialog by remember { mutableStateOf(false) }

  // New Report, Config & Inventory modals
  var showLowSignalDialog by remember { mutableStateOf(false) }
  var showCentroDescargas by remember { mutableStateOf(false) }
  var showGananciasDialog by remember { mutableStateOf(false) }
  var basesDialogMode by remember { mutableStateOf<Boolean?>(null) } // null=closed, false=Bases, true=Nueva Base
  var showAllNotesDialog by remember { mutableStateOf(false) }
  var showHiddenClientsDialog by remember { mutableStateOf(false) }
  var showPaymentMethodsReport by remember { mutableStateOf(false) }
  var showDailyPaymentsReport by remember { mutableStateOf(false) }
  var showTemporaryPaymentsDialog by remember { mutableStateOf(false) }
  var showAdditionalChargesDialog by remember { mutableStateOf(false) }
  var showBackupDialog by remember { mutableStateOf(false) }
  var showHolidaysDialog by remember { mutableStateOf(false) }
  var showProfileDialog by remember { mutableStateOf(false) }
  var showAveriguarInteresDialog by remember { mutableStateOf(false) }
  var showCompanyConfigDialog by remember { mutableStateOf(false) }
  var showSystemConfigDialog by remember { mutableStateOf(false) }
  var showMessageTemplatesDialog by remember { mutableStateOf(false) }
  var showReceiptTemplatesDialog by remember { mutableStateOf(false) }
  var showFriendAccountDialog by remember { mutableStateOf(false) }
  var productDialogTab by remember { mutableStateOf<Int?>(null) } // 0=Productos, 1=Nuevo, 2=Existencias
  var catalogMetaType by remember { mutableStateOf<Pair<String, String>?>(null) }
  var showPurchaseDialog by remember { mutableStateOf(false) }
  var salesReportMode by remember { mutableStateOf<Boolean?>(null) } // null=closed, true=Productos Vendidos, false=Ventas

  LaunchedEffect(Unit) {
    vm.toastMessage.collect { message ->
      snackbarHostState.showSnackbar(message)
    }
  }

  LaunchedEffect(loggedInUser) {
    if (loggedInUser != null && navController.currentDestination?.route == Routes.LOGIN) {
      navController.navigate(Routes.ROUTE) {
        popUpTo(Routes.LOGIN) { inclusive = true }
      }
    }
  }

  Scaffold(
      contentWindowInsets = WindowInsets(0, 0, 0, 0),
      snackbarHost = {
        SnackbarHost(
            hostState = snackbarHostState,
            modifier = Modifier.navigationBarsPadding().imePadding(),
        )
      },
  ) { _ ->
    Box(modifier = Modifier.fillMaxSize()) {
      NavHost(
          navController = navController,
          startDestination = Routes.LOGIN,
      ) {
        composable(Routes.LOGIN) {
          LoginScreen(
              loginError = loginError,
              onClearError = vm::clearLoginError,
              onLogin = { user, pass ->
                vm.login(user, pass) {
                  navController.navigate(Routes.ROUTE) {
                    popUpTo(Routes.LOGIN) { inclusive = true }
                  }
                }
              },
              onCreateAccount = { user, pass, fullName ->
                vm.createAccount(user, pass, fullName) {
                  navController.navigate(Routes.ROUTE) {
                    popUpTo(Routes.LOGIN) { inclusive = true }
                  }
                }
              },
              onGoogleLogin = {
                vm.quickSocialLogin("Google") {
                  navController.navigate(Routes.ROUTE) {
                    popUpTo(Routes.LOGIN) { inclusive = true }
                  }
                }
              },
              onFacebookLogin = {
                vm.quickSocialLogin("Facebook") {
                  navController.navigate(Routes.ROUTE) {
                    popUpTo(Routes.LOGIN) { inclusive = true }
                  }
                }
              },
          )
        }

        composable(Routes.ROUTE) {
          RouteScreen(
              uiState = routeUiState,
              displaySettings = displaySettings,
              routeCode = routeCode,
              loggedInUser = loggedInUser,
              onSearchQueryChange = vm::updateSearchQuery,
              onToggleShowAll = vm::toggleShowAll,
              onSelectGroup = vm::selectGroup,
              onSelectPositionSort = vm::setPositionSort,
              onRefresh = vm::refreshRoute,
              onOpenClient = { clientId ->
                navController.navigate(Routes.clientDetail(clientId))
              },
              onToggleFavorite = vm::toggleFavorite,
              onAddClient = {
                navController.navigate(Routes.clientForm())
              },
              onOpenVoiceCreator = { showVoiceDialog = true },
              onOpenAjustePrincipal = { showAjusteDialog = true },
              onOpenCajaPanel = { showCajaDialog = true },
              onOpenDailyConsultation = { showDailyConsultDialog = true },
              onOpenTempPayments = { showTempPaymentsFromRoute = true },
              onOpenReport = { navController.navigate(Routes.report()) },
              onDrawerAction = { action ->
                when (action) {
                  DrawerMenuAction.AYUDA -> {
                    openWhatsApp(
                        context = context,
                        phone = displaySettings.helpWhatsAppNumber,
                        message = "Hola, necesito ayuda con mi ruta $routeCode (${loggedInUser ?: "Cobrador"}) en RutaCobro.",
                        onToast = vm::emitToast,
                    )
                  }
                  DrawerMenuAction.PRINCIPAL, DrawerMenuAction.VISITA_GENERAL ->
                    vm.setDrawerFilterMode(DrawerFilterMode.ALL)
                  DrawerMenuAction.TM_FAVORITOS -> vm.setDrawerFilterMode(DrawerFilterMode.FAVORITES)
                  DrawerMenuAction.BAJA_SENAL_INTERNET -> showLowSignalDialog = true
                  DrawerMenuAction.VISITA_X_DIA -> vm.setDrawerFilterMode(DrawerFilterMode.VISIT_BY_DAY)
                  DrawerMenuAction.HACE_X_DIAS_NO_PAGAN -> showNoPayDaysDialog = true
                  DrawerMenuAction.POR_TERMINAR_DE_PAGAR, DrawerMenuAction.CUOTAS_PARA_TERMINAR ->
                    vm.setDrawerFilterMode(DrawerFilterMode.ABOUT_TO_FINISH)
                  DrawerMenuAction.CON_CUOTAS_ATRASADAS, DrawerMenuAction.PRESTAMOS_VENCIDOS ->
                    vm.setDrawerFilterMode(DrawerFilterMode.OVERDUE)
                  DrawerMenuAction.AGENDADOS -> vm.setDrawerFilterMode(DrawerFilterMode.SCHEDULED)
                  DrawerMenuAction.RESUMEN -> navController.navigate(Routes.report())
                  DrawerMenuAction.CAJA, DrawerMenuAction.RECAUDO_COBRADOR -> showCajaDialog = true
                  DrawerMenuAction.CREAR_CLIENTE -> navController.navigate(Routes.clientForm())
                  DrawerMenuAction.CALCULADORA -> navController.navigate(Routes.CALCULATOR)
                  DrawerMenuAction.CARTERA_GENERAL, DrawerMenuAction.PRESTAMOS ->
                    navController.navigate(Routes.CARTERA_GENERAL)
                  DrawerMenuAction.ABONO_CLIENTE -> clientPickerMode = "ABONO"
                  DrawerMenuAction.GRUPOS -> showGroupsDialog = true
                  DrawerMenuAction.MIS_USUARIOS -> showUsersDialog = true
                  DrawerMenuAction.LLAVERO -> showLlaveroDialog = true
                  DrawerMenuAction.ADMINISTRAR_RIFAS -> showRafflesDialog = true

                  // Reportes Varios
                  DrawerMenuAction.CENTRO_DESCARGAS -> showCentroDescargas = true
                  DrawerMenuAction.RECUPERAR_CLIENTE -> recoverDialogMode = "Recuperar Cliente" to false
                  DrawerMenuAction.GANANCIAS -> showGananciasDialog = true
                  DrawerMenuAction.BASES -> basesDialogMode = false
                  DrawerMenuAction.MIS_GASTOS, DrawerMenuAction.REGISTRE_GASTOS -> showExpensesDialog = true
                  DrawerMenuAction.NOTAS -> showAllNotesDialog = true
                  DrawerMenuAction.ENRUTAR_ORDENAR_1 -> navController.navigate(Routes.routingOrder(1))
                  DrawerMenuAction.ENRUTAR_ORDENAR_2 -> navController.navigate(Routes.routingOrder(2))
                  DrawerMenuAction.CLIENTES_OCULTOS -> showHiddenClientsDialog = true
                  DrawerMenuAction.CLIENTES_NUEVOS -> vm.setDrawerFilterMode(DrawerFilterMode.NEW_CLIENTS)
                  DrawerMenuAction.CLIENTES_RENOVADOS -> vm.setDrawerFilterMode(DrawerFilterMode.RENEWED_CLIENTS)

                  // Registros
                  DrawerMenuAction.AGREGAR_USUARIO -> {
                    editingUserPermissions = null
                    showAddUserPermDialog = true
                  }
                  DrawerMenuAction.NUEVA_BASE -> basesDialogMode = true

                  // Reportes Pagos
                  DrawerMenuAction.CANCELACIONES_X_DIA -> recoverDialogMode = "Cancelaciones x Día" to true
                  DrawerMenuAction.MEDIO_DE_PAGO -> showPaymentMethodsReport = true
                  DrawerMenuAction.ABONO_POR_DIA -> showDailyPaymentsReport = true
                  DrawerMenuAction.PAGOS -> paymentsReportTitle = "Historial de Pagos"
                  DrawerMenuAction.REGISTRADOS_TEMPORARIAMENTE -> showTemporaryPaymentsDialog = true
                  DrawerMenuAction.COBROS_ADICIONALES -> showAdditionalChargesDialog = true

                  // Configuración
                  DrawerMenuAction.COPIA_DE_SEGURIDAD -> showBackupDialog = true
                  DrawerMenuAction.FERIADOS_FESTIVOS -> showHolidaysDialog = true
                  DrawerMenuAction.PERFIL -> showProfileDialog = true
                  DrawerMenuAction.AVERIGUAR_INTERES -> showAveriguarInteresDialog = true
                  DrawerMenuAction.EMPRESA -> showCompanyConfigDialog = true
                  DrawerMenuAction.SISTEMA_CONFIGURACION -> showSystemConfigDialog = true
                  DrawerMenuAction.PLANTILLA_MENSAJES -> showMessageTemplatesDialog = true
                  DrawerMenuAction.PLANTILLA_RECIBOS -> showReceiptTemplatesDialog = true
                  DrawerMenuAction.CREAR_CUENTA_AMIGO -> showFriendAccountDialog = true

                  // Venta Artículos
                  DrawerMenuAction.REGISTRAR_PRODUCTO -> productDialogTab = 1
                  DrawerMenuAction.REGISTRAR_VENTA -> clientPickerMode = "VENTA"
                  DrawerMenuAction.AGREGAR_EXISTENCIAS -> productDialogTab = 2
                  DrawerMenuAction.MARCA -> catalogMetaType = "MARCA" to "Marcas"
                  DrawerMenuAction.COMPRA -> showPurchaseDialog = true
                  DrawerMenuAction.PROVEEDOR -> catalogMetaType = "PROVEEDOR" to "Proveedores"
                  DrawerMenuAction.CATEGORIA -> catalogMetaType = "CATEGORIA" to "Categorías"
                  DrawerMenuAction.PRODUCTOS -> productDialogTab = 0
                  DrawerMenuAction.PRODUCTOS_VENDIDOS -> salesReportMode = true
                  DrawerMenuAction.VENTAS -> salesReportMode = false

                  DrawerMenuAction.SALIR -> {
                    vm.logout {
                      navController.navigate(Routes.LOGIN) {
                        popUpTo(0) { inclusive = true }
                      }
                    }
                  }
                }
              },
          )

          if (showTempPaymentsFromRoute) {
            val firstClient = allClients.firstOrNull()
            if (firstClient?.primaryLoan != null) {
              LaunchedEffect(Unit) {
                showTempPaymentsFromRoute = false
                navController.navigate(Routes.payment(firstClient.client.id, firstClient.primaryLoan!!.id))
              }
            }
          }
        }

        composable(Routes.CARTERA_GENERAL) {
          CarteraGeneralScreen(
              allClients = allClients,
              initialCompactList = displaySettings.compactList,
              onBack = { navController.popBackStack() },
              onOpenClient = { clientId ->
                navController.navigate(Routes.clientDetail(clientId))
              },
              onToast = vm::emitToast,
          )
        }

        composable(Routes.CALCULATOR) {
          CalculatorScreen(
              clients = allClients,
              onBack = { navController.popBackStack() },
              onCreateLoanForClient = { cId, cap, rate, inst, mod, note, start, due, ins, customQ ->
                vm.addNewLoanForClient(
                    clientId = cId,
                    capital = cap,
                    interestRate = rate,
                    installments = inst,
                    modality = mod,
                    note = note,
                    startDate = start,
                    nextDueDate = due,
                    insuranceOrPaper = ins,
                    customInstallmentAmount = customQ,
                )
              },
              onToast = vm::emitToast,
          )
        }

        composable(
            route = Routes.ROUTING_ORDER,
            arguments = listOf(navArgument("mode") { type = NavType.IntType }),
        ) { backStackEntry ->
          val mode = backStackEntry.arguments?.getInt("mode") ?: 1
          RoutingOrderScreen(
              mode = mode,
              allClients = allClients,
              onBack = { navController.popBackStack() },
              onSaveOrder = { orderedIds ->
                vm.saveRoutingOrder(orderedIds) {
                  navController.popBackStack()
                }
              },
          )
        }

        composable(
            route = Routes.CLIENT_DETAIL,
            arguments = listOf(navArgument("clientId") { type = NavType.LongType }),
        ) { backStackEntry ->
          val clientId = backStackEntry.arguments?.getLong("clientId") ?: 0L
          val clientDetail by
              vm.observeClientDetail(clientId).collectAsStateWithLifecycle(initialValue = null)
          val photos by
              vm.observePhotos(clientId).collectAsStateWithLifecycle(initialValue = emptyList())
          val references by
              vm.observeReferences(clientId).collectAsStateWithLifecycle(initialValue = emptyList())
          val notes by vm.observeNotes(clientId).collectAsStateWithLifecycle(initialValue = emptyList())
          val sales by vm.observeSales(clientId).collectAsStateWithLifecycle(initialValue = emptyList())

          ClientDetailScreen(
              clientWithLoans = clientDetail,
              photos = photos,
              references = references,
              notes = notes,
              products = allProducts,
              sales = sales,
              messageTemplates = messageTemplates,
              fontScale = fontScale,
              onBack = { navController.popBackStack() },
              onCycleFontScale = vm::cycleFontScale,
              onRefresh = { vm.emitToast("Datos del cliente actualizados") },
              onModifyClient = { id -> navController.navigate(Routes.clientForm(id)) },
              onRecoverClient = vm::recoverClient,
              onScheduleClient = vm::scheduleClient,
              onTransferClient = vm::transferClient,
              onGeolocateSuccess = vm::updateClientLocation,
              onAddPhoto = vm::addClientPhoto,
              onDeletePhoto = vm::deleteClientPhoto,
              onAddReference = vm::addClientReference,
              onDeleteReference = vm::deleteClientReference,
              onAddNote = vm::addNote,
              onAddNewLoan = { cId, cap, rate, inst, mod, note ->
                vm.addNewLoanForClient(cId, cap, rate, inst, mod, note)
              },
              onAddAdditionalToLoan = vm::addAdditionalToLoan,
              onDeleteLoan = vm::deleteLoan,
              onPayLoan = { cId, lId -> navController.navigate(Routes.payment(cId, lId)) },
              onOpenSaleScreen = { cId -> navController.navigate(Routes.sale(cId)) },
              onOpenCollectionReport = { cId -> navController.navigate(Routes.report(cId)) },
              onAddProduct = { code, name, price, stock ->
                vm.addProduct(code, name, price, stock)
              },
              onToast = vm::emitToast,
          )
        }

        composable(
            route = Routes.CLIENT_FORM,
            arguments =
                listOf(
                    navArgument("clientId") {
                      type = NavType.StringType
                      nullable = true
                      defaultValue = null
                    }
                ),
        ) { backStackEntry ->
          val clientIdStr = backStackEntry.arguments?.getString("clientId")
          val clientId = clientIdStr?.toLongOrNull()
          val existing = allClients.firstOrNull { it.client.id == clientId }?.client

          ClientFormScreen(
              existingClient = existing,
              defaultRouteCode = routeCode,
              nextPosition = (allClients.maxOfOrNull { it.client.position } ?: 0) + 1,
              onCheckDuplicateId = vm::checkDuplicateIdentification,
              onCheckDuplicatePhone = vm::checkDuplicatePhone,
              onSave = { client, initialLoan, pendingPhotos, pendingReferences ->
                vm.saveClient(client, initialLoan, pendingPhotos, pendingReferences) {
                  navController.popBackStack()
                }
              },
              onBack = { navController.popBackStack() },
          )
        }

        composable(
            route = Routes.PAYMENT,
            arguments =
                listOf(
                    navArgument("clientId") { type = NavType.LongType },
                    navArgument("loanId") { type = NavType.LongType },
                ),
        ) { backStackEntry ->
          val clientId = backStackEntry.arguments?.getLong("clientId") ?: 0L
          val loanId = backStackEntry.arguments?.getLong("loanId") ?: 0L
          val clientDetail by
              vm.observeClientDetail(clientId).collectAsStateWithLifecycle(initialValue = null)
          val loanHistory by
              vm.observeLoanPayments(loanId).collectAsStateWithLifecycle(initialValue = emptyList())

          PaymentScreen(
              clientWithLoans = clientDetail,
              loanId = loanId,
              loanHistory = loanHistory,
              temporaryPayments = tempPayments,
              onBack = { navController.popBackStack() },
              onRegisterPayment = { amt, method, type, criteria, arrears, date, note, isTemp ->
                vm.registerPayment(
                    clientId = clientId,
                    loanId = loanId,
                    amount = amt,
                    paymentMethod = method,
                    paymentType = type,
                    criteria = criteria,
                    includeArrears = arrears,
                    date = date,
                    note = note,
                    isTemporary = isTemp,
                ) {
                  if (!isTemp) navController.popBackStack()
                }
              },
              onConfirmTemporaryPayment = vm::confirmTemporaryPayment,
              onDeleteTemporaryPayment = vm::deleteTemporaryPayment,
          )
        }

        composable(
            route = Routes.SALE,
            arguments = listOf(navArgument("clientId") { type = NavType.LongType }),
        ) { backStackEntry ->
          val clientId = backStackEntry.arguments?.getLong("clientId") ?: 0L
          val client = allClients.firstOrNull { it.client.id == clientId }?.client

          SaleScreen(
              client = client,
              products = allProducts,
              onBack = { navController.popBackStack() },
              onSaveSale = { date, type, periodicity, installments, phone, code, note, items, add, disc, tax ->
                vm.registerSale(
                    clientId = clientId,
                    date = date,
                    saleType = type,
                    periodicity = periodicity,
                    installments = installments,
                    phone = phone,
                    internalCode = code,
                    note = note,
                    items = items,
                    additional = add,
                    discount = disc,
                    tax = tax,
                ) {
                  navController.popBackStack()
                }
              },
          )
        }

        composable(
            route = Routes.REPORT,
            arguments =
                listOf(
                    navArgument("clientId") {
                      type = NavType.StringType
                      nullable = true
                      defaultValue = null
                    }
                ),
        ) { backStackEntry ->
          val clientId = backStackEntry.arguments?.getString("clientId")?.toLongOrNull()
          val clientDetail =
              if (clientId != null) allClients.firstOrNull { it.client.id == clientId } else null
          val payments by
              if (clientId != null) {
                vm.observePayments(clientId).collectAsStateWithLifecycle(initialValue = emptyList())
              } else {
                remember { mutableStateOf(emptyList()) }
              }

          CollectionCardReportScreen(
              title = clientDetail?.client?.name ?: "Resumen General ($routeCode)",
              clientWithLoans = clientDetail,
              allClients = allClients,
              payments = payments,
              onBack = { navController.popBackStack() },
              onToast = vm::emitToast,
          )
        }
      }

      if (showVoiceDialog) {
        VoiceClientDialog(
            onDismiss = { showVoiceDialog = false },
            onCreateFromVoice = { rawText ->
              vm.createClientFromVoice(rawText) { newClientId ->
                navController.navigate(Routes.clientDetail(newClientId))
              }
            },
            onToast = vm::emitToast,
        )
      }

      if (showAjusteDialog) {
        AjustePrincipalDialog(
            settings = displaySettings,
            onDismiss = { showAjusteDialog = false },
            onToggleCompactList = vm::setCompactList,
            onToggleShowIcons = vm::setShowIcons,
            onToggleHideClients = vm::setHideClients,
            onSelectFontScale = vm::setFontScale,
            onSelectRowHeight = vm::setRowHeightScale,
            onOpenRecaudoCobrador = { showCajaDialog = true },
            onOpenRecuperarCliente = { recoverDialogMode = "Recuperar Cliente" to false },
            onOpenPrestamosVencidos = { vm.setDrawerFilterMode(DrawerFilterMode.OVERDUE) },
            onOpenMisGastos = { showExpensesDialog = true },
            onOpenCancelacionesDia = { recoverDialogMode = "Cancelaciones x Dia" to true },
        )
      }

      if (showCajaDialog) {
        CajaPanelDialog(
            routeCode = routeCode,
            collectorName = loggedInUser,
            allClients = allClients,
            payments = allConfirmedPayments,
            expenses = allExpenses,
            onOpenExpenses = { showExpensesDialog = true },
            onDismiss = { showCajaDialog = false },
        )
      }

      if (showDailyConsultDialog) {
        DailyConsultationDialog(
            allClients = allClients,
            payments = allConfirmedPayments,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { showDailyConsultDialog = false },
        )
      }

      if (showExpensesDialog) {
        ExpensesDialog(
            expenses = allExpenses,
            onAddExpense = vm::addExpense,
            onDeleteExpense = vm::deleteExpense,
            onDismiss = { showExpensesDialog = false },
        )
      }

      if (showUsersDialog) {
        UsersManagementDialog(
            accounts = allAccounts,
            currentUser = loggedInUser,
            onSwitchUser = { acc ->
              vm.switchUserAccount(acc)
              showUsersDialog = false
            },
            onEditPermissions = { acc ->
              showUsersDialog = false
              editingUserPermissions = acc
              showAddUserPermDialog = true
            },
            onOpenAddUserWithPermissions = {
              editingUserPermissions = null
              showAddUserPermDialog = true
            },
            onDismiss = { showUsersDialog = false },
        )
      }

      if (showAddUserPermDialog) {
        AddUserPermissionsDialog(
            routeCode = routeCode,
            existingAccount = editingUserPermissions,
            onSaveAccount = { acc ->
              if (acc.id == 0L) vm.createAccountWithPermissions(acc)
              else vm.updateAccount(acc)
            },
            onDismiss = {
              showAddUserPermDialog = false
              editingUserPermissions = null
            },
        )
      }

      if (showLlaveroDialog) {
        LlaveroDialog(
            routeCode = routeCode,
            pinCode = displaySettings.pinCode,
            onSave = vm::updateRouteCodeAndPin,
            onDismiss = { showLlaveroDialog = false },
        )
      }

      if (showRafflesDialog) {
        RafflesDialog(
            raffles = allRaffles,
            onAddRaffle = vm::addRaffle,
            onSellTicket = vm::sellRaffleTicket,
            onDeleteRaffle = vm::deleteRaffle,
            onDismiss = { showRafflesDialog = false },
        )
      }

      paymentsReportTitle?.let { title ->
        PaymentsReportAndLogsDialog(
            title = title,
            allClients = allClients,
            payments = allConfirmedPayments,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { paymentsReportTitle = null },
        )
      }

      recoverDialogMode?.let { (title, isCancellations) ->
        RecoverAndCancellationsDialog(
            modeTitle = title,
            clients = allClients,
            payments = allConfirmedPayments,
            showCancellationsMode = isCancellations,
            onRecoverClient = vm::recoverClient,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { recoverDialogMode = null },
        )
      }

      clientPickerMode?.let { mode ->
        val pickerTitle =
            if (mode == "ABONO") "Seleccionar Cliente para Abono"
            else "Seleccionar Cliente para Venta"
        val eligible =
            if (mode == "ABONO") allClients.filter { it.primaryLoan != null } else allClients
        ClientPickerDialog(
            title = pickerTitle,
            clients = eligible,
            onSelectClient = { item ->
              if (mode == "ABONO") {
                val loanId = item.primaryLoan?.id
                if (loanId != null) {
                  navController.navigate(Routes.payment(item.client.id, loanId))
                } else {
                  vm.emitToast("El cliente no tiene préstamos activos")
                }
              } else {
                navController.navigate(Routes.sale(item.client.id))
              }
            },
            onDismiss = { clientPickerMode = null },
        )
      }

      if (showGroupsDialog) {
        AlertDialog(
            onDismissRequest = { showGroupsDialog = false },
            containerColor = PureWhite,
            title = { Text("Filtrar por Grupos", fontWeight = FontWeight.Bold, color = CrimsonRed) },
            text = {
              Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                routeUiState.availableGroups.forEach { group ->
                  OutlinedButton(
                      onClick = {
                        vm.selectGroup(group)
                        showGroupsDialog = false
                      },
                      shape = RoundedCornerShape(8.dp),
                      border = BorderStroke(1.dp, if (routeUiState.selectedGroup == group) CrimsonRed else CardBorderGray),
                      modifier = Modifier.fillMaxWidth().height(44.dp),
                  ) {
                    Text(
                        text = group,
                        color = if (routeUiState.selectedGroup == group) CrimsonRed else InkBlack,
                        fontWeight = FontWeight.Bold,
                    )
                  }
                }
              }
            },
            confirmButton = {
              TextButton(onClick = { showGroupsDialog = false }) {
                Text("Cerrar", color = AccentBlue)
              }
            },
        )
      }

      if (showNoPayDaysDialog) {
        var daysInput by remember { mutableStateOf(routeUiState.minNoPayDays.toString()) }
        AlertDialog(
            onDismissRequest = { showNoPayDaysDialog = false },
            containerColor = PureWhite,
            title = { Text("Hace X Días No Pagan", fontWeight = FontWeight.Bold, color = CrimsonRed) },
            text = {
              Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Selecciona o escribe el mínimo de días sin pagar:")
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                  listOf(3, 5, 7, 15, 30).forEach { d ->
                    OutlinedButton(
                        onClick = { daysInput = d.toString() },
                        shape = RoundedCornerShape(6.dp),
                        border = BorderStroke(1.dp, if (daysInput == d.toString()) CrimsonRed else CardBorderGray),
                        modifier = Modifier.weight(1f),
                    ) {
                      Text("$d", color = if (daysInput == d.toString()) CrimsonRed else InkBlack, fontWeight = FontWeight.Bold)
                    }
                  }
                }
                OutlinedTextField(
                    value = daysInput,
                    onValueChange = { daysInput = it },
                    label = { Text("Mínimo de días de atraso") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
              }
            },
            confirmButton = {
              Button(
                  onClick = {
                    val minDays = (daysInput.toIntOrNull() ?: 3).coerceAtLeast(1)
                    vm.setDrawerFilterMode(DrawerFilterMode.NO_PAY_DAYS, minDays = minDays)
                    showNoPayDaysDialog = false
                  },
                  colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
              ) {
                Text("Filtrar")
              }
            },
            dismissButton = {
              TextButton(onClick = { showNoPayDaysDialog = false }) {
                Text("Cancelar", color = AccentBlue)
              }
            },
        )
      }

      if (showLowSignalDialog) {
        LowSignalSyncDialog(
            lowSignalMode = displaySettings.lowSignalMode,
            pendingOfflinePayments = tempPayments,
            onToggleLowSignal = vm::setLowSignalMode,
            onSyncAllPayments = vm::syncAllTemporaryPayments,
            onDismiss = { showLowSignalDialog = false },
        )
      }

      if (showCentroDescargas) {
        CentroDescargasDialog(
            routeCode = routeCode,
            companyName = displaySettings.companyName,
            allClients = allClients,
            payments = allConfirmedPayments,
            onToast = vm::emitToast,
            onDismiss = { showCentroDescargas = false },
        )
      }

      if (showGananciasDialog) {
        GananciasDialog(
            allClients = allClients,
            payments = allConfirmedPayments,
            expenses = allExpenses,
            sales = allSales,
            onDismiss = { showGananciasDialog = false },
        )
      }

      basesDialogMode?.let { startNew ->
        BasesDialog(
            routeCode = routeCode,
            bases = capitalBases,
            startInNewMode = startNew,
            onAddBase = vm::addCapitalBase,
            onDeleteBase = vm::deleteCapitalBase,
            onDismiss = { basesDialogMode = null },
        )
      }

      if (showAllNotesDialog) {
        AllNotesDialog(
            notes = allNotes,
            clients = allClients,
            onDeleteNote = vm::deleteNote,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { showAllNotesDialog = false },
        )
      }

      if (showHiddenClientsDialog) {
        HiddenClientsDialog(
            allClients = allClients,
            onSetHidden = vm::setClientHidden,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { showHiddenClientsDialog = false },
        )
      }

      if (showPaymentMethodsReport) {
        PaymentMethodsReportDialog(
            payments = allConfirmedPayments,
            onDismiss = { showPaymentMethodsReport = false },
        )
      }

      if (showDailyPaymentsReport) {
        DailyPaymentsReportDialog(
            payments = allConfirmedPayments,
            onDismiss = { showDailyPaymentsReport = false },
        )
      }

      if (showTemporaryPaymentsDialog) {
        TemporaryPaymentsDialog(
            temporaryPayments = tempPayments,
            clients = allClients,
            onProcessAll = {
              vm.syncAllTemporaryPayments()
              showTemporaryPaymentsDialog = false
            },
            onConfirmOne = vm::confirmTemporaryPayment,
            onDeleteOne = vm::deleteTemporaryPayment,
            onDismiss = { showTemporaryPaymentsDialog = false },
        )
      }

      if (showAdditionalChargesDialog) {
        AdditionalChargesReportDialog(
            allClients = allClients,
            payments = allConfirmedPayments,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { showAdditionalChargesDialog = false },
        )
      }

      if (showBackupDialog) {
        BackupRestoreDialog(
            onExportJson = vm::exportBackupJson,
            onRestoreJson = { json -> vm.restoreBackupJson(json) },
            onToast = vm::emitToast,
            onDismiss = { showBackupDialog = false },
        )
      }

      if (showHolidaysDialog) {
        HolidaysDialog(
            holidays = holidays,
            excludeHolidayMora = displaySettings.excludeHolidayMora,
            onToggleExcludeMora = vm::setExcludeHolidayMora,
            onLoadColombia2026 = vm::loadColombia2026Holidays,
            onAddHoliday = vm::addHoliday,
            onDeleteHoliday = vm::deleteHoliday,
            onDismiss = { showHolidaysDialog = false },
        )
      }

      if (showProfileDialog) {
        ProfileDialog(
            loggedInUser = loggedInUser,
            routeCode = routeCode,
            pinCode = displaySettings.pinCode,
            onOpenLlavero = { showLlaveroDialog = true },
            onDismiss = { showProfileDialog = false },
        )
      }

      if (showAveriguarInteresDialog) {
        AveriguarInteresDialog(onDismiss = { showAveriguarInteresDialog = false })
      }

      if (showCompanyConfigDialog) {
        CompanyConfigDialog(
            settings = displaySettings,
            onSave = vm::updateCompanyConfig,
            onDismiss = { showCompanyConfigDialog = false },
        )
      }

      if (showSystemConfigDialog) {
        SystemConfigDialog(
            routeCode = routeCode,
            settings = displaySettings,
            onSave = vm::saveSystemConfig,
            onToast = vm::emitToast,
            onDismiss = { showSystemConfigDialog = false },
        )
      }

      if (showMessageTemplatesDialog) {
        MessageTemplatesDialog(
            templates = messageTemplates,
            onAddTemplate = vm::addMessageTemplate,
            onUpdateTemplate = vm::updateMessageTemplate,
            onDeleteTemplate = vm::deleteMessageTemplate,
            onDismiss = { showMessageTemplatesDialog = false },
        )
      }

      if (showReceiptTemplatesDialog) {
        ReceiptTemplatesDialog(
            currentStyle = displaySettings.receiptStyle,
            companyName = displaySettings.companyName,
            receiptNote = displaySettings.receiptNote,
            onSelectStyle = vm::setReceiptStyle,
            onDismiss = { showReceiptTemplatesDialog = false },
        )
      }

      if (showFriendAccountDialog) {
        FriendAccountDialog(
            routeCode = routeCode,
            onCreateFriendAccount = { u, p, fn ->
              vm.createAccountWithPermissions(
                  AccountEntity(username = u, password = p, fullName = fn.ifBlank { u }, routeCode = routeCode),
                  setActiveSession = false,
              )
            },
            onDismiss = { showFriendAccountDialog = false },
        )
      }

      productDialogTab?.let { tab ->
        ProductCatalogAndRestockDialog(
            initialTab = tab,
            products = allProducts,
            catalogMeta = catalogMeta,
            onAddProduct = vm::addProduct,
            onRestockProduct = vm::restockProduct,
            onDeleteProduct = vm::deleteProduct,
            onDismiss = { productDialogTab = null },
        )
      }

      catalogMetaType?.let { (type, title) ->
        CatalogMetaCrudDialog(
            metaType = type,
            title = title,
            items = catalogMeta,
            onAdd = vm::addCatalogMeta,
            onDelete = vm::deleteCatalogMeta,
            onDismiss = { catalogMetaType = null },
        )
      }

      if (showPurchaseDialog) {
        PurchaseDialog(
            products = allProducts,
            catalogMeta = catalogMeta,
            purchases = inventoryPurchases,
            onRegisterPurchase = vm::registerInventoryPurchase,
            onDismiss = { showPurchaseDialog = false },
        )
      }

      salesReportMode?.let { soldMode ->
        SoldProductsAndSalesReportDialog(
            soldProductsMode = soldMode,
            sales = allSales,
            clients = allClients,
            onOpenClient = { cId -> navController.navigate(Routes.clientDetail(cId)) },
            onDismiss = { salesReportMode = null },
        )
      }
    }
  }
}
