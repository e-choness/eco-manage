import { describe, expect, it } from 'vitest';
import { parseJsonOrNull } from '../json';

describe('parseJsonOrNull', () => {
  it('reads JSON, and gives null for nothing or for text that is not JSON', () => {
    expect(parseJsonOrNull<{ p_kw: number }>('{"p_kw":4.2}')).toEqual({ p_kw: 4.2 });
    expect(parseJsonOrNull(null)).toBeNull();
    expect(parseJsonOrNull(undefined)).toBeNull();
    expect(parseJsonOrNull('')).toBeNull();
    expect(parseJsonOrNull('{not json')).toBeNull();
  });
});
