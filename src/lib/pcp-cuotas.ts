import { z } from "zod";
import type { VentaRow } from "./dashboard-mock";

export const cuotasCaptureSchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
    const date = new Date(`${s}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s;
  }, "La fecha de cabecera no es válida"),
  total: z.number().finite().nonnegative(),
  cuotas: z.array(z.object({
    cliente: z.string().trim().min(1),
    periodo: z.string().trim().min(1),
    importe: z.number().finite().nonnegative(),
  })).min(1).max(300),
});
export type CuotasCapture = z.infer<typeof cuotasCaptureSchema>;
export const sumCuotas = (capture: CuotasCapture) =>
  Math.round(capture.cuotas.reduce((sum, row) => sum + row.importe, 0) * 100) / 100;
export const cuotasTotalMatches = (capture: CuotasCapture) =>
  Math.round(sumCuotas(capture) * 100) === Math.round(capture.total * 100);

export function ingresoPcpSinCoste(row: VentaRow): VentaRow {
  return { ...row, pvd: 0, beneficio: row.total_venta };
}

// Identity uses the receipt date, client and quota period, never its amount or salesperson.
// A corrected or overlapping capture updates the same quota instead of duplicating it.
export function composeCuotas(capture: CuotasCapture, empleado: string): VentaRow[] {
  const valid = cuotasCaptureSchema.parse(capture);
  if (!cuotasTotalMatches(valid)) throw new Error("La suma de las filas no coincide con el total de la captura. Revisa la imagen antes de guardar.");
  const identities = new Set<string>();
  return valid.cuotas.map((cuota) => {
    const identity = `${cuota.cliente.normalize("NFC").toLocaleLowerCase("es").replace(/\s+/g, " ")}|${cuota.periodo.normalize("NFC").toLocaleLowerCase("es").replace(/\s+/g, " ")}`;
    if (identities.has(identity)) throw new Error("Hay una cuota repetida del mismo cliente y periodo. Revisa la captura.");
    identities.add(identity);
    const importe = Math.round(cuota.importe * 100) / 100;
    return {
      id: `cuota-pcp-${valid.fecha}-${encodeURIComponent(identity)}`,
      fecha: valid.fecha,
      empleado,
      cliente: `${cuota.cliente} · ${cuota.periodo}${importe === 0 ? " · Tarjeta: importe pendiente" : ""}`,
      total_venta: importe,
      // PCP has no cost: the known income is the full benefit.
      pvp: null,
      pvd: 0,
      beneficio: importe,
      metodo_pago: importe === 0 ? "tpv" : "efectivo",
      efectivo_amount: importe,
      tpv_amount: 0,
      banco_amount: 0,
      canje_amount: 0,
    };
  });
}
