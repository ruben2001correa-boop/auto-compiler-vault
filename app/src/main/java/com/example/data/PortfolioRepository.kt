package com.example.data

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

data class ClientWithLoans(
    val client: ClientEntity,
    val loans: List<LoanEntity>,
) {
  val totalBalance: Double
    get() = loans.sumOf { it.totalBalance }

  val totalCapital: Double
    get() = loans.sumOf { it.capitalRemaining }

  val totalInterest: Double
    get() = loans.sumOf { it.interestRemaining }

  val totalMora: Double
    get() = loans.sumOf { it.moraRemaining }

  val totalOverdueCount: Int
    get() = loans.sumOf { it.overdueInstallments }

  val maxDaysOverdue: Int
    get() = loans.maxOfOrNull { it.daysOverdue } ?: 0

  val primaryLoan: LoanEntity?
    get() = loans.firstOrNull()
}

data class SaleCartItem(
    val productName: String,
    val quantity: Int,
    val unitPrice: Double,
) {
  val subtotal: Double
    get() = quantity * unitPrice
}

data class DuplicateCheckResult(
    val isDuplicate: Boolean,
    val matchedName: String? = null,
    val matchedRoute: String? = null,
    val isInOtherRoute: Boolean = false,
)

class PortfolioRepository(private val db: AppDatabase) {
  private val accountDao = db.accountDao()
  private val clientDao = db.clientDao()
  private val photoDao = db.clientPhotoDao()
  private val referenceDao = db.clientReferenceDao()
  private val loanDao = db.loanDao()
  private val paymentDao = db.paymentDao()
  private val noteDao = db.clientNoteDao()
  private val productDao = db.productDao()
  private val saleDao = db.saleDao()
  private val expenseDao = db.expenseDao()
  private val raffleDao = db.raffleDao()
  private val templateDao = db.messageTemplateDao()
  private val holidayDao = db.holidayDao()
  private val baseDao = db.capitalBaseDao()
  private val catalogMetaDao = db.catalogMetaDao()
  private val purchaseDao = db.inventoryPurchaseDao()

  fun observeAllAccounts(): Flow<List<AccountEntity>> = accountDao.observeAllAccounts()

  fun observeAllPayments(): Flow<List<PaymentEntity>> = paymentDao.observeAllPayments()

  fun observeAllExpenses(): Flow<List<ExpenseEntity>> = expenseDao.observeAllExpenses()

  fun observeAllRaffles(): Flow<List<RaffleEntity>> = raffleDao.observeAllRaffles()

  fun observeAllNotes(): Flow<List<ClientNoteEntity>> = noteDao.observeAllNotes()

  fun observeAllSales(): Flow<List<SaleEntity>> = saleDao.observeAllSales()

  fun observeMessageTemplates(): Flow<List<MessageTemplateEntity>> = templateDao.observeAllTemplates()

  fun observeHolidays(): Flow<List<HolidayEntity>> = holidayDao.observeAllHolidays()

  fun observeCapitalBases(): Flow<List<CapitalBaseEntity>> = baseDao.observeAllBases()

  fun observeCatalogMeta(): Flow<List<CatalogMetaEntity>> = catalogMetaDao.observeAllMeta()

  fun observeInventoryPurchases(): Flow<List<InventoryPurchaseEntity>> =
      purchaseDao.observeAllPurchases()

  fun observeClientsWithLoans(): Flow<List<ClientWithLoans>> {
    return combine(clientDao.observeAllClients(), loanDao.observeAllLoans()) { clients, loans ->
      val loansByClient = loans.groupBy { it.clientId }
      clients.map { client -> ClientWithLoans(client, loansByClient[client.id].orEmpty()) }
    }
  }

  fun observeClientWithLoans(clientId: Long): Flow<ClientWithLoans?> {
    return combine(
        clientDao.observeClientById(clientId),
        loanDao.observeLoansForClient(clientId),
    ) { client, loans ->
      client?.let { ClientWithLoans(it, loans) }
    }
  }

  fun observePhotosForClient(clientId: Long): Flow<List<ClientPhotoEntity>> =
      photoDao.observePhotosForClient(clientId)

  fun observeReferencesForClient(clientId: Long): Flow<List<ClientReferenceEntity>> =
      referenceDao.observeReferencesForClient(clientId)

  fun observeNotesForClient(clientId: Long): Flow<List<ClientNoteEntity>> =
      noteDao.observeNotesForClient(clientId)

