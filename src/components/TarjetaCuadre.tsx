import { useState } from "react";
import { CreditCard, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { getMetodoBreakdown } from "@/lib/albaran-parser";
import { parseBankFile } from "@/lib/bank-file";
import {
  cobrosFacturacionComercio,
  cuadrarTarjetas,
  DIAS_CERCANOS,
  esCambio,
  filaTarjeta,
  type CobrosPorDia,
  type DiaCuadre,
  type VentaTarjeta,
} from "@/lib/facturacion-comercio";
import { getVentasStore } from "@/lib/ventas-store";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const dia = (f: string) => f.split("-").reverse().join("/");

/** Lee siempre los datos actuales (paginado) para no duplicar cobros. */
async function leerTarjeta(tabla: "ventas" | "ventas_pcp", desde: string, hasta: string) {
  const out: VentaTarjeta[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from(tabla)
      .select("id, fecha, total_venta, metodo_pago, pvd, efectivo_amount, tpv_amount, banco_amount, canje_amount")
      .gte("fecha", desde)
      .lte("fecha", hasta)
      .order("fecha")
      .order("id")
      .range(out.length, out.length + 999);
    if (error) throw new Error("No se pudieron leer las ventas");
    if (!data.length) return out;
    for (const r of data) {
      out.push({
        id: r.id,
        fecha: r.fecha,
        tpv: getMetodoBreakdown(r).tpv,
        pvd: r.pvd != null ? Number(r.pvd) : null,
      });
    }
  }
}

async function calcular(cobros: CobrosPorDia) {
  const fechas = [...cobros.porDia.keys()].sort();
  const desde = fechas[0]!;
  const hasta = fechas[fechas.length - 1]!;
  const mover = (f: string, n: number) =>
    new Date(Date.parse(f) + n * 86_400_000).toISOString().slice(0, 10);
  const [fjv, pcp, cierres] = await Promise.all([
    leerTarjeta("ventas", mover(desde, -DIAS_CERCANOS), mover(hasta, DIAS_CERCANOS)),
    leerTarjeta("ventas_pcp", desde, hasta),
    supabase.from("cierres_mensuales").select("anio, mes").eq("empresa", "fjv"),
  ]);
  if (cierres.error) throw new Error("No se pudieron leer las cuentas cerradas");
  const cerrados = new Set(cierres.data.map((c) => `${c.anio}-${String(c.mes).padStart(2, "0")}`));
  const enPcp = new Map<string, number>();
  for (const v of pcp) enPcp.set(v.fecha, (enPcp.get(v.fecha) ?? 0) + v.tpv);
  return { dias: cuadrarTarjetas(cobros.porDia, fjv, cerrados), enPcp };
}

type Revision = {
  archivo: string;
  cobros: CobrosPorDia;
  dias: DiaCuadre[];
  enPcp: Map<string, number>;
};

export function TarjetaCuadre() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState<Revision | null>(null);
  const [excluidos, setExcluidos] = useState<Set<string>>(new Set());

  const onFile = async (file: File) => {
    setBusy(true);
    setRevision(null);
    try {
      const cobros = cobrosFacturacionComercio((await parseBankFile(file)).cardIncomes);
      if (!cobros.porDia.size) {
        toast.error("No hay líneas de «facturación comercio» con fecha en este archivo");
        return;
      }
      setExcluidos(new Set());
      setRevision({ archivo: file.name, cobros, ...(await calcular(cobros)) });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo leer el archivo");
    } finally {
      setBusy(false);
    }
  };

  const cambios = revision?.dias.filter(esCambio) ?? [];
  const elegidos = cambios.filter((d) => !excluidos.has(d.fecha));
  const diferencia = elegidos.reduce((a, d) => a + d.nuevo - (d.actual ?? 0), 0);
  const revisar = revision?.dias.filter((d) => ["exceso", "sin-banco"].includes(d.accion) && d.anotado > 0) ?? [];
  const cerrados = revision?.dias.filter((d) => d.accion === "cerrado") ?? [];
  const yaBien = revision?.dias.filter((d) => d.accion === "cuadra" || d.accion === "hecho") ?? [];

  const guardar = async () => {
    if (!revision) return;
    setBusy(true);
    try {
      // Si los datos han cambiado desde que se mostró la lista, se revisa de nuevo.
      const actual = await calcular(revision.cobros);
      const firma = (ds: DiaCuadre[]) => JSON.stringify(ds.filter(esCambio));
      if (firma(actual.dias) !== firma(revision.dias)) {
        setRevision({ ...revision, ...actual });
        setExcluidos(new Set());
        toast.warning("Las ventas han cambiado: revisa la lista otra vez");
        return;
      }
      const store = getVentasStore("fjv");
      const filas = elegidos.filter((d) => d.accion !== "quitar").map(filaTarjeta);
      if (filas.length) await store.setImported(filas, revision.archivo);
      for (const d of elegidos.filter((x) => x.accion === "quitar")) {
        await store.remove(filaTarjeta(d).id);
      }
      toast.success(`Cuadre guardado: ${elegidos.length} días`);
      setRevision(null);
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar el cuadre");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" className="w-full gap-2" onClick={() => setOpen(true)}>
        <CreditCard className="h-4 w-4" /> Cuadrar cobros con tarjeta
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (busy) return;
          setOpen(v);
          if (!v) setRevision(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cuadrar cobros con tarjeta (FJV)</DialogTitle>
            <DialogDescription>
              Compara la «facturación comercio» del banco con la tarjeta ya anotada cada día y
              añade solo lo que falta, sin comercial y sin beneficio. No se guarda nada hasta que
              lo confirmes.
            </DialogDescription>
          </DialogHeader>

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border/60 p-4 text-sm hover:border-primary/50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {revision ? revision.archivo : "Sube el extracto de FJV"}
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.xlsm,.pdf"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = "";
              }}
            />
          </label>

          {revision && (
            <div className="min-w-0 space-y-3 text-xs">
              {cambios.length === 0 ? (
                <p className="rounded-lg border border-success/40 bg-success/5 p-3 text-sm">
                  No hay nada que añadir con este extracto.
                </p>
              ) : (
                <ul className="space-y-1">
                  {cambios.map((d) => (
                    <li key={d.fecha}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border/60 px-3 py-2">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={!excluidos.has(d.fecha)}
                          disabled={busy}
                          onChange={(e) => {
                            const next = new Set(excluidos);
                            if (e.target.checked) next.delete(d.fecha);
                            else next.add(d.fecha);
                            setExcluidos(next);
                          }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium tabular-nums">{dia(d.fecha)}</span>
                          <span className="block text-muted-foreground">
                            Banco {eur.format(d.banco)} (cobrado {eur.format(d.cobrado)}) · Ya
                            anotado {eur.format(d.anotado)}
                          </span>
                          {d.otrosDias.map((o) => (
                            <span key={o.fecha} className="block text-muted-foreground">
                              Incluye {eur.format(o.importe)} anotados el {dia(o.fecha)}
                            </span>
                          ))}
                          {d.pvd != null && (
                            <span className="block font-medium text-destructive">
                              {d.accion === "quitar"
                                ? `Al quitarlo se borra también su PVD de ${eur.format(d.pvd)}: comprueba que el coste esté en el albarán.`
                                : `Se conserva su PVD de ${eur.format(d.pvd)}: revisa que siga valiendo.`}
                            </span>
                          )}
                          {(revision.enPcp.get(d.fecha) ?? 0) > 0 && (
                            <span className="block text-muted-foreground">
                              Ojo: PCP tiene {eur.format(revision.enPcp.get(d.fecha) ?? 0)} con
                              tarjeta ese día.
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 text-right font-semibold tabular-nums">
                          {d.accion === "anadir" && `Añadir ${eur.format(d.nuevo)}`}
                          {d.accion === "actualizar" &&
                            `Cambiar ${eur.format(d.actual ?? 0)} → ${eur.format(d.nuevo)}`}
                          {d.accion === "quitar" && `Quitar ${eur.format(d.actual ?? 0)}`}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}

              {revisar.length > 0 && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <p className="font-semibold">
                    Para revisar (no se cambia): puede que el cobro esté anotado con otro día
                  </p>
                  {revisar.map((d) => (
                    <p key={d.fecha} className="tabular-nums">
                      {dia(d.fecha)}: anotado {eur.format(d.anotado)} · banco {eur.format(d.banco)}
                    </p>
                  ))}
                </div>
              )}
              <p className="text-muted-foreground">
                {yaBien.length} días ya cuadran
                {cerrados.length > 0 && ` · ${cerrados.length === 1 ? "1 día de un mes ya cerrado no se toca" : `${cerrados.length} días de meses ya cerrados no se tocan`}`}
                {revision.cobros.sinFechaVenta > 0 &&
                  ` · ${revision.cobros.sinFechaVenta} líneas sin fecha de venta no se incluyen`}
              </p>

              {cambios.length > 0 && (
                <Button className="w-full gap-2" disabled={busy || !elegidos.length} onClick={guardar}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Guardar {elegidos.length} días ({diferencia >= 0 ? "+" : ""}
                  {eur.format(diferencia)})
                </Button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
