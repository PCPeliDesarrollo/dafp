// Cuadre de la «facturación comercio» del banco (cobros con tarjeta) con el TPV
// ya anotado en los albaranes de FJV. Lógica pura, sin acceso a datos.
import type { BankIncome } from "./bank-csv";
import type { VentaRow } from "./dashboard-mock";

/** Un único apunte por día de venta: volver a subir el extracto lo recalcula. */
export const PREFIJO_TARJETA = "tarjeta-banco-";

const CONCEPTO_COMERCIO = /(facturacion(?: de)? comercio|liquidacion comercio)/;

/** Céntimos de redondeo que no merecen un apunte. */
const MARGEN_FALTA = 0.5;

const round2 = (n: number) => Math.round(n * 100) / 100;

export type CobrosPorDia = { porDia: Map<string, number>; sinFechaVenta: number };

/** Suma la facturación comercio por la fecha de venta escrita en el concepto. */
export function cobrosFacturacionComercio(items: BankIncome[]): CobrosPorDia {
  const porDia = new Map<string, number>();
  let sinFechaVenta = 0;
  for (const item of items) {
    const concepto = item.concepto
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (!CONCEPTO_COMERCIO.test(concepto)) continue;
    const fecha = /\b(\d{4}-\d{2}-\d{2})\b/.exec(concepto)?.[1];
    if (!fecha) {
      sinFechaVenta++;
      continue;
    }
    porDia.set(fecha, round2((porDia.get(fecha) ?? 0) + item.monto));
  }
  return { porDia, sinFechaVenta };
}

export type VentaTarjeta = { id: string; fecha: string; tpv: number; pvd: number | null };

export type AccionCuadre =
  | "anadir"
  | "actualizar"
  | "quitar"
  | "hecho"
  | "cuadra"
  | "exceso"
  | "sin-banco"
  | "cerrado";

export type DiaCuadre = {
  fecha: string;
  banco: number;
  /** Tarjeta ya anotada en albaranes e ingresos a mano. */
  anotado: number;
  /** Importe del apunte de cuadre que ya existía. */
  actual: number | null;
  /** Importe que debe tener el apunte de cuadre. */
  nuevo: number;
  pvd: number | null;
  accion: AccionCuadre;
};

export function esCambio(d: DiaCuadre): boolean {
  return d.accion === "anadir" || d.accion === "actualizar" || d.accion === "quitar";
}

/**
 * Compara banco y app día a día. Los meses con cuentas cerradas no se tocan:
 * su dinero ya está incluido en el cierre.
 */
export function cuadrarTarjetas(
  porDia: Map<string, number>,
  ventas: VentaTarjeta[],
  mesesCerrados: Set<string>,
): DiaCuadre[] {
  const fechasBanco = [...porDia.keys()].sort();
  const desde = fechasBanco[0];
  const hasta = fechasBanco[fechasBanco.length - 1];
  if (!desde || !hasta) return [];

  const fechas = new Set(fechasBanco);
  for (const v of ventas) {
    if (v.tpv > 0 && v.fecha >= desde && v.fecha <= hasta) fechas.add(v.fecha);
  }

  return [...fechas].sort().map((fecha) => {
    const banco = porDia.get(fecha) ?? 0;
    const delDia = ventas.filter((v) => v.fecha === fecha);
    const previo = delDia.find((v) => v.id === `${PREFIJO_TARJETA}${fecha}`);
    const anotado = round2(
      delDia.filter((v) => !v.id.startsWith(PREFIJO_TARJETA)).reduce((a, v) => a + v.tpv, 0),
    );
    const falta = round2(banco - anotado);
    const base = {
      fecha,
      banco,
      anotado,
      actual: previo ? previo.tpv : null,
      nuevo: 0,
      pvd: previo?.pvd ?? null,
    };

    if (mesesCerrados.has(fecha.slice(0, 7))) return { ...base, accion: "cerrado" as const };
    // Sin línea del banco ese día no se borra ni se crea nada.
    if (!porDia.has(fecha)) return { ...base, accion: "sin-banco" as const };
    if (falta > MARGEN_FALTA) {
      const accion: AccionCuadre = !previo
        ? "anadir"
        : round2(previo.tpv) === falta
          ? "hecho"
          : "actualizar";
      return { ...base, nuevo: falta, accion };
    }
    if (previo) return { ...base, accion: "quitar" as const };
    // El banco descuenta comisión (~0,3 %): no cuenta como exceso.
    const exceso = -falta > Math.max(1, anotado * 0.01);
    return { ...base, accion: exceso ? ("exceso" as const) : ("cuadra" as const) };
  });
}

/** Apunte de venta con tarjeta, sin comercial y sin beneficio hasta poner el PVD. */
export function filaTarjeta(d: DiaCuadre): VentaRow {
  return {
    id: `${PREFIJO_TARJETA}${d.fecha}`,
    fecha: d.fecha,
    empleado: "Banco", // «Banco» no entra en el ranking de comerciales
    total_venta: d.nuevo,
    beneficio: d.pvd != null ? round2(d.nuevo - d.pvd) : 0,
    metodo_pago: "tpv",
    pvp: d.nuevo,
    pvd: d.pvd,
    entrega: null,
    efectivo_amount: 0,
    tpv_amount: d.nuevo,
    banco_amount: 0,
    canje_amount: 0,
  };
}
