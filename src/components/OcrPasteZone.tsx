import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardPaste,
  ImagePlus,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ListOrdered,
  Trash2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  composeAlbaran,
  STOCK_TO_EMPLEADO,
  type ParsedAlbaran,
  type StockLetter,
} from "@/lib/albaran-parser";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { readAlbaranImage } from "@/lib/albaran-ai.functions";
import { getVentasStore, useVentasImport } from "@/lib/ventas-store";
import { useEmpresa } from "@/lib/empresa";
import { PcpCuotasImport } from "./PcpCuotasImport";



const eur = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 2,
});

type Status =
  | { kind: "idle" }
  | { kind: "ocr"; progress: number }
  | { kind: "parsed"; parsed: ParsedAlbaran; text: string }
  | { kind: "saving"; parsed: ParsedAlbaran; text: string }
  | { kind: "saved"; parsed: ParsedAlbaran }
  | { kind: "error"; message: string };

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(file);
  });
}

/**
 * Reduce la captura antes de enviarla al servidor: las capturas de móvil pesan
 * varios MB y hacían fallar la petición. Si algo falla, devuelve el original.
 */
async function toCompactDataUrl(source: Blob, maxSide = 1800): Promise<string> {
  const original = await fileToDataUrl(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("imagen no válida"));
      el.src = original;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    if (scale >= 1 && original.length < 1_200_000) return original;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return original;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL("image/jpeg", 0.85);
    return out.length > 30 ? out : original;
  } catch {
    return original;
  }
}

/**
 * Huella corta de los importes del albarán. Se usa sólo cuando la captura no
 * trae número de albarán: dos albaranes del mismo día y comercial con importes
 * distintos generan ids distintos (no se sobreescriben), mientras que volver a
 * subir la misma captura genera el mismo id y actualiza la venta.
 */
