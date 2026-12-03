import api, { errorMessage } from './api';

/**
 * The file name in a Content-Disposition header (RFC 6266): the UTF-8 `filename*` when present,
 * else `filename`, quoted or not.
 */
export const fileNameOf = (header: string): string | null => {
  const extended = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  if (extended) {
    try {
      return decodeURIComponent(extended.trim());
    } catch {
      // malformed: fall through to the plain name
    }
  }
  const plain = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\s]+))/i.exec(header);
  return plain ? (plain[1]?.replace(/\\(.)/g, '$1') ?? plain[2]) : null;
};

/** Downloads a file the API serves (signed in), saving it under the server's file name. */
export const download = async (url: string, fallbackName: string): Promise<void> => {
  let res;
  try {
    res = await api.get(url, { responseType: 'blob', transformResponse: [(d: unknown) => d] });
  } catch (error) {
    throw new Error(errorMessage(error), { cause: error });
  }
  const name = fileNameOf(String(res.headers['content-disposition'] ?? '')) || fallbackName;
  const href = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
};
