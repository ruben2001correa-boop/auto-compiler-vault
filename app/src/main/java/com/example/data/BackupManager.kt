package com.example.data

import org.json.JSONArray
import org.json.JSONObject

object BackupManager {
  suspend fun exportJson(db: AppDatabase): String {
    val root = JSONObject()
    root.put("version", 4)
    root.put("exportedAt", System.currentTimeMillis())

    val clientsArr = JSONArray()
    db.clientDao().getAllClientsOnce().forEach { c ->
      clientsArr.put(
          JSONObject().apply {
            put("id", c.id)
            put("name", c.name)
            put("identification", c.identification)
            put("idType", c.idType)
            put("phone", c.phone)
            put("address", c.address)
            put("city", c.city)
            put("email", c.email)
            put("company", c.company)
            put("groupName", c.groupName)
            put("loanLimit", c.loanLimit)
            put("routeCode", c.routeCode)
            put("position", c.position)
            put("collectionDays", c.collectionDays)
            put("statusLabel", c.statusLabel)
            put("isActive", c.isActive)
            put("isFavorite", c.isFavorite)
            put("isHidden", c.isHidden)
            put("isRenewed", c.isRenewed)
          }
      )
    }
    root.put("clients", clientsArr)

    val loansArr = JSONArray()
    db.loanDao().getAllLoansOnce().forEach { l ->
      loansArr.put(
          JSONObject().apply {
            put("id", l.id)
            put("clientId", l.clientId)
            put("code", l.code)
            put("modality", l.modality)
            put("interestRatePercent", l.interestRatePercent)
            put("capitalInitial", l.capitalInitial)
            put("capitalRemaining", l.capitalRemaining)
            put("interestRemaining", l.interestRemaining)
            put("moraRemaining", l.moraRemaining)
            put("installmentAmount", l.installmentAmount)
            put("totalInstallments", l.totalInstallments)
            put("paidInstallments", l.paidInstallments)
            put("overdueInstallments", l.overdueInstallments)
            put("daysOverdue", l.daysOverdue)
            put("startDate", l.startDate)
            put("nextDueDate", l.nextDueDate)
            put("note", l.note)
            put("isSaleCredit", l.isSaleCredit)
          }
      )
    }
    root.put("loans", loansArr)

    val paymentsArr = JSONArray()
    db.paymentDao().getAllPaymentsOnce().forEach { p ->
      paymentsArr.put(
          JSONObject().apply {
            put("clientId", p.clientId)
            put("loanId", p.loanId)
            put("date", p.date)
            put("amount", p.amount)
            put("paymentMethod", p.paymentMethod)
            put("paymentType", p.paymentType)
            put("criteria", p.criteria)
            put("includeArrears", p.includeArrears)
            put("note", p.note)
            put("appliedMora", p.appliedMora)
            put("appliedInterest", p.appliedInterest)
            put("appliedCapital", p.appliedCapital)
            put("balanceAfter", p.balanceAfter)
            put("isTemporary", p.isTemporary)
          }
      )
    }
    root.put("payments", paymentsArr)

    val productsArr = JSONArray()
    db.productDao().getAllProductsOnce().forEach { pr ->
      productsArr.put(
          JSONObject().apply {
            put("code", pr.code)
            put("name", pr.name)
            put("price", pr.price)
            put("stock", pr.stock)
            put("costPrice", pr.costPrice)
            put("brand", pr.brand)
            put("category", pr.category)
            put("supplier", pr.supplier)
          }
      )
    }
    root.put("products", productsArr)

    val expensesArr = JSONArray()
    db.expenseDao().getAllExpensesOnce().forEach { ex ->
      expensesArr.put(
          JSONObject().apply {
            put("description", ex.description)
            put("amount", ex.amount)
            put("category", ex.category)
            put("date", ex.date)
          }
      )
    }
    root.put("expenses", expensesArr)

    return root.toString(2)
  }

