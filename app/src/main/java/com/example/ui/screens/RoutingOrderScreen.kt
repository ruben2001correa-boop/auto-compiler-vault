package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.ArrowDownward
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.Save
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.ClientWithLoans
import com.example.data.formatMoney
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
fun RoutingOrderScreen(
    mode: Int, // 1 = Dual column (#1), 2 = Single list quick sort (#2)
    allClients: List<ClientWithLoans>,
    onBack: () -> Unit,
    onSaveOrder: (orderedClientIds: List<Long>) -> Unit,
) {
  val sortedInitial = remember(allClients) { allClients.sortedBy { it.client.position } }

  // Dual-column state for Mode #1
  val leftColumn = remember(sortedInitial) {
    mutableStateListOf<ClientWithLoans>().apply {
      addAll(sortedInitial)
    }
  }
  val rightColumn = remember(sortedInitial) { mutableStateListOf<ClientWithLoans>() }

  // Single-list state for Mode #2
  val singleList = remember(sortedInitial) {
    mutableStateListOf<ClientWithLoans>().apply {
      addAll(sortedInitial)
    }
  }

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
              IconButton(onClick = onBack, modifier = Modifier.testTag("routing_back_button")) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver")
              }
            },
            title = {
              Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Route, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                    text = if (mode == 1) "Enrutar / Ordenar #1" else "Enrutar / Ordenar #2",
                    fontWeight = FontWeight.Bold,
                )
              }
            },
        )
      },
      bottomBar = {
        SurfaceBarSave(
            label = if (mode == 1) "Guardar Nuevo Enrutamiento (${rightColumn.size + leftColumn.size})" else "Guardar Orden (${singleList.size})",
            onSave = {
              val finalIds =
                  if (mode == 1) {
                    (rightColumn + leftColumn).map { it.client.id }
                  } else {
                    singleList.map { it.client.id }
                  }
              onSaveOrder(finalIds)
            },
        )
      },
  ) { innerPadding ->
    Box(
        modifier = Modifier.fillMaxSize().padding(innerPadding),
        contentAlignment = Alignment.TopCenter,
    ) {
      if (mode == 1) {
        Column(modifier = Modifier.widthIn(max = 700.dp).fillMaxSize().padding(10.dp)) {
          Text(
              text = "Toca → para pasar clientes al nuevo orden de cobro (columna derecha) o ← para devolverlos.",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
              modifier = Modifier.padding(bottom = 6.dp),
          )
          Row(
              modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            androidx.compose.material3.OutlinedButton(
                onClick = {
                  rightColumn.addAll(leftColumn)
                  leftColumn.clear()
                },
                enabled = leftColumn.isNotEmpty(),
                border = BorderStroke(1.dp, AccentGreen),
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                modifier = Modifier.weight(1f).height(34.dp),
            ) {
              Text("Mover Todos →", color = AccentGreen, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
            }
            androidx.compose.material3.OutlinedButton(
                onClick = {
                  leftColumn.addAll(rightColumn)
                  rightColumn.clear()
                },
                enabled = rightColumn.isNotEmpty(),
                border = BorderStroke(1.dp, CrimsonRed),
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                modifier = Modifier.weight(1f).height(34.dp),
            ) {
              Text("← Quitar Todos", color = CrimsonRed, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
            }
          }
          Row(
              modifier = Modifier.fillMaxSize(),
              horizontalArrangement = Arrangement.spacedBy(8.dp),
          ) {
            // Left Column: Sin Enrutar / Ruta Actual
            Column(
                modifier = Modifier.weight(1f).fillMaxHeight().background(SoftGrayBackground, RoundedCornerShape(8.dp)).padding(6.dp),
            ) {
              Text(
                  text = "Sin Enrutar (${leftColumn.size})",
                  style = MaterialTheme.typography.labelMedium,
                  fontWeight = FontWeight.Bold,
                  color = InkBlack,
                  modifier = Modifier.padding(4.dp),
              )
              HorizontalDivider(color = DividerGray)
              LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(top = 6.dp)) {
                itemsIndexed(leftColumn, key = { _, item -> item.client.id }) { _, item ->
                  Card(
                      colors = CardDefaults.cardColors(containerColor = PureWhite),
                      border = BorderStroke(1.dp, CardBorderGray),
                      modifier = Modifier.fillMaxWidth(),
                  ) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                      Column(modifier = Modifier.weight(1f)) {
                        Text(
                            "#${item.client.position} ${item.client.name}",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(formatMoney(item.totalBalance), style = MaterialTheme.typography.labelSmall, color = CrimsonRed)
                      }
                      IconButton(
                          onClick = {
                            leftColumn.remove(item)
                            rightColumn.add(item)
                          },
                          modifier = Modifier.size(34.dp).testTag("move_right_${item.client.id}"),
                      ) {
                        Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = "Mover a derecha", tint = AccentGreen)
                      }
                    }
                  }
                }
              }
            }

            // Right Column: Nuevo Orden Enrutado
            Column(
                modifier = Modifier.weight(1f).fillMaxHeight().background(SoftGrayBackground, RoundedCornerShape(8.dp)).padding(6.dp),
            ) {
              Text(
                  text = "Nuevo Orden (${rightColumn.size})",
                  style = MaterialTheme.typography.labelMedium,
                  fontWeight = FontWeight.Bold,
                  color = CrimsonRed,
                  modifier = Modifier.padding(4.dp),
              )
              HorizontalDivider(color = DividerGray)
              LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp), contentPadding = PaddingValues(top = 6.dp)) {
                itemsIndexed(rightColumn, key = { _, item -> item.client.id }) { index, item ->
                  Card(
                      colors = CardDefaults.cardColors(containerColor = PureWhite),
                      border = BorderStroke(1.dp, AccentGreen.copy(alpha = 0.6f)),
                      modifier = Modifier.fillMaxWidth(),
                  ) {
                    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) {
                      Text(
                          "${index + 1}. ${item.client.name}",
                          style = MaterialTheme.typography.labelMedium,
                          fontWeight = FontWeight.Bold,
                          maxLines = 1,
                          overflow = TextOverflow.Ellipsis,
                      )
                      Row(
                          modifier = Modifier.fillMaxWidth(),
                          horizontalArrangement = Arrangement.SpaceBetween,
                          verticalAlignment = Alignment.CenterVertically,
                      ) {
                        IconButton(
                            onClick = {
                              rightColumn.remove(item)
                              leftColumn.add(item)
                            },
                            modifier = Modifier.size(30.dp).testTag("move_left_${item.client.id}"),
                        ) {
                          Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Mover a izquierda", tint = CrimsonRed, modifier = Modifier.size(16.dp))
                        }
                        Row {
                          IconButton(
                              enabled = index > 0,
                              onClick = {
                                val moved = rightColumn.removeAt(index)
                                rightColumn.add(index - 1, moved)
                              },
                              modifier = Modifier.size(30.dp),
                          ) {
                            Icon(Icons.Default.ArrowUpward, contentDescription = "Subir", tint = AccentBlue, modifier = Modifier.size(16.dp))
                          }
                          IconButton(
                              enabled = index < rightColumn.lastIndex,
                              onClick = {
                                val moved = rightColumn.removeAt(index)
                                rightColumn.add(index + 1, moved)
                              },
                              modifier = Modifier.size(30.dp),
                          ) {
                            Icon(Icons.Default.ArrowDownward, contentDescription = "Bajar", tint = AccentBlue, modifier = Modifier.size(16.dp))
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      } else {
        LazyColumn(
            modifier = Modifier.widthIn(max = 600.dp).fillMaxSize(),
            contentPadding = PaddingValues(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          itemsIndexed(singleList, key = { _, item -> item.client.id }) { index, item ->
            Card(
                colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
                border = BorderStroke(1.dp, CardBorderGray),
                modifier = Modifier.fillMaxWidth(),
            ) {
              Row(
                  modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                  verticalAlignment = Alignment.CenterVertically,
              ) {
                Text(
                    text = "${index + 1}",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = CrimsonRed,
                    modifier = Modifier.width(30.dp),
                )
                Column(modifier = Modifier.weight(1f)) {
                  Text(item.client.name, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.bodyMedium)
                  Text("${item.client.address} • ${formatMoney(item.totalBalance)}", style = MaterialTheme.typography.labelSmall, color = SlateGray)
                }
                IconButton(
                    enabled = index > 0,
                    onClick = {
                      val moved = singleList.removeAt(index)
                      singleList.add(index - 1, moved)
                    },
                ) {
                  Icon(Icons.Default.ArrowUpward, contentDescription = "Subir", tint = AccentBlue)
                }
                IconButton(
                    enabled = index < singleList.lastIndex,
                    onClick = {
                      val moved = singleList.removeAt(index)
                      singleList.add(index + 1, moved)
                    },
                ) {
                  Icon(Icons.Default.ArrowDownward, contentDescription = "Bajar", tint = AccentBlue)
                }
              }
            }
          }
        }
      }
    }
  }
}

@Composable
private fun SurfaceBarSave(label: String, onSave: () -> Unit) {
  androidx.compose.material3.Surface(
      color = PureWhite,
      shadowElevation = 6.dp,
      modifier = Modifier.fillMaxWidth(),
  ) {
    Button(
        onClick = onSave,
        colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
        shape = RoundedCornerShape(8.dp),
        modifier =
            Modifier.fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 10.dp)
                .height(48.dp)
                .testTag("routing_save_button"),
    ) {
      Icon(Icons.Default.Save, contentDescription = null, modifier = Modifier.size(18.dp))
      Spacer(Modifier.width(8.dp))
      Text(label, fontWeight = FontWeight.Bold)
    }
  }
}
