package com.example.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ExitToApp
import androidx.compose.material.icons.automirrored.filled.Help
import androidx.compose.material.icons.automirrored.filled.ListAlt
import androidx.compose.material.icons.automirrored.filled.Notes
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddBox
import androidx.compose.material.icons.filled.AddCircle
import androidx.compose.material.icons.filled.Assessment
import androidx.compose.material.icons.filled.AttachMoney
import androidx.compose.material.icons.filled.Backup
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.BrandingWatermark
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Category
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.ConfirmationNumber
import androidx.compose.material.icons.filled.CreditScore
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.EventAvailable
import androidx.compose.material.icons.filled.EventBusy
import androidx.compose.material.icons.filled.FiberNew
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.HourglassBottom
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.MoneyOff
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Percent
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PointOfSale
import androidx.compose.material.icons.filled.Receipt
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.RequestQuote
import androidx.compose.material.icons.filled.Restore
import androidx.compose.material.icons.filled.Route
import androidx.compose.material.icons.filled.ScheduleSend
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.ShoppingBag
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.SignalCellularAlt
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Summarize
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material.icons.filled.Today
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.ui.theme.AccentAmber
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.CrimsonRedLight
import com.example.ui.theme.DividerGray
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground

enum class DrawerMenuAction {
  // Direct shortcuts
  AYUDA,
  PRINCIPAL,
  TM_FAVORITOS,
  BAJA_SENAL_INTERNET,
  VISITA_GENERAL,
  VISITA_X_DIA,
  HACE_X_DIAS_NO_PAGAN,
  POR_TERMINAR_DE_PAGAR,
  CON_CUOTAS_ATRASADAS,
  AGENDADOS,
  RESUMEN,
  CAJA,
  CREAR_CLIENTE,
  CALCULADORA,
  CARTERA_GENERAL,
  ABONO_CLIENTE,
  PRESTAMOS,
  GRUPOS,
  MIS_USUARIOS,
  LLAVERO,
  ADMINISTRAR_RIFAS,

  // Reportes Varios
  CENTRO_DESCARGAS,
  RECUPERAR_CLIENTE,
  GANANCIAS,
  BASES,
  MIS_GASTOS,
  NOTAS,
  ENRUTAR_ORDENAR_1,
  ENRUTAR_ORDENAR_2,
  CLIENTES_OCULTOS,
  CLIENTES_NUEVOS,
  CLIENTES_RENOVADOS,

  // Registros
  AGREGAR_USUARIO,
  NUEVA_BASE,
  REGISTRE_GASTOS,

  // Reportes Pagos
  CANCELACIONES_X_DIA,
  MEDIO_DE_PAGO,
  ABONO_POR_DIA,
  PAGOS,
  RECAUDO_COBRADOR,
  REGISTRADOS_TEMPORARIAMENTE,
  COBROS_ADICIONALES,

  // Reportes Cartera
  PRESTAMOS_VENCIDOS,
  CUOTAS_PARA_TERMINAR,

  // Configuración
  COPIA_DE_SEGURIDAD,
  FERIADOS_FESTIVOS,
  PERFIL,
  AVERIGUAR_INTERES,
  EMPRESA,
  SISTEMA_CONFIGURACION,
  PLANTILLA_MENSAJES,
  PLANTILLA_RECIBOS,
  CREAR_CUENTA_AMIGO,

  // Venta Artículos
  REGISTRAR_PRODUCTO,
  REGISTRAR_VENTA,
  AGREGAR_EXISTENCIAS,
  MARCA,
  COMPRA,
  PROVEEDOR,
  CATEGORIA,
  PRODUCTOS,
  PRODUCTOS_VENDIDOS,
  VENTAS,

  SALIR,
}

private data class DrawerMenuItemData(
    val action: DrawerMenuAction,
    val label: String,
    val icon: ImageVector,
    val tint: Color = InkBlack,
    val badge: String? = null,
)

private data class DrawerSectionData(
    val key: String,
    val title: String,
    val icon: ImageVector,
    val tint: Color,
    val children: List<DrawerMenuItemData>,
)