  suspend fun restoreJson(db: AppDatabase, jsonString: String): Result<String> {
    return try {
      val root = JSONObject(jsonString)
      val clientsArr = root.optJSONArray("clients") ?: JSONArray()
      val loansArr = root.optJSONArray("loans") ?: JSONArray()
      val paymentsArr = root.optJSONArray("payments") ?: JSONArray()
      val productsArr = root.optJSONArray("products") ?: JSONArray()
      val expensesArr = root.optJSONArray("expenses") ?: JSONArray()

      val existingClients = db.clientDao().getAllClientsOnce()
      val clientIdMap = mutableMapOf<Long, Long>()

      for (i in 0 until clientsArr.length()) {
        val obj = clientsArr.getJSONObject(i)
        val oldId = obj.optLong("id", 0L)
        val identification = obj.optString("identification", "")
        val already =
            existingClients.firstOrNull {
              it.identification.isNotBlank() && it.identification == identification
            }
        if (already != null) {
          clientIdMap[oldId] = already.id
        } else {
          val newId =
              db.clientDao()
                  .insert(
                      ClientEntity(
                          name = obj.optString("name", "CLIENTE"),
                          identification = identification,
                          idType = obj.optString("idType", "DNI"),
                          phone = obj.optString("phone", ""),
                          address = obj.optString("address", ""),
                          city = obj.optString("city", ""),
                          email = obj.optString("email", ""),
                          company = obj.optString("company", ""),
                          groupName = obj.optString("groupName", "GENERAL"),
                          loanLimit = obj.optInt("loanLimit", 3),
                          routeCode = obj.optString("routeCode", "RUTA-01"),
                          position = obj.optInt("position", existingClients.size + i + 1),
                          collectionDays = obj.optString("collectionDays", "LUNES,MARTES,MIÉRCOLES,JUEVES,VIERNES,SÁBADO"),
                          statusLabel = obj.optString("statusLabel", "Cobrar Hoy"),
                          isActive = obj.optBoolean("isActive", true),
                          isFavorite = obj.optBoolean("isFavorite", false),
                          isHidden = obj.optBoolean("isHidden", false),
                          isRenewed = obj.optBoolean("isRenewed", false),
                      )
                  )
          clientIdMap[oldId] = newId
        }
      }

      val existingLoans = db.loanDao().getAllLoansOnce()
      val loanIdMap = mutableMapOf<Long, Long>()
      for (i in 0 until loansArr.length()) {
        val obj = loansArr.getJSONObject(i)
        val oldLoanId = obj.optLong("id", 0L)
        val mappedClientId = clientIdMap[obj.optLong("clientId", 0L)] ?: continue
        val code = obj.optString("code", "CR-BK-$i")
        val existingLoan = existingLoans.firstOrNull { it.code == code && it.clientId == mappedClientId }
        if (existingLoan != null) {
          loanIdMap[oldLoanId] = existingLoan.id
        } else {
          val newLoanId =
              db.loanDao()
                  .insert(
                      LoanEntity(
                          clientId = mappedClientId,
                          code = code,
                          modality = obj.optString("modality", "DIARIO"),
                          interestRatePercent = obj.optDouble("interestRatePercent", 20.0),
                          capitalInitial = obj.optDouble("capitalInitial", 0.0),
                          capitalRemaining = obj.optDouble("capitalRemaining", 0.0),
                          interestRemaining = obj.optDouble("interestRemaining", 0.0),
                          moraRemaining = obj.optDouble("moraRemaining", 0.0),
                          installmentAmount = obj.optDouble("installmentAmount", 0.0),
                          totalInstallments = obj.optInt("totalInstallments", 20),
                          paidInstallments = obj.optInt("paidInstallments", 0),
                          overdueInstallments = obj.optInt("overdueInstallments", 0),
                          daysOverdue = obj.optInt("daysOverdue", 0),
                          startDate = obj.optString("startDate", todayString()),
                          nextDueDate = obj.optString("nextDueDate", todayString()),
                          note = obj.optString("note", ""),
                          isSaleCredit = obj.optBoolean("isSaleCredit", false),
                      )
                  )
          loanIdMap[oldLoanId] = newLoanId
        }
      }

      var restoredPayments = 0
      for (i in 0 until paymentsArr.length()) {
        val obj = paymentsArr.getJSONObject(i)
        val cId = clientIdMap[obj.optLong("clientId", 0L)] ?: continue
        val lId = loanIdMap[obj.optLong("loanId", 0L)] ?: continue
        db.paymentDao()
            .insert(
                PaymentEntity(
                    clientId = cId,
                    loanId = lId,
                    date = obj.optString("date", todayString()),
                    amount = obj.optDouble("amount", 0.0),
                    paymentMethod = obj.optString("paymentMethod", "Efectivo"),
                    paymentType = obj.optString("paymentType", "Abono Normal"),
                    criteria = obj.optString("criteria", "Mora >Interes >Capital"),
                    includeArrears = obj.optBoolean("includeArrears", false),
                    note = obj.optString("note", "Restaurado"),
                    appliedMora = obj.optDouble("appliedMora", 0.0),
                    appliedInterest = obj.optDouble("appliedInterest", 0.0),
                    appliedCapital = obj.optDouble("appliedCapital", 0.0),
                    balanceAfter = obj.optDouble("balanceAfter", 0.0),
                    isTemporary = obj.optBoolean("isTemporary", false),
                )
            )
        restoredPayments++
      }

      val existingProds = db.productDao().getAllProductsOnce().map { it.code }.toSet()
      var restoredProds = 0
      for (i in 0 until productsArr.length()) {
        val obj = productsArr.getJSONObject(i)
        val code = obj.optString("code", "PR-$i")
        if (!existingProds.contains(code)) {
          db.productDao()
              .insert(
                  ProductEntity(
                      code = code,
                      name = obj.optString("name", "Producto"),
                      price = obj.optDouble("price", 0.0),
                      stock = obj.optInt("stock", 0),
                      costPrice = obj.optDouble("costPrice", 0.0),
                      brand = obj.optString("brand", "Genérica"),
                      category = obj.optString("category", "General"),
                      supplier = obj.optString("supplier", "Proveedor"),
                  )
              )
          restoredProds++
        }
      }

      for (i in 0 until expensesArr.length()) {
        val obj = expensesArr.getJSONObject(i)
        db.expenseDao()
            .insert(
                ExpenseEntity(
                    description = obj.optString("description", "Gasto"),
                    amount = obj.optDouble("amount", 0.0),
                    category = obj.optString("category", "Operativo"),
                    date = obj.optString("date", todayString()),
                )
            )
      }

      Result.success(
          "Copia restaurada: ${clientsArr.length()} clientes, ${loansArr.length()} préstamos, $restoredPayments pagos y $restoredProds productos."
      )
    } catch (e: Exception) {
      Result.failure(IllegalArgumentException("JSON inválido: ${e.message ?: "formato incorrecto"}"))
    }
  }
}