  fun observePaymentsForClient(clientId: Long): Flow<List<PaymentEntity>> =
      paymentDao.observePaymentsForClient(clientId)

  fun observeConfirmedPaymentsForLoan(loanId: Long): Flow<List<PaymentEntity>> =
      paymentDao.observeConfirmedPaymentsForLoan(loanId)

  fun observeTemporaryPayments(): Flow<List<PaymentEntity>> =
      paymentDao.observeTemporaryPayments()

  fun observeAllProducts(): Flow<List<ProductEntity>> = productDao.observeAllProducts()

  fun observeSalesForClient(clientId: Long): Flow<List<SaleEntity>> =
      saleDao.observeSalesForClient(clientId)

  suspend fun login(username: String, password: String): Result<AccountEntity> {
    val cleanUser = username.trim()
    val cleanPass = password.trim()
    if (cleanUser.isEmpty() || cleanPass.isEmpty()) {
      return Result.failure(IllegalArgumentException("Ingresa usuario y clave"))
    }
    val existing = accountDao.findByUsername(cleanUser)
    if (existing != null) {
      return if (existing.password == cleanPass) {
        Result.success(existing)
      } else {
        Result.failure(IllegalArgumentException("Usuario o clave incorrectos"))
      }
    }
    if (cleanUser.equals("demo", ignoreCase = true) || cleanUser.equals("cobrador", ignoreCase = true)) {
      val account =
          AccountEntity(
              username = cleanUser,
              password = cleanPass,
              fullName = cleanUser.replaceFirstChar { it.uppercase() },
          )
      accountDao.insert(account)
      return Result.success(account)
    }
    return Result.failure(IllegalArgumentException("Cuenta no encontrada. Usa 'cobrador' / '1234' o crea una cuenta."))
  }

  suspend fun createAccount(account: AccountEntity): Result<AccountEntity> {
    val cleanUser = account.username.trim()
    val cleanPass = account.password.trim()
    if (cleanUser.isEmpty() || cleanPass.isEmpty()) {
      return Result.failure(IllegalArgumentException("Completa usuario y clave"))
    }
    if (accountDao.findByUsername(cleanUser) != null) {
      return Result.failure(IllegalArgumentException("El usuario ya existe"))
    }
    val toSave = account.copy(username = cleanUser, password = cleanPass, fullName = account.fullName.ifBlank { cleanUser })
    val id = accountDao.insert(toSave)
    return Result.success(toSave.copy(id = id))
  }

  suspend fun updateAccount(account: AccountEntity) = accountDao.update(account)

  suspend fun deleteAccount(id: Long) = accountDao.deleteById(id)

  suspend fun checkDuplicateIdentification(
      identification: String,
      excludeClientId: Long?,
      currentRoute: String,
  ): DuplicateCheckResult {
    val matches =
        clientDao.findByIdentification(identification.trim()).filter { it.id != excludeClientId }
    val first = matches.firstOrNull() ?: return DuplicateCheckResult(isDuplicate = false)
    return DuplicateCheckResult(
        isDuplicate = true,
        matchedName = first.name,
        matchedRoute = first.routeCode,
        isInOtherRoute = !first.routeCode.equals(currentRoute, ignoreCase = true),
    )
  }

  suspend fun checkDuplicatePhone(
      phone: String,
      excludeClientId: Long?,
      currentRoute: String,
  ): DuplicateCheckResult {
    val clean = phone.trim()
    val matches = clientDao.findByPhone(clean).filter { it.id != excludeClientId }
    val first = matches.firstOrNull() ?: return DuplicateCheckResult(isDuplicate = false)
    return DuplicateCheckResult(
        isDuplicate = true,
        matchedName = first.name,
        matchedRoute = first.routeCode,
        isInOtherRoute = !first.routeCode.equals(currentRoute, ignoreCase = true),
    )
  }

  suspend fun saveClient(
      client: ClientEntity,
      initialLoan: LoanEntity? = null,
      pendingPhotos: List<Pair<String, String>> = emptyList(),
      pendingReferences: List<Triple<String, String, String>> = emptyList(),
  ): Long {
    val id =
        if (client.id == 0L) {
          clientDao.insert(client)
        } else {
          clientDao.update(client)
          client.id
        }
    if (initialLoan != null && client.id == 0L) {
      loanDao.insert(initialLoan.copy(clientId = id))
    }
    pendingPhotos.forEach { (uri, desc) ->
      photoDao.insert(ClientPhotoEntity(clientId = id, uri = uri, description = desc))
    }
    pendingReferences.forEach { (refName, refPhone, refAddr) ->
      referenceDao.insert(
          ClientReferenceEntity(
              clientId = id,
              name = refName,
              phone = refPhone,
              address = refAddr,
          )
      )
    }
    return id
  }

