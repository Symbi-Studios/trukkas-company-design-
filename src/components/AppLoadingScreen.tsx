import { Logo } from "../ds";
import styles from "./AppLoadingScreen.module.css";

const LOADING_COPY = {
  startup: "Loading your workspace…",
  session: "Checking your session…",
  logout: "Signing you out…",
};

/** Full-page wait while the session loads: the mark, a small spinner and one line. */
export function AppLoadingScreen({ mode = "startup" }: { mode?: keyof typeof LOADING_COPY }) {
  const copy = LOADING_COPY[mode] || LOADING_COPY.startup;
  return (
    <main className={styles.screen} role="status" aria-live="polite">
      <div className={styles.panel}>
        <Logo showWordmark={false} size={36} />
        <span className={styles.spinner} aria-hidden="true" />
        <p className={styles.label}>{copy}</p>
      </div>
    </main>
  );
}
