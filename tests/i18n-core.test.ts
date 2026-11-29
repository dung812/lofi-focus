import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from '../src/lib/i18n/vi';
import { en } from '../src/lib/i18n/en';
import { makeTranslate } from '../src/lib/i18n/translate';

const coreDir = join(__dirname, '../src/core');
const files = readdirSync(coreDir).filter((f) => f.endsWith('.ts'));
const KEY_RE =
  /['`]((?:weekday|duration|status|section|due|month|tag\.error|period|transfer\.error|backup\.error)\.[\w.${}]*)['`]/g;

describe('src/core không chứa chuỗi hiển thị cứng', () => {
  it('mọi key i18n mà core dùng đều có trong vi và en', () => {
    const missing: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(coreDir, f), 'utf8');
      for (const m of src.matchAll(KEY_RE)) {
        const key = m[1]!;
        if (key.includes('${')) continue; // key ghép (weekday.short.${i}) kiểm tra riêng bên dưới
        if (!(key in vi) || !(key in en)) missing.push(`${f}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('các key ghép theo chỉ số đều đủ', () => {
    for (let i = 0; i < 7; i++) {
      expect(vi).toHaveProperty(`weekday.short.${i}`);
      expect(vi).toHaveProperty(`weekday.long.${i}`);
      expect(en).toHaveProperty(`weekday.long.${i}`);
    }
    for (let i = 0; i < 12; i++) {
      expect(vi).toHaveProperty(`month.name.${i}`);
      expect(en).toHaveProperty(`month.name.${i}`);
    }
  });

  it('không còn ký tự tiếng Việt có dấu trong chuỗi của core (trừ bảng bỏ dấu text.ts)', () => {
    const accent = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/;
    const offenders: string[] = [];
    for (const f of files.filter((f) => f !== 'text.ts')) {
      const lines = readFileSync(join(coreDir, f), 'utf8').split('\n');
      lines.forEach((line, i) => {
        const code = line
          .replace(/\/\/.*$/, '')
          .replace(/\/\*.*?\*\//g, '')
          .trim();
        if (/^\*/.test(line.trim()) || /^\/\*/.test(line.trim())) return; // comment block
        if (accent.test(code) && /['"`]/.test(code)) offenders.push(`${f}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('tham số {x} của vi và en khớp nhau ở mọi key', () => {
    const params = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(vi) as (keyof typeof vi)[]) {
      expect(params(en[k]), k).toEqual(params(vi[k]));
    }
  });

  it('translate: thay tham số, thiếu key trả về chính key', () => {
    const t = makeTranslate({ a: 'Xin chào {name}', b: '{x}/{y}' });
    expect(t('a', { name: 'Dũng' })).toBe('Xin chào Dũng');
    expect(t('b', { x: 1 })).toBe('1/{y}');
    expect(t('nope')).toBe('nope');
  });
});
