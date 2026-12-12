package com.example.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore by preferencesDataStore(name = "rutacobro_prefs")

data class DisplaySettings(
    val compactList: Boolean = false,
    val showIcons: Boolean = true,
    val hideClients: Boolean = false,
    val fontScale: Float = 1.0f,
    val rowHeightScale: Float = 1.0f,
    val lowSignalMode: Boolean = false,
    val pinCode: String = "1234",
    val companyName: String = "RutaCobro Finanzas",
    val companyNit: String = "900.123.456-7",
    val companyPhone: String = "3001234567",
    val companyAddress: String = "Calle Principal # 10-20",
    val receiptNote: String = "Gracias por su pago puntual.",
    val collectSundays: Boolean = false,
    val allowFreeDays: Boolean = false,
    val excludeHolidayMora: Boolean = true,
    val receiptStyle: String = "CLÁSICO",
    val printerName: String = "",
    val printerAddress: String = "",
    val trackGps: Boolean = true,
    val helpWhatsAppNumber: String = "573001234567",
)

class SessionPreferences(private val context: Context) {
  companion object {
    private val KEY_LOGGED_IN_USER = stringPreferencesKey("logged_in_user")
    private val KEY_FONT_SCALE = floatPreferencesKey("font_scale")
    private val KEY_ROUTE_CODE = stringPreferencesKey("route_code")
    private val KEY_COMPACT_LIST = booleanPreferencesKey("compact_list")
    private val KEY_SHOW_ICONS = booleanPreferencesKey("show_icons")
    private val KEY_HIDE_CLIENTS = booleanPreferencesKey("hide_clients")
    private val KEY_ROW_HEIGHT_SCALE = floatPreferencesKey("row_height_scale")
    private val KEY_LOW_SIGNAL_MODE = booleanPreferencesKey("low_signal_mode")
    private val KEY_PIN_CODE = stringPreferencesKey("pin_code")
    private val KEY_COMPANY_NAME = stringPreferencesKey("company_name")
    private val KEY_COMPANY_NIT = stringPreferencesKey("company_nit")
    private val KEY_COMPANY_PHONE = stringPreferencesKey("company_phone")
    private val KEY_COMPANY_ADDRESS = stringPreferencesKey("company_address")
    private val KEY_RECEIPT_NOTE = stringPreferencesKey("receipt_note")
    private val KEY_COLLECT_SUNDAYS = booleanPreferencesKey("collect_sundays")
    private val KEY_ALLOW_FREE_DAYS = booleanPreferencesKey("allow_free_days")
    private val KEY_EXCLUDE_HOLIDAY_MORA = booleanPreferencesKey("exclude_holiday_mora")
    private val KEY_RECEIPT_STYLE = stringPreferencesKey("receipt_style")
    private val KEY_PRINTER_NAME = stringPreferencesKey("printer_name")
    private val KEY_PRINTER_ADDRESS = stringPreferencesKey("printer_address")
    private val KEY_TRACK_GPS = booleanPreferencesKey("track_gps")
    private val KEY_HELP_WHATSAPP = stringPreferencesKey("help_whatsapp")
  }

  val loggedInUser: Flow<String?> =
      context.dataStore.data.map { prefs -> prefs[KEY_LOGGED_IN_USER] }

  val fontScale: Flow<Float> =
      context.dataStore.data.map { prefs -> prefs[KEY_FONT_SCALE] ?: 1.0f }

  val routeCode: Flow<String> =
      context.dataStore.data.map { prefs -> prefs[KEY_ROUTE_CODE] ?: "RUTA-01" }

  val displaySettings: Flow<DisplaySettings> =
      context.dataStore.data.map { prefs ->
        DisplaySettings(
            compactList = prefs[KEY_COMPACT_LIST] ?: false,
            showIcons = prefs[KEY_SHOW_ICONS] ?: true,
            hideClients = prefs[KEY_HIDE_CLIENTS] ?: false,
            fontScale = prefs[KEY_FONT_SCALE] ?: 1.0f,
            rowHeightScale = prefs[KEY_ROW_HEIGHT_SCALE] ?: 1.0f,
            lowSignalMode = prefs[KEY_LOW_SIGNAL_MODE] ?: false,
            pinCode = prefs[KEY_PIN_CODE] ?: "1234",
            companyName = prefs[KEY_COMPANY_NAME] ?: "RutaCobro Finanzas",
            companyNit = prefs[KEY_COMPANY_NIT] ?: "900.123.456-7",
            companyPhone = prefs[KEY_COMPANY_PHONE] ?: "3001234567",
            companyAddress = prefs[KEY_COMPANY_ADDRESS] ?: "Calle Principal # 10-20",
            receiptNote = prefs[KEY_RECEIPT_NOTE] ?: "Gracias por su pago puntual.",
            collectSundays = prefs[KEY_COLLECT_SUNDAYS] ?: false,
            allowFreeDays = prefs[KEY_ALLOW_FREE_DAYS] ?: false,
            excludeHolidayMora = prefs[KEY_EXCLUDE_HOLIDAY_MORA] ?: true,
            receiptStyle = prefs[KEY_RECEIPT_STYLE] ?: "CLÁSICO",
            printerName = prefs[KEY_PRINTER_NAME] ?: "",
            printerAddress = prefs[KEY_PRINTER_ADDRESS] ?: "",
            trackGps = prefs[KEY_TRACK_GPS] ?: true,
            helpWhatsAppNumber = prefs[KEY_HELP_WHATSAPP] ?: "573001234567",
        )
      }

