package com.example.ui.modals

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.CatalogMetaEntity
import com.example.data.ClientWithLoans
import com.example.data.InventoryPurchaseEntity
import com.example.data.ProductEntity
import com.example.data.SaleEntity
import com.example.data.formatMoney
import com.example.ui.theme.AccentAmber
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground

@Composable
fun ProductCatalogAndRestockDialog(
    initialTab: Int = 0, // 0=Productos, 1=Registrar Producto, 2=Agregar Existencias
    products: List<ProductEntity>,
    catalogMeta: List<CatalogMetaEntity>,
    onAddProduct: (
        code: String,
        name: String,
        price: Double,
        stock: Int,
        costPrice: Double,
        brand: String,
        category: String,
        supplier: String,
    ) -> Unit,
    onRestockProduct: (productId: Long, qty: Int) -> Unit,
    onDeleteProduct: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var selectedTab by remember { mutableIntStateOf(initialTab) }
  val brands = catalogMeta.filter { it.type == "MARCA" }.map { it.name }.ifEmpty { listOf("Genérica") }
  val categories = catalogMeta.filter { it.type == "CATEGORIA" }.map { it.name }.ifEmpty { listOf("General") }
  val suppliers = catalogMeta.filter { it.type == "PROVEEDOR" }.map { it.name }.ifEmpty { listOf("Proveedor Principal") }

  var code by remember { mutableStateOf("") }
  var name by remember { mutableStateOf("") }
  var price by remember { mutableStateOf("") }
  var costPrice by remember { mutableStateOf("") }
  var stock by remember { mutableStateOf("10") }
  var brand by remember { mutableStateOf(brands.first()) }
  var category by remember { mutableStateOf(categories.first()) }
  var supplier by remember { mutableStateOf(suppliers.first()) }

  var selectedRestockProd by remember { mutableStateOf(products.firstOrNull()) }
  var restockQty by remember { mutableStateOf("5") }
  var showRestockDropdown by remember { mutableStateOf(false) }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Inventory, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Inventario de Productos", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf(0 to "Productos", 1 to "+ Nuevo", 2 to "+ Stock").forEach { (idx, lbl) ->
              val sel = selectedTab == idx
              Surface(
                  onClick = { selectedTab = idx },
                  shape = RoundedCornerShape(6.dp),
                  color = if (sel) CrimsonRed else SoftGrayBackground,
                  border = BorderStroke(1.dp, if (sel) CrimsonRed else CardBorderGray),
                  modifier = Modifier.weight(1f),
              ) {
                Text(
                    text = lbl,
                    color = if (sel) PureWhite else InkBlack,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
                )
              }
            }
          }

          when (selectedTab) {
            0 -> {
              LazyColumn(modifier = Modifier.fillMaxWidth().height(260.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                items(products, key = { it.id }) { p ->
                  Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
                    Row(modifier = Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                      Column(modifier = Modifier.weight(1f)) {
                        Text(p.name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                        Text("${p.code} • ${p.brand} • ${p.category}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                        Text("Precio: ${formatMoney(p.price)} • Stock: ${p.stock}", style = MaterialTheme.typography.labelSmall, color = AccentGreen, fontWeight = FontWeight.Bold)
                      }
                      IconButton(onClick = { onDeleteProduct(p.id) }) {
                        Icon(Icons.Default.Delete, contentDescription = "Eliminar producto", tint = CrimsonRed)
                      }
                    }
                  }
                }
              }
            }
            1 -> {
              Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                  OutlinedTextField(value = code, onValueChange = { code = it }, label = { Text("Código") }, singleLine = true, modifier = Modifier.weight(1f))
                  OutlinedTextField(value = stock, onValueChange = { stock = it }, label = { Text("Stock") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nombre del producto") }, singleLine = true, modifier = Modifier.fillMaxWidth().testTag("new_product_name"))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                  OutlinedTextField(value = price, onValueChange = { price = it }, label = { Text("Precio Venta") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
                  OutlinedTextField(value = costPrice, onValueChange = { costPrice = it }, label = { Text("Costo") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
                }
                SimpleMetaPickerRow("Marca", brand, brands) { brand = it }
                SimpleMetaPickerRow("Categoría", category, categories) { category = it }
                SimpleMetaPickerRow("Proveedor", supplier, suppliers) { supplier = it }

                Button(
                    onClick = {
                      val p = price.toDoubleOrNull() ?: 0.0
                      val c = costPrice.toDoubleOrNull() ?: 0.0
                      val s = stock.toIntOrNull() ?: 10
                      if (name.isNotBlank() && p > 0) {
                        onAddProduct(code, name, p, s, c, brand, category, supplier)
                        code = ""
                        name = ""
                        price = ""
                        costPrice = ""
                        selectedTab = 0
                      }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
                    modifier = Modifier.fillMaxWidth().testTag("save_new_product_button"),
                ) {
                  Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                  Spacer(Modifier.width(4.dp))
                  Text("Registrar Producto")
                }
              }
            }
            2 -> {
              Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(modifier = Modifier.fillMaxWidth()) {
                  OutlinedButton(
                      onClick = { showRestockDropdown = true },
                      modifier = Modifier.fillMaxWidth(),
                  ) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                      Text(selectedRestockProd?.let { "${it.name} (Stock: ${it.stock})" } ?: "Seleccionar producto", color = InkBlack)
                      Icon(Icons.Default.ArrowDropDown, contentDescription = null)
                    }
                  }
                  DropdownMenu(expanded = showRestockDropdown, onDismissRequest = { showRestockDropdown = false }) {
                    products.forEach { prod ->
                      DropdownMenuItem(
                          text = { Text("${prod.name} (Actual: ${prod.stock})") },
                          onClick = {
                            selectedRestockProd = prod
                            showRestockDropdown = false
                          },
                      )
                    }
                  }
                }
                OutlinedTextField(
                    value = restockQty,
                    onValueChange = { restockQty = it },
                    label = { Text("Cantidad a sumar") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("restock_qty_input"),
                )
                Button(
                    onClick = {
                      val prod = selectedRestockProd
                      val qty = restockQty.toIntOrNull() ?: 0
                      if (prod != null && qty > 0) {
                        onRestockProduct(prod.id, qty)
                        selectedTab = 0
                      }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
                    modifier = Modifier.fillMaxWidth().testTag("confirm_restock_button"),
                ) {
                  Icon(Icons.Default.Sync, contentDescription = null, modifier = Modifier.size(16.dp))
                  Spacer(Modifier.width(6.dp))
                  Text("Agregar Existencias")
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
private fun SimpleMetaPickerRow(
    label: String,
    selected: String,
    options: List<String>,
    onSelect: (String) -> Unit,
) {
  var expanded by remember { mutableStateOf(false) }
  Box(modifier = Modifier.fillMaxWidth()) {
    OutlinedButton(onClick = { expanded = true }, modifier = Modifier.fillMaxWidth()) {
      Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        Text("$label: $selected", color = InkBlack, style = MaterialTheme.typography.bodySmall)
        Icon(Icons.Default.ArrowDropDown, contentDescription = null)
      }
    }
    DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
      options.forEach { opt ->
        DropdownMenuItem(
            text = { Text(opt) },
            onClick = {
              onSelect(opt)
              expanded = false
            },
        )
      }
    }
  }
}

@Composable
fun CatalogMetaCrudDialog(
    metaType: String, // "MARCA", "CATEGORIA", "PROVEEDOR"
    title: String,
    items: List<CatalogMetaEntity>,
    onAdd: (type: String, name: String) -> Unit,
    onDelete: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var name by remember { mutableStateOf("") }
  val filtered = items.filter { it.type == metaType }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text(title, fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Nueva $title") }, singleLine = true, modifier = Modifier.weight(1f))
            Button(
                onClick = {
                  if (name.isNotBlank()) {
                    onAdd(metaType, name)
                    name = ""
                  }
                },
                colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
            ) {
              Text("Agregar")
            }
          }
          LazyColumn(modifier = Modifier.fillMaxWidth().height(200.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items(filtered, key = { it.id }) { m ->
              Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                  Text(m.name, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                  IconButton(onClick = { onDelete(m.id) }) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar", tint = CrimsonRed)
                  }
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun PurchaseDialog(
    products: List<ProductEntity>,
    catalogMeta: List<CatalogMetaEntity>,
    purchases: List<InventoryPurchaseEntity>,
    onRegisterPurchase: (
        productId: Long,
        supplier: String,
        quantity: Int,
        unitCost: Double,
        note: String,
    ) -> Unit,
    onDismiss: () -> Unit,
) {
  val suppliers = catalogMeta.filter { it.type == "PROVEEDOR" }.map { it.name }.ifEmpty { listOf("Distribuidora Central") }
  var selectedProduct by remember { mutableStateOf(products.firstOrNull()) }
  var showProdMenu by remember { mutableStateOf(false) }
  var supplier by remember { mutableStateOf(suppliers.first()) }
  var qtyText by remember { mutableStateOf("5") }
  var costText by remember { mutableStateOf(selectedProduct?.costPrice?.toString() ?: "50") }
  var note by remember { mutableStateOf("") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.ShoppingBag, contentDescription = null, tint = AccentBlue)
          Spacer(Modifier.width(8.dp))
          Text("Compra a Proveedor", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Box(modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(onClick = { showProdMenu = true }, modifier = Modifier.fillMaxWidth()) {
              Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(selectedProduct?.name ?: "Seleccionar Producto", color = InkBlack)
                Icon(Icons.Default.ArrowDropDown, contentDescription = null)
              }
            }
            DropdownMenu(expanded = showProdMenu, onDismissRequest = { showProdMenu = false }) {
              products.forEach { prod ->
                DropdownMenuItem(
                    text = { Text("${prod.name} (Stock: ${prod.stock})") },
                    onClick = {
                      selectedProduct = prod
                      costText = prod.costPrice.toString()
                      showProdMenu = false
                    },
                )
              }
            }
          }
          SimpleMetaPickerRow("Proveedor", supplier, suppliers) { supplier = it }
          Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedTextField(value = qtyText, onValueChange = { qtyText = it }, label = { Text("Cantidad") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
            OutlinedTextField(value = costText, onValueChange = { costText = it }, label = { Text("Costo Unit.") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
          }
          OutlinedTextField(value = note, onValueChange = { note = it }, label = { Text("Nota / Factura") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          Button(
              onClick = {
                val prod = selectedProduct ?: return@Button
                val qty = qtyText.toIntOrNull() ?: 0
                val cost = costText.toDoubleOrNull() ?: 0.0
                if (qty > 0) {
                  onRegisterPurchase(prod.id, supplier, qty, cost, note)
                  note = ""
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
              modifier = Modifier.fillMaxWidth().testTag("register_purchase_button"),
          ) {
            Icon(Icons.Default.LocalShipping, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Registrar Compra (+Stock)")
          }

          HorizontalDivider(color = DividerGray)
          LazyColumn(modifier = Modifier.fillMaxWidth().height(120.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            items(purchases, key = { it.id }) { p ->
              Card(colors = CardDefaults.cardColors(containerColor = SoftGrayBackground), border = BorderStroke(1.dp, DividerGray), modifier = Modifier.fillMaxWidth()) {
                Row(modifier = Modifier.fillMaxWidth().padding(8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                  Column(modifier = Modifier.weight(1f)) {
                    Text("${p.quantity}x ${p.productName}", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                    Text("${p.date} • ${p.supplier}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                  Text(formatMoney(p.totalCost), fontWeight = FontWeight.Bold, color = CrimsonRed)
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun SoldProductsAndSalesReportDialog(
    soldProductsMode: Boolean,
    sales: List<SaleEntity>,
    clients: List<ClientWithLoans>,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val clientMap = remember(clients) { clients.associateBy { it.client.id } }

  val aggregatedProducts =
      remember(sales) {
        val qtyMap = mutableMapOf<String, Int>()
        val salesCountMap = mutableMapOf<String, Int>()
        val itemRegex = Regex("(\\d+)x\\s+([^(]+)")
        sales.forEach { s ->
          s.itemsSummary.split(";").forEach { part ->
            val match = itemRegex.find(part.trim())
            if (match != null) {
              val q = match.groupValues[1].toIntOrNull() ?: 1
              val pName = match.groupValues[2].trim()
              qtyMap[pName] = (qtyMap[pName] ?: 0) + q
              salesCountMap[pName] = (salesCountMap[pName] ?: 0) + 1
            }
          }
        }
        qtyMap.entries
            .map { Triple(it.key, it.value, salesCountMap[it.key] ?: 1) }
            .sortedByDescending { it.second }
      }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Text(
            text = if (soldProductsMode) "Productos Vendidos" else "Historial de Ventas",
            fontWeight = FontWeight.Bold,
            color = CrimsonRed,
        )
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
              text = "Total Ventas: ${sales.size} • Monto: ${formatMoney(sales.sumOf { it.total })}",
              fontWeight = FontWeight.Bold,
              color = AccentGreen,
              style = MaterialTheme.typography.bodySmall,
          )
          if (sales.isEmpty()) {
            Text("Aún no se han registrado ventas.", color = SlateGray)
          } else if (soldProductsMode && aggregatedProducts.isNotEmpty()) {
            LazyColumn(modifier = Modifier.fillMaxWidth().height(260.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              items(aggregatedProducts, key = { it.first }) { (prodName, totalQty, saleCount) ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                    border = BorderStroke(1.dp, CardBorderGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Row(
                      modifier = Modifier.fillMaxWidth().padding(10.dp),
                      horizontalArrangement = Arrangement.SpaceBetween,
                      verticalAlignment = Alignment.CenterVertically,
                  ) {
                    Column(modifier = Modifier.weight(1f)) {
                      Text(prodName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                      Text("En $saleCount venta(s)", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                    }
                    Text("$totalQty uds.", fontWeight = FontWeight.ExtraBold, color = AccentBlue)
                  }
                }
              }
            }
          } else {
            LazyColumn(modifier = Modifier.fillMaxWidth().height(260.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              items(sales, key = { it.id }) { s ->
                val cName = clientMap[s.clientId]?.client?.name ?: "Cliente #${s.clientId}"
                Card(
                    onClick = {
                      onDismiss()
                      onOpenClient(s.clientId)
                    },
                    colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                    border = BorderStroke(1.dp, CardBorderGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Column(modifier = Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                      Text("$cName (${s.saleType})", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                      Text(formatMoney(s.total), fontWeight = FontWeight.ExtraBold, color = CrimsonRed)
                    }
                    Text("${s.date} • ${s.itemsSummary}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                  }
                }
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}
