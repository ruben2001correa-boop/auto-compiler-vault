export type CategoriaCompatibilidad =
  | "Programas modernos"
  | "Tiempo y sincronización"
  | "Seguridad y estabilidad";

export interface OpcionCompatibilidad {
  id: string;
  tituloEs: string;
  descripcionEs: string;
  categoria: CategoriaCompatibilidad;
  recomendada: boolean;
  simboloWinApi: string; // Ej. "RtlGetVersion", "GetSystemTimePreciseAsFileTime"
  activadaPorDefecto: boolean;
}