  suspend fun saveRoutingOrder(orderedClientIds: List<Long>) {
    val current = clientDao.getAllClientsOnce().associateBy { it.id }
    val updated =
        orderedClientIds.mapIndexedNotNull { index, id ->
          current[id]?.copy(position = index + 1)
        }
    if (updated.isNotEmpty()) {
      clientDao.updateAll(updated)
    }
  }

  suspend fun setClientHidden(clientId: Long, hidden: Boolean) {
    val client = clientDao.getClientById(clientId) ?: return
    clientDao.update(client.copy(isHidden = hidden))
  }

  suspend fun scheduleClient(clientId: Long, date: String, note: String) {
    val client = clientDao.getClientById(clientId) ?: return
    val status =
        if (date == todayString()) {
          "Cobrar Hoy (${dayOfWeekName(0)})"
        } else {
          "Agendado $date"
        }
    clientDao.update(
        client.copy(
            scheduledDate = date,
            scheduledNote = note.ifBlank { client.scheduledNote },
            statusLabel = status,
        )
    )
    if (note.isNotBlank()) {
      noteDao.insert(
          ClientNoteEntity(
              clientId = clientId,
              content = "Agendado para $date: $note",
              date = todayString(),
          )
      )
    }
  }

  suspend fun transferClientRoute(clientId: Long, newRouteCode: String) {
    val client = clientDao.getClientById(clientId) ?: return
    val cleanCode = newRouteCode.trim().uppercase()
    clientDao.update(client.copy(routeCode = cleanCode))
    noteDao.insert(
        ClientNoteEntity(
            clientId = clientId,
            content = "Cliente trasladado a ruta $cleanCode",
            date = todayString(),
        )
    )
  }

  suspend fun recoverClient(clientId: Long) {
    val client = clientDao.getClientById(clientId) ?: return
    clientDao.update(
        client.copy(
            isActive = true,
            isHidden = false,
            statusLabel = "Recuperado - Cobrar Hoy",
            scheduledDate = todayString(),
        )
    )
    noteDao.insert(
        ClientNoteEntity(
            clientId = clientId,
            content = "Cliente marcado en gestión de recuperación activa.",
            date = todayString(),
        )
    )
  }

  suspend fun updateClientLocation(
      clientId: Long,
      lat: Double,
      lng: Double,
      resolvedAddress: String?,
  ) {
    val client = clientDao.getClientById(clientId) ?: return
    clientDao.update(
        client.copy(
            latitude = lat,
            longitude = lng,
            address = if (!resolvedAddress.isNullOrBlank()) resolvedAddress else client.address,
        )
    )
  }

  suspend fun addClientPhoto(clientId: Long, uriString: String, description: String) {
    photoDao.insert(
        ClientPhotoEntity(
            clientId = clientId,
            uri = uriString,
            description = description.trim(),
        )
    )
    val client = clientDao.getClientById(clientId) ?: return
    val current = client.photoUris.split(",").filter { it.isNotBlank() }
    if (!current.contains(uriString)) {
      clientDao.update(client.copy(photoUris = (current + uriString).joinToString(",")))
    }
  }

  suspend fun deleteClientPhoto(photoId: Long) {
    photoDao.deleteById(photoId)
  }

  suspend fun addClientReference(clientId: Long, name: String, phone: String, address: String) {
    referenceDao.insert(
        ClientReferenceEntity(
            clientId = clientId,
            name = name.trim(),
            phone = phone.trim(),
            address = address.trim(),
        )
    )
    val client = clientDao.getClientById(clientId) ?: return
    val line = "${name.trim()} - ${phone.trim()}" + if (address.isNotBlank()) " (${address.trim()})" else ""
    val updated = if (client.referencesText.isBlank()) line else "${client.referencesText}\n$line"
    clientDao.update(client.copy(referencesText = updated))
  }

  suspend fun deleteClientReference(referenceId: Long) {
    referenceDao.deleteById(referenceId)
  }

