/**
 * Escapes special RegExp characters to prevent ReDoS on user search strings.
 */
export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
