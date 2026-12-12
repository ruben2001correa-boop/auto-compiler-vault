package com.example.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.AccountEntity
import com.example.data.AppDatabase
import com.example.data.CapitalBaseEntity
import com.example.data.CatalogMetaEntity
import com.example.data.ClientEntity
import com.example.data.ClientNoteEntity
import com.example.data.ClientPhotoEntity
import com.example.data.ClientReferenceEntity
import com.example.data.ClientWithLoans
import com.example.data.DisplaySettings
import com.example.data.DuplicateCheckResult
import com.example.data.ExpenseEntity
import com.example.data.HolidayEntity
import com.example.data.InventoryPurchaseEntity
import com.example.data.LoanEntity
import com.example.data.MessageTemplateEntity
import com.example.data.PaymentEntity
import com.example.data.PortfolioRepository
import com.example.data.ProductEntity
import com.example.data.RaffleEntity
import com.example.data.SaleCartItem
import com.example.data.SaleEntity
import com.example.data.SessionPreferences
import com.example.data.todayString
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

enum class PositionSort {
  POSITION_ASC,
  BALANCE_DESC,
  OVERDUE_DESC,
  NAME_ASC,
}

enum class DrawerFilterMode(val title: String) {
  ALL("Principal"),
  FAVORITES("TM Favoritos"),
  VISIT_BY_DAY("Visita x Dia"),
  NO_PAY_DAYS("Hace x Dias No Pagan"),
  ABOUT_TO_FINISH("Por Terminar de Pagar"),
  OVERDUE("Con Cuotas Atrasadas"),
  SCHEDULED("Agendados"),
  NEW_CLIENTS("Clientes Nuevos"),
  RENEWED_CLIENTS("Clientes Renovados"),
}

data class RouteUiState(
    val searchQuery: String = "",
    val showAllClients: Boolean = true,
    val selectedGroup: String = "TODOS",
    val positionSort: PositionSort = PositionSort.POSITION_ASC,
    val drawerFilterMode: DrawerFilterMode = DrawerFilterMode.ALL,
    val minNoPayDays: Int = 3,
    val clients: List<ClientWithLoans> = emptyList(),
    val availableGroups: List<String> = listOf("TODOS", "GENERAL", "VIP", "MAYORISTA"),
    val totalPortfolioBalance: Double = 0.0,
    val totalClientsCount: Int = 0,
    val tempPaymentsCount: Int = 0,
)

class PortfolioViewModel(application: Application) : AndroidViewModel(application) {
  private val db = AppDatabase.getInstance(application)
  private val repository = PortfolioRepository(db)
  private val prefs = SessionPreferences(application)

  init {
    AppDatabase.seedIfEmpty(db)
  }