  suspend fun addNote(clientId: Long, content: String) {
    if (content.isBlank()) return
    noteDao.insert(
        ClientNoteEntity(
            clientId = clientId,
            content = content.trim(),
            date = todayString(),
        )
    )
  }

  suspend fun deleteNote(noteId: Long) {
    noteDao.deleteById(noteId)
  }

  suspend fun addNewLoanForClient(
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
  ) {
    if (capital <= 0) return
    val existingClient = clientDao.getClientById(clientId)
    val hasPriorLoans = loanDao.getAllLoansOnce().any { it.clientId == clientId }
    if (existingClient != null && hasPriorLoans && !existingClient.isRenewed) {
      clientDao.update(existingClient.copy(isRenewed = true))
    }

    val safeInstallments = installments.coerceAtLeast(1)
    val interest = capital * (interestRate / 100.0)
    val totalWithExtras = capital + interest + insuranceOrPaper
    val quota =
        customInstallmentAmount
            ?: ((totalWithExtras / safeInstallments).let { (it * 100.0).roundToInt() / 100.0 })

    loanDao.insert(
        LoanEntity(
            clientId = clientId,
            code = "CR-${System.currentTimeMillis() % 10000}",
            modality = modality,
            interestRatePercent = interestRate,
            capitalInitial = capital + insuranceOrPaper,
            capitalRemaining = capital + insuranceOrPaper,
            interestRemaining = interest,
            moraRemaining = 0.0,
            installmentAmount = quota,
            totalInstallments = safeInstallments,
            paidInstallments = 0,
            overdueInstallments = 0,
            daysOverdue = 0,
            startDate = startDate,
            nextDueDate = nextDueDate,
            note = note,
            isSaleCredit = false,
        )
    )
  }

  suspend fun addAdditionalToLoan(loanId: Long, additionalCapital: Double, interestPercent: Double, note: String) {
    val loan = loanDao.getLoanById(loanId) ?: return
    if (additionalCapital <= 0.0) return
    val extraInterest = (additionalCapital * (interestPercent / 100.0))
    val newTotalCapital = loan.capitalRemaining + additionalCapital
    val newTotalInterest = loan.interestRemaining + extraInterest
    val remainingInstallments = (loan.totalInstallments - loan.paidInstallments).coerceAtLeast(1)
    val newInstallment =
        ((newTotalCapital + newTotalInterest + loan.moraRemaining) / remainingInstallments)
            .let { (it * 100.0).roundToInt() / 100.0 }
    loanDao.update(
        loan.copy(
            capitalInitial = loan.capitalInitial + additionalCapital,
            capitalRemaining = newTotalCapital,
            interestRemaining = newTotalInterest,
            installmentAmount = newInstallment,
            note = if (note.isNotBlank()) "${loan.note}\n+Adicional: $note".trim() else loan.note,
        )
    )
    if (note.isNotBlank()) {
      noteDao.insert(
          ClientNoteEntity(
              clientId = loan.clientId,
              content = "Adicional +${formatMoney(additionalCapital)} en ${loan.code}: $note",
              date = todayString(),
          )
      )
    }
  }

  suspend fun deleteLoan(loanId: Long) {
    loanDao.deleteById(loanId)
  }

  suspend fun registerPayment(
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
  ): Result<Unit> {
    val loan = loanDao.getLoanById(loanId)
        ?: return Result.failure(IllegalArgumentException("Préstamo no encontrado"))
    if (amount <= 0.0) {
      return Result.failure(IllegalArgumentException("El monto debe ser mayor a cero"))
    }

    val allocation = allocatePayment(loan, amount, criteria)
    val newMora = (loan.moraRemaining - allocation.mora).coerceAtLeast(0.0)
    val newInterest = (loan.interestRemaining - allocation.interest).coerceAtLeast(0.0)
    val newCapital = (loan.capitalRemaining - allocation.capital).coerceAtLeast(0.0)
    val newBalance = (newMora + newInterest + newCapital).coerceAtLeast(0.0)

    val payment =
        PaymentEntity(
            clientId = clientId,
            loanId = loanId,
            date = date,
            amount = amount,
            paymentMethod = paymentMethod,
            paymentType = paymentType,
            criteria = criteria,
            includeArrears = includeArrears,
            note = note,
            appliedMora = allocation.mora,
            appliedInterest = allocation.interest,
            appliedCapital = allocation.capital,
            balanceAfter = newBalance,
            isTemporary = isTemporary,
        )
    paymentDao.insert(payment)

    if (!isTemporary) {
      applyAllocationToLoan(loan, amount, allocation, includeArrears)
    }
    return Result.success(Unit)
  }

