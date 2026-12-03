// Continue extending a mouse selection while the pointer rests at the viewport edge.
export function followPaperSelection(
  canvas: HTMLElement,
  onScroll: (x: number, y: number) => void,
) {
  const win = canvas.ownerDocument.defaultView!;
  let frame = 0,
    x = 0,
    y = 0,
    previous = 0;
  function speed() {
    const bounds = canvas.getBoundingClientRect();
    if (x < bounds.left - 24 || x > bounds.right + 24) return 0;
    const band = Math.min(42, bounds.height / 6);
    return (
      Math.min(1, Math.max(0, (y - bounds.bottom + band) / band)) -
      Math.min(1, Math.max(0, (bounds.top + band - y) / band))
    );
  }
  function tick(now: number) {
    frame = 0;
    const before = canvas.scrollTop,
      rate = speed();
    canvas.scrollTop += rate * Math.min(32, now - previous) * 0.85;
    previous = now;
    if (rate && before !== canvas.scrollTop) {
      const b = canvas.getBoundingClientRect();
      onScroll(x, Math.max(b.top + 1, Math.min(y, b.bottom - 1)));
      frame = win.requestAnimationFrame(tick);
    }
  }
  function move(e: MouseEvent) {
    if (!(e.buttons & 1)) {
      stop();
      return;
    }
    x = e.clientX;
    y = e.clientY;
    if (!frame && speed()) {
      previous = win.performance.now();
      frame = win.requestAnimationFrame(tick);
    }
  }
  function stop() {
    win.cancelAnimationFrame(frame);
    win.removeEventListener("mousemove", move);
    win.removeEventListener("mouseup", stop);
    win.removeEventListener("blur", stop);
  }
  win.addEventListener("mousemove", move);
  win.addEventListener("mouseup", stop);
  win.addEventListener("blur", stop);
  return stop;
}