  val loggedInUser: StateFlow<String?> =
      prefs.loggedInUser.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), null)

  val fontScale: StateFlow<Float> =
      prefs.fontScale.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), 1.0f)

  val routeCode: StateFlow<String> =
      prefs.routeCode.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), "RUTA-01")

  val displaySettings: StateFlow<DisplaySettings> =
      prefs.displaySettings.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), DisplaySettings())

  private val _searchQuery = MutableStateFlow("")
  private val _showAllClients = MutableStateFlow(true)
  private val _selectedGroup = MutableStateFlow("TODOS")
  private val _positionSort = MutableStateFlow(PositionSort.POSITION_ASC)
  private val _drawerFilterMode = MutableStateFlow(DrawerFilterMode.ALL)
  private val _minNoPayDays = MutableStateFlow(3)

  private val _toastMessage = MutableSharedFlow<String>(extraBufferCapacity = 8)
  val toastMessage = _toastMessage.asSharedFlow()

  private val _loginError = MutableStateFlow<String?>(null)
  val loginError: StateFlow<String?> = _loginError.asStateFlow()

  val allClientsWithLoans: StateFlow<List<ClientWithLoans>> =
      repository
          .observeClientsWithLoans()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val temporaryPayments: StateFlow<List<PaymentEntity>> =
      repository
          .observeTemporaryPayments()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allConfirmedPayments: StateFlow<List<PaymentEntity>> =
      repository
          .observeAllPayments()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allProducts: StateFlow<List<ProductEntity>> =
      repository
          .observeAllProducts()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allAccounts: StateFlow<List<AccountEntity>> =
      repository
          .observeAllAccounts()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allExpenses: StateFlow<List<ExpenseEntity>> =
      repository
          .observeAllExpenses()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allRaffles: StateFlow<List<RaffleEntity>> =
      repository
          .observeAllRaffles()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allNotes: StateFlow<List<ClientNoteEntity>> =
      repository
          .observeAllNotes()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val allSales: StateFlow<List<SaleEntity>> =
      repository
          .observeAllSales()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val messageTemplates: StateFlow<List<MessageTemplateEntity>> =
      repository
          .observeMessageTemplates()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val holidays: StateFlow<List<HolidayEntity>> =
      repository
          .observeHolidays()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val capitalBases: StateFlow<List<CapitalBaseEntity>> =
      repository
          .observeCapitalBases()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val catalogMeta: StateFlow<List<CatalogMetaEntity>> =
      repository
          .observeCatalogMeta()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val inventoryPurchases: StateFlow<List<InventoryPurchaseEntity>> =
      repository
          .observeInventoryPurchases()
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

  val routeUiState: StateFlow<RouteUiState> =
      combine(
              allClientsWithLoans,
              _searchQuery,
              _showAllClients,
              _selectedGroup,
              _positionSort,
              temporaryPayments,
              _drawerFilterMode,
              _minNoPayDays,
              displaySettings,
          ) { values ->
            @Suppress("UNCHECKED_CAST")
            val allClients = values[0] as List<ClientWithLoans>
            val query = values[1] as String
            val showAll = values[2] as Boolean
            val group = values[3] as String
            val sort = values[4] as PositionSort
            @Suppress("UNCHECKED_CAST")
            val tempPayments = values[5] as List<PaymentEntity>
            val filterMode = values[6] as DrawerFilterMode
            val minDays = values[7] as Int
            val settings = values[8] as DisplaySettings

            val groups =
                (listOf("TODOS", "GENERAL") + allClients.map { it.client.groupName })
                    .distinct()
                    .filter { it.isNotBlank() }

            val today = todayString()
            val sevenDaysAgoMs = System.currentTimeMillis() - 7L * 24 * 60 * 60 * 1000
            val filtered =
                allClients
                    .filter { item ->
                      val notHidden = !item.client.isHidden
                      val matchesHideZero = !settings.hideClients || item.totalBalance > 0.0
                      val matchesQuery =
                          query.isBlank() ||
                              item.client.name.contains(query, ignoreCase = true) ||
                              item.client.identification.contains(query, ignoreCase = true) ||
                              item.client.phone.contains(query, ignoreCase = true)
                      val matchesGroup =
                          group == "TODOS" || item.client.groupName.equals(group, ignoreCase = true)
                      val matchesSchedule =
                          showAll ||
                              item.client.scheduledDate == null ||
                              item.client.scheduledDate <= today ||
                              item.totalOverdueCount > 0

                      val matchesDrawerMode =
                          when (filterMode) {
                            DrawerFilterMode.ALL -> true
                            DrawerFilterMode.FAVORITES -> item.client.isFavorite
                            DrawerFilterMode.VISIT_BY_DAY ->
                              item.client.scheduledDate == today || item.totalOverdueCount > 0
                            DrawerFilterMode.NO_PAY_DAYS -> item.maxDaysOverdue >= minDays
                            DrawerFilterMode.ABOUT_TO_FINISH ->
                              item.loans.any {
                                val rem = it.totalInstallments - it.paidInstallments
                                rem in 1..3
                              }
                            DrawerFilterMode.OVERDUE -> item.totalOverdueCount > 0
                            DrawerFilterMode.SCHEDULED -> !item.client.scheduledDate.isNullOrBlank()
                            DrawerFilterMode.NEW_CLIENTS ->
                              !item.client.isRenewed && item.client.createdAt >= sevenDaysAgoMs
                            DrawerFilterMode.RENEWED_CLIENTS ->
                              item.client.isRenewed || item.loans.size > 1
                          }

                      notHidden && matchesHideZero && matchesQuery && matchesGroup && matchesSchedule && matchesDrawerMode
                    }
                    .let { list ->
                      when (sort) {
                        PositionSort.POSITION_ASC -> list.sortedBy { it.client.position }
                        PositionSort.BALANCE_DESC -> list.sortedByDescending { it.totalBalance }
                        PositionSort.OVERDUE_DESC -> list.sortedByDescending { it.totalOverdueCount }
                        PositionSort.NAME_ASC -> list.sortedBy { it.client.name }
                      }
                    }

            RouteUiState(
                searchQuery = query,
                showAllClients = showAll,
                selectedGroup = group,
                positionSort = sort,
                drawerFilterMode = filterMode,
                minNoPayDays = minDays,
                clients = filtered,
                availableGroups = groups,
                totalPortfolioBalance = filtered.sumOf { it.totalBalance },
                totalClientsCount = filtered.size,
                tempPaymentsCount = tempPayments.size,
            )
          }
          .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), RouteUiState())

  fun updateSearchQuery(query: String) {
    _searchQuery.value = query
  }

  fun toggleShowAll(showAll: Boolean) {
    _showAllClients.value = showAll
  }

  fun selectGroup(group: String) {
    _selectedGroup.value = group
  }

  fun setPositionSort(sort: PositionSort) {
    _positionSort.value = sort
  }

  fun setDrawerFilterMode(mode: DrawerFilterMode, minDays: Int = 3) {
    _drawerFilterMode.value = mode
    _minNoPayDays.value = minDays
    if (mode == DrawerFilterMode.ALL) {
      _showAllClients.value = true
      _selectedGroup.value = "TODOS"
    }
  }

  fun refreshRoute() {
    viewModelScope.launch {
      _toastMessage.emit("Ruta actualizada (${routeUiState.value.totalClientsCount} clientes)")
    }
  }

  fun cycleFontScale() {
    viewModelScope.launch {
      val current = fontScale.value
      val next =
          when {
            current < 1.15f -> 1.25f
            current < 1.4f -> 1.5f
            else -> 1.0f
          }
      prefs.setFontScale(next)
      val label =
          when (next) {
            1.25f -> "1.25X"
            1.5f -> "1.5X"
            else -> "1.0X"
          }
      _toastMessage.emit("Tamaño Letra: $label")
    }
  }

  fun setFontScale(scale: Float) {
    viewModelScope.launch { prefs.setFontScale(scale) }
  }

  fun setCompactList(enabled: Boolean) {
    viewModelScope.launch { prefs.setCompactList(enabled) }
  }

  fun setShowIcons(enabled: Boolean) {
    viewModelScope.launch { prefs.setShowIcons(enabled) }
  }

  fun setHideClients(enabled: Boolean) {
    viewModelScope.launch { prefs.setHideClients(enabled) }
  }

  fun setRowHeightScale(scale: Float) {
    viewModelScope.launch { prefs.setRowHeightScale(scale) }
  }

  fun setLowSignalMode(enabled: Boolean) {
    viewModelScope.launch {
      prefs.setLowSignalMode(enabled)
      _toastMessage.emit(
          if (enabled) "Modo Baja Señal activado (operación local)" else "Modo Baja Señal desactivado"
      )
    }
  }

  fun syncAllTemporaryPayments() {
    viewModelScope.launch {
      val count = repository.confirmAllTemporaryPayments()
      if (count > 0) {
        _toastMessage.emit("$count pago(s) temporales procesados y aplicados")
      } else {
        _toastMessage.emit("No hay pagos pendientes por sincronizar")
      }
    }
  }

  fun updateRouteCodeAndPin(newRouteCode: String, newPin: String) {
    viewModelScope.launch {
      if (newRouteCode.isNotBlank()) prefs.setRouteCode(newRouteCode.trim().uppercase())
      if (newPin.isNotBlank()) prefs.setPinCode(newPin.trim())
      _toastMessage.emit("Llavero actualizado")
    }
  }

  fun updateCompanyConfig(
      name: String,
      nit: String,
      phone: String,
      address: String,
      receiptNote: String,
      collectSundays: Boolean,
      allowFreeDays: Boolean,
      excludeHolidayMora: Boolean,
  ) {
    viewModelScope.launch {
      prefs.updateCompanyConfig(name, nit, phone, address, receiptNote, collectSundays, allowFreeDays, excludeHolidayMora)
      _toastMessage.emit("Datos de empresa guardados")
    }
  }

  fun setExcludeHolidayMora(enabled: Boolean) {
    viewModelScope.launch {
      prefs.setExcludeHolidayMora(enabled)
      _toastMessage.emit(if (enabled) "Mora en festivos omitida" else "Mora en festivos habilitada")
    }
  }

  fun setReceiptStyle(style: String) {
    viewModelScope.launch {
      prefs.setReceiptStyle(style)
      _toastMessage.emit("Plantilla de recibo: $style")
    }
  }

  fun saveSystemConfig(
      routeCode: String,
      printerName: String,
      printerAddress: String,
      compactList: Boolean,
      trackGps: Boolean,
      helpWhatsAppNumber: String,
  ) {
    viewModelScope.launch {
      prefs.setSystemConfig(routeCode, printerName, printerAddress, compactList, trackGps, helpWhatsAppNumber)
      _toastMessage.emit("Configuración guardada")
    }
  }

  fun clearLoginError() {
    _loginError.value = null
  }

  fun login(username: String, password: String, onSuccess: () -> Unit) {
    viewModelScope.launch {
      val result = repository.login(username, password)
      result.fold(
          onSuccess = { account ->
            _loginError.value = null
            prefs.setLoggedInUser(account.fullName)
            prefs.setRouteCode(account.routeCode)
            onSuccess()
          },
          onFailure = { error -> _loginError.value = error.message },
      )
    }
  }

  fun quickSocialLogin(provider: String, onSuccess: () -> Unit) {
    viewModelScope.launch {
      _loginError.value = null
      prefs.setLoggedInUser("Cobrador ($provider)")
      _toastMessage.emit("Sesión iniciada con $provider")
      onSuccess()
    }
  }

  fun createAccount(username: String, password: String, fullName: String, onSuccess: () -> Unit) {
    createAccountWithPermissions(
        account = AccountEntity(username = username, password = password, fullName = fullName, routeCode = routeCode.value),
        setActiveSession = true,
        onSuccess = onSuccess,
    )
  }

  fun createAccountWithPermissions(
      account: AccountEntity,
      setActiveSession: Boolean = false,
      onSuccess: () -> Unit = {},
  ) {
    viewModelScope.launch {
      val result = repository.createAccount(account)
      result.fold(
          onSuccess = { created ->
            _loginError.value = null
            if (setActiveSession) {
              prefs.setLoggedInUser(created.fullName)
              prefs.setRouteCode(created.routeCode)
            }
            _toastMessage.emit("Usuario creado: ${created.username}")
            onSuccess()
          },
          onFailure = { err -> _toastMessage.emit(err.message ?: "Error al crear usuario") },
      )
    }
  }

  fun updateAccount(account: AccountEntity) {
    viewModelScope.launch {
      repository.updateAccount(account)
      _toastMessage.emit("Permisos actualizados para ${account.fullName}")
    }
  }

  fun deleteAccount(id: Long) {
    viewModelScope.launch {
      repository.deleteAccount(id)
      _toastMessage.emit("Usuario eliminado")
    }
  }

  fun switchUserAccount(account: AccountEntity) {
    viewModelScope.launch {
      prefs.setLoggedInUser(account.fullName)
      prefs.setRouteCode(account.routeCode)
      _toastMessage.emit("Usuario activo: ${account.fullName}")
    }
  }

  fun logout(onLoggedOut: () -> Unit) {
    viewModelScope.launch {
      prefs.setLoggedInUser(null)
      onLoggedOut()
    }
  }

  fun observeClientDetail(clientId: Long): Flow<ClientWithLoans?> =
      repository.observeClientWithLoans(clientId)

  fun observePhotos(clientId: Long): Flow<List<ClientPhotoEntity>> =
      repository.observePhotosForClient(clientId)

  fun observeReferences(clientId: Long): Flow<List<ClientReferenceEntity>> =
      repository.observeReferencesForClient(clientId)

  fun observeNotes(clientId: Long): Flow<List<ClientNoteEntity>> =
      repository.observeNotesForClient(clientId)

  fun observePayments(clientId: Long): Flow<List<PaymentEntity>> =
      repository.observePaymentsForClient(clientId)

  fun observeLoanPayments(loanId: Long): Flow<List<PaymentEntity>> =
      repository.observeConfirmedPaymentsForLoan(loanId)

  fun observeSales(clientId: Long): Flow<List<SaleEntity>> =
      repository.observeSalesForClient(clientId)

  suspend fun checkDuplicateIdentification(
      id: String,
      excludeClientId: Long?,
  ): DuplicateCheckResult = repository.checkDuplicateIdentification(id, excludeClientId, routeCode.value)

  suspend fun checkDuplicatePhone(
      phone: String,
      excludeClientId: Long?,
  ): DuplicateCheckResult = repository.checkDuplicatePhone(phone, excludeClientId, routeCode.value)

  fun saveClient(
      client: ClientEntity,
      initialLoan: LoanEntity? = null,
      pendingPhotos: List<Pair<String, String>> = emptyList(),
      pendingReferences: List<Triple<String, String, String>> = emptyList(),
      onSaved: (Long) -> Unit,
  ) {
    viewModelScope.launch {
      val id = repository.saveClient(client, initialLoan, pendingPhotos, pendingReferences)
      _toastMessage.emit("Cliente guardado correctamente")
      onSaved(id)
    }
  }

  fun saveRoutingOrder(orderedClientIds: List<Long>, onDone: () -> Unit = {}) {
    viewModelScope.launch {
      repository.saveRoutingOrder(orderedClientIds)
      _toastMessage.emit("Orden de ruta guardado (${orderedClientIds.size} clientes)")
      onDone()
    }
  }

  fun setClientHidden(clientId: Long, hidden: Boolean) {
    viewModelScope.launch {
      repository.setClientHidden(clientId, hidden)
      _toastMessage.emit(if (hidden) "Cliente ocultado de ruta" else "Cliente visible en ruta")
    }
  }

  fun createClientFromVoice(rawText: String, onSuccess: (Long) -> Unit) {
    viewModelScope.launch {
      val nextPos = (allClientsWithLoans.value.maxOfOrNull { it.client.position } ?: 0) + 1
      val result = repository.createClientFromVoiceText(rawText, routeCode.value, nextPos)
      result.fold(
          onSuccess = { id ->
            _toastMessage.emit("Cliente y préstamo creados por voz")
            onSuccess(id)
          },
          onFailure = { err -> _toastMessage.emit(err.message ?: "Error al procesar voz") },
      )
    }
  }

  fun toggleFavorite(clientId: Long) {
    viewModelScope.launch {
      repository.toggleFavorite(clientId)
      _toastMessage.emit("Favorito actualizado")
    }
  }

  fun scheduleClient(clientId: Long, date: String, note: String) {
    viewModelScope.launch {
      repository.scheduleClient(clientId, date, note)
      _toastMessage.emit("Agendado para $date")
    }
  }

  fun transferClient(clientId: Long, newRouteCode: String) {
    viewModelScope.launch {
      repository.transferClientRoute(clientId, newRouteCode)
      _toastMessage.emit("Traslado confirmado a ruta ${newRouteCode.trim().uppercase()}")
    }
  }

  fun recoverClient(clientId: Long) {
    viewModelScope.launch {
      repository.recoverClient(clientId)
      _toastMessage.emit("Cliente actualizado en Recuperar")
    }
  }

  fun updateClientLocation(clientId: Long, lat: Double, lng: Double, resolvedAddress: String?) {
    viewModelScope.launch {
      repository.updateClientLocation(clientId, lat, lng, resolvedAddress)
      _toastMessage.emit("Geolocalización guardada ($lat, $lng)")
    }
  }

  fun addClientPhoto(clientId: Long, uri: String, description: String) {
    viewModelScope.launch {
      repository.addClientPhoto(clientId, uri, description)
      _toastMessage.emit("Foto guardada")
    }
  }

  fun deleteClientPhoto(photoId: Long) {
    viewModelScope.launch {
      repository.deleteClientPhoto(photoId)
      _toastMessage.emit("Foto eliminada")
    }
  }

  fun addClientReference(clientId: Long, name: String, phone: String, address: String) {
    viewModelScope.launch {
      repository.addClientReference(clientId, name, phone, address)
      _toastMessage.emit("Referencia guardada")
    }
  }

  fun deleteClientReference(referenceId: Long) {
    viewModelScope.launch {
      repository.deleteClientReference(referenceId)
      _toastMessage.emit("Referencia eliminada")
    }
  }

  fun addNote(clientId: Long, content: String) {
    viewModelScope.launch {
      repository.addNote(clientId, content)
      _toastMessage.emit("Nota guardada")
    }
  }

  fun deleteNote(noteId: Long) {
    viewModelScope.launch {
      repository.deleteNote(noteId)
      _toastMessage.emit("Nota eliminada")
    }
  }

  fun addNewLoanForClient(
      clientId: Long,
      capital: Double,
      interestRate: Double,
      installments: Int,
      modality: String,
      note: String,
      startDate: String = todayString(),
      nextDueDate: String = todayString(),
      insuranceOrPaper: Double = 0.0,
      customInstallmentAmount: Double? = null,
      onDone: () -> Unit = {},
  ) {
    viewModelScope.launch {
      if (capital <= 0) return@launch
      repository.addNewLoanForClient(
          clientId = clientId,
          capital = capital,
          interestRate = interestRate,
          installments = installments,
          modality = modality,
          note = note,
          startDate = startDate,
          nextDueDate = nextDueDate,
          insuranceOrPaper = insuranceOrPaper,
          customInstallmentAmount = customInstallmentAmount,
      )
      _toastMessage.emit("Préstamo creado correctamente")
      onDone()
    }
  }

  fun addAdditionalToLoan(loanId: Long, amount: Double, interestPercent: Double, note: String) {
    viewModelScope.launch {
      repository.addAdditionalToLoan(loanId, amount, interestPercent, note)
      _toastMessage.emit("Adicional aplicado al crédito")
    }
  }

  fun deleteLoan(loanId: Long) {
    viewModelScope.launch {
      repository.deleteLoan(loanId)
      _toastMessage.emit("Crédito eliminado")
    }
  }

  fun registerPayment(
      clientId: Long,
      loanId: Long,
      amount: Double,
      paymentMethod: String,
      paymentType: String,
      criteria: String,
      includeArrears: Boolean,
      date: String,
      note: String,
      isTemporary: Boolean,
      onSuccess: () -> Unit,
  ) {
    viewModelScope.launch {
      val result =
          repository.registerPayment(
              clientId = clientId,
              loanId = loanId,
              amount = amount,
              paymentMethod = paymentMethod,
              paymentType = paymentType,
              criteria = criteria,
              includeArrears = includeArrears,
              date = date,
              note = note,
              isTemporary = isTemporary,
          )
      result.fold(
          onSuccess = {
            _toastMessage.emit(
                if (isTemporary) "Pago guardado temporalmente"
                else "Pago registrado correctamente"
            )
            onSuccess()
          },
          onFailure = { err -> _toastMessage.emit(err.message ?: "Error al registrar pago") },
      )
    }
  }

  fun confirmTemporaryPayment(paymentId: Long) {
    viewModelScope.launch {
      repository.confirmTemporaryPayment(paymentId)
      _toastMessage.emit("Pago temporal confirmado y aplicado")
    }
  }

  fun deleteTemporaryPayment(paymentId: Long) {
    viewModelScope.launch {
      repository.deleteTemporaryPayment(paymentId)
      _toastMessage.emit("Pago temporal eliminado")
    }
  }

  fun registerSale(
      clientId: Long,
      date: String,
      saleType: String,
      periodicity: String,
      installments: Int,
      phone: String,
      internalCode: String,
      note: String,
      items: List<SaleCartItem>,
      additional: Double,
      discount: Double,
      tax: Double,
      onSuccess: () -> Unit,
  ) {
    viewModelScope.launch {
      repository.registerSale(
          clientId = clientId,
          date = date,
          saleType = saleType,
          periodicity = periodicity,
          installments = installments,
          phone = phone,
          internalCode = internalCode,
          note = note,
          items = items,
          additional = additional,
          discount = discount,
          tax = tax,
      )
      _toastMessage.emit("Venta registrada ($saleType)")
      onSuccess()
    }
  }

  fun addProduct(
      code: String,
      name: String,
      price: Double,
      stock: Int,
      costPrice: Double = 0.0,
      brand: String = "Genérica",
      category: String = "Hogar",
      supplier: String = "Distribuidora Central",
  ) {
    viewModelScope.launch {
      repository.addProduct(code, name, price, stock, costPrice, brand, category, supplier)
      _toastMessage.emit("Producto registrado")
    }
  }

  fun updateProduct(product: ProductEntity) {
    viewModelScope.launch {
      repository.updateProduct(product)
      _toastMessage.emit("Producto actualizado")
    }
  }

  fun deleteProduct(id: Long) {
    viewModelScope.launch {
      repository.deleteProduct(id)
      _toastMessage.emit("Producto eliminado")
    }
  }

  fun restockProduct(productId: Long, qty: Int) {
    viewModelScope.launch {
      repository.restockProduct(productId, qty)
      _toastMessage.emit("Existencias agregadas (+$qty)")
    }
  }

  fun registerInventoryPurchase(
      productId: Long,
      supplier: String,
      quantity: Int,
      unitCost: Double,
      note: String,
  ) {
    viewModelScope.launch {
      repository.registerInventoryPurchase(productId, supplier, quantity, unitCost, note)
      _toastMessage.emit("Compra registrada e inventario actualizado")
    }
  }

  fun addCatalogMeta(type: String, name: String) {
    viewModelScope.launch {
      repository.addCatalogMeta(type, name)
      _toastMessage.emit("$type agregada: $name")
    }
  }

  fun deleteCatalogMeta(id: Long) {
    viewModelScope.launch { repository.deleteCatalogMeta(id) }
  }

  fun addCapitalBase(amount: Double, description: String, date: String) {
    viewModelScope.launch {
      repository.addCapitalBase(amount, description, routeCode.value, date)
      _toastMessage.emit("Base registrada")
    }
  }

  fun deleteCapitalBase(id: Long) {
    viewModelScope.launch {
      repository.deleteCapitalBase(id)
      _toastMessage.emit("Base eliminada")
    }
  }

  fun addMessageTemplate(title: String, body: String) {
    viewModelScope.launch {
      repository.addMessageTemplate(title, body)
      _toastMessage.emit("Plantilla guardada")
    }
  }

  fun updateMessageTemplate(template: MessageTemplateEntity) {
    viewModelScope.launch {
      repository.updateMessageTemplate(template)
      _toastMessage.emit("Plantilla actualizada")
    }
  }

  fun deleteMessageTemplate(id: Long) {
    viewModelScope.launch {
      repository.deleteMessageTemplate(id)
      _toastMessage.emit("Plantilla eliminada")
    }
  }

  fun addHoliday(date: String, name: String) {
    viewModelScope.launch {
      repository.addHoliday(date, name)
      _toastMessage.emit("Festivo agregado ($date)")
    }
  }

  fun deleteHoliday(id: Long) {
    viewModelScope.launch {
      repository.deleteHoliday(id)
      _toastMessage.emit("Festivo eliminado")
    }
  }

  fun loadColombia2026Holidays() {
    viewModelScope.launch {
      val added = repository.loadColombia2026Holidays()
      _toastMessage.emit(
          if (added > 0) "$added festivos de Colombia 2026 cargados"
          else "Todos los festivos Colombia 2026 ya están cargados"
      )
    }
  }

  fun addExpense(description: String, amount: Double, category: String, photoUri: String = "") {
    viewModelScope.launch {
      if (description.isBlank() || amount <= 0) return@launch
      repository.addExpense(description, amount, category, todayString(), photoUri)
      _toastMessage.emit("Gasto registrado")
    }
  }

  fun deleteExpense(id: Long) {
    viewModelScope.launch { repository.deleteExpense(id) }
  }

  fun addRaffle(title: String, ticketPrice: Double, totalTickets: Int, prize: String, drawDate: String) {
    viewModelScope.launch {
      if (title.isBlank()) return@launch
      repository.addRaffle(title, ticketPrice, totalTickets, prize, drawDate)
      _toastMessage.emit("Rifa creada")
    }
  }

  fun sellRaffleTicket(raffle: RaffleEntity) {
    viewModelScope.launch {
      repository.sellRaffleTicket(raffle)
      _toastMessage.emit("Boleta vendida (${raffle.soldTickets + 1}/${raffle.totalTickets})")
    }
  }

  fun deleteRaffle(id: Long) {
    viewModelScope.launch { repository.deleteRaffle(id) }
  }

  suspend fun exportBackupJson(): String = repository.exportBackupJson()

  fun restoreBackupJson(json: String, onDone: (String) -> Unit = {}) {
    viewModelScope.launch {
      val result = repository.restoreBackupJson(json)
      result.fold(
          onSuccess = { msg ->
            _toastMessage.emit(msg)
            onDone(msg)
          },
          onFailure = { err -> _toastMessage.emit(err.message ?: "Error al restaurar copia") },
      )
    }
  }

  fun emitToast(msg: String) {
    viewModelScope.launch { _toastMessage.emit(msg) }
  }
}
