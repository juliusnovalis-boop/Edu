import { NextResponse } from "next/server";
import { Kernel, AIService, GeminiProvider, HuggingFaceProvider, LocalProvider } from "@/core";

export const dynamic = "force-dynamic";

let kernelPromise: Promise<Kernel> | null = null;

function getBootedKernel(): Promise<Kernel> {
  if (!kernelPromise) {
    const kernel = new Kernel();
    const ai = new AIService();
    ai.registerProvider(new GeminiProvider())
      .registerProvider(new HuggingFaceProvider())
      .registerProvider(new LocalProvider());

    kernel.use(ai);
    kernel.container.register("ai", ai);
    kernelPromise = kernel
      .boot()
      .then(() => kernel)
      .catch((error) => {
        // Permet une nouvelle tentative si le boot initial échoue transitoirement.
        kernelPromise = null;
        throw error;
      });
  }
  return kernelPromise;
}

/**
 * Endpoint de santé minimal du Core.
 * Réutilise une instance singleton initialisée une seule fois par processus.
 * N'expose aucun détail interne (modules, erreurs volontaires, fournisseurs, traces).
 */
export async function GET() {
  const kernel = await getBootedKernel();

  return NextResponse.json(
    {
      ok: true,
      booted: kernel.status.booted,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