@Composable
fun AppNavigationDrawerContent(
    routeCode: String,
    loggedInUser: String?,
    lowSignalMode: Boolean,
    pendingOfflineCount: Int = 0,
    selectedAction: DrawerMenuAction?,
    onSelectAction: (DrawerMenuAction) -> Unit,
) {
  val expandedSections = remember { mutableStateMapOf<String, Boolean>() }

  val shortcuts =
      listOf(
          DrawerMenuItemData(DrawerMenuAction.AYUDA, "Ayuda (WhatsApp)", Icons.AutoMirrored.Filled.Help, AccentGreen),
          DrawerMenuItemData(DrawerMenuAction.PRINCIPAL, "Principal", Icons.Default.Home, CrimsonRed),
          DrawerMenuItemData(DrawerMenuAction.TM_FAVORITOS, "TM Favoritos", Icons.Default.Star, AccentAmber),
          DrawerMenuItemData(
              DrawerMenuAction.BAJA_SENAL_INTERNET,
              "Baja Señal Internet",
              Icons.Default.SignalCellularAlt,
              if (lowSignalMode) AccentGreen else SlateGray,
              badge =
                  when {
                    pendingOfflineCount > 0 -> "$pendingOfflineCount"
                    lowSignalMode -> "ON"
                    else -> null
                  },
          ),
          DrawerMenuItemData(DrawerMenuAction.VISITA_GENERAL, "Visita General", Icons.AutoMirrored.Filled.ListAlt, AccentBlue),
          DrawerMenuItemData(DrawerMenuAction.VISITA_X_DIA, "Visita x Dia", Icons.Default.Today, AccentGreen),
          DrawerMenuItemData(DrawerMenuAction.HACE_X_DIAS_NO_PAGAN, "Hace x Dias No Pagan", Icons.Default.EventBusy, CrimsonRed),
          DrawerMenuItemData(DrawerMenuAction.POR_TERMINAR_DE_PAGAR, "Estan Por Terminar de Pagar", Icons.Default.HourglassBottom, AccentBlue),
          DrawerMenuItemData(DrawerMenuAction.CON_CUOTAS_ATRASADAS, "Con Cuotas Atrasadas", Icons.Default.Warning, CrimsonRed),
          DrawerMenuItemData(DrawerMenuAction.AGENDADOS, "Agendados", Icons.Default.CalendarMonth, AccentAmber),
          DrawerMenuItemData(DrawerMenuAction.RESUMEN, "Resumen", Icons.Default.Summarize, AccentBlue),
          DrawerMenuItemData(DrawerMenuAction.CAJA, "Caja", Icons.Default.PointOfSale, AccentGreen),
          DrawerMenuItemData(DrawerMenuAction.CREAR_CLIENTE, "+ Crear un Cliente", Icons.Default.PersonAdd, CrimsonRed),
          DrawerMenuItemData(DrawerMenuAction.CALCULADORA, "Calculadora", Icons.Default.Calculate, InkBlack),
          DrawerMenuItemData(DrawerMenuAction.CARTERA_GENERAL, "Cartera General", Icons.Default.AccountBalanceWallet, CrimsonRed),
          DrawerMenuItemData(DrawerMenuAction.ABONO_CLIENTE, "Abono Cliente", Icons.Default.Payments, AccentGreen),
          DrawerMenuItemData(DrawerMenuAction.PRESTAMOS, "Prestamos", Icons.Default.RequestQuote, AccentBlue),
          DrawerMenuItemData(DrawerMenuAction.GRUPOS, "Grupos", Icons.Default.Groups, InkBlack),
          DrawerMenuItemData(DrawerMenuAction.MIS_USUARIOS, "Mis Usuarios", Icons.Default.People, AccentBlue),
          DrawerMenuItemData(DrawerMenuAction.LLAVERO, "Llavero", Icons.Default.Key, AccentAmber),
          DrawerMenuItemData(
              DrawerMenuAction.ADMINISTRAR_RIFAS,
              "Administrar Rifas",
              Icons.Default.ConfirmationNumber,
              CrimsonRed,
              badge = "Nuevo",
          ),
      )

  val sections =
      listOf(
          DrawerSectionData(
              key = "REPORTES_VARIOS",
              title = "Reportes Varios",
              icon = Icons.Default.Assessment,
              tint = InkBlack,
              children =
                  listOf(
                      DrawerMenuItemData(DrawerMenuAction.CENTRO_DESCARGAS, "Centro Descargas", Icons.Default.Download, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.RECUPERAR_CLIENTE, "Recuperar Cliente", Icons.Default.Restore, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.AGENDADOS, "Agendados", Icons.Default.CalendarMonth, AccentAmber),
                      DrawerMenuItemData(DrawerMenuAction.GANANCIAS, "Ganancias", Icons.Default.AttachMoney, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.BASES, "Bases", Icons.Default.AccountBalance, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.MIS_GASTOS, "Mis Gastos", Icons.Default.MoneyOff, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.MIS_USUARIOS, "Mis Usuarios", Icons.Default.People, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.NOTAS, "Notas", Icons.AutoMirrored.Filled.Notes, InkBlack),
                      DrawerMenuItemData(DrawerMenuAction.ENRUTAR_ORDENAR_1, "Enrutar/Ordenar #1", Icons.Default.Route, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.ENRUTAR_ORDENAR_2, "Enrutar/Ordenar #2", Icons.Default.Route, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.CLIENTES_OCULTOS, "Clientes Ocultos", Icons.Default.VisibilityOff, SlateGray),
                      DrawerMenuItemData(DrawerMenuAction.CLIENTES_NUEVOS, "Clientes Nuevos", Icons.Default.FiberNew, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.CLIENTES_RENOVADOS, "Clientes Renovados", Icons.Default.CreditScore, AccentAmber),
                  ),
          ),
          DrawerSectionData(
              key = "REGISTROS",
              title = "Registros",
              icon = Icons.Default.ReceiptLong,
              tint = SlateGray,
              children =
                  listOf(
                      DrawerMenuItemData(DrawerMenuAction.AGREGAR_USUARIO, "Agregar Usuario", Icons.Default.PersonAdd, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.NUEVA_BASE, "Nueva Base", Icons.Default.AccountBalance, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.REGISTRE_GASTOS, "Registre Gastos", Icons.Default.MoneyOff, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.GRUPOS, "Grupos", Icons.Default.Groups, InkBlack),
                  ),
          ),
          DrawerSectionData(
              key = "REPORTES_PAGOS",
              title = "Reportes Pagos",
              icon = Icons.Default.BarChart,
              tint = AccentGreen,
              children =
                  listOf(
                      DrawerMenuItemData(DrawerMenuAction.ABONO_CLIENTE, "Abono Cliente", Icons.Default.Payments, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.CANCELACIONES_X_DIA, "Cancelaciones x Día", Icons.Default.EventAvailable, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.MEDIO_DE_PAGO, "Medio De Pago", Icons.Default.AccountBalanceWallet, InkBlack),
                      DrawerMenuItemData(DrawerMenuAction.ABONO_POR_DIA, "Abono por Día", Icons.Default.Today, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.PAGOS, "Pagos", Icons.Default.Receipt, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.RECAUDO_COBRADOR, "Recaudo Cobrador", Icons.Default.PointOfSale, CrimsonRed),
                      DrawerMenuItemData(
                          DrawerMenuAction.REGISTRADOS_TEMPORARIAMENTE,
                          "Registrados Temporariamente",
                          Icons.Default.ScheduleSend,
                          AccentAmber,
                          badge = if (pendingOfflineCount > 0) "$pendingOfflineCount" else null,
                      ),
                      DrawerMenuItemData(DrawerMenuAction.COBROS_ADICIONALES, "Cobros Adicionales", Icons.Default.AddCircle, AccentBlue),
                  ),
          ),
          DrawerSectionData(
              key = "REPORTES_CARTERA",
              title = "Reportes Cartera",
              icon = Icons.Default.DateRange,
              tint = CrimsonRed,
              children =
                  listOf(
                      DrawerMenuItemData(DrawerMenuAction.CARTERA_GENERAL, "Cartera General", Icons.Default.AccountBalanceWallet, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.PRESTAMOS, "Prestamos", Icons.Default.RequestQuote, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.PRESTAMOS_VENCIDOS, "Prestamos Vencidos", Icons.Default.Warning, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.CUOTAS_PARA_TERMINAR, "Cuotas Para Terminar", Icons.Default.HourglassBottom, AccentAmber),
                      DrawerMenuItemData(DrawerMenuAction.HACE_X_DIAS_NO_PAGAN, "Hace x Dias No Pagan", Icons.Default.EventBusy, CrimsonRed),
                  ),
          ),
          DrawerSectionData(
              key = "CONFIGURACION",
              title = "Configuración",
              icon = Icons.Default.Settings,
              tint = InkBlack,
              children =
                  listOf(
                      DrawerMenuItemData(DrawerMenuAction.COPIA_DE_SEGURIDAD, "Copia de Seguridad", Icons.Default.Backup, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.FERIADOS_FESTIVOS, "Feriados / Festivos", Icons.Default.CalendarMonth, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.PERFIL, "Perfil", Icons.Default.Badge, InkBlack),
                      DrawerMenuItemData(DrawerMenuAction.AVERIGUAR_INTERES, "Averiguar Interes", Icons.Default.Percent, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.LLAVERO, "Llavero", Icons.Default.Key, AccentAmber),
                      DrawerMenuItemData(DrawerMenuAction.EMPRESA, "Empresa", Icons.Default.Business, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.SISTEMA_CONFIGURACION, "Configuracion", Icons.Default.Settings, InkBlack),
                      DrawerMenuItemData(DrawerMenuAction.PLANTILLA_MENSAJES, "Plantilla Mensajes", Icons.Default.Chat, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.PLANTILLA_RECIBOS, "Plantilla Recibos", Icons.Default.ReceiptLong, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.CREAR_CUENTA_AMIGO, "Crear Cuenta A Un Amig@", Icons.Default.Share, CrimsonRed),
                  ),
          ),
          DrawerSectionData(
              key = "VENTA_ARTICULOS",
              title = "Venta Articulos",
              icon = Icons.Default.ShoppingCart,
              tint = AccentBlue,
              children =
                  listOf(
                      DrawerMenuItemData(DrawerMenuAction.CREAR_CLIENTE, "Crear un Cliente", Icons.Default.PersonAdd, CrimsonRed),
                      DrawerMenuItemData(DrawerMenuAction.REGISTRAR_PRODUCTO, "Registrar Producto", Icons.Default.AddBox, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.REGISTRAR_VENTA, "Registrar Venta", Icons.Default.ShoppingCart, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.AGREGAR_EXISTENCIAS, "Agregar Existencias", Icons.Default.Sync, AccentAmber),
                      DrawerMenuItemData(DrawerMenuAction.MARCA, "Marca", Icons.Default.BrandingWatermark, InkBlack),
                      DrawerMenuItemData(DrawerMenuAction.COMPRA, "Compra", Icons.Default.ShoppingBag, AccentBlue),
                      DrawerMenuItemData(DrawerMenuAction.PROVEEDOR, "Proveedor", Icons.Default.LocalShipping, SlateGray),
                      DrawerMenuItemData(DrawerMenuAction.CATEGORIA, "Categoria", Icons.Default.Category, AccentAmber),
                      DrawerMenuItemData(DrawerMenuAction.PRODUCTOS, "Productos", Icons.Default.Inventory, InkBlack),
                      DrawerMenuItemData(DrawerMenuAction.PRODUCTOS_VENDIDOS, "Productos Vendidos", Icons.Default.Assessment, AccentGreen),
                      DrawerMenuItemData(DrawerMenuAction.VENTAS, "Ventas", Icons.Default.Receipt, CrimsonRed),
                  ),
          ),
      )

  ModalDrawerSheet(
      drawerContainerColor = PureWhite,
      modifier = Modifier.width(304.dp).fillMaxHeight(),
  ) {
    Column(
        modifier =
            Modifier.fillMaxWidth()
                .background(CrimsonRed)
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 18.dp),
    ) {
      Text(
          text = stringResource(R.string.app_name),
          style = MaterialTheme.typography.headlineSmall,
          color = PureWhite,
          fontWeight = FontWeight.ExtraBold,
      )
      Spacer(Modifier.height(2.dp))
      Text(
          text = "${loggedInUser ?: "Cobrador"} • $routeCode",
          style = MaterialTheme.typography.bodySmall,
          color = PureWhite.copy(alpha = 0.9f),
      )
    }

    Column(
        modifier =
            Modifier.fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(vertical = 6.dp),
    ) {
      shortcuts.forEach { item ->
        DrawerLeafRow(
            item = item,
            isSelected = selectedAction == item.action,
            indented = false,
            onClick = { onSelectAction(item.action) },
        )
        if (item.action == DrawerMenuAction.AYUDA ||
            item.action == DrawerMenuAction.AGENDADOS ||
            item.action == DrawerMenuAction.LLAVERO ||
            item.action == DrawerMenuAction.ADMINISTRAR_RIFAS
        ) {
          HorizontalDivider(color = DividerGray, modifier = Modifier.padding(vertical = 4.dp))
        }
      }

      sections.forEach { section ->
        val isExpanded = expandedSections[section.key] == true
        Row(
            modifier =
                Modifier.fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 2.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (isExpanded) SoftGrayBackground else Color.Transparent)
                    .clickable { expandedSections[section.key] = !isExpanded }
                    .padding(horizontal = 12.dp, vertical = 10.dp)
                    .testTag("drawer_section_${section.key}"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
          Icon(
              imageVector = section.icon,
              contentDescription = null,
              tint = section.tint,
              modifier = Modifier.size(20.dp),
          )
          Spacer(Modifier.width(12.dp))
          Text(
              text = "${if (isExpanded) "-" else "+"} ${section.title}",
              style = MaterialTheme.typography.bodyMedium,
              fontWeight = FontWeight.Bold,
              color = if (isExpanded) CrimsonRed else InkBlack,
              modifier = Modifier.weight(1f),
          )
          Icon(
              imageVector = if (isExpanded) Icons.Default.Remove else Icons.Default.Add,
              contentDescription = if (isExpanded) "Colapsar" else "Expandir",
              tint = if (isExpanded) CrimsonRed else SlateGray,
              modifier = Modifier.size(18.dp),
          )
        }

        AnimatedVisibility(visible = isExpanded) {
          Column(modifier = Modifier.fillMaxWidth()) {
            section.children.forEach { child ->
              DrawerLeafRow(
                  item = child,
                  isSelected = selectedAction == child.action,
                  indented = true,
                  onClick = { onSelectAction(child.action) },
              )
            }
          }
        }
      }

      HorizontalDivider(color = DividerGray, modifier = Modifier.padding(vertical = 6.dp))

      DrawerLeafRow(
          item = DrawerMenuItemData(DrawerMenuAction.SALIR, "Salir", Icons.AutoMirrored.Filled.ExitToApp, CrimsonRed),
          isSelected = false,
          indented = false,
          onClick = { onSelectAction(DrawerMenuAction.SALIR) },
      )
    }
  }
}

