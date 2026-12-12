package com.example.ui.modals

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DeleteSweep
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.AccentGreen
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground

@Composable
fun VoiceClientDialog(
    onDismiss: () -> Unit,
    onCreateFromVoice: (String) -> Unit,
    onToast: (String) -> Unit,
) {
  val context = LocalContext.current
  var voiceText by remember { mutableStateOf("") }
  var isListening by remember { mutableStateOf(false) }
  var statusLabel by remember { mutableStateOf("Listo para dictar o probar un ejemplo") }

  val speechRecognizer = remember {
    if (SpeechRecognizer.isRecognitionAvailable(context)) {
      SpeechRecognizer.createSpeechRecognizer(context)
    } else null
  }

  DisposableEffect(speechRecognizer) {
    if (speechRecognizer != null) {
      speechRecognizer.setRecognitionListener(
          object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
              isListening = true
              statusLabel = "Escuchando... habla ahora"
            }

            override fun onBeginningOfSpeech() {}

            override fun onRmsChanged(rmsdB: Float) {}

            override fun onBufferReceived(buffer: ByteArray?) {}

            override fun onEndOfSpeech() {
              isListening = false
              statusLabel = "Procesando dictado..."
            }

            override fun onError(error: Int) {
              isListening = false
              statusLabel = "No se pudo capturar audio (código $error). Puedes editar el texto."
            }

            override fun onResults(results: Bundle?) {
              isListening = false
              val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
              val spoken = matches?.firstOrNull()
              if (!spoken.isNullOrBlank()) {
                voiceText = if (voiceText.isBlank()) spoken else "$voiceText $spoken"
                statusLabel = "Dictado capturado correctamente"
              }
            }

            override fun onPartialResults(partialResults: Bundle?) {
              val partial =
                  partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
              if (!partial.isNullOrBlank()) {
                statusLabel = "Oyendo: $partial"
              }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
          }
      )
    }
    onDispose { speechRecognizer?.destroy() }
  }

  fun startListening() {
    if (speechRecognizer == null) {
      statusLabel = "Reconocimiento de voz no disponible en este dispositivo; usa Ejemplo#1, Ejemplo#2 o escribe."
      onToast("Reconocimiento de voz no disponible; puedes usar los ejemplos o escribir")
      return
    }
    val intent =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
          putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          putExtra(RecognizerIntent.EXTRA_LANGUAGE, "es-CO")
          putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        }
    speechRecognizer.startListening(intent)
  }

  val permissionLauncher =
      rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
          startListening()
        } else {
          statusLabel = "Permiso de micrófono denegado."
          onToast("Se necesita permiso de micrófono para dictar por voz")
        }
      }

  AlertDialog(
      onDismissRequest = onDismiss,
      containerColor = PureWhite,
      title = {
        Row(verticalAlignment = Alignment.CenterVertically) {
          Icon(Icons.Default.Mic, contentDescription = null, tint = CrimsonRed)
          Spacer(Modifier.width(8.dp))
          Text("Crea Clientes Usando Su Voz", fontWeight = FontWeight.Bold, color = InkBlack)
        }
      },
      text = {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
          Card(
              colors = CardDefaults.cardColors(containerColor = SoftGrayBackground),
              border = BorderStroke(1.dp, CardBorderGray),
              modifier = Modifier.fillMaxWidth(),
          ) {
            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
              Text("Guía de dictado:", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium, color = CrimsonRed)
              Text(
                  text = "Di: \"Nombre [Nombre], cédula [Número], celular [Teléfono], dirección [Dirección], préstamo [Monto] al [Interés]% [diario/semanal] en [Cuotas] cuotas\"",
                  style = MaterialTheme.typography.bodySmall,
                  color = SlateGray,
              )
            }
          }

          Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.spacedBy(6.dp),
          ) {
            OutlinedButton(
                onClick = {
                  voiceText =
                      "Nombre Carlos Mendoza, cedula 10987654, celular 3104445566, direccion Carrera 5 # 12-30, prestamo 300 al 20% diario en 20 cuotas"
                  statusLabel = "Ejemplo#1 cargado (Préstamo diario)"
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, AccentBlue),
                modifier = Modifier.weight(1f).testTag("voice_example_1"),
            ) {
              Text("Ejemplo#1", style = MaterialTheme.typography.labelSmall, color = AccentBlue)
            }
            OutlinedButton(
                onClick = {
                  voiceText =
                      "Nombre Ana Maria Torres, dni 52334455, celular 3158889900, direccion Av Principal 45, prestamo 500 al 20% en 20 dias"
                  statusLabel = "Ejemplo#2 cargado (20 días)"
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, AccentBlue),
                modifier = Modifier.weight(1f).testTag("voice_example_2"),
            ) {
              Text("Ejemplo#2", style = MaterialTheme.typography.labelSmall, color = AccentBlue)
            }
            OutlinedButton(
                onClick = {
                  voiceText = ""
                  statusLabel = "Texto borrado"
                },
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, CrimsonRed),
                modifier = Modifier.weight(1f).testTag("voice_clear_button"),
            ) {
              Icon(Icons.Default.DeleteSweep, contentDescription = null, modifier = Modifier.size(14.dp), tint = CrimsonRed)
              Spacer(Modifier.width(2.dp))
              Text("Borrar texto", style = MaterialTheme.typography.labelSmall, color = CrimsonRed)
            }
          }

          OutlinedTextField(
              value = voiceText,
              onValueChange = { voiceText = it },
              label = { Text("Texto dictado") },
              minLines = 3,
              maxLines = 5,
              modifier = Modifier.fillMaxWidth().testTag("voice_text_input"),
          )

          Text(
              text = statusLabel,
              style = MaterialTheme.typography.labelSmall,
              color = if (isListening) CrimsonRed else SlateGray,
              fontWeight = FontWeight.Medium,
          )

          Button(
              onClick = {
                if (isListening) {
                  speechRecognizer?.stopListening()
                  isListening = false
                } else {
                  val granted =
                      ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
                          PackageManager.PERMISSION_GRANTED
                  if (granted) startListening()
                  else permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
              },
              shape = RoundedCornerShape(8.dp),
              colors =
                  ButtonDefaults.buttonColors(
                      containerColor = if (isListening) InkBlack else CrimsonRed,
                      contentColor = PureWhite,
                  ),
              modifier = Modifier.fillMaxWidth().height(48.dp).testTag("voice_speak_button"),
          ) {
            Icon(Icons.Default.Mic, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                text = if (isListening) "DETENER GRABACIÓN..." else "PRESIONA Y HABLA...",
                fontWeight = FontWeight.ExtraBold,
            )
          }
        }
      },
      confirmButton = {
        Button(
            onClick = {
              if (voiceText.isNotBlank()) {
                onCreateFromVoice(voiceText)
                onDismiss()
              } else {
                onToast("Dicta o selecciona un ejemplo antes de enviar")
              }
            },
            colors = ButtonDefaults.buttonColors(containerColor = AccentGreen),
            modifier = Modifier.testTag("voice_send_button"),
        ) {
          Icon(Icons.Default.Send, contentDescription = null, modifier = Modifier.size(16.dp))
          Spacer(Modifier.width(4.dp))
          Text("Enviar", fontWeight = FontWeight.Bold)
        }
      },
      dismissButton = {
        TextButton(onClick = onDismiss) { Text("Cancelar", color = AccentBlue) }
      },
  )
}
