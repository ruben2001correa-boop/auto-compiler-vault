package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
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
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.ui.theme.AccentBlue
import com.example.ui.theme.CardBorderGray
import com.example.ui.theme.CrimsonRed
import com.example.ui.theme.CrimsonRedDark
import com.example.ui.theme.FacebookBlue
import com.example.ui.theme.InkBlack
import com.example.ui.theme.PureWhite
import com.example.ui.theme.SlateGray
import com.example.ui.theme.SoftGrayBackground

@Composable
fun LoginScreen(
    loginError: String?,
    onClearError: () -> Unit,
    onLogin: (username: String, password: String) -> Unit,
    onCreateAccount: (username: String, password: String, fullName: String) -> Unit,
    onGoogleLogin: () -> Unit,
    onFacebookLogin: () -> Unit,
) {
  var username by remember { mutableStateOf("cobrador") }
  var password by remember { mutableStateOf("1234") }
  var passwordVisible by remember { mutableStateOf(false) }
  var showCreateAccountDialog by remember { mutableStateOf(false) }

  Box(
      modifier = Modifier.fillMaxSize().background(PureWhite).navigationBarsPadding().imePadding(),
      contentAlignment = Alignment.TopCenter,
  ) {
    Column(
        modifier =
            Modifier.widthIn(max = 520.dp)
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
      // Top Intense Red Brand Header extending behind status bar / cutout
      Box(
          modifier = Modifier.fillMaxWidth().background(CrimsonRed),
      ) {
        Image(
            painter = painterResource(id = R.drawable.img_login_banner_1797033356028),
            contentDescription = stringResource(R.string.app_name),
            contentScale = ContentScale.Crop,
            alpha = 0.14f,
            modifier = Modifier.matchParentSize(),
        )
        Column(
            modifier = Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 24.dp, vertical = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
          Surface(
              shape = CircleShape,
              color = PureWhite,
              shadowElevation = 4.dp,
              modifier = Modifier.size(64.dp),
          ) {
            Image(
                painter = painterResource(id = R.drawable.ic_launcher_art_1797033355690),
                contentDescription = stringResource(R.string.app_name),
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().clip(CircleShape),
            )
          }
          Spacer(modifier = Modifier.height(12.dp))
          Text(
              text = stringResource(R.string.app_name),
              style = MaterialTheme.typography.headlineMedium,
              color = PureWhite,
              fontWeight = FontWeight.ExtraBold,
          )
          Spacer(modifier = Modifier.height(4.dp))
          Text(
              text = stringResource(R.string.app_subtitle),
              style = MaterialTheme.typography.bodyLarge,
              color = PureWhite.copy(alpha = 0.92f),
              textAlign = TextAlign.Center,
          )
        }
      }

      Column(
          modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 20.dp),
          horizontalAlignment = Alignment.CenterHorizontally,
      ) {
        // Botón "Crear mi cuenta"
        OutlinedButton(
            onClick = { showCreateAccountDialog = true },
            shape = RoundedCornerShape(8.dp),
            border = BorderStroke(1.dp, CrimsonRed),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = CrimsonRed),
            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("create_account_button"),
        ) {
          Icon(
              imageVector = Icons.Default.PersonAdd,
              contentDescription = null,
              modifier = Modifier.size(18.dp),
          )
          Spacer(modifier = Modifier.width(8.dp))
          Text(
              text = stringResource(R.string.create_account),
              fontWeight = FontWeight.Bold,
          )
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Login Card with crisp gray border
        Card(
            colors = CardDefaults.cardColors(containerColor = PureWhite),
            border = BorderStroke(1.dp, CardBorderGray),
            shape = RoundedCornerShape(10.dp),
            elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
          Column(
              modifier = Modifier.fillMaxWidth().padding(16.dp),
              verticalArrangement = Arrangement.spacedBy(12.dp),
          ) {
            OutlinedTextField(
                value = username,
                onValueChange = {
                  username = it
                  onClearError()
                },
                label = { Text(stringResource(R.string.username_label)) },
                leadingIcon = {
                  Icon(Icons.Default.Person, contentDescription = null, tint = SlateGray)
                },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
                colors =
                    OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = CrimsonRed,
                        unfocusedBorderColor = CardBorderGray,
                        focusedLabelColor = CrimsonRed,
                    ),
                modifier = Modifier.fillMaxWidth().testTag("username_input"),
            )

            OutlinedTextField(
                value = password,
                onValueChange = {
                  password = it
                  onClearError()
                },
                label = { Text(stringResource(R.string.password_label)) },
                leadingIcon = {
                  Icon(Icons.Default.Lock, contentDescription = null, tint = SlateGray)
                },
                trailingIcon = {
                  IconButton(onClick = { passwordVisible = !passwordVisible }) {
                    Icon(
                        imageVector =
                            if (passwordVisible) Icons.Default.VisibilityOff
                            else Icons.Default.Visibility,
                        contentDescription = "Mostrar u ocultar clave",
                    )
                  }
                },
                visualTransformation =
                    if (passwordVisible) VisualTransformation.None else PasswordVisualTransformation(),
                singleLine = true,
                keyboardOptions =
                    KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                colors =
                    OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = CrimsonRed,
                        unfocusedBorderColor = CardBorderGray,
                        focusedLabelColor = CrimsonRed,
                    ),
                modifier = Modifier.fillMaxWidth().testTag("password_input"),
            )

            if (loginError != null) {
              Text(
                  text = loginError,
                  color = CrimsonRedDark,
                  style = MaterialTheme.typography.bodySmall,
                  fontWeight = FontWeight.Medium,
              )
            }

            Button(
                onClick = { onLogin(username, password) },
                shape = RoundedCornerShape(8.dp),
                colors =
                    ButtonDefaults.buttonColors(
                        containerColor = CrimsonRed,
                        contentColor = PureWhite,
                    ),
                modifier = Modifier.fillMaxWidth().height(50.dp).testTag("login_button"),
            ) {
              Text(
                  text = stringResource(R.string.login_button),
                  style = MaterialTheme.typography.labelLarge,
                  fontWeight = FontWeight.ExtraBold,
              )
            }

            Text(
                text = "Demo preconfigurada: usuario 'cobrador' • clave '1234'",
                style = MaterialTheme.typography.bodySmall,
                color = SlateGray,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
          }
        }

        Spacer(modifier = Modifier.height(18.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
          HorizontalDivider(modifier = Modifier.weight(1f), color = CardBorderGray)
          Text(
              text = "  O ingresa rápido con  ",
              style = MaterialTheme.typography.bodySmall,
              color = SlateGray,
          )
          HorizontalDivider(modifier = Modifier.weight(1f), color = CardBorderGray)
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Google "Acceder" & "Facebook" buttons
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
          OutlinedButton(
              onClick = onGoogleLogin,
              shape = RoundedCornerShape(8.dp),
              border = BorderStroke(1.dp, CardBorderGray),
              colors =
                  ButtonDefaults.outlinedButtonColors(
                      containerColor = PureWhite,
                      contentColor = InkBlack,
                  ),
              modifier = Modifier.weight(1f).height(48.dp).testTag("google_login_button"),
          ) {
            Box(
                modifier =
                    Modifier.size(20.dp)
                        .clip(CircleShape)
                        .border(1.dp, CardBorderGray, CircleShape)
                        .background(SoftGrayBackground),
                contentAlignment = Alignment.Center,
            ) {
              Text(
                  text = "G",
                  color = CrimsonRed,
                  fontWeight = FontWeight.ExtraBold,
                  style = MaterialTheme.typography.labelMedium,
              )
            }
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = stringResource(R.string.google_login),
                fontWeight = FontWeight.SemiBold,
            )
          }

          Button(
              onClick = onFacebookLogin,
              shape = RoundedCornerShape(8.dp),
              colors =
                  ButtonDefaults.buttonColors(
                      containerColor = FacebookBlue,
                      contentColor = PureWhite,
                  ),
              modifier = Modifier.weight(1f).height(48.dp).testTag("facebook_login_button"),
          ) {
            Icon(
                imageVector = Icons.Default.AccountCircle,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = stringResource(R.string.facebook_login),
                fontWeight = FontWeight.SemiBold,
            )
          }
        }
      }
    }
  }

  if (showCreateAccountDialog) {
    var newFullName by remember { mutableStateOf("") }
    var newUser by remember { mutableStateOf("") }
    var newPass by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { showCreateAccountDialog = false },
        containerColor = PureWhite,
        title = {
          Text(
              text = stringResource(R.string.create_account),
              fontWeight = FontWeight.Bold,
              color = CrimsonRed,
          )
        },
        text = {
          Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(
                value = newFullName,
                onValueChange = { newFullName = it },
                label = { Text("Nombre completo") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = newUser,
                onValueChange = { newUser = it },
                label = { Text("Usuario") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = newPass,
                onValueChange = { newPass = it },
                label = { Text("Clave") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth(),
            )
          }
        },
        confirmButton = {
          Button(
              onClick = {
                showCreateAccountDialog = false
                onCreateAccount(newUser, newPass, newFullName)
              },
              colors = ButtonDefaults.buttonColors(containerColor = CrimsonRed),
          ) {
            Text(stringResource(R.string.save_button))
          }
        },
        dismissButton = {
          TextButton(onClick = { showCreateAccountDialog = false }) {
            Text("Cancelar", color = AccentBlue)
          }
        },
    )
  }
}