  suspend fun confirmTemporaryPayment(paymentId: Long) {
    val payment = paymentDao.getPaymentById(paymentId) ?: return
    val loan = loanDao.getLoanById(payment.loanId) ?: return
    val allocation = allocatePayment(loan, payment.amount, payment.criteria)
    val newBalance =
        ((loan.moraRemaining - allocation.mora).coerceAtLeast(0.0) +
            (loan.interestRemaining - allocation.interest).coerceAtLeast(0.0) +
            (loan.capitalRemaining - allocation.capital).coerceAtLeast(0.0))
    paymentDao.update(
        payment.copy(
            isTemporary = false,
            appliedMora = allocation.mora,
            appliedInterest = allocation.interest,
            appliedCapital = allocation.capital,
            balanceAfter = newBalance,
        )
    )
    applyAllocationToLoan(loan, payment.amount, allocation, payment.includeArrears)
  }

  suspend fun confirmAllTemporaryPayments(): Int {
    val pending = paymentDao.getTemporaryPaymentsOnce()
    var processed = 0
    pending.forEach { p ->
      confirmTemporaryPayment(p.id)
      processed++
    }
    return processed
  }

  suspend fun deleteTemporaryPayment(paymentId: Long) {
    paymentDao.deleteById(paymentId)
  }

  private suspend fun applyAllocationToLoan(
      loan: LoanEntity,
      amount: Double,
      allocation: PaymentAllocation,
      includeArrears: Boolean,
  ) {
    val newMora = (loan.moraRemaining - allocation.mora).coerceAtLeast(0.0)
    val newInterest = (loan.interestRemaining - allocation.interest).coerceAtLeast(0.0)
    val newCapital = (loan.capitalRemaining - allocation.capital).coerceAtLeast(0.0)
    val totalAfter = newMora + newInterest + newCapital

    val cuotasCubiertas =
        if (loan.installmentAmount > 0) {
          (amount / loan.installmentAmount).toInt().coerceAtLeast(1)
        } else {
          1
        }
    val newPaid =
        if (totalAfter <= 0.01) loan.totalInstallments
        else (loan.paidInstallments + cuotasCubiertas).coerceAtMost(loan.totalInstallments)

    val newOverdue =
        if (totalAfter <= 0.01) 0
        else if (includeArrears) (loan.overdueInstallments - cuotasCubiertas).coerceAtLeast(0)
        else (loan.overdueInstallments - 1).coerceAtLeast(0)

    val newDaysOverdue =
        if (newOverdue == 0) 0 else (loan.daysOverdue - cuotasCubiertas).coerceAtLeast(0)

    loanDao.update(
        loan.copy(
            capitalRemaining = newCapital,
            interestRemaining = newInterest,
            moraRemaining = newMora,
            paidInstallments = newPaid,
            overdueInstallments = newOverdue,
            daysOverdue = newDaysOverdue,
        )
    )
  }

  suspend fun registerSale(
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
  ) {
    val subtotal = items.sumOf { it.subtotal }
    val total = (subtotal + additional - discount + tax).coerceAtLeast(0.0)
    val summary =
        items.joinToString("; ") { "${it.quantity}x ${it.productName} (${formatMoney(it.subtotal)})" }

    val allProds = productDao.getAllProductsOnce()
    items.forEach { cartItem ->
      val matchingProd = allProds.firstOrNull { it.name.equals(cartItem.productName, ignoreCase = true) }
      if (matchingProd != null) {
        productDao.update(matchingProd.copy(stock = (matchingProd.stock - cartItem.quantity).coerceAtLeast(0)))
      }
    }

    var createdLoanId: Long? = null
    if (saleType.equals("CREDITO", ignoreCase = true) && total > 0.0) {
      val safeInstallments = installments.coerceAtLeast(1)
      val interestRate = 20.0
      val interestAmount = (total * interestRate / 100.0)
      val installmentAmt = ((total + interestAmount) / safeInstallments)
      createdLoanId =
          loanDao.insert(
              LoanEntity(
                  clientId = clientId,
                  code = internalCode.ifBlank { "VT-${System.currentTimeMillis() % 10000}" },
                  modality = periodicity,
                  interestRatePercent = interestRate,
                  capitalInitial = total,
                  capitalRemaining = total,
                  interestRemaining = interestAmount,
                  moraRemaining = 0.0,
                  installmentAmount = (installmentAmt * 100.0).roundToInt() / 100.0,
                  totalInstallments = safeInstallments,
                  paidInstallments = 0,
                  overdueInstallments = 0,
                  daysOverdue = 0,
                  startDate = date,
                  nextDueDate = date,
                  note = "Venta a crédito: $summary",
                  isSaleCredit = true,
              )
          )
    }

    saleDao.insert(
        SaleEntity(
            clientId = clientId,
            loanId = createdLoanId,
            date = date,
            saleType = saleType,
            periodicity = periodicity,
            installments = installments,
            phone = phone,
            internalCode = internalCode,
            note = note,
            subtotal = subtotal,
            additional = additional,
            discount = discount,
            tax = tax,
            total = total,
            itemsSummary = summary,
        )
    )
  }

