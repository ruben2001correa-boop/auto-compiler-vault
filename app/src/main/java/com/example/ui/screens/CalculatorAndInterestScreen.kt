package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Percent
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import com.example.data.ClientWithLoans
import com.example.data.addDaysToToday
import com.example.data.formatMoney
import com.example.data.todayString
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
import java.util.Locale
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun CalculatorScreen(
    clients: List<ClientWithLoans>,
    onBack: () -> Unit,
    onCreateLoanForClient: (
        clientId: Long,
        capital: Double,
        interestRate: Double,
        installments: Int,
        modality: String,
        note: String,
        startDate: String,
        nextDueDate: String,
        insuranceOrPaper: Double,
        customInstallment: Double?,
    ) -> Unit,
    onToast: (String) -> Unit,
) {
  var capitalText by remember { mutableStateOf("200") }
  var deliveryMethod by remember { mutableStateOf("Efectivo") }
  var startDate by remember { mutableStateOf(todayString()) }
  var firstCollectionDate by remember { mutableStateOf(addDaysToToday(1)) }
  var selectedClient by remember { mutableStateOf<ClientWithLoans?>(null) }
  var showClientMenu by remember { mutableStateOf(false) }

  var periodicity by remember { mutableStateOf("DIARIO") }
  var installmentsText by remember { mutableStateOf("20") }
  var calcMode by remember { mutableIntStateOf(0) } // 0=% Interes, 1=Valor Interes, 2=Fijar Cuota
  var rateOrValueText by remember { mutableStateOf("20") }
  var insuranceText by remember { mutableStateOf("0") }
  var simulated by remember { mutableStateOf(true) }

  val deliveryMethods = listOf("Efectivo", "Transferencia", "Nequi", "Daviplata")
  val periodicities = listOf("DIARIO", "CADA 5 DÍAS", "SEMANAL", "QUINCENAL", "MENSUAL")

  val capital = (capitalText.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)
  val installments = (installmentsText.toIntOrNull() ?: 1).coerceAtLeast(1)
  val insurance = (insuranceText.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)
  val modeValue = (rateOrValueText.toDoubleOrNull() ?: 0.0).coerceAtLeast(0.0)

  val interestAmount: Double
  val effectiveRatePercent: Double
  val totalToPay: Double
  val quota: Double

  when (calcMode) {
    1 -> {
      interestAmount = modeValue
      effectiveRatePercent = if (capital > 0) (interestAmount / capital) * 100.0 else 0.0
      totalToPay = capital + interestAmount + insurance
      quota = totalToPay / installments
    }
    2 -> {
      quota = modeValue
      totalToPay = quota * installments
      interestAmount = (totalToPay - capital - insurance).coerceAtLeast(0.0)
      effectiveRatePercent = if (capital > 0) (interestAmount / capital) * 100.0 else 0.0
    }
    else -> {
      effectiveRatePercent = modeValue
      interestAmount = capital * (effectiveRatePercent / 100.0)
      totalToPay = capital + interestAmount + insurance
      quota = totalToPay / installments
    }
  }

  val daysPerInstallment =
      when (periodicity) {
        "DIARIO" -> 1
        "CADA 5 DÍAS" -> 5
        "SEMANAL" -> 7
        "QUINCENAL" -> 15
        "MENSUAL" -> 30
        else -> 1
      }
  val estimatedEndDate = addDaysToToday(installments * daysPerInstallment)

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
              IconButton(onClick = onBack, modifier = Modifier.testTag("calculator_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
              }
            },
            title = {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Calculate, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text("Calculadora y Simulador", fontWeight = FontWeight.Bold)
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
                  .padding(14.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp),
      ) {
        Text("Valorizador (Monto a Prestar)", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = CrimsonRed)
        OutlinedTextField(
            value = capitalText,
            onValueChange = { capitalText = it },
            label = { Text("Capital / Monto") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("calc_capital_input"),
        )

        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
          listOf(100, 200, 300, 500, 1000).forEach { preset ->
            OutlinedButton(
                onClick = { capitalText = preset.toString() },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, if (capitalText == preset.toString()) CrimsonRed else CardBorderGray),
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                modifier = Modifier.height(34.dp),
            ) {
              Text("$$preset", color = if (capitalText == preset.toString()) CrimsonRed else InkBlack, style = MaterialTheme.typography.labelSmall)
            }
          }
        }

        Text("Forma de Entrega", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = InkBlack)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
          deliveryMethods.forEach { method ->
            val selected = deliveryMethod == method
            Surface(
                onClick = { deliveryMethod = method },
                shape = RoundedCornerShape(6.dp),
                color = if (selected) AccentBlue else SoftGrayBackground,
                border = BorderStroke(1.dp, if (selected) AccentBlue else CardBorderGray),
            ) {
              Text(
                  text = method,
                  color = if (selected) PureWhite else InkBlack,
                  style = MaterialTheme.typography.labelSmall,
                  fontWeight = FontWeight.SemiBold,
                  modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
              )
            }
          }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = startDate,
              onValueChange = { startDate = it },
              label = { Text("Fecha Inicio") },
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
          OutlinedTextField(
              value = firstCollectionDate,
              onValueChange = { firstCollectionDate = it },
              label = { Text("Primer Cobro") },
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
        }

        Box(modifier = Modifier.fillMaxWidth()) {
          OutlinedButton(
              onClick = { showClientMenu = true },
              shape = RoundedCornerShape(8.dp),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth().height(48.dp),
          ) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
              Text(
                  text = selectedClient?.let { "Cliente: ${it.client.name}" } ?: "Seleccionar Cliente (Opcional)",
                  color = InkBlack,
                  fontWeight = FontWeight.SemiBold,
              )
              Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = InkBlack)
            }
          }
          DropdownMenu(expanded = showClientMenu, onDismissRequest = { showClientMenu = false }) {
            DropdownMenuItem(
                text = { Text("Solo simular (sin cliente)") },
                onClick = {
                  selectedClient = null
                  showClientMenu = false
                },
            )
            clients.forEach { item ->
              DropdownMenuItem(
                  text = { Text("${item.client.name} (${item.client.routeCode})") },
                  onClick = {
                    selectedClient = item
                    showClientMenu = false
                  },
              )
            }
          }
        }

        Text("Periodicidad", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = InkBlack)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
          periodicities.forEach { mod ->
            val selected = periodicity == mod
            Surface(
                onClick = { periodicity = mod },
                shape = RoundedCornerShape(6.dp),
                color = if (selected) CrimsonRed else SoftGrayBackground,
                border = BorderStroke(1.dp, if (selected) CrimsonRed else CardBorderGray),
            ) {
              Text(
                  text = mod,
                  color = if (selected) PureWhite else InkBlack,
                  style = MaterialTheme.typography.labelSmall,
                  fontWeight = FontWeight.SemiBold,
                  modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
              )
            }
          }
        }

        Text("Modalidad de Cálculo", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = InkBlack)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
          listOf(0 to "% Interés", 1 to "Interés Valor", 2 to "Fijar Cuota").forEach { (idx, label) ->
            val selected = calcMode == idx
            Surface(
                onClick = {
                  calcMode = idx
                  rateOrValueText =
                      when (idx) {
                        0 -> "20"
                        1 -> ((capital * 0.2).roundToInt()).toString()
                        else -> ((capital * 1.2 / installments).roundToInt()).coerceAtLeast(1).toString()
                      }
                },
                shape = RoundedCornerShape(6.dp),
                color = if (selected) InkBlack else SoftGrayBackground,
                border = BorderStroke(1.dp, if (selected) InkBlack else CardBorderGray),
                modifier = Modifier.weight(1f),
            ) {
              Text(
                  text = label,
                  color = if (selected) PureWhite else InkBlack,
                  style = MaterialTheme.typography.labelSmall,
                  fontWeight = FontWeight.Bold,
                  modifier = Modifier.padding(vertical = 9.dp, horizontal = 4.dp),
              )
            }
          }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(
              value = installmentsText,
              onValueChange = { installmentsText = it },
              label = { Text("Cuotas") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
              singleLine = true,
              modifier = Modifier.weight(1f).testTag("calc_installments_input"),
          )
          OutlinedTextField(
              value = rateOrValueText,
              onValueChange = { rateOrValueText = it },
              label = {
                Text(
                    when (calcMode) {
                      1 -> "Interés ($)"
                      2 -> "Cuota Fija ($)"
                      else -> "Interés (%)"
                    }
                )
              },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.weight(1f).testTag("calc_rate_input"),
          )
          OutlinedTextField(
              value = insuranceText,
              onValueChange = { insuranceText = it },
              label = { Text("Seguro/Pap.") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.weight(1f),
          )
        }

        Button(
            onClick = {
              simulated = true
              onToast("Simulación actualizada: cuota ${formatMoney(quota)}")
            },
            colors = ButtonDefaults.buttonColors(containerColor = AccentBlue),
            shape = RoundedCornerShape(8.dp),
            modifier = Modifier.fillMaxWidth().height(46.dp).testTag("calc_simulate_button"),
        ) {
          Icon(Icons.Default.Calculate, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(Modifier.width(8.dp))
          Text("SIMULAR PRÉSTAMO", fontWeight = FontWeight.Bold)
        }

        if (simulated) {
          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              shape = RoundedCornerShape(10.dp),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              Text("Resumen de Simulación", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.ExtraBold, color = CrimsonRed)
              HorizontalDivider(color = DividerGray)
              CalcResultRow("Capital:", formatMoney(capital), InkBlack)
              CalcResultRow("Interés (${String.format(Locale.US, "%.1f", effectiveRatePercent)}%):", formatMoney(interestAmount), AccentBlue)
              if (insurance > 0) {
                CalcResultRow("Seguro / Papelería:", formatMoney(insurance), AccentAmber)
              }
              CalcResultRow("Total a Recibir:", formatMoney(totalToPay), InkBlack)
              CalcResultRow("Valor Cuota ($installments x $periodicity):", formatMoney(quota), AccentGreen)
              CalcResultRow("Entrega / Fin Estimado:", "$deliveryMethod • $estimatedEndDate", SlateGray)
            }
          }
        }

        Button(
            onClick = {
              val target = selectedClient
              if (target == null) {
                onToast("Selecciona un cliente arriba para asignarle este préstamo")
              } else if (capital <= 0) {
                onToast("Ingresa un capital válido")
              } else {
                onCreateLoanForClient(
                    target.client.id,
                    capital,
                    effectiveRatePercent,
                    installments,
                    periodicity,
                    "Simulado ($deliveryMethod)",
                    startDate,
                    firstCollectionDate,
                    insurance,
                    (quota * 100.0).roundToInt() / 100.0,
                )
                onBack()
              }
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
            shape = RoundedCornerShape(8.dp),
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("calc_create_loan_button"),
        ) {
          Icon(Icons.Default.CheckCircle, contentDescription = null, modifier = Modifier.size(18.dp))
          Spacer(Modifier.width(8.dp))
          Text("CREAR PRÉSTAMO AL CLIENTE", fontWeight = FontWeight.ExtraBold)
        }
      }
    }
  }
}

