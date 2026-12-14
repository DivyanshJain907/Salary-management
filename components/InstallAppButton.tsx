"use client";

import { Download, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function subscribeToInstalledState(onChange: () => void) {
  const displayMode = window.matchMedia("(display-mode: standalone)");
  window.addEventListener("appinstalled", onChange);
  displayMode.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("appinstalled", onChange);
    displayMode.removeEventListener("change", onChange);
  };
}

function getInstalledState() {
  return window.matchMedia("(display-mode: standalone)").matches
    || ("standalone" in navigator && navigator.standalone === true);
}

export default function InstallAppButton({ className = "" }: { className?: string }) {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [installError, setInstallError] = useState("");
  const isInstalled = useSyncExternalStore(subscribeToInstalledState, getInstalledState, () => false);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleAppInstalled = () => setInstallPrompt(null);

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!installPrompt) {
      setShowInstructions(true);
      return;
    }
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
      setInstallPrompt(null);
    } catch (error) {
      console.error("Unable to start PWA installation", error);
      setInstallError("The install prompt could not be opened. Use your browser menu to install the app.");
      setShowInstructions(true);
    }
  };

  if (isInstalled) return null;

  const isIOS = typeof navigator !== "undefined"
    && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

  return (
    <>
      <button type="button" onClick={() => void install()} className={`inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 ${className}`}>
        <Download size={16} />
        Install app
      </button>
      {showInstructions && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setShowInstructions(false)}>
        <section role="dialog" aria-modal="true" aria-labelledby="install-app-title" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="install-app-title" className="font-semibold text-slate-900">Install Jain Payroll</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {isIOS
                  ? "Tap Share in Safari, then choose Add to Home Screen."
                  : "Open your browser menu and choose Install app or Add to Home screen."}
              </p>
              {installError && <p role="alert" className="mt-2 text-sm text-rose-600">{installError}</p>}
            </div>
            <button type="button" aria-label="Close install instructions" onClick={() => setShowInstructions(false)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
          </div>
          <button type="button" onClick={() => setShowInstructions(false)} className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white">Done</button>
        </section>
      </div>}
    </>
  );
}