  suspend fun addProduct(
      code: String,
      name: String,
      price: Double,
      stock: Int,
      costPrice: Double = 0.0,
      brand: String = "Genérica",
      category: String = "Hogar",
      supplier: String = "Distribuidora Central",
  ) {
    productDao.insert(
        ProductEntity(
            code = code.ifBlank { "PROD-${System.currentTimeMillis() % 1000}" },
            name = name.trim(),
            price = price,
            stock = stock,
            costPrice = costPrice,
            brand = brand.ifBlank { "Genérica" },
            category = category.ifBlank { "General" },
            supplier = supplier.ifBlank { "Proveedor" },
        )
    )
  }

  suspend fun updateProduct(product: ProductEntity) = productDao.update(product)

  suspend fun deleteProduct(id: Long) = productDao.deleteById(id)

  suspend fun restockProduct(productId: Long, quantityToAdd: Int) {
    val prod = productDao.getById(productId) ?: return
    if (quantityToAdd <= 0) return
    productDao.update(prod.copy(stock = prod.stock + quantityToAdd))
  }

  suspend fun registerInventoryPurchase(
      productId: Long,
      supplier: String,
      quantity: Int,
      unitCost: Double,
      note: String,
  ) {
    val prod = productDao.getById(productId) ?: return
    if (quantity <= 0) return
    productDao.update(
        prod.copy(
            stock = prod.stock + quantity,
            costPrice = if (unitCost > 0) unitCost else prod.costPrice,
            supplier = supplier.ifBlank { prod.supplier },
        )
    )
    purchaseDao.insert(
        InventoryPurchaseEntity(
            productId = prod.id,
            productName = prod.name,
            supplier = supplier.ifBlank { prod.supplier },
            quantity = quantity,
            unitCost = unitCost,
            totalCost = quantity * unitCost,
            date = todayString(),
            note = note.trim(),
        )
    )
  }

  suspend fun addCatalogMeta(type: String, name: String) {
    if (name.isBlank()) return
    catalogMetaDao.insert(CatalogMetaEntity(type = type, name = name.trim()))
  }

  suspend fun deleteCatalogMeta(id: Long) = catalogMetaDao.deleteById(id)

  suspend fun addCapitalBase(amount: Double, description: String, routeCode: String, date: String) {
    if (amount <= 0) return
    baseDao.insert(
        CapitalBaseEntity(
            amount = amount,
            description = description.trim().ifBlank { "Base operativa" },
            routeCode = routeCode,
            date = date.ifBlank { todayString() },
        )
    )
  }

  suspend fun deleteCapitalBase(id: Long) = baseDao.deleteById(id)

  suspend fun addMessageTemplate(title: String, body: String) {
    if (title.isBlank() || body.isBlank()) return
    templateDao.insert(MessageTemplateEntity(title = title.trim(), body = body.trim()))
  }

  suspend fun updateMessageTemplate(template: MessageTemplateEntity) {
    templateDao.update(template)
  }

  suspend fun deleteMessageTemplate(id: Long) = templateDao.deleteById(id)

  suspend fun addHoliday(date: String, name: String) {
    if (date.isBlank() || name.isBlank()) return
    holidayDao.insert(HolidayEntity(date = date.trim(), name = name.trim(), isPreset = false))
  }

  suspend fun deleteHoliday(id: Long) = holidayDao.deleteById(id)

  suspend fun loadColombia2026Holidays(): Int {
    var added = 0
    AppDatabase.colombiaHolidays2026.forEach { (date, name) ->
      if (holidayDao.findByDate(date) == null) {
        holidayDao.insert(HolidayEntity(date = date, name = name, isPreset = true))
        added++
      }
    }
    return added
  }

