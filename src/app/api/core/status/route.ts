import { NextResponse } from "next/server";
import { Kernel, AIService, GeminiProvider, HuggingFaceProvider, LocalProvider } from "@/core";

export const dynamic = "force-dynamic";

/**
 * Endpoint de santé minimal du Core.
 * N'expose aucun détail interne (modules, erreurs volontaires, fournisseurs, traces).
 */
export async function GET() {
  const kernel = new Kernel();
  const ai = new AIService();
  ai.registerProvider(new GeminiProvider())
    .registerProvider(new HuggingFaceProvider())
    .registerProvider(new LocalProvider());

  kernel.use(ai);
  kernel.container.register("ai", ai);
  await kernel.boot();

  return NextResponse.json(
    {
      ok: true,
      booted: kernel.status.booted,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
