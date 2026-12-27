/** Freezes a value and everything inside it, so any write to it throws in strict mode. */
export const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !ArrayBuffer.isView(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
