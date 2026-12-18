/**
 * Ruta Cobro — Acerca de, Privacidad, Seguridad y Términos de Uso
 * © Marea Mutante Studio — Dirigido por Rubén Correa
 */
import React, { useState } from 'react';
import {
  FileText,
  Info,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { STUDIO_AUTHORSHIP_SIGNATURE } from '../services/workerApi';

interface Props {
  open: boolean;
  initialTab?: 'about' | 'privacy' | 'terms' | 'security';
  onClose: () => void;
}

export const LegalPrivacyModal: React.FC<Props> = ({
  open,
  initialTab = 'about',
  onClose,
}) => {
  const [tab, setTab] = useState<'about' | 'privacy' | 'terms' | 'security'>(
    initialTab
  );

  if (!open) return null;

  return (
    <div
      id="rc-modal-legal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3"
    >
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between bg-[#141821] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-sm font-extrabold">
                Acerca de · Términos y Privacidad
              </h2>
              <p className="text-[10px] text-slate-300">
                Marea Mutante Studio · Ruta Cobro
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar información legal"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-4 gap-1 border-b border-neutral-200 bg-neutral-50 p-1.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setTab('about')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 ${
              tab === 'about'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            Autoría
          </button>
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 ${
              tab === 'privacy'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Privacidad
          </button>
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 ${
              tab === 'terms'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Términos
          </button>
          <button
            type="button"
            onClick={() => setTab('security')}
            className={`flex items-center justify-center gap-1 rounded-lg py-2 ${
              tab === 'security'
                ? 'bg-[#C62828] text-white shadow-sm'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Seguridad
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs leading-relaxed text-neutral-700">
          {tab === 'about' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3.5">
                <div className="text-[11px] font-bold uppercase tracking-wide text-[#C62828]">
                  Huella Oficial de Desarrollo
                </div>
                <p className="mt-1 text-sm font-extrabold text-neutral-900">
                  {STUDIO_AUTHORSHIP_SIGNATURE}
                </p>
                <div className="mt-2 space-y-1 text-[11px] text-neutral-600">
                  <div>
                    <strong>Estudio / Prestador del Servicio:</strong> Marea
                    Mutante Studio
                  </div>
                  <div>
                    <strong>Dirección y Creador Principal:</strong> Rubén
                    Correa
                  </div>
                  <div>
                    <strong>Producto:</strong> Ruta Cobro (Gestión de Cartera y
                    Cobros en Pesos Colombianos - COP)
                  </div>
                  <div>
                    <strong>Infraestructura:</strong> Almacenamiento en tu
                    teléfono + Respaldo seguro en la nube + Pagos Wompi Colombia
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-neutral-600">
                Esta aplicación incluye validación de acceso por teléfono y PIN,
                prueba gratuita de 3 días, renovación mensual por $15.000 COP (o
                $5.000 COP con código promocional / tarjeta de regalo) y respaldo
                preventivo de cartera en la nube.
              </p>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-neutral-900">
                Política de Privacidad y Tratamiento de Datos
              </h3>
              <p>
                <strong>1. Titularidad exclusiva de la cartera:</strong> Todos
                los datos de clientes, préstamos, ventas, notas y abonos
                registrados en Ruta Cobro pertenecen únicamente al titular o
                cobrador autorizado que los ingresa.
              </p>
              <p>
                <strong>2. Almacenamiento local y respaldo en nube:</strong> La
                información se guarda de forma primaria en el dispositivo del
                usuario y se respalda de manera segura en la nube únicamente
                para garantizar continuidad operativa, cambio de equipo y
                recuperación ante pérdida del teléfono.
              </p>
              <p>
                <strong>3. Cero venta o cesión a terceros:</strong> Marea
                Mutante Studio y Rubén Correa no venden,
                alquilan, comercializan ni ceden bases de clientes ni registros
                financieros a terceros no autorizados.
              </p>
              <p>
                <strong>4. Datos de suscripción y cuidado del equipo:</strong> El
                número celular de 10 dígitos, nombre de ruta e identificador de
                soporte se emplean exclusivamente para validar la demo de 3
                días, gestionar renovaciones mensuales de 30 días y asociar el
                respaldo en la nube del titular. El usuario debe proteger su
                teléfono con bloqueo de pantalla y no compartir su PIN de acceso.
              </p>
            </div>
          )}

          {tab === 'terms' && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-neutral-900">
                Términos, Condiciones y Límites de Responsabilidad
              </h3>
              <p>
                <strong>1. Uso bajo responsabilidad del usuario:</strong> Cada
                titular o cobrador es exclusivamente responsable de la veracidad
                de los montos, intereses y abonos que registra, así como del
                cumplimiento estricto de las leyes aplicables de cobro,
                privacidad y tratamiento de datos personales (Habeas Data) de sus
                clientes.
              </p>
              <p>
                <strong>
                  2. Disponibilidad y respaldo preventivo obligatorio:
                </strong>{' '}
                La aplicación y el respaldo en la nube se suministran según
                disponibilidad (&ldquo;tal como está&rdquo;). Aunque la app crea
                una copia preventiva local antes de restaurar desde la nube, el
                titular debe conservar copias de seguridad exportadas antes de
                formatear o cambiar de dispositivo.
              </p>
              <p>
                <strong>3. Limitación de responsabilidad:</strong> Marea Mutante
                Studio y Rubén Correa no son responsables por
                pérdidas o daños derivados de fallos de terceros (Wompi, bancos,
                PSE, operadores móviles o internet), robo, pérdida o daño físico
                del teléfono, ni uso indebido o negligente de la aplicación.
              </p>
              <p>
                <strong>4. Propiedad intelectual y licencia:</strong> El código
                fuente, diseño, flujos y marca de Ruta Cobro son propiedad
                exclusiva de Marea Mutante Studio y Rubén Correa.
                Queda prohibida la copia no autorizada, alteración del software o
                evasión de controles de suscripción.
              </p>
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-extrabold text-neutral-900">
                Garantías de Seguridad en Pagos y Datos
              </h3>
              <ul className="list-disc space-y-1.5 pl-4">
                <li>
                  <strong>Protección de llaves y pagos:</strong> Las llaves
                  privadas y firmas de verificación de pagos nunca se almacenan
                  ni se solicitan en la aplicación del usuario; toda validación
                  se procesa de forma segura en nuestro servidor de pagos.
                </li>
                <li>
                  <strong>Acceso aislado por PIN y cartera:</strong> Teléfonos
                  de 10 dígitos, PIN numérico cifrado y rutas asignadas evitan
                  que se mezclen carteras o entren usuarios no autorizados.
                </li>
                <li>
                  <strong>Continuidad sin señal:</strong> Los movimientos se
                  guardan primero en el teléfono y se sincronizan en la nube al
                  recuperar conexión.
                </li>
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-neutral-200 bg-neutral-50 px-4 py-3 text-center">
          <div className="text-[10px] font-bold text-neutral-500">
            {STUDIO_AUTHORSHIP_SIGNATURE}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="mt-2 h-10 w-full rounded-xl bg-[#C62828] text-xs font-extrabold text-white"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
