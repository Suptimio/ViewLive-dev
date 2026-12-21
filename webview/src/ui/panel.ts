// The Tools and Styles panels. Hovering the panel's button shows it below the button until the pointer
// leaves; a click on the button or the pin docks it beside the paper until it is closed (ui.css).
import { delays } from "../delays";
import { query } from "./dom";
import { keepPlace } from "./keep-place";

type PanelState = "closed" | "peek" | "docked";

/**
 * Wires `panel` to its button `toggle`; `onOpen` runs whenever it appears. Docked (kept open) is shared
 * by every tab: it starts as `docked`, `onDock` tells about each change made here. Returns the function
 * that docks or closes it for a change made in another tab.
 */
export function setupPanel(
  toggle: HTMLElement,
  panel: HTMLElement,
  onOpen?: () => void,
  docked = false,
  onDock?: (docked: boolean) => void,
): (docked: boolean) => void {
  const pin = query<HTMLButtonElement>(".panel-pin", panel);
  let state: PanelState = "closed";
  let timer: number | undefined;

  function setState(next: PanelState, notify = true): void {
    window.clearTimeout(timer);
    if (next === state) return;
    const opens = state === "closed";
    if (notify && (state === "docked") !== (next === "docked")) onDock?.(next === "docked");
    state = next;
    if (next === "peek") {
      const button = toggle.getBoundingClientRect();
      panel.style.setProperty("--button-left", `${button.left}px`);
      panel.style.setProperty("--button-right", `${document.documentElement.clientWidth - button.right}px`);
    }
    // Docking moves the paper aside.
    keepPlace(() => {
      panel.hidden = next === "closed";
      panel.classList.toggle("is-docked", next === "docked");
    });
    toggle.setAttribute("aria-expanded", String(next !== "closed"));
    pin.title = next === "docked" ? "Close" : "Keep open";
    pin.setAttribute("aria-label", pin.title);
    if (opens) onOpen?.();
  }

  /** Closes the hovered panel after a pause, unless it is used again or typed in. */
  function closeLater(): void {
    if (state === "docked") return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!panel.matches(":hover") && !panel.querySelector(":focus-visible")) setState("closed");
    }, delays.panelClose);
  }

  toggle.addEventListener("pointerenter", () => {
    window.clearTimeout(timer);
    if (state === "closed") timer = window.setTimeout(() => setState("peek"), delays.panelOpen);
  });
  toggle.addEventListener("pointerleave", closeLater);
  panel.addEventListener("pointerenter", () => window.clearTimeout(timer));
  panel.addEventListener("pointerleave", closeLater);
  toggle.addEventListener("click", () => setState(state === "docked" ? "closed" : "docked"));
  pin.addEventListener("click", () => setState(state === "docked" ? "closed" : "docked"));
  document.addEventListener("pointerdown", (event) => {
    const inside = event.target instanceof Node && (panel.contains(event.target) || toggle.contains(event.target));
    if (state === "peek" && !inside) setState("closed");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || state === "closed") return;
    const focused = panel.contains(document.activeElement);
    setState("closed");
    if (focused) toggle.focus();
  });

  if (docked) setState("docked", false);
  return (dock) => {
    if (dock) setState("docked", false);
    else if (state === "docked") setState("closed", false);
  };
}