  suspend fun setLoggedInUser(username: String?) {
    context.dataStore.edit { prefs ->
      if (username == null) prefs.remove(KEY_LOGGED_IN_USER) else prefs[KEY_LOGGED_IN_USER] = username
    }
  }

  suspend fun setFontScale(scale: Float) {
    context.dataStore.edit { prefs -> prefs[KEY_FONT_SCALE] = scale }
  }

  suspend fun setRouteCode(code: String) {
    context.dataStore.edit { prefs -> prefs[KEY_ROUTE_CODE] = code }
  }

  suspend fun setCompactList(enabled: Boolean) {
    context.dataStore.edit { prefs -> prefs[KEY_COMPACT_LIST] = enabled }
  }

  suspend fun setShowIcons(enabled: Boolean) {
    context.dataStore.edit { prefs -> prefs[KEY_SHOW_ICONS] = enabled }
  }

  suspend fun setHideClients(enabled: Boolean) {
    context.dataStore.edit { prefs -> prefs[KEY_HIDE_CLIENTS] = enabled }
  }

  suspend fun setRowHeightScale(scale: Float) {
    context.dataStore.edit { prefs -> prefs[KEY_ROW_HEIGHT_SCALE] = scale }
  }

  suspend fun setLowSignalMode(enabled: Boolean) {
    context.dataStore.edit { prefs -> prefs[KEY_LOW_SIGNAL_MODE] = enabled }
  }

  suspend fun setPinCode(pin: String) {
    context.dataStore.edit { prefs -> prefs[KEY_PIN_CODE] = pin }
  }

  suspend fun updateCompanyConfig(
      name: String,
      nit: String,
      phone: String,
      address: String,
      receiptNote: String,
      collectSundays: Boolean,
      allowFreeDays: Boolean,
      excludeHolidayMora: Boolean,
  ) {
    context.dataStore.edit { prefs ->
      prefs[KEY_COMPANY_NAME] = name
      prefs[KEY_COMPANY_NIT] = nit
      prefs[KEY_COMPANY_PHONE] = phone
      prefs[KEY_COMPANY_ADDRESS] = address
      prefs[KEY_RECEIPT_NOTE] = receiptNote
      prefs[KEY_COLLECT_SUNDAYS] = collectSundays
      prefs[KEY_ALLOW_FREE_DAYS] = allowFreeDays
      prefs[KEY_EXCLUDE_HOLIDAY_MORA] = excludeHolidayMora
    }
  }

  suspend fun setExcludeHolidayMora(enabled: Boolean) {
    context.dataStore.edit { prefs -> prefs[KEY_EXCLUDE_HOLIDAY_MORA] = enabled }
  }

  suspend fun setReceiptStyle(style: String) {
    context.dataStore.edit { prefs -> prefs[KEY_RECEIPT_STYLE] = style }
  }

  suspend fun setSystemConfig(
      routeCode: String,
      printerName: String,
      printerAddress: String,
      compactList: Boolean,
      trackGps: Boolean,
      helpWhatsAppNumber: String,
  ) {
    context.dataStore.edit { prefs ->
      if (routeCode.isNotBlank()) prefs[KEY_ROUTE_CODE] = routeCode.trim().uppercase()
      prefs[KEY_PRINTER_NAME] = printerName
      prefs[KEY_PRINTER_ADDRESS] = printerAddress
      prefs[KEY_COMPACT_LIST] = compactList
      prefs[KEY_TRACK_GPS] = trackGps
      if (helpWhatsAppNumber.isNotBlank()) prefs[KEY_HELP_WHATSAPP] = helpWhatsAppNumber.trim()
    }
  }
}