@Composable
private fun DrawerLeafRow(
    item: DrawerMenuItemData,
    isSelected: Boolean,
    indented: Boolean,
    onClick: () -> Unit,
) {
  Row(
      modifier =
          Modifier.fillMaxWidth()
              .padding(
                  start = if (indented) 22.dp else 8.dp,
                  end = 8.dp,
                  top = 1.5.dp,
                  bottom = 1.5.dp,
              )
              .clip(RoundedCornerShape(8.dp))
              .background(if (isSelected) CrimsonRedLight else Color.Transparent)
              .clickable(onClick = onClick)
              .padding(horizontal = 12.dp, vertical = 9.dp)
              .testTag("drawer_item_${item.action.name}"),
      verticalAlignment = Alignment.CenterVertically,
  ) {
    Icon(
        imageVector = item.icon,
        contentDescription = null,
        tint = item.tint,
        modifier = Modifier.size(if (indented) 18.dp else 20.dp),
    )
    Spacer(Modifier.width(12.dp))
    Text(
        text = item.label,
        style = if (indented) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium,
        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
        color = if (isSelected) CrimsonRed else InkBlack,
        modifier = Modifier.weight(1f),
    )
    if (item.badge != null) {
      Surface(
          shape = RoundedCornerShape(10.dp),
          color = if (item.badge == "Nuevo" || item.badge.all { it.isDigit() }) CrimsonRed else AccentGreen,
      ) {
        Text(
            text = item.badge,
            color = PureWhite,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
        )
      }
    }
  }
}
