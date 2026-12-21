import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, Loader2, User, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Label } from "../components/ui";
import { Cachet, Wordmark } from "../components/Brand";
import { SplitText } from "../components/motion";
import { BlurText, DecryptedText } from "../components/effects";
import { useAuth } from "../lib/auth";
import { isDemoEnv } from "../lib/environment";

/**
 * Page de connexion unique et masquée :
 * un seul formulaire « Identifiant + Mot de passe » pour tous les profils.
 *
 * EN ENVIRONNEMENT DÉMO (/demo), un formulaire d'INSCRIPTION est également
 * disponible : il crée un compte EXCLUSIVEMENT dans le bac à sable démo.
 * En production, seule la connexion est proposée (comptes délivrés par l'administration).
 *
 * Identité « Registre » : volet vert tableau photographié + volet papier.
 */
export default function AuthPage() {
  const navigate = useNavigate();
  const { session, loading, signIn, register } = useAuth();
  const demo = isDemoEnv();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [loadingForm, setLoadingForm] = useState(false);

  useEffect(() => {
    if (!loading && session) navigate("/dashboard", { replace: true });
  }, [loading, session, navigate]);

  async function handleSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = identifier.trim();
    if (!id) return toast.error("Saisissez votre identifiant");
    if (!password) return toast.error("Saisissez votre mot de passe");
    setLoadingForm(true);
    try {
      await signIn(id, password);
      toast.success("Bienvenue sur EduGabon");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      toast.error("Connexion impossible", { description: (err as Error).message });
    } finally {
      setLoadingForm(false);
    }
  }

  async function handleRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (fullName.trim().length < 2) return toast.error("Saisissez votre nom complet");
    if (password.length < 4) return toast.error("Mot de passe : 4 caractères minimum");
    setLoadingForm(true);
    try {
      await register(fullName.trim(), email.trim(), password);
      toast.success("Compte démo créé", { description: "Bienvenue dans le bac à sable de démonstration." });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      toast.error("Inscription impossible", { description: (err as Error).message });
    } finally {
      setLoadingForm(false);
    }
  }

  function fillDemo() {
    setMode("login");
    setIdentifier("EDU-DEMO2026");
    setPassword("demo2026");
    toast.info("Compte démo rempli", { description: "Cliquez sur « Se connecter »." });
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_0.95fr]">
      {/* ───────────────────────── Volet marque ───────────────────────── */}
      <section className="gradient-primary relative hidden overflow-hidden lg:flex lg:flex-col">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, rgba(247,243,234,0.045) 0 1px, transparent 1px 44px), repeating-linear-gradient(90deg, rgba(247,243,234,0.045) 0 1px, transparent 1px 44px), radial-gradient(90% 60% at 85% 15%, rgba(14,143,110,0.28) 0%, transparent 65%)",
          }}
        />
        <img
          src="/brand/EduGabon-icon.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -right-16 size-80 object-contain opacity-[0.07]"
        />

        <div className="relative flex h-full flex-col justify-between p-12">
          <Wordmark tone="chalk" />

          <div className="animate-fade-up">
            <span className="eyebrow text-[var(--on-brand-dim)]">Année scolaire 2026 — 2027</span>
            <h2 className="mt-5 max-w-[13ch] font-display text-[3.4rem] font-semibold leading-[0.96] tracking-[-0.035em] text-[var(--on-brand)]">
              <SplitText
                text="Toute votre école, consignée au registre."
                highlight="consignée"
                highlightClass="text-[var(--brand-accent)]"
                delay={70}
              />
            </h2>
            <p className="mt-6 max-w-md text-[15px] leading-relaxed text-[var(--on-brand)]/85">
              <BlurText
                text="Élèves, enseignants, notes, présences, bulletins, paiements et analyses — une plateforme unique pour piloter votre établissement, du cahier d'appel au bulletin signé."
                delay={26}
                duration={800}
              />
            </p>
            <span className="mt-8 block h-[3px] w-28 bg-[var(--brand-rule)]" />
          </div>

          <div className="flex items-end justify-between gap-8">
            <p className="text-[11px] font-medium uppercase leading-relaxed tracking-[0.18em] text-[var(--on-brand-dim)]">
              {demo ? "Environnement de démonstration — données isolées" : "Plateforme officielle"}
              <br />
              <span className="tnum font-mono tracking-[0.12em]">
                <DecryptedText text="v1.0.0 · ÉD. 01" trigger="mount" speed={40} />
              </span>
            </p>
            <Cachet
              tone="chalk"
              className="size-32 shrink-0 animate-stamp"
              top="ÉTABLISSEMENT SCOLAIRE"
              bottom="GESTION SCOLAIRE"
            />
          </div>
        </div>
      </section>

      {/* ───────────────────────── Volet papier ───────────────────────── */}
      <section
        className="flex items-center justify-center px-6 py-14 sm:px-10"
        style={{
          backgroundColor: "var(--background)",
          backgroundImage: 'url("/images/paper-texture.jpg?v=3")',
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      >
        <div className="w-full max-w-[27rem]">
          <div className="mb-9 flex items-center justify-between gap-4 lg:hidden">
            <Wordmark />
          </div>

          {demo && (
            <div className="mb-6 inline-flex rounded-sm border border-border bg-card p-1 text-[11px] font-semibold uppercase tracking-[0.12em]">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-sm px-3.5 py-2 transition ${
                  mode === "login" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Connexion
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`rounded-sm px-3.5 py-2 transition ${
                  mode === "register" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                Compte démo
              </button>
            </div>
          )}

          {(!demo || mode === "login") && (
            <>
              <div className="flex items-baseline justify-between gap-4 border-b border-border pb-2.5">
                <span className="eyebrow">Espace de gestion</span>
                <span className="eyebrow tnum">Form. N° 001</span>
              </div>

              <h1 className="mt-5 font-display text-[2.5rem] font-semibold leading-[1.03] tracking-[-0.03em]">
                Ouverture de session
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                Saisissez l'identifiant et le mot de passe qui vous ont été attribués par
                l'administration de l'établissement.
              </p>

              <form onSubmit={handleSignIn} className="surface-card mt-7 space-y-5 p-6">
                <div className="space-y-2.5">
                  <Label htmlFor="signin-id">Identifiant</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="signin-id"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      autoComplete="username"
                      placeholder="prenom.nom ou matricule"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <Label htmlFor="signin-password">Mot de passe</Label>
                    <span className="text-[11px] text-muted-foreground">8 caractères minimum</span>
                  </div>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="signin-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={loadingForm}>
                  {loadingForm && <Loader2 className="mr-1 size-4 animate-spin" />} Se connecter
                </Button>

                <p className="border-t border-border pt-4 text-center text-[11px] leading-relaxed text-muted-foreground">
                  Accès réservé aux personnels habilités · toute connexion est journalisée.
                </p>
              </form>

              {demo && (
                <p className="mt-6 text-center text-xs text-muted-foreground">
                  Premier accès ?{" "}
                  <button
                    type="button"
                    onClick={fillDemo}
                    className="font-semibold text-stamp underline-offset-4 hover:underline"
                  >
                    Utiliser le compte démo
                  </button>
                </p>
              )}
            </>
          )}

          {demo && mode === "register" && (
            <>
              <div className="flex items-baseline justify-between gap-4 border-b border-border pb-2.5">
                <span className="eyebrow">Bac à sable</span>
                <span className="eyebrow tnum">Form. N° 002</span>
              </div>

              <h1 className="mt-5 font-display text-[2.5rem] font-semibold leading-[1.03] tracking-[-0.03em]">
                Créer un compte démo
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                Ce compte n'existera que dans l'environnement de démonstration, isolé de la version
                officielle.
              </p>

              <form onSubmit={handleRegister} className="surface-card mt-7 space-y-5 p-6">
                <div className="space-y-2.5">
                  <Label htmlFor="reg-name">Nom complet</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="reg-name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Prénom et nom"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Label htmlFor="reg-email">E-mail (optionnel)</Label>
                  <Input
                    id="reg-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vous@exemple.ga"
                  />
                </div>

                <div className="space-y-2.5">
                  <Label htmlFor="reg-password">Mot de passe</Label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="reg-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Au moins 4 caractères"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={loadingForm}>
                  {loadingForm ? (
                    <Loader2 className="mr-1 size-4 animate-spin" />
                  ) : (
                    <UserPlus className="mr-1 size-4" />
                  )}{" "}
                  Créer mon compte
                </Button>

                <p className="border-t border-border pt-4 text-center text-[11px] leading-relaxed text-muted-foreground">
                  Aucune donnée de ce formulaire n'est reprise par la version officielle.
                </p>
              </form>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