  suspend fun toggleFavorite(clientId: Long) {
    val client = clientDao.getClientById(clientId) ?: return
    clientDao.update(client.copy(isFavorite = !client.isFavorite))
  }

  suspend fun addExpense(
      description: String,
      amount: Double,
      category: String,
      date: String,
      photoUri: String = "",
  ) {
    expenseDao.insert(
        ExpenseEntity(
            description = description.trim(),
            amount = amount,
            category = category,
            date = date,
            photoUri = photoUri,
        )
    )
  }

  suspend fun deleteExpense(id: Long) = expenseDao.deleteById(id)

  suspend fun addRaffle(
      title: String,
      ticketPrice: Double,
      totalTickets: Int,
      prize: String,
      drawDate: String,
  ) {
    raffleDao.insert(
        RaffleEntity(
            title = title.trim(),
            ticketPrice = ticketPrice,
            totalTickets = totalTickets,
            soldTickets = 0,
            prize = prize.trim(),
            drawDate = drawDate,
        )
    )
  }

  suspend fun sellRaffleTicket(raffle: RaffleEntity) {
    if (raffle.soldTickets < raffle.totalTickets) {
      raffleDao.update(raffle.copy(soldTickets = raffle.soldTickets + 1))
    }
  }

  suspend fun deleteRaffle(id: Long) = raffleDao.deleteById(id)

  suspend fun exportBackupJson(): String = BackupManager.exportJson(db)

  suspend fun restoreBackupJson(json: String): Result<String> = BackupManager.restoreJson(db, json)

  suspend fun createClientFromVoiceText(rawText: String, routeCode: String, nextPosition: Int): Result<Long> {
    val text = rawText.trim()
    if (text.isEmpty()) return Result.failure(IllegalArgumentException("Dicta o escribe los datos del cliente"))

    val nameMatch =
        Regex("(?:nombre|cliente)\\s+([a-zA-ZáéíóúÁÉÍÓÚñÑ\\s]{2,40}?)(?=,|\\.|\\bcedula|\\bcédula|\\bdni|\\bnit|\\bcelular|\\btelefono|\\bteléfono|\\bdireccion|\\bdirección|\\bprestamo|\\bpréstamo|$)", RegexOption.IGNORE_CASE)
            .find(text)
    val idMatch =
        Regex("(?:cedula|cédula|dni|nit|identificacion|identificación)\\s+(\\d{4,15})", RegexOption.IGNORE_CASE)
            .find(text)
    val phoneMatch =
        Regex("(?:celular|telefono|teléfono|tel|whatsapp)\\s+(\\d{6,15})", RegexOption.IGNORE_CASE)
            .find(text)
    val addressMatch =
        Regex("(?:direccion|dirección|dir)\\s+([^,]+?)(?=,|\\bprestamo|\\bpréstamo|\\bciudad|$)", RegexOption.IGNORE_CASE)
            .find(text)
    val capitalMatch =
        Regex("(?:prestamo|préstamo|monto|capital)\\s+(?:de\\s+)?(\\d+(?:\\.\\d+)?)", RegexOption.IGNORE_CASE)
            .find(text)
    val interestMatch =
        Regex("(?:al|interes|interés)\\s+(\\d+(?:\\.\\d+)?)\\s*(?:%|por ciento)", RegexOption.IGNORE_CASE)
            .find(text)
    val installmentsMatch =
        Regex("(?:en\\s+)?(\\d+)\\s+(?:cuotas|dias|días|pagos)", RegexOption.IGNORE_CASE)
            .find(text)

    val modality =
        when {
          text.contains("semanal", ignoreCase = true) -> "SEMANAL"
          text.contains("quincenal", ignoreCase = true) -> "QUINCENAL"
          text.contains("mensual", ignoreCase = true) -> "MENSUAL"
          text.contains("cada 5", ignoreCase = true) -> "CADA 5 DÍAS"
          else -> "DIARIO"
        }

    val extractedName =
        (nameMatch?.groupValues?.getOrNull(1)?.trim()
                ?: text.split(",").firstOrNull()?.trim()?.take(35))
            ?.uppercase()
            ?.ifBlank { "CLIENTE VOZ" } ?: "CLIENTE VOZ"
    val extractedId =
        idMatch?.groupValues?.getOrNull(1)
            ?: (10000000 + (System.currentTimeMillis() % 89999999)).toString()
    val extractedPhone = phoneMatch?.groupValues?.getOrNull(1) ?: "3000000000"
    val extractedAddress = addressMatch?.groupValues?.getOrNull(1)?.trim() ?: "Dirección dictada por voz"
    val capital = capitalMatch?.groupValues?.getOrNull(1)?.toDoubleOrNull() ?: 200.0
    val rate = interestMatch?.groupValues?.getOrNull(1)?.toDoubleOrNull() ?: 20.0
    val installments = (installmentsMatch?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 20).coerceAtLeast(1)

    val clientId =
        clientDao.insert(
            ClientEntity(
                name = extractedName,
                identification = extractedId,
                idType = if (text.contains("nit", ignoreCase = true)) "NIT" else "DNI",
                phone = extractedPhone,
                address = extractedAddress,
                groupName = "GENERAL",
                routeCode = routeCode,
                position = nextPosition,
                scheduledDate = todayString(),
                statusLabel = "Cobrar Hoy",
                isActive = true,
            )
        )

    val interest = capital * (rate / 100.0)
    val quota = ((capital + interest) / installments).let { (it * 100.0).roundToInt() / 100.0 }
    loanDao.insert(
        LoanEntity(
            clientId = clientId,
            code = "CR-${System.currentTimeMillis() % 10000}",
            modality = modality,
            interestRatePercent = rate,
            capitalInitial = capital,
            capitalRemaining = capital,
            interestRemaining = interest,
            moraRemaining = 0.0,
            installmentAmount = quota,
            totalInstallments = installments,
            paidInstallments = 0,
            overdueInstallments = 0,
            daysOverdue = 0,
            startDate = todayString(),
            nextDueDate = todayString(),
            note = "Creado por voz: $text",
        )
    )
    return Result.success(clientId)
  }

