import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { VentaRow } from "./dashboard-mock";
import { getMetodoBreakdown } from "./albaran-parser";
import { DIAS_CERCANOS, PREFIJO_TARJETA, descontarDelCuadre } from "./facturacion-comercio";
import { EMPRESAS, type EmpresaKey } from "./empresa";
import { ingresoPcpSinCoste } from "./pcp-cuotas";

type Snapshot = {
  rows: VentaRow[] | null;
  importedAt: string | null;
  fileName: string | null;
  loaded: boolean;
};

function sortRows(rows: VentaRow[]): VentaRow[] {
  return rows.slice().sort((a, b) =>
    a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0,
  );
}

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const dia = (f: string) => f.split("-").reverse().join("/");

/**
 * Antes de guardar albaranes en FJV: qué apuntes del cuadre con el banco hay que
 * rebajar para que su cobro con tarjeta no cuente dos veces.
 */
async function prepararDescuento(rows: VentaRow[]) {
  const nuevas = rows
    .filter((r) => !r.id.startsWith(PREFIJO_TARJETA))
    .map((r) => ({ id: r.id, fecha: r.fecha, tpv: getMetodoBreakdown(r).tpv }))
    .filter((r) => r.tpv > 0);
  if (!nuevas.length) return null;
  const fechas = nuevas.map((r) => Date.parse(r.fecha)).sort((a, b) => a - b);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const margen = DIAS_CERCANOS * 86_400_000;
  const columnas =
    "id, fecha, total_venta, metodo_pago, pvd, efectivo_amount, tpv_amount, banco_amount, canje_amount";
  const leida = (r: any) => ({
    id: r.id as string,
    fecha: r.fecha as string,
    tpv: getMetodoBreakdown(r).tpv,
    pvd: r.pvd != null ? Number(r.pvd) : null,
  });

  const cuadre = await supabase
    .from("ventas")
    .select(columnas)
    .like("id", `${PREFIJO_TARJETA}%`)
    .gte("fecha", iso(fechas[0]! - margen))
    .lte("fecha", iso(fechas[fechas.length - 1]! + margen));
  if (cuadre.error) throw cuadre.error;
  if (!cuadre.data.length) return null;

  const antes: ReturnType<typeof leida>[] = [];
  for (let i = 0; i < nuevas.length; i += 100) {
    const res = await supabase
      .from("ventas")
      .select(columnas)
      .in("id", nuevas.slice(i, i + 100).map((r) => r.id));
    if (res.error) throw res.error;
    antes.push(...res.data.map(leida));
  }
  return descontarDelCuadre(nuevas, antes, cuadre.data.map(leida));
}

