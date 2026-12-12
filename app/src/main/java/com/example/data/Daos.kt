package com.example.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface AccountDao {
  @Query("SELECT * FROM accounts ORDER BY id ASC")
  fun observeAllAccounts(): Flow<List<AccountEntity>>

  @Query("SELECT * FROM accounts WHERE username = :username LIMIT 1")
  suspend fun findByUsername(username: String): AccountEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(account: AccountEntity): Long

  @Update
  suspend fun update(account: AccountEntity)

  @Query("DELETE FROM accounts WHERE id = :id")
  suspend fun deleteById(id: Long)

  @Query("SELECT COUNT(*) FROM accounts")
  suspend fun count(): Int
}

@Dao
interface ClientDao {
  @Query("SELECT * FROM clients ORDER BY position ASC, id ASC")
  fun observeAllClients(): Flow<List<ClientEntity>>

  @Query("SELECT * FROM clients ORDER BY position ASC, id ASC")
  suspend fun getAllClientsOnce(): List<ClientEntity>

  @Query("SELECT * FROM clients WHERE id = :id LIMIT 1")
  fun observeClientById(id: Long): Flow<ClientEntity?>

  @Query("SELECT * FROM clients WHERE id = :id LIMIT 1")
  suspend fun getClientById(id: Long): ClientEntity?

  @Query("SELECT * FROM clients WHERE identification = :identification")
  suspend fun findByIdentification(identification: String): List<ClientEntity>

  @Query("SELECT * FROM clients WHERE phone = :phone")
  suspend fun findByPhone(phone: String): List<ClientEntity>

  @Query("SELECT COUNT(*) FROM clients")
  suspend fun count(): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(client: ClientEntity): Long

  @Update
  suspend fun update(client: ClientEntity)

  @Update
  suspend fun updateAll(clients: List<ClientEntity>)

