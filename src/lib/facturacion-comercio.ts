// Cuadre de la «facturación comercio» del banco (cobros con tarjeta) con el TPV
// ya anotado en los albaranes de FJV. Lógica pura, sin acceso a datos.
import type { BankIncome } from "./bank-csv";
import type { VentaRow } from "./dashboard-mock";

/** Un único apunte por día de venta: volver a subir el extracto lo recalcula. */
export const PREFIJO_TARJETA = "tarjeta-banco-";

const CONCEPTO_COMERCIO = /(facturacion(?: de)? comercio|liquidacion comercio)/;

/** Céntimos de redondeo que no merecen un apunte. */
const MARGEN_FALTA = 0.5;
/** El banco ingresa el cobro menos un 0,5 % de comisión. */
const COMISION = 0.005;
/** Un cobro puede llegar al banco con la fecha de un día cercano. */
export const DIAS_CERCANOS = 3;
/** Céntimos de redondeo al descontar la comisión cobro a cobro. */
const CENTIMOS = 0.1;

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
  /** Lo que pagaron los clientes: el ingreso del banco más la comisión. */
  cobrado: number;
  /** Tarjeta ya anotada en albaranes e ingresos a mano. */
  anotado: number;
  /** Tarjeta anotada otro día que ha llegado al banco con esta fecha. */
  otrosDias: { fecha: string; importe: number }[];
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
    // También unos días antes y después: su cobro puede estar dentro del extracto.
    const fuera = v.fecha < desde ? distancia(v.fecha, desde) : v.fecha > hasta ? distancia(v.fecha, hasta) : 0;
    if (v.tpv > 0 && fuera <= DIAS_CERCANOS) fechas.add(v.fecha);
  }

  const dias = [...fechas].sort().map((fecha) => {
    const delDia = ventas.filter((v) => v.fecha === fecha);
    const previo = delDia.find((v) => v.id === `${PREFIJO_TARJETA}${fecha}`);
    const banco = porDia.get(fecha) ?? 0;
    return {
      fecha,
      banco,
      cobrado: round2(banco / (1 - COMISION)),
      anotado: round2(
        delDia.filter((v) => !v.id.startsWith(PREFIJO_TARJETA)).reduce((a, v) => a + v.tpv, 0),
      ),
      otrosDias: [] as DiaCuadre["otrosDias"],
      actual: previo ? previo.tpv : null,
      pvd: previo?.pvd ?? null,
    };
  });
  const asignados = repartirSueltos(dias, porDia, mesesCerrados);

  // Un día de fuera del extracto solo interesa si su cobro está dentro.
  const visibles = dias.filter(
    (d) => (d.fecha >= desde && d.fecha <= hasta) || asignados.has(d.fecha),
  );

  return visibles.map((d): DiaCuadre => {
    const falta = round2(d.cobrado - d.anotado - d.otrosDias.reduce((a, o) => a + o.importe, 0));
    const base = { ...d, nuevo: 0 };

    if (mesesCerrados.has(d.fecha.slice(0, 7))) return { ...base, accion: "cerrado" };
    // Sin línea del banco ese día no se borra ni se crea nada.
    if (!porDia.has(d.fecha)) {
      return { ...base, accion: asignados.has(d.fecha) ? "cuadra" : "sin-banco" };
    }
    if (falta > MARGEN_FALTA) {
      const accion: AccionCuadre =
        d.actual == null ? "anadir" : round2(d.actual) === falta ? "hecho" : "actualizar";
      return { ...base, nuevo: falta, accion };
    }
    if (d.actual != null) return { ...base, accion: "quitar" };
    return { ...base, accion: -falta > 1 ? "exceso" : "cuadra" };
  });
}

type Dia = Pick<DiaCuadre, "fecha" | "cobrado" | "anotado" | "otrosDias">;

const distancia = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

/**
 * La tarjeta anotada un día sin línea del banco se descuenta de un día cercano
 * al que le sobre ese dinero, para no apuntarlo dos veces.
 */
function repartirSueltos(
  dias: Dia[],
  porDia: Map<string, number>,
  mesesCerrados: Set<string>,
): Set<string> {
  const asignados = new Set<string>();
  const sueltos = dias
    .filter((d) => !porDia.has(d.fecha) && d.anotado > 0)
    .sort((a, b) => b.anotado - a.anotado);
  const fechasBanco = [...porDia.keys()].sort();
  const desde = fechasBanco[0]!;
  const hasta = fechasBanco[fechasBanco.length - 1]!;
  const libre = (d: Dia) =>
    d.cobrado - d.anotado - d.otrosDias.reduce((a, o) => a + o.importe, 0);

  // Primero los que encajan exactos, para que otro importe no les quite el sitio.
  for (const exacto of [true, false]) {
    for (const suelto of sueltos) {
      if (asignados.has(suelto.fecha)) continue;
      // Fuera del extracto puede estar aún sin ingresar: solo si encaja exacto.
      if (!exacto && (suelto.fecha < desde || suelto.fecha > hasta)) continue;
      const destino = dias
        .filter(
          (d) =>
            porDia.has(d.fecha) &&
            !mesesCerrados.has(d.fecha.slice(0, 7)) &&
            distancia(d.fecha, suelto.fecha) <= DIAS_CERCANOS &&
            (exacto
              ? Math.abs(libre(d) - suelto.anotado) <= CENTIMOS
              : libre(d) >= suelto.anotado - CENTIMOS),
        )
        .sort((a, b) => distancia(a.fecha, suelto.fecha) - distancia(b.fecha, suelto.fecha))[0];
      if (!destino) continue;
      destino.otrosDias.push({ fecha: suelto.fecha, importe: suelto.anotado });
      asignados.add(suelto.fecha);
    }
  }
  return asignados;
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

type Anotada = { id: string; fecha: string; tpv: number };

/**
 * Un albarán apuntado después del cuadre ya está en el apunte del banco de ese
 * día: se descuenta de él. `antes` es lo que esas mismas ventas tenían guardado.
 */
export function descontarDelCuadre(
  nuevas: Anotada[],
  antes: Anotada[],
  cuadre: VentaTarjeta[],
): { cambios: (VentaTarjeta & { descontado: number })[]; revisar: string[] } {
  const extra = new Map<string, number>();
  for (const v of nuevas) {
    if (v.id.startsWith(PREFIJO_TARJETA)) continue;
    const previa = antes.find((a) => a.id === v.id && a.fecha === v.fecha);
    const mas = v.tpv - (previa?.tpv ?? 0);
    if (mas > 0.005) extra.set(v.fecha, round2((extra.get(v.fecha) ?? 0) + mas));
  }

  const cambios: (VentaTarjeta & { descontado: number })[] = [];
  const revisar = new Set<string>();
  for (const [fecha, importe] of extra) {
    const apunte = cuadre.find((c) => c.id === `${PREFIJO_TARJETA}${fecha}`);
    if (apunte) {
      const resto = round2(apunte.tpv - importe);
      const tpv = resto > MARGEN_FALTA ? resto : 0;
      cambios.push({ ...apunte, tpv, descontado: round2(apunte.tpv - tpv) });
      if (importe - apunte.tpv <= MARGEN_FALTA) continue;
    }
    // Puede estar sumado al cobro de un día cercano: lo decide el extracto.
    for (const c of cuadre) {
      if (c.fecha !== fecha && distancia(c.fecha, fecha) <= DIAS_CERCANOS) revisar.add(c.fecha);
    }
  }
  return { cambios, revisar: [...revisar].sort() };
}
