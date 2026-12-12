package com.example.ui.modals

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Help
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.People
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.AccountEntity
import com.example.data.ClientWithLoans
import com.example.data.PaymentEntity
import com.example.data.RaffleEntity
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

@Composable
fun LoanCalculatorDialog(onDismiss: () -> Unit) {
  var capitalText by remember { mutableStateOf("200") }
  var rateText by remember { mutableStateOf("20") }
  var installmentsText by remember { mutableStateOf("20") }

  val capital = capitalText.toDoubleOrNull() ?: 0.0
  val rate = rateText.toDoubleOrNull() ?: 0.0
  val installments = (installmentsText.toIntOrNull() ?: 1).coerceAtLeast(1)
  val interest = capital * (rate / 100.0)
  val total = capital + interest
  val quota = total / installments

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Calculate, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Calculadora de Préstamo", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
          OutlinedTextField(
              value = capitalText,
              onValueChange = { capitalText = it },
              label = { Text("Capital") },
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
              singleLine = true,
              modifier = Modifier.fillMaxWidth(),
          )
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = rateText,
                onValueChange = { rateText = it },
                label = { Text("Interés (%)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = installmentsText,
                onValueChange = { installmentsText = it },
                label = { Text("Cuotas") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
          }

          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Interés:", color = SlateGray)
                Text(formatMoney(interest), fontWeight = FontWeight.Bold, color = AccentBlue)
              }
              Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Total a Pagar:", color = SlateGray)
                Text(formatMoney(total), fontWeight = FontWeight.Bold, color = InkBlack)
              }
              Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Valor Cuota:", color = SlateGray)
                Text(formatMoney(quota), fontWeight = FontWeight.ExtraBold, color = CrimsonRed)
              }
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

@Composable
fun UsersManagementDialog(
    accounts: List<AccountEntity>,
    currentUser: String?,
    onSwitchUser: (AccountEntity) -> Unit,
    onEditPermissions: (AccountEntity) -> Unit,
    onOpenAddUserWithPermissions: () -> Unit,
    onDismiss: () -> Unit,
) {
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.People, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Mis Usuarios", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          Text("Activo: ${currentUser ?: "Cobrador"}", fontWeight = FontWeight.SemiBold, color = AccentGreen)
          accounts.forEach { acc ->
            Card(
                colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                border = BorderStroke(1.dp, DividerGray),
                modifier = Modifier.fillMaxWidth(),
            ) {
              Row(
                  modifier = Modifier.fillMaxWidth().padding(8.dp),
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                Column(modifier = Modifier.weight(1f)) {
                  Text(acc.fullName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall)
                  Text("Usuario: ${acc.username} • ${acc.routeCode}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                }
                TextButton(onClick = { onEditPermissions(acc) }) {
                  Text("Permisos", color = CrimsonRed)
                }
                TextButton(onClick = { onSwitchUser(acc) }) {
                  Text("Usar", color = AccentBlue)
                }
              }
            }
          }

          HorizontalDivider(color = DividerGray)
          Button(
              onClick = {
                onDismiss()
                onOpenAddUserWithPermissions()
              },
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(6.dp))
            Text("Agregar Usuario con Permisos")
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun LlaveroDialog(
    routeCode: String,
    pinCode: String,
    onSave: (routeCode: String, pinCode: String) -> Unit,
    onDismiss: () -> Unit,
) {
  var route by remember { mutableStateOf(routeCode) }
  var pin by remember { mutableStateOf(pinCode) }
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Key, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Llavero y Código de Ruta", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          OutlinedTextField(value = route, onValueChange = { route = it }, label = { Text("Código Ruta Activa") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          OutlinedTextField(value = pin, onValueChange = { pin = it }, label = { Text("PIN de Seguridad") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        }
      },
      confirmButton = {
        Button(
            onClick = {
              onSave(route, pin)
              onDismiss()
            },
            colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        ) {
          Text("Guardar")
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
fun RafflesDialog(
    raffles: List<RaffleEntity>,
    onAddRaffle: (title: String, ticketPrice: Double, totalTickets: Int, prize: String, drawDate: String) -> Unit,
    onSellTicket: (RaffleEntity) -> Unit,
    onDeleteRaffle: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  var title by remember { mutableStateOf("") }
  var price by remember { mutableStateOf("10") }
  var total by remember { mutableStateOf("100") }
  var prize by remember { mutableStateOf("") }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.ConfirmationNumber, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Administrar Rifas (Nuevo)", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          raffles.forEach { r ->
            Card(
                colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                border = BorderStroke(1.dp, CardBorderGray),
                modifier = Modifier.fillMaxWidth(),
            ) {
              Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                  Text(r.title, fontWeight = FontWeight.Bold, color = InkBlack, modifier = Modifier.weight(1f))
                  IconButton(onClick = { onDeleteRaffle(r.id) }, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Default.Delete, contentDescription = "Eliminar rifa", tint = CrimsonRed, modifier = Modifier.size(16.dp))
                  }
                }
                Text("Premio: ${r.prize} • Sorteo: ${r.drawDate}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                  Text("Boletas: ${r.soldTickets}/${r.totalTickets} (${formatMoney(r.ticketPrice)})", style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = AccentBlue)
                  Button(
                      onClick = { onSellTicket(r) },
                      colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
                      shape = RoundedCornerShape(6.dp),
                      modifier = Modifier.height(34.dp),
                  ) {
                    Text("+1 Boleta", style = MaterialTheme.typography.labelSmall)
                  }
                }
              }
            }
          }

          HorizontalDivider(color = DividerGray)
          Text("Crear Nueva Rifa", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium, color = CrimsonRed)
          OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Título de la rifa") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          OutlinedTextField(value = prize, onValueChange = { prize = it }, label = { Text("Premio") }, singleLine = true, modifier = Modifier.fillMaxWidth())
          Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(value = price, onValueChange = { price = it }, label = { Text("Valor boleta") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), singleLine = true, modifier = Modifier.weight(1f))
            OutlinedTextField(value = total, onValueChange = { total = it }, label = { Text("Total boletas") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.weight(1f))
          }
          Button(
              onClick = {
                val p = price.toDoubleOrNull() ?: 10.0
                val t = total.toIntOrNull() ?: 100
                if (title.isNotBlank()) {
                  onAddRaffle(title, p, t, prize.ifBlank { "Efectivo" }, todayString())
                  title = ""
                  prize = ""
                }
              },
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(4.dp))
            Text("Crear Rifa")
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cerrar", color = CrimsonRed) }
      },
  )
}

