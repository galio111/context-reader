import type { ZoomPoint } from "./documentZoomAnchor";

export function listenForResearchZoom(
  workspace: HTMLElement,
  zoomBy: (factor: number, point: ZoomPoint) => void,
) {
  const win = workspace.ownerDocument.defaultView!;
  let gestureScale = 0;

  function wheel(event: WheelEvent) {
    if (!gestureScale && !event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (gestureScale) return;
    // Pixel-mode pinch deltas encode -100 * log(magnification).
    const unit = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : workspace.clientHeight;
    const delta = Math.max(-40, Math.min(40, event.deltaY * unit));
    zoomBy(Math.exp(-delta / 100), event);
  }

  // Desktop Safari sends cumulative magnification. Consume accompanying wheel
  // events while this workspace owns the gesture, including its final frame.
  function gesture(raw: Event) {
    const event = raw as MouseEvent & { scale: number };
    if (event.type === "gesturestart") {
      if (!win.matchMedia("(pointer:fine)").matches || !(event.scale > 0)) return;
      gestureScale = event.scale;
    }
    if (!gestureScale) return;
    event.preventDefault();
    if (event.scale > 0 && event.scale !== gestureScale) {
      zoomBy(event.scale / gestureScale, event);
      gestureScale = event.scale;
    }
    if (event.type === "gestureend") reset();
  }
  function reset() { gestureScale = 0; }

  workspace.addEventListener("wheel", wheel, { passive: false });
  workspace.addEventListener("gesturestart", gesture, { passive: false });
  win.addEventListener("gesturechange", gesture, { passive: false });
  win.addEventListener("gestureend", gesture, { passive: false });
  win.addEventListener("blur", reset);
  return () => {
    workspace.removeEventListener("wheel", wheel);
    workspace.removeEventListener("gesturestart", gesture);
    win.removeEventListener("gesturechange", gesture);
    win.removeEventListener("gestureend", gesture);
    win.removeEventListener("blur", reset);
  };
}
