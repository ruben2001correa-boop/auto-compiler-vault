/**
 * Ruta Cobro — Módulo Legal
 * © Marea Mutante Studio — Dirigido por Rubén Correa | Ruta Cobro
 */

export const LEGAL_VERSION = "1.0.0";
export const LEGAL_UPDATED_AT = "2026-12-18";

export interface LegalSection {
  id: string;
  title: string;
  paragraphs: string[];
}

export interface LegalDocument {
  id: "terms" | "privacy" | "notice";
  title: string;
  version: string;
  updatedAt: string;
  sections: LegalSection[];
}

export const TERMS_AND_CONDITIONS: LegalDocument = {
  id: "terms",
  title: "Términos y Condiciones de Uso",
  version: LEGAL_VERSION,
  updatedAt: LEGAL_UPDATED_AT,
  sections: [
    {
      id: "naturaleza",
      title: "1. Naturaleza del servicio y alcance",
      paragraphs: [
        "Ruta Cobro es una herramienta de software para la gestión administrativa de carteras, rutas, clientes y registros de pagos, desarrollada y operada por Marea Mutante Studio, dirigida por Rubén Correa.",
        "Ruta Cobro NO es una entidad financiera, no capta recursos del público, no otorga créditos, no intermedia préstamos ni actúa como representante legal o apoderado de los usuarios."
      ]
    },
    {
      id: "cuentas-cobradores",
      title: "2. Cuentas, titulares y cobradores asignados",
      paragraphs: [
        "La cuenta principal (Titular) es la única responsable de la suscripción, la custodia de la cartera, los permisos otorgados a cada cobrador asignado y la confidencialidad del PIN de acceso.",
        "Cualquier acción ejecutada bajo la sesión del Titular o de un Cobrador con permisos activos (registros de pagos, ediciones, consultas de caja o eliminaciones) se entiende autorizada por el Titular."
      ]
    },
    {
      id: "uso-licito",
      title: "3. Uso lícito y prohibición de cobro coactivo",
      paragraphs: [
        "El usuario se compromete a utilizar Ruta Cobro exclusivamente para fines lícitos y de gestión administrativa.",
        "Queda estrictamente prohibido utilizar la aplicación para amenazar, acosar, intimidar, extorsionar, suplantar identidades o realizar prácticas de cobro coactivo o ilegal. Marea Mutante Studio no responde por el uso indebido que terceros hagan de la herramienta."
      ]
    },
    {
      id: "suscripciones-pagos",
      title: "4. Suscripciones, pagos y disponibilidad",
      paragraphs: [
        "El acceso a las funciones de suscripción puede gestionarse mediante pasarelas de pago externas (como Wompi). La activación y vigencia dependen de la confirmación válida recibida en el servidor.",
        "El servicio se ofrece 'tal cual' y 'según disponibilidad'. Marea Mutante Studio no garantiza operación ininterrumpida frente a fallos de red, caídas de proveedores externos, pérdida del dispositivo o desinstalaciones sin sincronización previa."
      ]
    },
    {
      id: "limitacion-responsabilidad",
      title: "5. Limitación de responsabilidad y respaldos",
      paragraphs: [
        "Aunque Ruta Cobro ofrece herramientas de sincronización y copias de seguridad, el Titular es responsable de verificar periódicamente que sus respaldos estén actualizados.",
        "En la máxima medida permitida por la ley aplicable, Marea Mutante Studio y Rubén Correa no serán responsables por pérdidas económicas indirectas, lucro cesante, discrepancias contables entre usuarios o daños derivados de un uso incorrecto de la aplicación."
      ]
    },
    {
      id: "modificaciones",
      title: "6. Actualizaciones de estos términos",
      paragraphs: [
        "Estos Términos y Condiciones pueden actualizarse en cualquier momento. El uso continuado de la aplicación tras la publicación de una nueva versión implica la aceptación de los cambios."
      ]
    }
  ]
};