@Composable
fun PaymentsReportAndLogsDialog(
    title: String,
    allClients: List<ClientWithLoans>,
    payments: List<PaymentEntity>,
    onOpenClient: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
  val confirmed = payments.filter { !it.isTemporary }
  val clientMap = remember(allClients) { allClients.associateBy { it.client.id } }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text(title, fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text(
              text = "Total movimientos: ${confirmed.size} • Recaudado: ${formatMoney(confirmed.sumOf { it.amount })}",
              fontWeight = FontWeight.Bold,
              color = AccentGreen,
              style = MaterialTheme.typography.bodySmall,
          )
          if (confirmed.isEmpty()) {
            Text("Aún no hay pagos registrados.", color = SlateGray)
          } else {
            LazyColumn(modifier = Modifier.fillMaxWidth().height(280.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
              items(confirmed, key = { it.id }) { p ->
                val cName = clientMap[p.clientId]?.client?.name ?: "Cliente #${p.clientId}"
                Card(
                    onClick = {
                      onDismiss()
                      onOpenClient(p.clientId)
                    },
                    colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                    border = BorderStroke(1.dp, DividerGray),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                  Column(modifier = Modifier.padding(8.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                      Text(cName, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                      Text(formatMoney(p.amount), fontWeight = FontWeight.ExtraBold, color = AccentGreen)
                    }
                    Text("${p.date} • ${p.paymentMethod} • Saldo: ${formatMoney(p.balanceAfter)}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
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
fun ClientPickerDialog(
    title: String,
    clients: List<ClientWithLoans>,
    onSelectClient: (ClientWithLoans) -> Unit,
    onDismiss: () -> Unit,
) {
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = { Text(title, fontWeight = FontWeight.Bold, color = CrimsonRed) },
      text = {
        LazyColumn(modifier = Modifier.fillMaxWidth().height(280.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
          items(clients, key = { it.client.id }) { item ->
            OutlinedButton(
                onClick = {
                  onDismiss()
                  onSelectClient(item)
                },
                shape = RoundedCornerShape(8.dp),
                border = BorderStroke(1.dp, CardBorderGray),
                modifier = Modifier.fillMaxWidth(),
            ) {
              Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(item.client.name, color = InkBlack, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                Text(formatMoney(item.totalBalance), color = CrimsonRed, fontWeight = FontWeight.Bold)
              }
            }
          }
        }
      },
      confirmButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}

@Composable
fun HelpGuideDialog(onDismiss: () -> Unit) {
  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Help, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Ayuda • RutaCobro", fontWeight = FontWeight.Bold)
        }
      },
      text = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
          Text("• Ruta Principal: Busca por nombre/ID/teléfono y filtra por Todos, Posición o Grupos.", style = MaterialTheme.typography.bodySmall)
          Text("• Voz: Pulsa el ícono de micrófono para dictar clientes y préstamos automáticamente.", style = MaterialTheme.typography.bodySmall)
          Text("• Cobros y Ventas: Registra abonos (efectivo, Nequi, bancos), pagos temporales y ventas a crédito o contado.", style = MaterialTheme.typography.bodySmall)
          Text("• Tarjeta de Cobro y Cartera General: Comparte reportes en imagen vía WhatsApp y FileProvider.", style = MaterialTheme.typography.bodySmall)
        }
      },
      confirmButton = {
        Button(onClick = onDismiss, colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed)) {
          Text("Entendido")
        }
      },
  )
}
