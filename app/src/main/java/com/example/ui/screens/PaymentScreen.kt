package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.BookmarkAdd
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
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
import androidx.compose.material3.TextButton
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
import com.example.data.ClientWithLoans
import com.example.data.PaymentEntity
import com.example.data.formatMoney
import com.example.data.todayString
import com.example.ui.theme.AccentAmber
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.AccentGreenBright
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.CrimsonRedLight
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentScreen(
    clientWithLoans: ClientWithLoans?,
    loanId: Long,
    loanHistory: List<PaymentEntity>,
    temporaryPayments: List<PaymentEntity>,
    onBack: () -> Unit,
    onRegisterPayment: (
        amount: Double,
        paymentMethod: String,
        paymentType: String,
        criteria: String,
        includeArrears: Boolean,
        date: String,
        note: String,
        isTemporary: Boolean,
    ) -> Unit,
    onConfirmTemporaryPayment: (Long) -> Unit,
    onDeleteTemporaryPayment: (Long) -> Unit,
) {
  val client = clientWithLoans?.client
  val loan =
      clientWithLoans?.loans?.firstOrNull { it.id == loanId }
          ?: clientWithLoans?.loans?.firstOrNull()

  val paymentMethods =
      listOf(
          "En efectivo",
          "Bancolombia",
          "Nequi",
          "Dlocal",
          "Bcp",
          "Banco Azteca",
          "Banreservas",
          "Banco Atlas",
          "Banco Familiar",
          "UENO bank",
          "IZIPAY",
          "SUPERVISOR",
          "Nu México",
      )
  val paymentTypes = listOf("Abono Normal", "Abono Extra", "Liquidación", "Solo Mora", "Solo Interés")
  val criteriaOptions =
      listOf(
          "Mora >Interes >Capital",
          "Interes >Capital",
          "Pagar Capital",
          "Pagar Intereses",
          "Pagar Mora",
      )

  var selectedMethod by remember { mutableStateOf(paymentMethods.first()) }
  var selectedType by remember { mutableStateOf(paymentTypes.first()) }
  var selectedCriteria by remember { mutableStateOf(criteriaOptions.first()) }
  var includeArrears by remember { mutableStateOf(true) }
  var date by remember { mutableStateOf(todayString()) }
  var note by remember { mutableStateOf("") }
  var amountText by remember(loan?.id) {
    mutableStateOf(
        loan?.let {
          val q = it.installmentAmount
          if (q % 1.0 == 0.0) q.toLong().toString() else q.toString()
        } ?: ""
    )
  }

  var showMethodMenu by remember { mutableStateOf(false) }
  var showTypeMenu by remember { mutableStateOf(false) }
  var showCriteriaMenu by remember { mutableStateOf(false) }
  var showHistoryDialog by remember { mutableStateOf(false) }
  var showTempDialog by remember { mutableStateOf(false) }
  var errorMsg by remember { mutableStateOf<String?>(null) }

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
              IconButton(onClick = onBack, modifier = Modifier.testTag("payment_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back_desc))
              }
            },
            title = {
              Column {
                Text("Registrar Pago", fontWeight = FontWeight.Bold)
                Text(
                    text = "${client?.name ?: "Cliente"} • ${loan?.code ?: ""}",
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
          verticalArrangement = Arrangement.spacedBy(12.dp),
      ) {
        // Current Balance Banner
        Card(
            colors = CardDefaults.cardColors(containerColor = CrimsonRedLight),
            border = BorderStroke(1.dp, CrimsonRed.copy(alpha = 0.35f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Row(
              modifier = Modifier.fillMaxWidth().padding(14.dp),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically,
          ) {
            Column {
              Text("Saldo Actual", style = MaterialTheme.typography.labelMedium, color = CrimsonRed)
              Text(
                  text = formatMoney(loan?.totalBalance ?: 0.0),
                  style = MaterialTheme.typography.headlineSmall,
                  fontWeight = FontWeight.ExtraBold,
                  color = CrimsonRed,
              )
            }
            Column(horizontalAlignment = Alignment.End) {
              Text(
                  "Cuota: ${formatMoney(loan?.installmentAmount ?: 0.0)}",
                  style = MaterialTheme.typography.labelMedium,
                  fontWeight = FontWeight.Bold,
                  color = InkBlack,
              )
              Text(
                  "Cap: ${formatMoney(loan?.capitalRemaining ?: 0.0)} | Int: ${formatMoney(loan?.interestRemaining ?: 0.0)} | Mora: ${formatMoney(loan?.moraRemaining ?: 0.0)}",
                  style = MaterialTheme.typography.labelSmall,
                  color = SlateGray,
              )
            }
          }
        }

        // Medio de pago
        DropdownSelectorField(
            label = "Medio de pago",
            selectedValue = selectedMethod,
            expanded = showMethodMenu,
            onExpandChange = { showMethodMenu = it },
            options = paymentMethods,
            onSelect = { selectedMethod = it },
            testTag = "payment_method_dropdown",
        )

        // Tipo de pago
        DropdownSelectorField(
            label = "Tipo de pago",
            selectedValue = selectedType,
            expanded = showTypeMenu,
            onExpandChange = { showTypeMenu = it },
            options = paymentTypes,
            onSelect = { selectedType = it },
            testTag = "payment_type_dropdown",
        )

        // Criterio
        DropdownSelectorField(
            label = "Criterio",
            selectedValue = selectedCriteria,
            expanded = showCriteriaMenu,
            onExpandChange = { showCriteriaMenu = it },
            options = criteriaOptions,
            onSelect = { selectedCriteria = it },
            testTag = "payment_criteria_dropdown",
        )

        // INCLUIR ATRASOS
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier =
                Modifier.fillMaxWidth()
                    .clickable { includeArrears = !includeArrears }
                    .padding(vertical = 2.dp)
                    .testTag("include_arrears_checkbox"),
        ) {
          Checkbox(
              checked = includeArrears,
              onCheckedChange = { includeArrears = it },
              colors = CheckboxDefaults.colors(checkedColor = CrimsonRed),
          )
          Text(
              text = stringResource(R.string.include_arrears),
              style = MaterialTheme.typography.labelLarge,
              fontWeight = FontWeight.Bold,
              color = InkBlack,
          )
        }

        // Monto de abono + Quick fill buttons (Valor Cuota / Saldo Total)
        OutlinedTextField(
            value = amountText,
            onValueChange = {
              amountText = it
              errorMsg = null
            },
            label = { Text("Monto de abono") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("payment_amount_input"),
        )

        if (loan != null) {
          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            OutlinedButton(
                onClick = {
                  val q = loan.installmentAmount
                  amountText = if (q % 1.0 == 0.0) q.toLong().toString() else q.toString()
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, AccentBlue),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentBlue),
                modifier = Modifier.weight(1f).testTag("fill_quota_button"),
            ) {
              Text("Cuota (${formatMoney(loan.installmentAmount)})", style = MaterialTheme.typography.labelSmall)
            }
            OutlinedButton(
                onClick = {
                  val b = loan.totalBalance
                  amountText = if (b % 1.0 == 0.0) b.toLong().toString() else b.toString()
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, AccentGreen),
                colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentGreen),
                modifier = Modifier.weight(1f).testTag("fill_balance_button"),
            ) {
              Text("Saldo (${formatMoney(loan.totalBalance)})", style = MaterialTheme.typography.labelSmall)
            }
          }
        }

        OutlinedTextField(
            value = date,
            onValueChange = { date = it },
            label = { Text("Fecha") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        OutlinedTextField(
            value = note,
            onValueChange = { note = it },
            label = { Text("Nota") },
            minLines = 2,
            modifier = Modifier.fillMaxWidth().testTag("payment_note_input"),
        )

        errorMsg?.let {
          Text(it, color = CrimsonRed, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold)
        }

        // Registrar Pago
        Button(
            onClick = {
              val amt = amountText.toDoubleOrNull() ?: 0.0
              if (amt <= 0.0) {
                errorMsg = "Ingresa un monto válido mayor a cero."
                return@Button
              }
              onRegisterPayment(amt, selectedMethod, selectedType, selectedCriteria, includeArrears, date, note, false)
            },
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AccentGreenBright),
            modifier = Modifier.fillMaxWidth().height(50.dp).testTag("register_payment_button"),
        ) {
          Icon(Icons.Default.Payments, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(Modifier.width(8.dp))
          Text(stringResource(R.string.register_payment), fontWeight = FontWeight.ExtraBold)
        }

        // Historial Pagos Credito
        OutlinedButton(
            onClick = { showHistoryDialog = true },
            shape = RoundedCornerShape(8.dp),
            border = BorderStroke(1.dp, AccentBlue),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = AccentBlue),
            modifier = Modifier.fillMaxWidth().height(46.dp).testTag("payment_history_button"),
        ) {
          Icon(Icons.Default.History, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(Modifier.width(8.dp))
          Text(stringResource(R.string.payment_history), fontWeight = FontWeight.SemiBold)
        }

        // Guardar Pago Temporalmente
        Button(
            onClick = {
              val amt = amountText.toDoubleOrNull() ?: 0.0
              if (amt <= 0.0) {
                errorMsg = "Ingresa un monto válido para guardar temporalmente."
                return@Button
              }
              onRegisterPayment(amt, selectedMethod, selectedType, selectedCriteria, includeArrears, date, note, true)
            },
            shape = RoundedCornerShape(8.dp),
            colors = ButtonDefaults.buttonColors(containerColor = AccentAmber),
            modifier = Modifier.fillMaxWidth().height(46.dp).testTag("save_temp_payment_button"),
        ) {
          Icon(Icons.Default.BookmarkAdd, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(Modifier.width(8.dp))
          Text(stringResource(R.string.save_temp_payment), fontWeight = FontWeight.Bold)
        }

        // Revisar Guardados Temporariamente
        OutlinedButton(
            onClick = { showTempDialog = true },
            shape = RoundedCornerShape(8.dp),
            border = BorderStroke(1.dp, InkBlack),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = InkBlack),
            modifier = Modifier.fillMaxWidth().height(46.dp).testTag("review_temp_payments_button"),
        ) {
          Icon(Icons.Default.FolderOpen, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(Modifier.width(8.dp))
          Text(
              text = "${stringResource(R.string.review_temp_payments)} (${temporaryPayments.size})",
              fontWeight = FontWeight.SemiBold,
          )
        }
      }
    }
  }

  if (showHistoryDialog) {
    AlertDialog(
        onDismissRequest = { showHistoryDialog = false },
        containerColor = PureWhite,
        title = { Text("Historial Pagos Crédito", fontWeight = FontWeight.Bold, color = AccentBlue) },
        text = {
          if (loanHistory.isEmpty()) {
            Text("Aún no se han registrado pagos en este crédito.")
          } else {
            LazyColumn(
                modifier = Modifier.fillMaxWidth().height(280.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              items(loanHistory, key = { it.id }) { p ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                    border = BorderStroke(1.dp, DividerGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Column(modifier = Modifier.padding(10.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                      Text(p.date, style = MaterialTheme.typography.labelSmall, color = SlateGray)
                      Text(formatMoney(p.amount), fontWeight = FontWeight.Bold, color = AccentGreen)
                    }
                    Text("${p.paymentMethod} • ${p.paymentType}", style = MaterialTheme.typography.bodySmall)
                    Text(
                        "Saldo después: ${formatMoney(p.balanceAfter)} (${p.criteria})",
                        style = MaterialTheme.typography.labelSmall,
                        color = SlateGray,
                    )
                  }
                }
              }
            }
          }
        },
        confirmButton = {
          TextButton(onClick = { showHistoryDialog = false }) { Text("Cerrar", color = CrimsonRed) }
        },
    )
  }

  if (showTempDialog) {
    AlertDialog(
        onDismissRequest = { showTempDialog = false },
        containerColor = PureWhite,
        title = { Text("Pagos Guardados Temporalmente", fontWeight = FontWeight.Bold, color = InkBlack) },
        text = {
          if (temporaryPayments.isEmpty()) {
            Text("No hay pagos guardados temporalmente.")
          } else {
            LazyColumn(
                modifier = Modifier.fillMaxWidth().height(300.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
              items(temporaryPayments, key = { it.id }) { tp ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                    border = BorderStroke(1.dp, CardBorderGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                      Text("${tp.date} • ${tp.paymentMethod}", style = MaterialTheme.typography.labelMedium)
                      Text(formatMoney(tp.amount), fontWeight = FontWeight.Bold, color = AccentAmber)
                    }
                    if (tp.note.isNotBlank()) {
                      Text(tp.note, style = MaterialTheme.typography.bodySmall, color = SlateGray)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                      Button(
                          onClick = { onConfirmTemporaryPayment(tp.id) },
                          colors = ButtonDefaults.buttonColors(containerColor = AccentGreenBright),
                          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                          modifier = Modifier.weight(1f).height(36.dp),
                      ) {
                        Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Aplicar", style = MaterialTheme.typography.labelSmall)
                      }
                      OutlinedButton(
                          onClick = { onDeleteTemporaryPayment(tp.id) },
                          border = BorderStroke(1.dp, CrimsonRed),
                          colors = ButtonDefaults.outlinedButtonColors(contentColor = CrimsonRed),
                          contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                          modifier = Modifier.weight(1f).height(36.dp),
                      ) {
                        Icon(Icons.Default.Delete, contentDescription = null, modifier = Modifier.size(14.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Borrar", style = MaterialTheme.typography.labelSmall)
                      }
                    }
                  }
                }
              }
            }
          }
        },
        confirmButton = {
          TextButton(onClick = { showTempDialog = false }) { Text("Cerrar", color = CrimsonRed) }
        },
    )
  }
}

@Composable
private fun DropdownSelectorField(
    label: String,
    selectedValue: String,
    expanded: Boolean,
    onExpandChange: (Boolean) -> Unit,
    options: List<String>,
    onSelect: (String) -> Unit,
    testTag: String,
) {
  Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
    Text(text = label, style = MaterialTheme.typography.labelMedium, color = SlateGray)
    Box(modifier = Modifier.fillMaxWidth()) {
      OutlinedButton(
          onClick = { onExpandChange(true) },
          shape = RoundedCornerShape(6.dp),
          border = BorderStroke(1.dp, CardBorderGray),
          colors = ButtonDefaults.outlinedButtonColors(containerColor = SoftGrayBackground, contentColor = InkBlack),
          modifier = Modifier.fillMaxWidth().height(48.dp).testTag(testTag),
      ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
          Text(selectedValue, fontWeight = FontWeight.SemiBold)
          Text("▼", color = SlateGray)
        }
      }
      DropdownMenu(expanded = expanded, onDismissRequest = { onExpandChange(false) }) {
        options.forEach { option ->
          DropdownMenuItem(
              text = { Text(option) },
              onClick = {
                onSelect(option)
                onExpandChange(false)
              },
          )
        }
      }
    }
  }
}
