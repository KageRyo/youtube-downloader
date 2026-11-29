const LOG_CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g;

// Escape line breaks and other control characters so request data cannot forge log lines.
export function sanitizeLogValue(value: string): string {
  return value.replace(
    LOG_CONTROL_CHARACTERS,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}