export const PRIVACY_POLICY: LegalDocument = {
  id: "privacy",
  title: "Política de Privacidad y Tratamiento de Datos",
  version: LEGAL_VERSION,
  updatedAt: LEGAL_UPDATED_AT,
  sections: [
    {
      id: "roles",
      title: "1. Responsable de los datos de clientes",
      paragraphs: [
        "El Titular de cada cartera es el único responsable legal de los datos personales de terceros que registre en Ruta Cobro (nombres, documentos, teléfonos, direcciones, rutas e historial de abonos) y declara contar con la autorización o base legal correspondiente para su tratamiento.",
        "Marea Mutante Studio actúa únicamente como proveedor tecnológico de la herramienta y sus mecanismos de sincronización."
      ]
    },
    {
      id: "datos-procesados",
      title: "2. Datos que almacena la aplicación",
      paragraphs: [
        "Para operar el servicio, la aplicación puede almacenar en el dispositivo y/o en infraestructura en la nube (Cloudflare Workers y KV): número de teléfono de la cuenta, credenciales de acceso protegidas (hash + sal), estado de suscripción, configuración de cobradores/permisos y los respaldos de cartera sincronizados por el Titular."
      ]
    },
    {
      id: "seguridad",
      title: "3. Seguridad y privacidad de respaldos",
      paragraphs: [
        "Las contraseñas/PINs de cuenta se almacenan mediante funciones de resumen criptográfico con sal. Los respaldos locales automáticos y archivos exportados pueden protegerse mediante cifrado vinculado a la cuenta titular.",
        "Ningún sistema en internet es completamente invulnerable; el usuario debe mantener su dispositivo protegido y no compartir sus credenciales."
      ]
    },
    {
      id: "derechos",
      title: "4. Control, corrección y eliminación de datos",
      paragraphs: [
        "El Titular puede editar, exportar o eliminar sus datos locales en cualquier momento desde la aplicación. Para solicitar la baja o depuración definitiva del respaldo asociado a su número de teléfono en la nube, puede utilizar la opción de soporte o solicitud de baja disponible en Ajustes."
      ]
    },
    {
      id: "terceros",
      title: "5. Proveedores externos",
      paragraphs: [
        "Al procesar pagos o alojar servicios, la aplicación interactúa con terceros (como Wompi para pagos y Cloudflare para infraestructura). Cada proveedor opera bajo sus propias políticas de privacidad y seguridad."
      ]
    }
  ]
};

export const FINANCIAL_NOTICE: LegalDocument = {
  id: "notice",
  title: "Aviso de No Intermediación Financiera",
  version: LEGAL_VERSION,
  updatedAt: LEGAL_UPDATED_AT,
  sections: [
    {
      id: "aviso",
      title: "Declaración de herramienta administrativa",
      paragraphs: [
        "Ruta Cobro es exclusivamente una libreta digital y sistema de registro administrativo. No presta dinero, no recibe depósitos, no cobra comisiones por préstamos y no tiene relación contractual con los clientes finales registrados por el Titular.",
        "Toda relación comercial, tasa, plazo, cobro o acuerdo entre el Titular y sus clientes ocurre por fuera de Ruta Cobro y bajo exclusiva responsabilidad de las partes involucradas."
      ]
    }
  ]
};

export const ALL_LEGAL_DOCUMENTS: LegalDocument[] = [
  TERMS_AND_CONDITIONS,
  PRIVACY_POLICY,
  FINANCIAL_NOTICE
];

export function buildOwnerBackupRemovalRequestText(params: {
  ownerPhone: string;
  deviceId?: string;
  reason?: string;
  requestedAtIso?: string;
}): string {
  const cleanPhone = String(params.ownerPhone || '').replace(/\D/g, '').slice(-10);
  const when = params.requestedAtIso || new Date().toISOString();
  const reason = (params.reason || '').trim() || 'Solicitud voluntaria del titular';
  return [
    'SOLICITUD DE BAJA DE RESPALDO DEL TITULAR — RUTA COBRO',
    'Operador: Marea Mutante Studio (Dir. Rubén Correa)',
    `Versión legal: ${LEGAL_VERSION} (${LEGAL_UPDATED_AT})`,
    `Teléfono Titular: ${cleanPhone || 'No especificado'}`,
    ...(params.deviceId ? [`Dispositivo ID: ${params.deviceId}`] : []),
    `Fecha/Hora (UTC): ${when}`,
    `Motivo: ${reason}`,
    'Confirmación: Solicito la eliminación y baja definitiva del respaldo de cartera alojado en Cloudflare Workers/KV asociado a este número titular.',
  ].join('\n');
}
