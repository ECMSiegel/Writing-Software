/** What the thing in the writer's hands is called: a "computer", or on a touch screen, where it may be a tablet, a "device". */
export const MACHINE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? "device" : "computer";
