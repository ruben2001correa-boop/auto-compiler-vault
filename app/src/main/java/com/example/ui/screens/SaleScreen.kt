package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AddShoppingCart
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.ClientEntity
import com.example.data.ProductEntity
import com.example.data.SaleCartItem
import com.example.data.formatMoney
import com.example.data.todayString
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SaleScreen(
    client: ClientEntity?,
    products: List<ProductEntity>,
    onBack: () -> Unit,
    onSaveSale: (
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
    ) -> Unit,
) {
  val periodicities =
      listOf(
          "DIARIO",
          "CADA 5 DÍAS",
          "2 MESES",
          "3 MESES",
          "4 MESES",
          "5 MESES",
          "6 MESES",
          "7 MESES",
          "8 MESES",
          "9 MESES",
          "10 MESES",
          "11 MESES",
          "12 MESES",
      )

  var date by remember { mutableStateOf(todayString()) }
  var saleType by remember { mutableStateOf("CREDITO") }
  var periodicity by remember { mutableStateOf("DIARIO") }
  var installmentsText by remember { mutableStateOf("20") }
  var phone by remember(client) { mutableStateOf(client?.phone ?: "") }
  var internalCode by remember { mutableStateOf("VTA-${System.currentTimeMillis() % 1000}") }
  var note by remember { mutableStateOf("") }

  var productName by remember(products) {
    mutableStateOf(products.firstOrNull()?.name ?: "Producto General")
  }
  var quantityText by remember { mutableStateOf("1") }
  var unitValueText by remember(products) {
    mutableStateOf(products.firstOrNull()?.price?.toInt()?.toString() ?: "100")
  }
  var cartItems by remember { mutableStateOf<List<SaleCartItem>>(emptyList()) }

  var additionalText by remember { mutableStateOf("0") }
  var discountText by remember { mutableStateOf("0") }
  var taxText by remember { mutableStateOf("0") }

  var showPeriodicityMenu by remember { mutableStateOf(false) }
  var showProductMenu by remember { mutableStateOf(false) }
  var errorMsg by remember { mutableStateOf<String?>(null) }

  val currentSubtotal = cartItems.sumOf { it.subtotal }
  val additional = additionalText.toDoubleOrNull() ?: 0.0
  val discount = discountText.toDoubleOrNull() ?: 0.0
  val tax = taxText.toDoubleOrNull() ?: 0.0
  val total = (currentSubtotal + additional - discount + tax).coerceAtLeast(0.0)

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
                ),
            navigationIcon = {
              IconButton(onClick = onBack, modifier = Modifier.testTag("sale_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back_desc))
              }
            },
            title = {
              Column {
                Text("Registrar Venta", fontWeight = FontWeight.Bold)
                Text(
                    text = client?.name ?: "Cliente",
                    style = MaterialTheme.typography.labelSmall,
                    color = PureWhite.copy(alpha = 0.9f),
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
      Column(
          modifier =
              Modifier.widthIn(max = 600.dp)
                  .fillMaxSize()
                  .verticalScroll(rememberScrollState())
                  .padding(16.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp),
      ) {
        // Tipo ("CREDITO" / "CONTADO")
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          listOf("CREDITO", "CONTADO").forEach { t ->
            val selected = saleType == t
            Surface(
                onClick = { saleType = t },
                shape = RoundedCornerShape(8.dp),
                color = if (selected) CrimsonRed else SoftGrayBackground,
                border = BorderStroke(1.dp, if (selected) CrimsonRed else CardBorderGray),
                modifier = Modifier.weight(1f).height(44.dp).testTag("sale_type_$t"),
            ) {
              Box(contentAlignment = Alignment.Center) {
                Text(
                    text = t,
                    color = if (selected) PureWhite else InkBlack,
                    fontWeight = FontWeight.Bold,
                )
              }
            }
          }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = date,
              onValueChange = { date = it },
              label = { Text("Fecha") },
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
              value = installmentsText,
              onValueChange = { installmentsText = it },
              label = { Text("Cuotas") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
              singleLine = true,
              modifier = Modifier.weight(0.7f),
          )
        }

        // Periodicidad
        Box(modifier = Modifier.fillMaxWidth()) {
          OutlinedButton(
              onClick = { showPeriodicityMenu = true },
              shape = RoundedCornerShape(6.dp),
              border = BorderStroke(1.dp, CardBorderGray),
              colors = ButtonDefaults.outlinedButtonColors(containerColor = SoftGrayBackground, contentColor = InkBlack),
              modifier = Modifier.fillMaxWidth().height(48.dp).testTag("sale_periodicity_button"),
          ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
              Text("Periodicidad: $periodicity", fontWeight = FontWeight.SemiBold)
              Text("▼", color = SlateGray)
            }
          }
          DropdownMenu(expanded = showPeriodicityMenu, onDismissRequest = { showPeriodicityMenu = false }) {
            periodicities.forEach { p ->
              DropdownMenuItem(
                  text = { Text(p) },
                  onClick = {
                    periodicity = p
                    showPeriodicityMenu = false
                  },
              )
            }
          }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = phone,
              onValueChange = { phone = it },
              label = { Text("Teléfono") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
              value = internalCode,
              onValueChange = { internalCode = it },
              label = { Text("Código interno") },
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
        }

        // Agregar Producto
        Card(
            colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
            border = BorderStroke(1.dp, CardBorderGray),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Agregar Producto", fontWeight = FontWeight.Bold, color = CrimsonRed)

            if (products.isNotEmpty()) {
              Box {
                OutlinedButton(
                    onClick = { showProductMenu = true },
                    shape = RoundedCornerShape(6.dp),
                    border = BorderStroke(1.dp, AccentBlue),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Text("Catálogo: $productName", color = AccentBlue)
                }
                DropdownMenu(expanded = showProductMenu, onDismissRequest = { showProductMenu = false }) {
                  products.forEach { prod ->
                    DropdownMenuItem(
                        text = { Text("${prod.name} (${formatMoney(prod.price)})") },
                        onClick = {
                          productName = prod.name
                          unitValueText = prod.price.toInt().toString()
                          showProductMenu = false
                        },
                    )
                  }
                }
              }
            }

            OutlinedTextField(
                value = productName,
                onValueChange = { productName = it },
                label = { Text("Producto") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
              OutlinedTextField(
                  value = quantityText,
                  onValueChange = { quantityText = it },
                  label = { Text("Cantidad") },
                  keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                  singleLine = true,
                  modifier = Modifier.weight(1f),
              )
              OutlinedTextField(
                  value = unitValueText,
                  onValueChange = { unitValueText = it },
                  label = { Text("Valor") },
                  keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                  singleLine = true,
                  modifier = Modifier.weight(1f),
              )
            }

            val lineQty = quantityText.toIntOrNull() ?: 1
            val linePrice = unitValueText.toDoubleOrNull() ?: 0.0
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
              Text(
                  text = "Subtotal ítem: ${formatMoney(lineQty * linePrice)}",
                  fontWeight = FontWeight.Bold,
                  color = InkBlack,
              )
              Button(
                  onClick = {
                    if (productName.isNotBlank() && lineQty > 0 && linePrice > 0) {
                      cartItems = cartItems + SaleCartItem(productName.trim(), lineQty, linePrice)
                      errorMsg = null
                    }
                  },
                  colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
                  modifier = Modifier.testTag("add_product_to_sale_button"),
              ) {
                Icon(Icons.Default.AddShoppingCart, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("Agregar")
              }
            }

            if (cartItems.isNotEmpty()) {
              HorizontalDivider(color = DividerGray)
              cartItems.forEachIndexed { idx, item ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                  Text(
                      text = "${item.quantity}x ${item.productName} (${formatMoney(item.subtotal)})",
                      style = MaterialTheme.typography.bodySmall,
                      modifier = Modifier.weight(1f),
                  )
                  IconButton(
                      onClick = { cartItems = cartItems.filterIndexed { i, _ -> i != idx } },
                      modifier = Modifier.size(32.dp),
                  ) {
                    Icon(Icons.Default.Delete, contentDescription = "Quitar", tint = CrimsonRed, modifier = Modifier.size(16.dp))
                  }
                }
              }
            }
          }
        }

        // Adicional, Descuento, Impuesto
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = additionalText,
              onValueChange = { additionalText = it },
              label = { Text("Adicional") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
              value = discountText,
              onValueChange = { discountText = it },
              label = { Text("Descuento") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
              value = taxText,
              onValueChange = { taxText = it },
              label = { Text("Impuesto") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
        }

        OutlinedTextField(
            value = note,
            onValueChange = { note = it },
            label = { Text("Nota de venta") },
            minLines = 2,
            modifier = Modifier.fillMaxWidth(),
        )

        Card(
            colors = CardDefaults.cardColors(containerColor = PureWhite),
            border = BorderStroke(1.dp, CardBorderGray),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Row(
              modifier = Modifier.fillMaxWidth().padding(14.dp),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
          ) {
            Text("Subtotal: ${formatMoney(currentSubtotal)}", style = MaterialTheme.typography.bodyMedium)
            Text(
                "Total: ${formatMoney(total)}",
                style = MaterialTheme.typography.titleLarge,
                color = AccentGreen,
                fontWeight = FontWeight.ExtraBold,
            )
          }
        }

        errorMsg?.let {
          Text(it, color = CrimsonRed, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold)
        }

        Button(
            onClick = {
              val finalItems =
                  if (cartItems.isNotEmpty()) {
                    cartItems
                  } else {
                    val qty = quantityText.toIntOrNull() ?: 1
                    val price = unitValueText.toDoubleOrNull() ?: 0.0
                    if (productName.isNotBlank() && price > 0) {
                      listOf(SaleCartItem(productName.trim(), qty, price))
                    } else emptyList()
                  }
              if (finalItems.isEmpty()) {
                errorMsg = "Agrega al menos un producto con valor mayor a cero."
                return@Button
              }
              onSaveSale(
                  date,
                  saleType,
                  periodicity,
                  installmentsText.toIntOrNull() ?: 1,
                  phone,
                  internalCode,
                  note,
                  finalItems,
                  additional,
                  discount,
                  tax,
              )
            },
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("save_sale_button"),
        ) {
          Text(stringResource(R.string.save_button), fontWeight = FontWeight.ExtraBold)
        }
      }
    }
  }
}
