const PALETTE = [
  { name: "Bleu encre", hex: "#12355B", role: "Couleur institutionnelle principale" },
  { name: "Vert émeraude", hex: "#0E8F6E", role: "Accent et progression" },
  { name: "Jaune signal", hex: "#F4C542", role: "Repère visuel et contraste" },
  { name: "Blanc cassé", hex: "#F7F3EA", role: "Fond papier et respiration" },
];

export default function DesignStudioPage() {
  return (
    <main className="min-h-screen bg-[#F7F3EA] px-5 py-10 text-[#12355B] sm:px-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-[#12355B]/20 pb-6">
          <img src="/brand/EduGabon-logo.svg" alt="EduGabon — Gestion scolaire" className="h-auto w-[230px] max-w-full" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#12355B]/65">Charte officielle · Gestion scolaire</span>
        </header>

        <section className="py-10">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-[#0E8F6E]">Identité de marque</p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Une école. Une identité. EduGabon.</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-[#12355B]/75">
            Le système visuel officiel repose sur un langage simple, lisible et institutionnel :
            bleu encre, vert émeraude, jaune signal et blanc cassé.
          </p>
        </section>

        <section className="border-t border-[#12355B]/15 pt-7">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#12355B]/65">Logo principal</h2>
          <div className="mt-4 flex min-h-40 items-center justify-center rounded-md border border-[#12355B]/10 bg-white p-8">
            <img src="/brand/EduGabon-logo.svg" alt="Logo principal EduGabon" className="h-auto w-full max-w-2xl" />
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-[#12355B]/10 bg-white p-5">
              <img src="/brand/EduGabon-icon.svg" alt="Icône officielle EduGabon" className="mx-auto size-28" />
              <p className="mt-3 text-center text-xs text-[#12355B]/70">Icône seule — application et raccourcis</p>
            </div>
            <div className="rounded-md border border-[#12355B]/10 bg-[#F7F3EA] p-5">
              <img src="/brand/EduGabon-logo-monochrome.svg" alt="Logo EduGabon monochrome" className="mx-auto mt-7 h-auto w-full max-w-sm" />
              <p className="mt-8 text-center text-xs text-[#12355B]/70">Version monochrome — documents et impression</p>
            </div>
          </div>
        </section>

        <section className="mt-10 border-t border-[#12355B]/15 pt-7">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#12355B]/65">Palette officielle</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PALETTE.map((item) => (
              <article key={item.hex} className="overflow-hidden rounded-md border border-[#12355B]/10 bg-white">
                <div className="h-20" style={{ backgroundColor: item.hex }} />
                <div className="p-3">
                  <p className="text-sm font-bold">{item.name}</p>
                  <p className="mt-1 font-mono text-[11px] text-[#12355B]/65">{item.hex}</p>
                  <p className="mt-2 text-xs leading-5 text-[#12355B]/70">{item.role}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10 border-t border-[#12355B]/15 pt-7">
          <h2 className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#12355B]/65">Règles d’utilisation</h2>
          <ul className="mt-4 grid gap-3 text-sm leading-6 sm:grid-cols-2">
            <li>Mot-symbole : « Edu » bleu encre, « Gabon » vert émeraude.</li>
            <li>Baseline officielle : « GESTION SCOLAIRE ».</li>
            <li>Respecter une zone de respiration autour du logo.</li>
            <li>Largeur minimale du logo horizontal : 140 px.</li>
            <li>Utiliser l’icône seule dans les petits formats.</li>
            <li>Version monochrome pour l’impression une couleur.</li>
            <li>Ne pas ajouter de drapeau, armoiries ou emblème officiel.</li>
            <li>Ne pas déformer le logo, lui ajouter du relief ou un dégradé.</li>
          </ul>
        </section>

        <footer className="mt-12 border-t border-[#12355B]/20 pt-5 text-xs text-[#12355B]/65">
          EduGabon · Gestion scolaire · Identité visuelle officielle
        </footer>
      </div>
    </main>
  );
}