  @Query("DELETE FROM clients WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface ClientPhotoDao {
  @Query("SELECT * FROM client_photos WHERE clientId = :clientId ORDER BY createdAt DESC")
  fun observePhotosForClient(clientId: Long): Flow<List<ClientPhotoEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(photo: ClientPhotoEntity): Long

  @Query("DELETE FROM client_photos WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface ClientReferenceDao {
  @Query("SELECT * FROM client_references WHERE clientId = :clientId ORDER BY createdAt DESC")
  fun observeReferencesForClient(clientId: Long): Flow<List<ClientReferenceEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(reference: ClientReferenceEntity): Long

  @Query("DELETE FROM client_references WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface LoanDao {
  @Query("SELECT * FROM loans ORDER BY createdAt DESC")
  fun observeAllLoans(): Flow<List<LoanEntity>>

  @Query("SELECT * FROM loans ORDER BY createdAt DESC")
  suspend fun getAllLoansOnce(): List<LoanEntity>

  @Query("SELECT * FROM loans WHERE clientId = :clientId ORDER BY createdAt DESC")
  fun observeLoansForClient(clientId: Long): Flow<List<LoanEntity>>

  @Query("SELECT * FROM loans WHERE id = :loanId LIMIT 1")
  suspend fun getLoanById(loanId: Long): LoanEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(loan: LoanEntity): Long

  @Update
  suspend fun update(loan: LoanEntity)

  @Query("DELETE FROM loans WHERE id = :loanId")
  suspend fun deleteById(loanId: Long)
}

@Dao
interface PaymentDao {
  @Query("SELECT * FROM payments ORDER BY createdAt DESC")
  fun observeAllPayments(): Flow<List<PaymentEntity>>

  @Query("SELECT * FROM payments ORDER BY createdAt DESC")
  suspend fun getAllPaymentsOnce(): List<PaymentEntity>

  @Query("SELECT * FROM payments WHERE clientId = :clientId ORDER BY createdAt DESC")
  fun observePaymentsForClient(clientId: Long): Flow<List<PaymentEntity>>

  @Query("SELECT * FROM payments WHERE loanId = :loanId AND isTemporary = 0 ORDER BY createdAt DESC")
  fun observeConfirmedPaymentsForLoan(loanId: Long): Flow<List<PaymentEntity>>

  @Query("SELECT * FROM payments WHERE isTemporary = 1 ORDER BY createdAt DESC")
  fun observeTemporaryPayments(): Flow<List<PaymentEntity>>

  @Query("SELECT * FROM payments WHERE isTemporary = 1 ORDER BY createdAt ASC")
  suspend fun getTemporaryPaymentsOnce(): List<PaymentEntity>

  @Query("SELECT * FROM payments WHERE id = :id LIMIT 1")
  suspend fun getPaymentById(id: Long): PaymentEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(payment: PaymentEntity): Long

  @Update
  suspend fun update(payment: PaymentEntity)

  @Query("DELETE FROM payments WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface ClientNoteDao {
  @Query("SELECT * FROM client_notes ORDER BY createdAt DESC")
  fun observeAllNotes(): Flow<List<ClientNoteEntity>>

  @Query("SELECT * FROM client_notes WHERE clientId = :clientId ORDER BY createdAt DESC")
  fun observeNotesForClient(clientId: Long): Flow<List<ClientNoteEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(note: ClientNoteEntity): Long

  @Query("DELETE FROM client_notes WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface ProductDao {
  @Query("SELECT * FROM products ORDER BY name ASC")
  fun observeAllProducts(): Flow<List<ProductEntity>>

  @Query("SELECT * FROM products ORDER BY name ASC")
  suspend fun getAllProductsOnce(): List<ProductEntity>

  @Query("SELECT * FROM products WHERE id = :id LIMIT 1")
  suspend fun getById(id: Long): ProductEntity?

  @Query("SELECT COUNT(*) FROM products")
  suspend fun count(): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(product: ProductEntity): Long

  @Update
  suspend fun update(product: ProductEntity)

  @Query("DELETE FROM products WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface SaleDao {
  @Query("SELECT * FROM sales ORDER BY createdAt DESC")
  fun observeAllSales(): Flow<List<SaleEntity>>

  @Query("SELECT * FROM sales WHERE clientId = :clientId ORDER BY createdAt DESC")
  fun observeSalesForClient(clientId: Long): Flow<List<SaleEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(sale: SaleEntity): Long
}

@Dao
interface ExpenseDao {
  @Query("SELECT * FROM expenses ORDER BY createdAt DESC")
  fun observeAllExpenses(): Flow<List<ExpenseEntity>>

  @Query("SELECT * FROM expenses ORDER BY createdAt DESC")
  suspend fun getAllExpensesOnce(): List<ExpenseEntity>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(expense: ExpenseEntity): Long

  @Query("DELETE FROM expenses WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface RaffleDao {
  @Query("SELECT * FROM raffles ORDER BY createdAt DESC")
  fun observeAllRaffles(): Flow<List<RaffleEntity>>

  @Query("SELECT COUNT(*) FROM raffles")
  suspend fun count(): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(raffle: RaffleEntity): Long

  @Update
  suspend fun update(raffle: RaffleEntity)

  @Query("DELETE FROM raffles WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface MessageTemplateDao {
  @Query("SELECT * FROM message_templates ORDER BY id ASC")
  fun observeAllTemplates(): Flow<List<MessageTemplateEntity>>

  @Query("SELECT COUNT(*) FROM message_templates")
  suspend fun count(): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(template: MessageTemplateEntity): Long

  @Update
  suspend fun update(template: MessageTemplateEntity)

  @Query("DELETE FROM message_templates WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface HolidayDao {
  @Query("SELECT * FROM holidays ORDER BY date ASC")
  fun observeAllHolidays(): Flow<List<HolidayEntity>>

  @Query("SELECT COUNT(*) FROM holidays")
  suspend fun count(): Int

  @Query("SELECT * FROM holidays WHERE date = :date LIMIT 1")
  suspend fun findByDate(date: String): HolidayEntity?

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(holiday: HolidayEntity): Long

  @Query("DELETE FROM holidays WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface CapitalBaseDao {
  @Query("SELECT * FROM capital_bases ORDER BY createdAt DESC")
  fun observeAllBases(): Flow<List<CapitalBaseEntity>>

  @Query("SELECT COUNT(*) FROM capital_bases")
  suspend fun count(): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(base: CapitalBaseEntity): Long

  @Query("DELETE FROM capital_bases WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface CatalogMetaDao {
  @Query("SELECT * FROM catalog_meta ORDER BY type ASC, name ASC")
  fun observeAllMeta(): Flow<List<CatalogMetaEntity>>

  @Query("SELECT COUNT(*) FROM catalog_meta")
  suspend fun count(): Int

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(meta: CatalogMetaEntity): Long

  @Query("DELETE FROM catalog_meta WHERE id = :id")
  suspend fun deleteById(id: Long)
}

@Dao
interface InventoryPurchaseDao {
  @Query("SELECT * FROM inventory_purchases ORDER BY createdAt DESC")
  fun observeAllPurchases(): Flow<List<InventoryPurchaseEntity>>

  @Insert(onConflict = OnConflictStrategy.REPLACE)
  suspend fun insert(purchase: InventoryPurchaseEntity): Long
}
