type BookWheelInput = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "timeStamp" | "buttons" | "altKey" | "ctrlKey" | "metaKey">;

export function trackBookWheel() {
  let last = -Infinity;
  let x = 0, y = 0;
  let axis: "horizontal" | "vertical" | undefined;
  let turned = false;

  return (event: BookWheelInput, pageWidth: number) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.buttons) return "native";
    // WheelEvent exposes deltas but no trackpad gesture-end event.
    if (event.timeStamp - last > 190) {
      x = y = 0;
      axis = undefined;
      turned = false;
    }
    last = event.timeStamp;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pageWidth : 1;
    x += event.deltaX * unit;
    y += event.deltaY * unit;
    const horizontal = Math.abs(x), vertical = Math.abs(y);
    if (!axis && Math.max(horizontal, vertical) >= 4) {
      if (horizontal > vertical * 1.25) axis = "horizontal";
      else if (vertical > horizontal * 1.25) axis = "vertical";
    }
    if (axis !== "horizontal") return "native";
    if (turned || horizontal < 48) return "consume";
    turned = true;
    return x > 0 ? "next" : "previous";
  };
}