function createVentasStore(empresa: EmpresaKey) {
  const table = EMPRESAS[empresa].ventasTable;
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = {
    rows: null,
    importedAt: null,
    fileName: null,
    loaded: false,
  };
  let loadStarted = false;

  function emit() {
    listeners.forEach((l) => l());
  }

  async function loadFromCloud() {
    const { data, error } = await supabase
      .from(table as any)
      .select(
        "id, fecha, empleado, total_venta, beneficio, metodo_pago, pvp, pvd, entrega, efectivo_amount, tpv_amount, banco_amount, canje_amount, cliente, updated_at",
      )
      .order("fecha", { ascending: true });

    if (error) {
      console.error(`Error cargando ${table}:`, error);
      snapshot = { ...snapshot, loaded: true };
      emit();
      return;
    }

    const rows: VentaRow[] = ((data ?? []) as any[]).map((r: any) => {
      const pvp = r.pvp != null ? Number(r.pvp) : null;
      const pvd = r.pvd != null ? Number(r.pvd) : null;
      const entrega = r.entrega != null ? Number(r.entrega) : null;
      const hasParsedAlbaranValues = pvp != null || pvd != null || entrega != null;
      return {
        id: r.id,
        fecha: r.fecha,
        empleado: r.empleado,
        total_venta: Number(r.total_venta),
        beneficio: hasParsedAlbaranValues ? Number(r.beneficio) : 0,
        metodo_pago: (r.metodo_pago ?? "efectivo") as VentaRow["metodo_pago"],
        pvp,
        pvd,
        entrega,
        efectivo_amount: r.efectivo_amount != null ? Number(r.efectivo_amount) : null,
        tpv_amount: r.tpv_amount != null ? Number(r.tpv_amount) : null,
        banco_amount: r.banco_amount != null ? Number(r.banco_amount) : null,
        canje_amount: r.canje_amount != null ? Number(r.canje_amount) : 0,
        cliente: r.cliente ?? null,
      };
    });

    const mostRecent = ((data ?? []) as any[]).reduce<string | null>((acc, r) => {
      if (!r.updated_at) return acc;
      return !acc || r.updated_at > acc ? r.updated_at : acc;
    }, null);

    snapshot = {
      rows: rows.length ? rows : null,
      importedAt: mostRecent,
      fileName: rows.length ? "Datos en la nube" : null,
      loaded: true,
    };
    emit();
  }

  function ensureLoaded() {
    if (loadStarted || typeof window === "undefined") return;
    loadStarted = true;

    loadFromCloud();

    const channel = supabase
      .channel(`ventas-store-${empresa}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          loadFromCloud();
        },
      )
      .subscribe();

    window.addEventListener("beforeunload", () => {
      supabase.removeChannel(channel);
    });
  }

  return {
    empresa,
    get: (): Snapshot => {
      ensureLoaded();
      return snapshot;
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },

    /**
     * Upsert imported rows into the cloud. Rows are keyed by `id`, so
     * re-importing the same albarán updates it in place instead of duplicating.
     */
    setImported: async (
      rows: VentaRow[],
      fileName: string,
    ): Promise<{ added: number; updated: number; total: number }> => {
      ensureLoaded();

      // La «facturación comercio» del banco es del datáfono de FJV.
      if (empresa === "pcp") rows = rows.map(ingresoPcpSinCoste);
      const descuento = table === "ventas" ? await prepararDescuento(rows) : null;

      const ids = rows.map((r) => r.id);
      const existing = new Set(
        snapshot.rows?.filter((r) => ids.includes(r.id)).map((r) => r.id) ?? [],
      );

      const payload = rows.map((r) => ({
        id: r.id,
        fecha: r.fecha,
        empleado: r.empleado,
        total_venta: r.total_venta,
        beneficio: r.beneficio,
        metodo_pago: r.metodo_pago ?? "efectivo",
        pvp: r.pvp ?? null,
        pvd: r.pvd ?? null,
        entrega: r.entrega ?? null,
        efectivo_amount: r.efectivo_amount ?? null,
        tpv_amount: r.tpv_amount ?? null,
        banco_amount: r.banco_amount ?? null,
        canje_amount: r.canje_amount ?? 0,
        cliente: r.cliente ?? null,
      }));

      const { error } = await supabase
        .from(table as any)
        .upsert(payload as any, { onConflict: "id" });

      if (error) {
        console.error(`Error guardando ${table}:`, error);
        throw error;
      }

      const map = new Map<string, VentaRow>();
      for (const r of snapshot.rows ?? []) map.set(r.id, r);
      for (const r of rows) map.set(r.id, r);

      for (const c of descuento?.cambios ?? []) {
        const beneficio = c.pvd != null ? Math.round((c.tpv - c.pvd) * 100) / 100 : 0;
        const valores = { total_venta: c.tpv, pvp: c.tpv, tpv_amount: c.tpv, beneficio };
        const res = c.tpv
          ? await supabase.from("ventas").update(valores).eq("id", c.id)
          : await supabase.from("ventas").delete().eq("id", c.id);
        if (res.error) {
          console.error("Error ajustando el cuadre con tarjeta:", res.error);
          toast.warning(
            `No se pudo ajustar el cobro del banco del ${dia(c.fecha)}: vuelve a subir el extracto`,
          );
          continue;
        }
        const previa = map.get(c.id);
        if (!c.tpv) map.delete(c.id);
        else if (previa) map.set(c.id, { ...previa, ...valores });
        toast.info(
          `${eur.format(c.descontado)} con tarjeta del ${dia(c.fecha)} ya estaban apuntados desde el banco: descontados para no contarlos dos veces` +
            (!c.tpv && c.pvd != null ? `. Se ha quitado también su PVD de ${eur.format(c.pvd)}` : ""),
        );
      }
      if (descuento?.revisar.length) {
        toast.warning(
          `Hay cobros del banco cerca de esa fecha (${descuento.revisar.map(dia).join(", ")}): vuelve a subir el extracto para que no se cuente dos veces`,
          { duration: 15000 },
        );
      }

      snapshot = {
        rows: sortRows(Array.from(map.values())),
        importedAt: new Date().toISOString(),
        fileName,
        loaded: true,
      };
      emit();

      let added = 0;
      let updated = 0;
      for (const r of rows) {
        if (existing.has(r.id)) updated++;
        else added++;
      }
      return { added, updated, total: snapshot.rows!.length };
    },

    /**
     * Elimina ventas antiguas de la misma fecha y comercial que quedaron
     * guardadas con un id inestable (formato antiguo `ocr-...` o el id sin
     * huella `alb-<fecha>-<empleado>`), para que un albarán no aparezca
     * duplicado. Nunca borra albaranes con número propio.
     */
    dropLegacyDuplicates: async (fecha: string, empleado: string, keepId: string) => {
      const legacyIds = [`alb-${fecha}-${empleado}`].filter((id) => id !== keepId);

      const { error } = await supabase
        .from(table as any)
        .delete()
        .eq("fecha", fecha)
        .eq("empleado", empleado)
        .like("id", "ocr-%")
        .neq("id", keepId);

      if (error) {
        console.error(`Error limpiando duplicados en ${table}:`, error);
      }

      if (legacyIds.length) {
        const { error: legacyError } = await supabase
          .from(table as any)
          .delete()
          .in("id", legacyIds);
        if (legacyError) {
          console.error(`Error limpiando ids antiguos en ${table}:`, legacyError);
        }
      }

      const rows = (snapshot.rows ?? []).filter(
        (r) =>
          !(
            r.id !== keepId &&
            r.fecha === fecha &&
            r.empleado === empleado &&
            (r.id.startsWith("ocr-") || legacyIds.includes(r.id))
          ),
      );
      snapshot = { ...snapshot, rows: rows.length ? rows : null };
      emit();
    },


    /** Fija el PVD (coste) de un albarán y recalcula su beneficio (PVP total − PVD). */
    updatePvd: async (id: string, pvd: number) => {
      if (empresa === "pcp") pvd = 0;
      const row = snapshot.rows?.find((r) => r.id === id);
      if (!row) throw new Error("Venta no encontrada");
      const beneficio = row.total_venta - pvd;
      const { error } = await supabase
        .from(table as any)
        .update({ pvd, beneficio } as any)
        .eq("id", id);
      if (error) {
        console.error(`Error actualizando PVD en ${table}:`, error);
        throw error;
      }
      const rows = (snapshot.rows ?? []).map((r) =>
        r.id === id ? { ...r, pvd, beneficio } : r,
      );
      snapshot = { ...snapshot, rows: rows.length ? rows : null };
      emit();
    },

    /** Elimina un albarán concreto por id. */
    remove: async (id: string) => {
      const { error } = await supabase.from(table as any).delete().eq("id", id);
      if (error) {
        console.error(`Error eliminando venta en ${table}:`, error);
        throw error;
      }
      const rows = (snapshot.rows ?? []).filter((r) => r.id !== id);
      snapshot = { ...snapshot, rows: rows.length ? rows : null };
      emit();
    },

    clear: async () => {

      const { error } = await supabase.from(table as any).delete().neq("id", "");
      if (error) {
        console.error(`Error borrando ${table}:`, error);
        throw error;
      }
      snapshot = {
        rows: null,
        importedAt: null,
        fileName: null,
        loaded: true,
      };
      emit();
    },
  };
}

export type VentasStore = ReturnType<typeof createVentasStore>;

const stores = new Map<EmpresaKey, VentasStore>();

export function getVentasStore(empresa: EmpresaKey): VentasStore {
  let s = stores.get(empresa);
  if (!s) {
    s = createVentasStore(empresa);
    stores.set(empresa, s);
  }
  return s;
}

const SERVER_SNAPSHOT: Snapshot = {
  rows: null,
  importedAt: null,
  fileName: null,
  loaded: false,
};

export function useVentasImport(empresa: EmpresaKey): Snapshot {
  const store = getVentasStore(empresa);
  return useSyncExternalStore(store.subscribe, store.get, () => SERVER_SNAPSHOT);
}
