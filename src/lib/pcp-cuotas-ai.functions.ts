import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { readCuotasFromGateway } from "./pcp-cuotas-ai.server";

export const readPcpCuotasImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    imageDataUrl: z.string().max(8_000_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/),
  }).parse(data))
  .handler(async ({ data }) => readCuotasFromGateway(data.imageDataUrl));
