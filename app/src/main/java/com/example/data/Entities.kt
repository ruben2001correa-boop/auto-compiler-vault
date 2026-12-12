package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "accounts")
data class AccountEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val username: String,
    val password: String,
    val fullName: String,
    val routeCode: String = "RUTA-01",
    val canRegisterPayments: Boolean = true,
    val canChangePaymentDate: Boolean = true,
    val canRegisterLoans: Boolean = true,
    val canDeleteLoans: Boolean = true,
    val canModifyClients: Boolean = true,
    val canViewCash: Boolean = true,
    val canCreateClients: Boolean = true,
    val canDeleteClients: Boolean = true,
)

@Entity(tableName = "clients")
data class ClientEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val identification: String,
    val idType: String = "DNI",
    val phone: String,
    val address: String,
    val city: String = "",
    val email: String = "",
    val company: String = "",
    val groupName: String = "GENERAL",
    val loanLimit: Int = 3,
    val routeCode: String = "RUTA-01",
    val position: Int = 1,
    val collectionDays: String = "LUNES,MARTES,MIÉRCOLES,JUEVES,VIERNES,SÁBADO",
    val referencesText: String = "",
    val photoUris: String = "",
    val latitude: Double? = null,
    val longitude: Double? = null,
    val scheduledDate: String? = null,
    val scheduledNote: String? = null,
    val statusLabel: String = "Cobrar Hoy Viernes",
    val isActive: Boolean = true,
    val isFavorite: Boolean = false,
    val isHidden: Boolean = false,
    val isRenewed: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "client_photos")
data class ClientPhotoEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val uri: String,
    val description: String = "",
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "client_references")
data class ClientReferenceEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val name: String,
    val phone: String,
    val address: String = "",
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "loans")
data class LoanEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val code: String,
    val modality: String = "DIARIO",
    val interestRatePercent: Double = 20.0,
    val capitalInitial: Double,
    val capitalRemaining: Double,
    val interestRemaining: Double,
    val moraRemaining: Double = 0.0,
    val installmentAmount: Double,
    val totalInstallments: Int,
    val paidInstallments: Int = 0,
    val overdueInstallments: Int = 0,
    val daysOverdue: Int = 0,
    val startDate: String,
    val nextDueDate: String,
    val note: String = "",
    val isSaleCredit: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
) {
  val totalBalance: Double
    get() = (capitalRemaining + interestRemaining + moraRemaining).coerceAtLeast(0.0)
}

@Entity(tableName = "payments")
data class PaymentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val loanId: Long,
    val date: String,
    val amount: Double,
    val paymentMethod: String,
    val paymentType: String,
    val criteria: String,
    val includeArrears: Boolean = false,
    val note: String = "",
    val appliedMora: Double = 0.0,
    val appliedInterest: Double = 0.0,
    val appliedCapital: Double = 0.0,
    val balanceAfter: Double = 0.0,
    val isTemporary: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "client_notes")
data class ClientNoteEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val content: String,
    val date: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "products")
data class ProductEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val code: String,
    val name: String,
    val price: Double,
    val stock: Int = 10,
    val costPrice: Double = 0.0,
    val brand: String = "Genérica",
    val category: String = "Hogar",
    val supplier: String = "Distribuidora Central",
)

@Entity(tableName = "sales")
data class SaleEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val clientId: Long,
    val loanId: Long? = null,
    val date: String,
    val saleType: String,
    val periodicity: String,
    val installments: Int,
    val phone: String,
    val internalCode: String,
    val note: String,
    val subtotal: Double,
    val additional: Double,
    val discount: Double,
    val tax: Double,
    val total: Double,
    val itemsSummary: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "expenses")
data class ExpenseEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val description: String,
    val amount: Double,
    val category: String = "Operativo",
    val date: String,
    val photoUri: String = "",
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "raffles")
data class RaffleEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val ticketPrice: Double,
    val totalTickets: Int,
    val soldTickets: Int = 0,
    val prize: String,
    val drawDate: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "message_templates")
data class MessageTemplateEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val body: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "holidays")
data class HolidayEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val date: String,
    val name: String,
    val isPreset: Boolean = false,
)

@Entity(tableName = "capital_bases")
data class CapitalBaseEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val amount: Double,
    val description: String,
    val routeCode: String = "RUTA-01",
    val date: String,
    val createdAt: Long = System.currentTimeMillis(),
)

@Entity(tableName = "catalog_meta")
data class CatalogMetaEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val type: String, // MARCA, CATEGORIA, PROVEEDOR
    val name: String,
)

@Entity(tableName = "inventory_purchases")
data class InventoryPurchaseEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val productId: Long,
    val productName: String,
    val supplier: String,
    val quantity: Int,
    val unitCost: Double,
    val totalCost: Double,
    val date: String,
    val note: String = "",
    val createdAt: Long = System.currentTimeMillis(),
)
