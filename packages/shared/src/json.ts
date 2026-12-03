/** JSON from a store (Redis values, retained messages): the value, or null when absent or not JSON. */
export const parseJsonOrNull = <T>(raw: string | null | undefined): T | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
};
