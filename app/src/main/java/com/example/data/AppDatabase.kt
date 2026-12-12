package com.example.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

@Database(
    entities =
        [
            AccountEntity::class,
            ClientEntity::class,
            ClientPhotoEntity::class,
            ClientReferenceEntity::class,
            LoanEntity::class,
            PaymentEntity::class,
            ClientNoteEntity::class,
            ProductEntity::class,
            SaleEntity::class,
            ExpenseEntity::class,
            RaffleEntity::class,
            MessageTemplateEntity::class,
            HolidayEntity::class,
            CapitalBaseEntity::class,
            CatalogMetaEntity::class,
            InventoryPurchaseEntity::class,
        ],
    version = 4,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
  abstract fun accountDao(): AccountDao

  abstract fun clientDao(): ClientDao

  abstract fun clientPhotoDao(): ClientPhotoDao

  abstract fun clientReferenceDao(): ClientReferenceDao

  abstract fun loanDao(): LoanDao

  abstract fun paymentDao(): PaymentDao

  abstract fun clientNoteDao(): ClientNoteDao

  abstract fun productDao(): ProductDao

  abstract fun saleDao(): SaleDao

  abstract fun expenseDao(): ExpenseDao

  abstract fun raffleDao(): RaffleDao

  abstract fun messageTemplateDao(): MessageTemplateDao

  abstract fun holidayDao(): HolidayDao

  abstract fun capitalBaseDao(): CapitalBaseDao

  abstract fun catalogMetaDao(): CatalogMetaDao

  abstract fun inventoryPurchaseDao(): InventoryPurchaseDao

  companion object {
    @Volatile private var INSTANCE: AppDatabase? = null

    fun getInstance(context: Context): AppDatabase {
      return INSTANCE
          ?: synchronized(this) {
            val instance =
                Room.databaseBuilder(
                        context.applicationContext,
                        AppDatabase::class.java,
                        "rutacobro_db",
                    )
                    .fallbackToDestructiveMigration(dropAllTables = true)
                    .build()
            INSTANCE = instance
            instance
          }
    }

    val colombiaHolidays2026 =
        listOf(
            "2026-01-01" to "Año Nuevo",
            "2026-01-12" to "Día de los Reyes Magos",
            "2026-03-23" to "Día de San José",
            "2026-04-02" to "Jueves Santo",
            "2026-04-03" to "Viernes Santo",
            "2026-05-01" to "Día del Trabajo",
            "2026-05-18" to "Ascensión del Señor",
            "2026-06-08" to "Corpus Christi",
            "2026-06-15" to "Sagrado Corazón de Jesús",
            "2026-06-29" to "San Pedro y San Pablo",
            "2026-07-20" to "Día de la Independencia",
            "2026-08-07" to "Batalla de Boyacá",
            "2026-08-17" to "Asunción de la Virgen",
            "2026-10-12" to "Día de la Raza",
            "2026-11-02" to "Todos los Santos",
            "2026-11-16" to "Independencia de Cartagena",
            "2026-12-08" to "Inmaculada Concepción",
            "2026-12-25" to "Navidad",
        )

    fun seedIfEmpty(db: AppDatabase) {
      CoroutineScope(Dispatchers.IO).launch {
        if (db.accountDao().count() == 0) {
          db.accountDao()
              .insert(
                  AccountEntity(
                      username = "cobrador",
                      password = "1234",
                      fullName = "Cobrador Principal",
                      routeCode = "RUTA-01",
                  )
              )
        }

        if (db.messageTemplateDao().count() == 0) {
          listOf(
                  MessageTemplateEntity(
                      title = "Hola.. Buenas Noches..",
                      body =
                          "Hola.. Buenas Noches.. {nombre}, le recordamos su estado de cuenta. Saldo total: {saldo}, Valor cuota: {cuota}. ¡Gracias!",
                  ),
                  MessageTemplateEntity(
                      title = "Hola.. Buenas Tardes..",
                      body =
                          "Hola.. Buenas Tardes.. {nombre}, le recordamos su cuota de hoy por {cuota}. Saldo pendiente: {saldo}. ¡Feliz tarde!",
                  ),
                  MessageTemplateEntity(
                      title = "Hola.. Buenas Días..",
                      body =
                          "Hola.. Buenas Días.. {nombre}, pasamos a saludarle y recordarle su abono de {cuota}. Saldo actual: {saldo}. ¡Buen día!",
                  ),
              )
              .forEach { db.messageTemplateDao().insert(it) }
        }

        if (db.holidayDao().count() == 0) {
          colombiaHolidays2026.forEach { (date, name) ->
            db.holidayDao().insert(HolidayEntity(date = date, name = name, isPreset = true))
          }
        }

        if (db.capitalBaseDao().count() == 0) {
          db.capitalBaseDao()
              .insert(
                  CapitalBaseEntity(
                      amount = 2500.0,
                      description = "Base inicial de ruta",
                      routeCode = "RUTA-01",
                      date = "2026-12-01",
                  )
              )
        }

        if (db.catalogMetaDao().count() == 0) {
          listOf(
                  CatalogMetaEntity(type = "MARCA", name = "Oster"),
                  CatalogMetaEntity(type = "MARCA", name = "Samurai"),
                  CatalogMetaEntity(type = "MARCA", name = "Genérica"),
                  CatalogMetaEntity(type = "CATEGORIA", name = "Electrodomésticos"),
                  CatalogMetaEntity(type = "CATEGORIA", name = "Hogar y Blancos"),
                  CatalogMetaEntity(type = "PROVEEDOR", name = "Distribuidora Central"),
                  CatalogMetaEntity(type = "PROVEEDOR", name = "Comercializadora del Sur"),
              )
              .forEach { db.catalogMetaDao().insert(it) }
        }

        if (db.productDao().count() == 0) {
          listOf(
                  ProductEntity(
                      code = "PROD-01",
                      name = "Licuadora Industrial",
                      price = 180.0,
                      stock = 12,
                      costPrice = 125.0,
                      brand = "Oster",
                      category = "Electrodomésticos",
                      supplier = "Distribuidora Central",
                  ),
                  ProductEntity(
                      code = "PROD-02",
                      name = "Juego de Sábanas King",
                      price = 95.0,
                      stock = 20,
                      costPrice = 60.0,
                      brand = "Genérica",
                      category = "Hogar y Blancos",
                      supplier = "Comercializadora del Sur",
                  ),
                  ProductEntity(
                      code = "PROD-03",
                      name = "Ventilador de Pie 18\"",
                      price = 130.0,
                      stock = 8,
                      costPrice = 90.0,
                      brand = "Samurai",
                      category = "Electrodomésticos",
                      supplier = "Distribuidora Central",
                  ),
                  ProductEntity(
                      code = "PROD-04",
                      name = "Plancha a Vapor",
                      price = 75.0,
                      stock = 15,
                      costPrice = 48.0,
                      brand = "Oster",
                      category = "Electrodomésticos",
                      supplier = "Distribuidora Central",
                  ),
                  ProductEntity(
                      code = "PROD-05",
                      name = "Olla Arrocera Digital",
                      price = 110.0,
                      stock = 10,
                      costPrice = 75.0,
                      brand = "Oster",
                      category = "Electrodomésticos",
                      supplier = "Comercializadora del Sur",
                  ),
              )
              .forEach { db.productDao().insert(it) }
        }

        if (db.raffleDao().count() == 0) {
          db.raffleDao()
              .insert(
                  RaffleEntity(
                      title = "Rifa Navideña Cartera",
                      ticketPrice = 10.0,
                      totalTickets = 100,
                      soldTickets = 24,
                      prize = "Canasta + Bono $200",
                      drawDate = "2026-12-24",
                  )
              )
        }

        if (db.clientDao().count() == 0) {
          val client1Id =
              db.clientDao()
                  .insert(
                      ClientEntity(
                          name = "CLIENTE DE PRUEBA",
                          identification = "1020304050",
                          idType = "DNI",
                          phone = "3001234567",
                          address = "Calle 12 # 45-67, Centro",
                          city = "Bogotá",
                          email = "cliente.prueba@correo.com",
                          company = "Tienda El Progreso",
                          groupName = "GENERAL",
                          loanLimit = 3,
                          routeCode = "RUTA-01",
                          position = 1,
                          collectionDays = "LUNES,MARTES,MIÉRCOLES,JUEVES,VIERNES,SÁBADO",
                          referencesText = "Laura Gómez - 3114567890 (Hermana)\nPedro Díaz - 3159876543 (Vecino)",
                          latitude = 4.60971,
                          longitude = -74.08175,
                          scheduledDate = "2026-12-11",
                          scheduledNote = "Pasar después de las 2:00 PM",
                          statusLabel = "Cobrar Hoy Viernes",
                          isActive = true,
                          isFavorite = true,
                      )
                  )
          db.clientReferenceDao()
              .insert(
                  ClientReferenceEntity(
                      clientId = client1Id,
                      name = "Laura Gómez (Hermana)",
                      phone = "3114567890",
                      address = "Calle 14 # 40-12",
                  )
              )
          db.clientReferenceDao()
              .insert(
                  ClientReferenceEntity(
                      clientId = client1Id,
                      name = "Pedro Díaz (Vecino)",
                      phone = "3159876543",
                      address = "Calle 12 # 45-69",
                  )
              )
          db.loanDao()
              .insert(
                  LoanEntity(
                      clientId = client1Id,
                      code = "CR-1001",
                      modality = "DIARIO",
                      interestRatePercent = 20.0,
                      capitalInitial = 200.0,
                      capitalRemaining = 200.0,
                      interestRemaining = 40.0,
                      moraRemaining = 0.0,
                      installmentAmount = 12.0,
                      totalInstallments = 20,
                      paidInstallments = 0,
                      overdueInstallments = 15,
                      daysOverdue = 15,
                      startDate = "2026-11-20",
                      nextDueDate = "2026-12-11",
                      note = "Préstamo inicial de prueba",
                      isSaleCredit = false,
                  )
              )
          db.clientNoteDao()
              .insert(
                  ClientNoteEntity(
                      clientId = client1Id,
                      content = "Cliente solicita cobro en horario de la tarde.",
                      date = "2026-12-10",
                  )
              )

          val client2Id =
              db.clientDao()
                  .insert(
                      ClientEntity(
                          name = "MARÍA FERNANDA LÓPEZ",
                          identification = "52849103",
                          idType = "DNI",
                          phone = "3125550198",
                          address = "Av. Bolívar 234, Local 4",
                          city = "Medellín",
                          email = "maria.lopez@correo.com",
                          company = "Salón Belleza MF",
                          groupName = "VIP",
                          loanLimit = 5,
                          routeCode = "RUTA-01",
                          position = 2,
                          collectionDays = "LUNES,MIÉRCOLES,VIERNES",
                          referencesText = "Carlos López - 3102223344 (Esposo)",
                          latitude = 4.61420,
                          longitude = -74.07250,
                          scheduledDate = "2026-12-11",
                          statusLabel = "Cobrar Hoy Viernes",
                          isActive = true,
                          isFavorite = false,
                          isRenewed = true,
                      )
                  )
          db.clientReferenceDao()
              .insert(
                  ClientReferenceEntity(
                      clientId = client2Id,
                      name = "Carlos López (Esposo)",
                      phone = "3102223344",
                      address = "Av. Bolívar 234",
                  )
              )
          val loan2Id =
              db.loanDao()
                  .insert(
                      LoanEntity(
                          clientId = client2Id,
                          code = "CR-1002",
                          modality = "SEMANAL",
                          interestRatePercent = 20.0,
                          capitalInitial = 500.0,
                          capitalRemaining = 350.0,
                          interestRemaining = 70.0,
                          moraRemaining = 0.0,
                          installmentAmount = 60.0,
                          totalInstallments = 10,
                          paidInstallments = 3,
                          overdueInstallments = 0,
                          daysOverdue = 0,
                          startDate = "2026-11-18",
                          nextDueDate = "2026-12-11",
                          note = "Puntual en los abonos semanales",
                          isSaleCredit = false,
                      )
                  )
          db.paymentDao()
              .insert(
                  PaymentEntity(
                      clientId = client2Id,
                      loanId = loan2Id,
                      date = "2026-12-04",
                      amount = 60.0,
                      paymentMethod = "Nequi",
                      paymentType = "Abono Normal",
                      criteria = "Mora >Interes >Capital",
                      note = "Pago cuota #3",
                      appliedInterest = 10.0,
                      appliedCapital = 50.0,
                      balanceAfter = 420.0,
                      isTemporary = false,
                  )
              )

          val client3Id =
              db.clientDao()
                  .insert(
                      ClientEntity(
                          name = "CARLOS ALBERTO RUIZ",
                          identification = "79441822",
                          idType = "NIT",
                          phone = "3187774512",
                          address = "Carrera 8 # 19-30, Mercado Sur",
                          city = "Cali",
                          email = "carlos.ruiz@correo.com",
                          company = "Abarrotes Don Carlos",
                          groupName = "MAYORISTA",
                          loanLimit = 4,
                          routeCode = "RUTA-02",
                          position = 3,
                          collectionDays = "MARTES,JUEVES,SÁBADO",
                          referencesText = "Ana Ruiz - 3201119988 (Hija)",
                          latitude = 4.60210,
                          longitude = -74.08840,
                          scheduledDate = "2026-12-12",
                          statusLabel = "Cobrar Mañana Sábado",
                          isActive = true,
                          isFavorite = false,
                      )
                  )
          db.clientReferenceDao()
              .insert(
                  ClientReferenceEntity(
                      clientId = client3Id,
                      name = "Ana Ruiz (Hija)",
                      phone = "3201119988",
                      address = "Carrera 8 # 19-30",
                  )
              )
          db.loanDao()
              .insert(
                  LoanEntity(
                      clientId = client3Id,
                      code = "CR-1003",
                      modality = "DIARIO",
                      interestRatePercent = 20.0,
                      capitalInitial = 300.0,
                      capitalRemaining = 240.0,
                      interestRemaining = 48.0,
                      moraRemaining = 12.0,
                      installmentAmount = 18.0,
                      totalInstallments = 20,
                      paidInstallments = 4,
                      overdueInstallments = 2,
                      daysOverdue = 2,
                      startDate = "2026-12-01",
                      nextDueDate = "2026-12-12",
                      note = "Atraso leve de 2 cuotas",
                      isSaleCredit = false,
                  )
              )
        }
      }
    }
  }
}