  private data class PaymentAllocation(
      val mora: Double,
      val interest: Double,
      val capital: Double,
  )

  private fun allocatePayment(
      loan: LoanEntity,
      amount: Double,
      criteria: String,
  ): PaymentAllocation {
    var rem = amount
    var appliedMora = 0.0
    var appliedInterest = 0.0
    var appliedCapital = 0.0

    fun payMora() {
      val pay = minOf(rem, loan.moraRemaining)
      appliedMora += pay
      rem -= pay
    }

    fun payInterest() {
      val pay = minOf(rem, loan.interestRemaining)
      appliedInterest += pay
      rem -= pay
    }

    fun payCapital() {
      val pay = minOf(rem, loan.capitalRemaining)
      appliedCapital += pay
      rem -= pay
    }

    when (criteria) {
      "Mora >Interes >Capital" -> {
        payMora()
        payInterest()
        payCapital()
      }
      "Interes >Capital" -> {
        payInterest()
        payCapital()
        payMora()
      }
      "Pagar Capital" -> {
        payCapital()
        payInterest()
        payMora()
      }
      "Pagar Intereses" -> {
        payInterest()
        payCapital()
        payMora()
      }
      "Pagar Mora" -> {
        payMora()
        payInterest()
        payCapital()
      }
      else -> {
        payMora()
        payInterest()
        payCapital()
      }
    }
    return PaymentAllocation(appliedMora, appliedInterest, appliedCapital)
  }
}

fun todayString(): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

fun addDaysToToday(days: Int): String {
  val cal = Calendar.getInstance()
  cal.add(Calendar.DAY_OF_YEAR, days)
  return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.time)
}

fun dayOfWeekName(offsetDays: Int): String {
  val cal = Calendar.getInstance()
  cal.add(Calendar.DAY_OF_YEAR, offsetDays)
  return when (cal.get(Calendar.DAY_OF_WEEK)) {
    Calendar.MONDAY -> "Lunes"
    Calendar.TUESDAY -> "Martes"
    Calendar.WEDNESDAY -> "Miércoles"
    Calendar.THURSDAY -> "Jueves"
    Calendar.FRIDAY -> "Viernes"
    Calendar.SATURDAY -> "Sábado"
    Calendar.SUNDAY -> "Domingo"
    else -> "Hoy"
  }
}

fun formatMoney(value: Double): String {
  val rounded = (value * 100.0).roundToInt() / 100.0
  return if (rounded % 1.0 == 0.0) {
    "$${rounded.toLong()}"
  } else {
    "$${String.format(Locale.US, "%.2f", rounded)}"
  }
}
