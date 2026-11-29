import { describe, expect, it } from 'vitest';
import { vi } from '../src/lib/i18n/vi';
import { en } from '../src/lib/i18n/en';

describe('i18n', () => {
  it('en có đúng cùng bộ key với vi', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
  });
  it('không có chuỗi rỗng', () => {
    for (const [k, v] of [...Object.entries(vi), ...Object.entries(en)]) expect(v.trim(), k).not.toBe('');
  });
});