@Composable
private fun CalcResultRow(label: String, value: String, color: androidx.compose.ui.graphics.Color) {
  Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
    Text(label, style = MaterialTheme.typography.bodySmall, color = SlateGray)
    Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = color)
  }
}

@Composable
fun AveriguarInteresDialog(onDismiss: () -> Unit) {
  var capitalText by remember { mutableStateOf("200") }
  var totalReturnText by remember { mutableStateOf("240") }
  var cuotasText by remember { mutableStateOf("20") }

  val capital = capitalText.toDoubleOrNull() ?: 0.0
  val totalReturn = totalReturnText.toDoubleOrNull() ?: 0.0
  val cuotas = (cuotasText.toIntOrNull() ?: 1).coerceAtLeast(1)
  val profit = (totalReturn - capital).coerceAtLeast(0.0)
  val interestPercent = if (capital > 0) ((totalReturn - capital) / capital) * 100.0 else 0.0
  val quota = totalReturn / cuotas

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Percent, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Averiguar Interés", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          OutlinedTextField(
              value = capitalText,
              onValueChange = { capitalText = it },
              label = { Text("Capital Prestado") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("avg_interest_capital"),
          )
          OutlinedTextField(
              value = totalReturnText,
              onValueChange = { totalReturnText = it },
              label = { Text("Total a Recibir") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("avg_interest_total"),
          )
          OutlinedTextField(
              value = cuotasText,
              onValueChange = { cuotasText = it },
              label = { Text("Número de Cuotas (opcional)") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )

          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              CalcResultRow("Ganancia / Interés:", formatMoney(profit), AccentBlue)
              CalcResultRow("Porcentaje (%):", "${String.format(Locale.US, "%.2f", interestPercent)}%", CrimsonRed)
              CalcResultRow("Valor Cuota:", formatMoney(quota), AccentGreen)
            }
          }
        }
      },
      confirmButton = {
        Button(onClick = onDismiss, colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed)) {
          Text("Cerrar")
        }
      },
  )
}
