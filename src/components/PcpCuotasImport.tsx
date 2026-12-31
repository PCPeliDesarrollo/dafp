import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { readPcpCuotasImage } from "@/lib/pcp-cuotas-ai.functions";
import { composeCuotas, cuotasTotalMatches, sumCuotas, type CuotasCapture } from "@/lib/pcp-cuotas";
import { STOCK_TO_EMPLEADO, type StockLetter } from "@/lib/albaran-parser";
import { getVentasStore } from "@/lib/ventas-store";
const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });

async function imageData(file: Blob): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Sube una imagen PNG, JPG o WebP.");
  if (file.size > 5_500_000) throw new Error("La captura es demasiado grande. Sube una imagen de menos de 5 MB.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo abrir la imagen."));
    reader.readAsDataURL(file);
  });
}
export function PcpCuotasImport({ onBack }: { onBack: () => void }) {
  const [capture, setCapture] = useState<CuotasCapture | null>(null);
  const [stock, setStock] = useState<StockLetter | null>(null);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);
  const readImage = useServerFn(readPcpCuotasImage);
  const read = useMutation({ mutationFn: readImage });
  const save = useMutation({ mutationFn: async () => {
    if (!capture || !stock) throw new Error("Selecciona el comercial antes de guardar.");
    return getVentasStore("pcp").setImported(composeCuotas(capture, STOCK_TO_EMPLEADO[stock]), "Captura de cuotas PCP");
  } });
  const pending = read.isPending || save.isPending;
  const load = useCallback(async (file: Blob) => {
    if (busy.current) return;
    busy.current = true;
    setMessage(""); setSaved(false); setCapture(null);
    try {
      const imageDataUrl = await imageData(file);
      setCapture(await read.mutateAsync({ data: { imageDataUrl } }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo leer la captura.");
    } finally { busy.current = false; }
  }, [read.mutateAsync]);
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      for (const item of Array.from(event.clipboardData?.items ?? [])) {
        if (!item.type.startsWith("image/")) continue;
        const file = item.getAsFile();
        if (file) { event.preventDefault(); void load(file); return; }
      }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [load]);
  return <Card className="gradient-card border-border/50 shadow-elevated"><CardContent className="space-y-4 p-6">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0"><h3 className="font-semibold">Captura de cuotas PCP</h3><p className="text-xs text-muted-foreground">Todos los cobros usan la fecha de cabecera. El mes junto al cliente es informativo.</p></div>
      <Button variant="outline" disabled={pending || busy.current} onClick={onBack}>Volver a albaranes</Button>
    </div>
    <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">0,00 € = <b>Tarjeta · importe pendiente</b>. No suma a ventas ni a TPV hasta conocer el importe real. Los importes visibles se contabilizan en efectivo. En PCP el PVD es 0 y el beneficio es el importe del ingreso.</div>
    <div className="rounded-xl border-2 border-dashed border-border p-5" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) void load(file); }}>
      <Label htmlFor="pcp-cuotas-image">Subir captura de cuotas</Label>
      <input id="pcp-cuotas-image" type="file" accept="image/png,image/jpeg,image/webp" className="mt-2 block w-full min-w-0 text-sm" disabled={pending || busy.current} onChange={(e) => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = ""; }} />
      <p className="mt-2 text-xs text-muted-foreground">También puedes arrastrarla aquí o pegarla con Ctrl+V.</p>
    </div>
    {read.isPending && <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />Leyendo cuotas…</p>}
    {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
    {capture && <div className="space-y-4">
      <div className="rounded-lg bg-success/10 p-3 text-sm"><b>Fecha de cobro: {capture.fecha.split("-").reverse().join("/")}</b><p>Total efectivo: {eur.format(sumCuotas(capture))} · {capture.cuotas.filter((q) => q.importe === 0).length} cuotas con tarjeta sin importe</p></div>
      {!cuotasTotalMatches(capture) && <p role="alert" className="text-sm text-destructive">La suma de las filas ({eur.format(sumCuotas(capture))}) no coincide con la cabecera ({eur.format(capture.total)}). No se guardará esta lectura; sube una captura más nítida.</p>}
      <div className="max-h-96 overflow-auto rounded-lg border border-border">
        <table className="w-full text-left text-xs"><caption className="sr-only">Cuotas detectadas</caption><thead className="bg-muted"><tr><th className="p-2">Cliente / cuota</th><th className="p-2">Pago</th><th className="p-2 text-right">Importe</th></tr></thead><tbody>
          {capture.cuotas.map((q, i) => <tr key={i} className="border-t border-border"><td className="p-2">{q.cliente}<p className="text-muted-foreground">{q.periodo}</p></td><td className="p-2">{q.importe === 0 ? "Tarjeta · importe pendiente" : "Efectivo"}</td><td className="p-2 text-right tabular-nums">{q.importe === 0 ? "Sin contabilizar" : eur.format(q.importe)}</td></tr>)}
        </tbody></table>
      </div>
      {!saved && <><Label>Stock / comercial de las cuotas</Label><Select value={stock ?? ""} disabled={pending} onValueChange={(value) => setStock(value as StockLetter)}><SelectTrigger aria-label="Stock / comercial de las cuotas"><SelectValue placeholder="Selecciona el comercial" /></SelectTrigger><SelectContent>{(Object.keys(STOCK_TO_EMPLEADO) as StockLetter[]).map((s) => <SelectItem key={s} value={s}>{`STOCK ${s} · ${STOCK_TO_EMPLEADO[s]}`}</SelectItem>)}</SelectContent></Select>
        <Button disabled={pending || !stock || !cuotasTotalMatches(capture)} onClick={async () => {
          if (busy.current) return;
          busy.current = true; setMessage("");
          try { await save.mutateAsync(); setSaved(true); }
          catch (error) { setMessage(error instanceof Error ? error.message : "No se pudieron guardar las cuotas."); }
          finally { busy.current = false; }
        }}>{save.isPending ? "Guardando cuotas…" : "Guardar cuotas en PCP"}</Button>
      </>}
      {saved && <p role="status" className="text-sm text-success">Cuotas guardadas en PCP. Los ceros constan como tarjeta sin importe; no han sumado dinero.</p>}
    </div>}
  </CardContent></Card>;
}
