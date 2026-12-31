import { streamResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { cuotasCaptureSchema, type CuotasCapture } from "./pcp-cuotas";

export async function readCuotasFromGateway(imageDataUrl: string): Promise<CuotasCapture> {
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      input: [{ role: "user", content: [
        { type: "input_text", text: `Lee esta captura de cuotas de PcPeli y devuelve JSON. Es una lista de cliente, mes de cuota e importe, con fecha y total en la cabecera. Copia TODAS las filas, incluidas las de 0,00. fecha: exclusivamente la fecha de cabecera en YYYY-MM-DD. periodo: el mes y año escritos junto al cliente, como texto informativo; no lo uses como fecha de cobro. importe: exactamente el número de la fila, en euros. total: el número de cabecera. No deduzcas importes para las filas a cero ni inventes datos. No combines filas, no cuentes la cabecera como fila. Si no es este formato o no se puede leer, devuelve fecha null, total null y cuotas vacías.` },
        { type: "input_image", image_url: imageDataUrl, detail: "high" },
      ] }],
      text: { format: { type: "json_schema", name: "cuotas_pcp", strict: true, schema: {
        type: "object", additionalProperties: false, required: ["fecha", "total", "cuotas"],
        properties: {
          fecha: { type: ["string", "null"] }, total: { type: ["number", "null"] },
          cuotas: { type: "array", items: { type: "object", additionalProperties: false, required: ["cliente", "periodo", "importe"], properties: {
            cliente: { type: "string" }, periodo: { type: "string" }, importe: { type: "number" },
          } } },
        },
      } } },
    });
    let raw = "";
    let completed = false;
    for await (const event of stream) {
      if (event.type === "response.output_text.delta") raw += event.delta;
      if (event.type === "response.completed") completed = event.response.status === "completed";
    }
    if (!completed) throw new Error("No se pudo completar la lectura. No se ha guardado ningún cobro.");
    const result = cuotasCaptureSchema.safeParse(JSON.parse(raw));
    if (!result.success) throw new Error("No se leen la fecha, el total o las cuotas. Sube una captura completa y nítida.");
    return result.data;
  } catch (error) {
    if (error instanceof GatewayError) {
      console.error("Cuotas PCP: fallo de lectura", error.code, error.ids);
      throw new Error("No se pudo leer la captura en este momento. No se ha guardado ningún cobro.");
    }
    throw error;
  }
}
