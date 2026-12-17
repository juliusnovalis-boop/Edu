import { useLocation } from "react-router-dom";
import type { ReactNode } from "react";

/* ══════════════════════════════════════════════════════════════════
 *  TRANSITION DE PAGE — identité EduGabon, registre « futuriste »
 *
 *  Trois temps, aucun rebond :
 *    1. LE RÉVÉLÉ   — le contenu monte de 18 px en se défloutant
 *                     (680 ms, cubic-bezier(.22,1,.36,1)) ;
 *    2. LE BALAYAGE — un filet émeraude → jaune signal traverse le
 *                     haut du contenu en 1,1 s, comme une lecture
 *                     optique du registre ;
 *    3. LE REPOS    — animation sans « fill-mode » : à la fin, le
 *                     conteneur revient à `transform: none` /
 *                     `filter: none`, donc AUCUN blocage des
 *                     descendants en `position: fixed` (modales,
 *                     tiroirs) après la transition.
 *
 *  Neutralisé par la règle globale prefers-reduced-motion.
 * ══════════════════════════════════════════════════════════════════
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();

  return (
    <div key={pathname} className="page-reveal relative">
      <span aria-hidden="true" className="page-scan" />
      {children}
    </div>
  );
}

export default PageTransition;
