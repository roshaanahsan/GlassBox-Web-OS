import { useState } from "react";

import styles from "./styles/app-shell.module.css";
import { DesktopPlaceholder } from "./ui/desktop/DesktopPlaceholder";
import { XRayPlaceholder } from "./ui/xray/XRayPlaceholder";

export default function App() {
  const [xrayOpen, setXrayOpen] = useState(true);

  return (
    <div className={styles.shell} data-xray-open={xrayOpen ? "true" : "false"}>
      <div className={styles.desktopSlot}>
        <DesktopPlaceholder xrayOpen={xrayOpen} onToggleXRay={() => setXrayOpen((open) => !open)} />
      </div>
      {xrayOpen ? (
        <div className={styles.xraySlot}>
          <XRayPlaceholder onClose={() => setXrayOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}