function fingerprint(p: ParsedAlbaran): string {
  const parts = [p.pvp, p.pvd, p.entrega ?? 0, p.tpv_amount, p.banco_amount, p.canje_amount]
    .map((n) => Math.round(Number(n ?? 0) * 100))
    .join("-");
  let h = 0;
  for (let i = 0; i < parts.length; i++) h = (h * 31 + parts.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}




export function OcrPasteZone() {
  const empresa = useEmpresa();
  const [formatoCuotas, setFormatoCuotas] = useState(false);
  const ventasStore = getVentasStore(empresa);
  const { rows } = useVentasImport(empresa);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [fechaOverride, setFechaOverride] = useState<string | null>(null);
  // Cuando la captura no muestra el STOCK, se elige a mano en el desplegable.
  const [stockOverride, setStockOverride] = useState<StockLetter | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const albaranes = useMemo(
    () =>
      (rows ?? [])
        .filter((r) => (r.empleado ?? "").trim().toLowerCase() !== "banco")
        .slice()
        .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0)),
    [rows],
  );

  const removeAlbaran = async (id: string) => {
    setRemovingId(id);
    try {
      await ventasStore.remove(id);
      setConfirmId(null);
    } catch (err) {
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : "No se pudo eliminar el albarán",
      });
    } finally {
      setRemovingId(null);
    }
  };

  const [fecha, setFecha] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);


  const runOcr = useCallback(async (source: File | Blob) => {
    setStatus({ kind: "ocr", progress: 5 });
    try {
      const imageDataUrl = await toCompactDataUrl(source);
      setStatus({ kind: "ocr", progress: 40 });
      const v = await readAlbaranImage({ data: { imageDataUrl } });
      setStatus({ kind: "ocr", progress: 85 });
      const parsed = composeAlbaran({
        total: v?.total ?? null,
        pvd_values: v?.pvd_values ?? [],
        pvp_values: v?.pvp_values ?? [],
        tpv_values: v?.tpv_values ?? [],
        banco_values: v?.banco_values ?? [],
        canje_values: v?.canje_values ?? [],
        es_canjeo: v?.es_canjeo ?? false,
        entrega: v?.entrega ?? null,
        stock: (v?.stock as StockLetter | null) ?? null,
        fecha: v?.fecha ?? null,
        numero: v?.numero ?? null,
      });
       // Sustituye siempre la fecha de la lectura anterior. Si la IA no ve una
       // fecha, dejamos el selector sin override en vez de reutilizar por error
       // la fecha del albarán previamente procesado.
       setFechaOverride(parsed.fecha);
      setStockOverride(parsed.stock ?? null);

      setStatus({
        kind: "parsed",
        parsed,
        text: `Lectura con IA:\n${JSON.stringify(v, null, 2)}`,
      });
      return;
    } catch (err) {
      console.error("AI vision error", err);
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : "Error leyendo la imagen",
      });
    }
  }, []);


  const handleFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        setStatus({ kind: "error", message: "El archivo debe ser una imagen." });
        return;
      }
      runOcr(file);
    },
    [runOcr],
  );


  // Ctrl+V / Cmd+V global paste
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (empresa === "pcp" && formatoCuotas) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of Array.from(items)) {
        if (it.type.startsWith("image/")) {
          const file = it.getAsFile();
          if (file) {
            e.preventDefault();
            handleFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFile, empresa, formatoCuotas]);

  const save = async () => {
    if (status.kind !== "parsed") return;
    const stock = stockOverride ?? status.parsed.stock;
    const empleado = stock ? STOCK_TO_EMPLEADO[stock] : null;
    if (!empleado) {
      setStatus({
        kind: "error",
        message:
          "No se detectó el STOCK en la imagen. Elige el comercial en el desplegable antes de guardar.",
      });
      return;
    }
    setStatus({ kind: "saving", parsed: status.parsed, text: status.text });
    try {
      const p = status.parsed;
      const fecha = fechaOverride ?? new Date().toISOString().slice(0, 10);
      // ID estable: si hay nº de albarán se usa siempre ese (misma captura =
      // misma venta, se actualiza). Si NO hay número, se añade una huella con
      // los importes: así dos albaranes distintos del mismo día y comercial
      // NO se machacan entre sí, pero volver a subir el mismo sí se actualiza.
      const id = p.numero
        ? `alb-${p.numero}`
        : `alb-${fecha}-${empleado}-${fingerprint(p)}`;

      await ventasStore.setImported(
        [
          {
            id,
            fecha,
            empleado,
            total_venta: p.ingreso,
            beneficio: p.beneficio_real,
            metodo_pago: p.metodo_pago,
            pvp: p.pvp,
            pvd: p.pvd,
            entrega: p.entrega,
            efectivo_amount: p.efectivo_amount,
            tpv_amount: p.tpv_amount,
            banco_amount: p.banco_amount,
            canje_amount: p.canje_amount,
          },
        ],
        "Albarán (OCR)",
      );
      await ventasStore.dropLegacyDuplicates(fecha, empleado, id);


      setStatus({ kind: "saved", parsed: p });
    } catch (err) {
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : "Error guardando",
      });
    }
  };

  const reset = () => setStatus({ kind: "idle" });

  if (empresa === "pcp" && formatoCuotas) {
    return <PcpCuotasImport onBack={() => setFormatoCuotas(false)} />;
  }

  return (
    <Card className="gradient-card border-border/50 shadow-elevated">
      <CardContent className="p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold">Añadir albarán por imagen</h3>
            <p className="text-xs text-muted-foreground">
              Pega una captura con <kbd className="rounded bg-muted px-1">Ctrl</kbd>+
              <kbd className="rounded bg-muted px-1">V</kbd>, arrástrala o sube un archivo.
              Detecta <b>PVP</b>, <b>PVD</b>, <b>ENTREGA</b>, <b>TPV</b> y <b>BANCO</b>.
            </p>
          </div>
          {empresa === "pcp" && (
            <Button variant="outline" disabled={status.kind === "ocr" || status.kind === "saving"} onClick={() => setFormatoCuotas(true)}>
              Captura de cuotas PCP
            </Button>
          )}
          <Button
            type="button"
            variant="default"
            className="gap-2"
            onClick={async () => {
              try {
                if (!navigator.clipboard || !("read" in navigator.clipboard)) {
                  setStatus({
                    kind: "error",
                    message:
                      "Tu navegador no permite pegar imágenes con un botón. Usa Ctrl+V dentro de la página.",
                  });
                  return;
                }
                const items = await (navigator.clipboard as any).read();
                for (const it of items) {
                  const type = it.types.find((t: string) => t.startsWith("image/"));
                  if (type) {
                    const blob: Blob = await it.getType(type);
                    const file = new File([blob], `clipboard.${type.split("/")[1] || "png"}`, {
                      type,
                    });
                    handleFile(file);
                    return;
                  }
                }
                setStatus({
                  kind: "error",
                  message: "No hay ninguna imagen en el portapapeles.",
                });
              } catch (err) {
                setStatus({
                  kind: "error",
                  message:
                    err instanceof Error
                      ? `No se pudo leer el portapapeles: ${err.message}`
                      : "No se pudo leer el portapapeles.",
                });
              }
            }}
          >
            <ClipboardPaste className="h-4 w-4" />
            Pegar captura
          </Button>
          <Button
            type="button"
            variant="outline"
            className="gap-2"
            onClick={() => {
              setConfirmId(null);
              setListOpen(true);
            }}
          >
            <ListOrdered className="h-4 w-4" />
            Albaranes subidos ({albaranes.length})
          </Button>
        </div>



        <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
          {/* Zona izquierda: drop / upload */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            onClick={() => fileRef.current?.click()}
            className={cn(
              "flex min-h-[180px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors",
              dragOver
                ? "border-primary bg-primary/5"
                : "border-border/60 hover:border-primary/60 hover:bg-muted/30",
            )}
          >
            {status.kind === "ocr" ? (
              <>
                <Loader2 className="mb-2 h-8 w-8 animate-spin text-primary" />
                <p className="text-sm font-medium">Leyendo imagen… {status.progress}%</p>
              </>
            ) : (
              <>
                <div className="mb-3 flex gap-2">
                  <ClipboardPaste className="h-6 w-6 text-primary" />
                  <ImagePlus className="h-6 w-6 text-primary" />
                </div>
                <p className="text-sm font-medium">Pega o suelta una captura del albarán</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  o haz clic para elegir un archivo
                </p>
              </>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = "";
              }}
            />
          </div>

          {/* Zona derecha: resultado */}
          <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
            {status.kind === "idle" && (
              <p className="text-sm text-muted-foreground">
                Aquí verás los valores extraídos y los cálculos antes de guardar.
              </p>
            )}
            {status.kind === "error" && (
              <div className="flex items-start gap-2 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4" />
                <div className="flex-1">
                  <p className="font-medium">Error</p>
                  <p className="text-xs opacity-80">{status.message}</p>
                  <Button size="sm" variant="ghost" className="mt-2" onClick={reset}>
                    Reintentar
                  </Button>
                </div>
              </div>
            )}
            {(status.kind === "parsed" || status.kind === "saving") && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <Field label="PVP (TOTAL)" value={eur.format(status.parsed.pvp)} strong />
                  <Field label="PVD (coste)" value={eur.format(status.parsed.pvd)} />
                  <Field
                    label="Entrega"
                    value={
                      status.parsed.entrega != null ? eur.format(status.parsed.entrega) : "—"
                    }
                  />
                  <Field
                    label="Beneficio real"
                    value={eur.format(status.parsed.beneficio_real)}
                    strong
                  />
                </div>
                <div>
                  <p className="mb-1 text-[10px] uppercase tracking-widest text-muted-foreground">
                    Desglose de cobro
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-sm">
                    <Field label="Efectivo" value={eur.format(status.parsed.efectivo_amount)} />
                    <Field label="TPV" value={eur.format(status.parsed.tpv_amount)} />
                    <Field label="Banco" value={eur.format(status.parsed.banco_amount)} />
                    {status.parsed.es_canjeo && (
                      <Field
                        label="CANJEA (saldo a favor)"
                        value={eur.format(status.parsed.canje_amount)}
                      />
                    )}
                  </div>
                </div>
                {status.parsed.warnings.length > 0 && (
                  <div className="rounded-md bg-warning/10 p-2 text-xs text-warning">
                    {status.parsed.warnings.map((w, i) => (
                      <p key={i}>⚠ {w}</p>
                    ))}
                  </div>
                )}
                <details className="rounded-md border border-border/40 bg-background/40 p-2 text-[11px] text-muted-foreground">
                  <summary className="cursor-pointer select-none">
                    Ver texto OCR detectado (debug)
                  </summary>
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-tight">
                    {status.text || "(vacío)"}
                  </pre>
                </details>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">
                      Stock / comercial
                      {status.parsed.stock ? " (detectado)" : " (no detectado — elígelo)"}
                    </Label>
                    <Select
                      value={stockOverride ?? ""}
                      onValueChange={(v) => setStockOverride(v as StockLetter)}
                    >
                      <SelectTrigger className="mt-1 h-9">
                        <SelectValue placeholder="Selecciona el stock" />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(STOCK_TO_EMPLEADO) as StockLetter[]).map((s) => (
                          <SelectItem key={s} value={s}>
                            {`STOCK ${s} · ${STOCK_TO_EMPLEADO[s]}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Fecha</Label>
                    <Input
                      type="date"
                      value={fechaOverride ?? new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setFechaOverride(e.target.value)}
                      className="mt-1 h-9"
                    />
                  </div>
                </div>


                <div className="flex gap-2">
                  <Button
                    onClick={save}
                    disabled={status.kind === "saving"}
                    className="flex-1 gradient-primary text-primary-foreground"
                  >
                    {status.kind === "saving" ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando…
                      </>
                    ) : (
                      "Guardar venta"
                    )}
                  </Button>
                  <Button variant="ghost" onClick={reset}>
                    Descartar
                  </Button>
                </div>
              </div>
            )}
            {status.kind === "saved" && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm text-success">
                  <CheckCircle2 className="h-4 w-4" />
                  Guardado: {eur.format(status.parsed.ingreso)} de ingreso ·{" "}
                  {eur.format(status.parsed.beneficio_real)} de beneficio
                </div>
                <Button size="sm" variant="outline" onClick={reset}>
                  Añadir otro
                </Button>
              </div>
            )}
          </div>
        </div>

        <Dialog open={listOpen} onOpenChange={setListOpen}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Albaranes subidos</DialogTitle>
              <DialogDescription>
                Toca <b>Eliminar</b> para borrar un albarán. La acción no se puede deshacer.
              </DialogDescription>
            </DialogHeader>
            {albaranes.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Todavía no hay albaranes subidos.
              </p>
            ) : (
              <div className="space-y-2">
                {albaranes.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-lg border border-border/50 bg-card/60 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">
                          {r.empleado} ·{" "}
                          {new Date(`${r.fecha}T00:00:00`).toLocaleDateString("es-ES")}
                        </p>
                        <p className="truncate text-muted-foreground">{r.id}</p>
                        {r.id.startsWith("cuota-pcp-") && (
                          <p className="text-muted-foreground">{r.cliente} · {r.metodo_pago === "tpv" ? "Tarjeta · importe pendiente" : "Efectivo"}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span>
                          <span className="mr-1 text-muted-foreground">Venta</span>
                          <span className="font-semibold">{eur.format(r.total_venta)}</span>
                        </span>
                        <span>
                          <span className="mr-1 text-muted-foreground">Beneficio</span>
                          <span className="font-semibold text-success">
                            {eur.format(r.beneficio ?? 0)}
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 flex justify-end">
                      {confirmId === r.id ? (
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">¿Eliminar este albarán?</span>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={removingId === r.id}
                            onClick={() => removeAlbaran(r.id)}
                          >
                            {removingId === r.id ? (
                              <>
                                <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> Eliminando…
                              </>
                            ) : (
                              "Sí, eliminar"
                            )}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmId(null)}>
                            Cancelar
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-destructive"
                          onClick={() => setConfirmId(r.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Eliminar
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </CardContent>

    </Card>
  );
}

function Field({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-md border border-border/40 bg-background/60 px-3 py-2">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p
        className={cn(
          "tabular-nums",
          strong ? "text-base font-semibold" : "text-sm font-medium",
        )}
      >
        {value}
      </p>
    </div>
  );
}
