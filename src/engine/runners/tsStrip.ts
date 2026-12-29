import { transform as sucraseTransform } from 'sucrase';

/** Erase TS types with a real parser (sucrase). Falls back to the token heuristics below on parse failure. */
function eraseTypesWithSucrase(code: string): string {
  try {
    return sucraseTransform(code, { transforms: ['typescript'], disableESTransforms: true }).code;
  } catch {
    return code;
  }
}

/* Lightweight, token-aware TypeScript-to-JavaScript type stripper.
 * Preserves strings, template literals (recursively stripping ${...} expressions),
 * regex literals, and comments without corrupting object literals or ternaries.
 */

type TokenKind =
  | 'ident'
  | 'number'
  | 'string'
  | 'template'
  | 'regex'
  | 'punct'
  | 'comment'
  | 'ws'
  | 'newline';

interface Token {
  kind: TokenKind;
  value: string;
  /** For template tokens, alternating literal text parts and tokenized ${...} expressions */
  templateParts?: Array<{ kind: 'text'; value: string } | { kind: 'expr'; tokens: Token[] }>;
}

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'in',
  'instanceof',
  'typeof',
  'void',
  'delete',
  'new',
  'await',
  'yield',
  'of',
  'else',
  'do',
  'extends',
  'export',
  'default',
]);

const REGEX_PRECEDING_PUNCT = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '?',
  '=',
  '==',
  '===',
  '!=',
  '!==',
  '<',
  '>',
  '<=',
  '>=',
  '+',
  '-',
  '*',
  '/',
  '%',
  '**',
  '&',
  '|',
  '^',
  '~',
  '!',
  '&&',
  '||',
  '??',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '<<',
  '>>',
  '>>>',
  '=>',
  '...',
]);

const TYPE_KEYWORD_INDICATORS = new Set([
  'string',
  'number',
  'boolean',
  'symbol',
  'bigint',
  'void',
  'any',
  'unknown',
  'never',
  'null',
  'undefined',
  'object',
  'readonly',
  'keyof',
  'typeof',
  'infer',
  'extends',
  'Record',
  'Promise',
  'Array',
  'ReadonlyArray',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'Partial',
  'Required',
  'Readonly',
  'Pick',
  'Omit',
  'Exclude',
  'Extract',
  'NonNullable',
  'ReturnType',
  'Parameters',
]);

const MULTI_CHAR_PUNCT = [
  '>>>=',
  '===',
  '!==',
  '>>>',
  '<<=',
  '>>=',
  '**=',
  '&&=',
  '||=',
  '??=',
  '...',
  '==',
  '!=',
  '<=',
  '>=',
  '=>',
  '&&',
  '||',
  '??',
  '?.',
  '++',
  '--',
  '<<',
  '>>',
  '**',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
];

const CLASS_MODIFIERS = new Set([
  'public',
  'private',
  'protected',
  'readonly',
  'override',
  'abstract',
]);

const TS_TYPE_END_BINARY_OPERATORS = new Set(['|', '&']);

const STATEMENT_CONTINUE_AFTER_TYPE = new Set([
  '=',
  ';',
  ',',
  ')',
  ']',
  '}',
  '=>',
  '{',
]);

function isIdentStart(ch: string): boolean {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    ch === '_' ||
    ch === '$' ||
    ch === '#'
  );
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function canStartRegex(prev: Token | null): boolean {
  if (!prev) return true;
  if (prev.kind === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  if (prev.kind === 'punct') return REGEX_PRECEDING_PUNCT.has(prev.value);
  return false;
}

function readStringLiteral(src: string, start: number, quote: string): { value: string; next: number } {
  let i = start + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === quote) {
      i += 1;
      break;
    }
    i += 1;
  }
  return { value: src.slice(start, i), next: i };
}

function readRegexLiteral(src: string, start: number): { value: string; next: number } {
  let i = start + 1;
  let inCharClass = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '[') {
      inCharClass = true;
      i += 1;
      continue;
    }
    if (ch === ']') {
      inCharClass = false;
      i += 1;
      continue;
    }
    if (ch === '/' && !inCharClass) {
      i += 1;
      while (i < src.length && /[a-zA-Z]/.test(src[i])) {
        i += 1;
      }
      break;
    }
    if (ch === '\n' || ch === '\r') {
      break;
    }
    i += 1;
  }
  return { value: src.slice(start, i), next: i };
}

function tokenizeRange(
  src: string,
  start: number,
  stopOnClosingBrace: boolean
): { tokens: Token[]; next: number } {
  const tokens: Token[] = [];
  let i = start;
  let lastSig: Token | null = null;
  let braceDepth = 0;

  while (i < src.length) {
    const ch = src[i];

    if (stopOnClosingBrace && ch === '}' && braceDepth === 0) {
      return { tokens, next: i + 1 };
    }

    if (ch === '\n') {
      tokens.push({ kind: 'newline', value: '\n' });
      i += 1;
      continue;
    }
    if (ch === '\r') {
      if (src[i + 1] === '\n') {
        tokens.push({ kind: 'newline', value: '\r\n' });
        i += 2;
      } else {
        tokens.push({ kind: 'newline', value: '\r' });
        i += 1;
      }
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v') {
      let j = i + 1;
      while (j < src.length && (src[j] === ' ' || src[j] === '\t' || src[j] === '\f' || src[j] === '\v')) {
        j += 1;
      }
      tokens.push({ kind: 'ws', value: src.slice(i, j) });
      i = j;
      continue;
    }

    // Comments
    if (ch === '/' && src[i + 1] === '/') {
      let j = i + 2;
      while (j < src.length && src[j] !== '\n' && src[j] !== '\r') j += 1;
      tokens.push({ kind: 'comment', value: src.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const j = end === -1 ? src.length : end + 2;
      tokens.push({ kind: 'comment', value: src.slice(i, j) });
      i = j;
      continue;
    }

    // Strings
    if (ch === '"' || ch === "'") {
      const res = readStringLiteral(src, i, ch);
      const tok: Token = { kind: 'string', value: res.value };
      tokens.push(tok);
      lastSig = tok;
      i = res.next;
      continue;
    }

    // Template literals (recursive)
    if (ch === '`') {
      const parts: Array<{ kind: 'text'; value: string } | { kind: 'expr'; tokens: Token[] }> = [];
      let textStart = i + 1;
      let j = i + 1;
      while (j < src.length) {
        const tc = src[j];
        if (tc === '\\') {
          j += 2;
          continue;
        }
        if (tc === '`') {
          if (j > textStart) {
            parts.push({ kind: 'text', value: src.slice(textStart, j) });
          }
          j += 1;
          break;
        }
        if (tc === '$' && src[j + 1] === '{') {
          if (j > textStart) {
            parts.push({ kind: 'text', value: src.slice(textStart, j) });
          }
          const inner = tokenizeRange(src, j + 2, true);
          parts.push({ kind: 'expr', tokens: inner.tokens });
          j = inner.next;
          textStart = j;
          continue;
        }
        j += 1;
      }
      const tok: Token = {
        kind: 'template',
        value: src.slice(i, j),
        templateParts: parts,
      };
      tokens.push(tok);
      lastSig = tok;
      i = j;
      continue;
    }

    // Regex vs division
    if (ch === '/' && canStartRegex(lastSig)) {
      const res = readRegexLiteral(src, i);
      const tok: Token = { kind: 'regex', value: res.value };
      tokens.push(tok);
      lastSig = tok;
      i = res.next;
      continue;
    }

    // Numbers
    if (isDigit(ch) || (ch === '.' && src[i + 1] && isDigit(src[i + 1]))) {
      let j = i + 1;
      while (j < src.length && /[0-9a-zA-Z_.]/.test(src[j])) {
        j += 1;
      }
      const tok: Token = { kind: 'number', value: src.slice(i, j) };
      tokens.push(tok);
      lastSig = tok;
      i = j;
      continue;
    }

    // Identifiers
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < src.length && isIdentPart(src[j])) j += 1;
      const tok: Token = { kind: 'ident', value: src.slice(i, j) };
      tokens.push(tok);
      lastSig = tok;
      i = j;
      continue;
    }

    // Multi-char punctuation
    let matched: string | null = null;
    for (const p of MULTI_CHAR_PUNCT) {
      if (src.startsWith(p, i)) {
        matched = p;
        break;
      }
    }
    const punct = matched ?? ch;
    if (punct === '{') braceDepth += 1;
    else if (punct === '}' && braceDepth > 0) braceDepth -= 1;
    const tok: Token = { kind: 'punct', value: punct };
    tokens.push(tok);
    lastSig = tok;
    i += punct.length;
  }

  return { tokens, next: i };
}

function isTrivia(tok: Token): boolean {
  return tok.kind === 'ws' || tok.kind === 'newline' || tok.kind === 'comment';
}

function nextSigIndex(tokens: Token[], from: number): number {
  let i = from;
  while (i < tokens.length && isTrivia(tokens[i])) i += 1;
  return i;
}

function prevSigIndex(tokens: Token[], from: number): number {
  let i = from;
  while (i >= 0 && isTrivia(tokens[i])) i -= 1;
  return i;
}

function nextSigIgnoreComments(tokens: Token[], from: number, stopAtNewline: boolean): number {
  let i = from;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t.kind === 'ws' || t.kind === 'comment') {
      i += 1;
      continue;
    }
    if (t.kind === 'newline') {
      if (stopAtNewline) return i;
      i += 1;
      continue;
    }
    return i;
  }
  return i;
}

function hasNewlineBetween(tokens: Token[], start: number, end: number): boolean {
  for (let i = start; i < end && i < tokens.length; i += 1) {
    if (tokens[i].kind === 'newline') return true;
  }
  return false;
}

function findMatching(
  tokens: Token[],
  openIdx: number,
  openVal: string,
  closeVal: string
): number {
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (t.kind === 'punct') {
      if (t.value === openVal) depth += 1;
      else if (t.value === closeVal) {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

/** Find matching '>' for a generic angle-bracket list, returning -1 if it doesn't look like valid TS generics. */
function findMatchingAngle(tokens: Token[], openIdx: number): number {
  if (tokens[openIdx]?.kind !== 'punct' || tokens[openIdx].value !== '<') return -1;
  let angleDepth = 1;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let i = openIdx + 1;

  while (i < tokens.length) {
    const t = tokens[i];
    if (t.kind === 'punct') {
      const v = t.value;
      if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0) {
        if (v === ';' || v === '&&' || v === '||' || v === '==' || v === '===' || v === '!=' || v === '!==' || v === '<=' || v === '>=') {
          return -1;
        }
        if (v === '<') {
          angleDepth += 1;
        } else if (v === '>') {
          angleDepth -= 1;
          if (angleDepth === 0) return i;
        } else if (v === '>>') {
          angleDepth -= 2;
          if (angleDepth <= 0) return -1; // ambiguous right-shift unless split
        } else if (v === '>>>') {
          return -1;
        } else if (v === '=>') {
          // allowed inside function types like <T, (x: number) => void>
        } else if (v === '+' || v === '-' || v === '*' || v === '/' || v === '%' || v === '!' || v === '^' || v === '~') {
          return -1;
        }
      }
      if (v === '(') parenDepth += 1;
      else if (v === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (v === '[') bracketDepth += 1;
      else if (v === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (v === '{') braceDepth += 1;
      else if (v === '}') braceDepth = Math.max(0, braceDepth - 1);
    }
    i += 1;
  }
  return -1;
}

/** Heuristic to avoid mistaking `foo(a < b, c > (d))` for a generic call `foo<A, B>(d)`. */
function looksLikeGenericCallArgs(tokens: Token[], openIdx: number, closeIdx: number): boolean {
  const prevIdx = openIdx - 1;
  // No whitespace directly before '<' strongly signals generic args like `fn<T>(x)` or `Map<string, number>()`
  if (prevIdx >= 0 && !isTrivia(tokens[prevIdx])) {
    // Wait: still check there isn't a trailing number comparison like `x<10` (handled by requiring '(' after '>')
    const afterClose = nextSigIndex(tokens, closeIdx + 1);
    if (tokens[afterClose]?.kind === 'punct' && tokens[afterClose].value === '(') {
      // Check inner tokens contain something plausible for a type
      return innerLooksTypeLike(tokens, openIdx + 1, closeIdx, true);
    }
  }
  return false;
}

function innerLooksTypeLike(
  tokens: Token[],
  start: number,
  end: number,
  allowSingleIdent: boolean
): boolean {
  let count = 0;
  let hasComma = false;
  let hasStrongTypeSignal = false;
  let firstIdent: string | null = null;
  for (let i = start; i < end; i += 1) {
    const t = tokens[i];
    if (isTrivia(t)) continue;
    count += 1;
    if (t.kind === 'punct') {
      if (t.value === ',') hasComma = true;
      if (
        t.value === '|' ||
        t.value === '&' ||
        t.value === ':' ||
        t.value === '[' ||
        t.value === '{' ||
        t.value === '=>' ||
        t.value === '?' ||
        t.value === '<'
      ) {
        hasStrongTypeSignal = true;
      }
    } else if (t.kind === 'ident') {
      if (firstIdent === null) firstIdent = t.value;
      if (TYPE_KEYWORD_INDICATORS.has(t.value) || /^[A-Z]/.test(t.value)) {
        hasStrongTypeSignal = true;
      }
    } else if (t.kind === 'string') {
      hasStrongTypeSignal = true;
    }
  }
  if (count === 0) return false;
  if (hasStrongTypeSignal) return true;
  if (allowSingleIdent && !hasComma && firstIdent !== null && count === 1) return true;
  return false;
}

/**
 * Consume a TypeScript type expression starting at `start` (must be non-trivia or will skip trivia).
 * Stops before any delimiter in `stopPuncts` at nesting depth 0, or on ASI newline when `allowAsi` is true.
 */
function consumeTypeEnd(
  tokens: Token[],
  start: number,
  stopPuncts: Set<string>,
  options: { allowAsi?: boolean; stopAtEquals?: boolean; stopBeforeArrow?: boolean } = {}
): number {
  const { allowAsi = false, stopAtEquals = false, stopBeforeArrow = false } = options;
  let i = nextSigIndex(tokens, start);

  // Object-literal type (`{ ok: boolean }`) or tuple/paren type at the start would otherwise be
  // mistaken for a stop delimiter (e.g. a function body `{`). Skip the whole group first.
  const lead = tokens[i];
  if (lead?.kind === 'punct' && (lead.value === '{' || lead.value === '(')) {
    const close = findMatching(tokens, i, lead.value, lead.value === '{' ? '}' : ')');
    if (close !== -1) {
      const afterGroup = nextSigIndex(tokens, close + 1);
      const nt = tokens[afterGroup];
      // Continue consuming if the type keeps going (`{...} | null`, `{...}[]`, `(...) => T`)
      if (nt?.kind === 'punct' && (TS_TYPE_END_BINARY_OPERATORS.has(nt.value) || nt.value === '[' || nt.value === '=>')) {
        if (nt.value === '[') {
          const cb = findMatching(tokens, afterGroup, '[', ']');
          return cb === -1 ? afterGroup : consumeTypeEnd(tokens, cb + 1, stopPuncts, options);
        }
        return consumeTypeEnd(tokens, afterGroup + 1, stopPuncts, options);
      }
      return close + 1;
    }
  }
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let angleDepth = 0;
  let expectTypeContinuation = true;

  while (i < tokens.length) {
    const t = tokens[i];

    if (t.kind === 'ws' || t.kind === 'comment') {
      i += 1;
      continue;
    }

    if (t.kind === 'newline') {
      if (
        allowAsi &&
        parenDepth === 0 &&
        bracketDepth === 0 &&
        braceDepth === 0 &&
        angleDepth === 0 &&
        !expectTypeContinuation
      ) {
        const nextIdx = nextSigIndex(tokens, i + 1);
        const nextTok = tokens[nextIdx];
        if (
          !nextTok ||
          !(
            nextTok.kind === 'punct' &&
            (TS_TYPE_END_BINARY_OPERATORS.has(nextTok.value) ||
              nextTok.value === '?' ||
              nextTok.value === '.' ||
              nextTok.value === '[' ||
              nextTok.value === 'extends')
          ) &&
          !(nextTok.kind === 'ident' && nextTok.value === 'extends')
        ) {
          return i;
        }
      }
      i += 1;
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && angleDepth === 0) {
      if (t.kind === 'punct') {
        if (stopAtEquals && t.value === '=') return i;
        if (stopBeforeArrow && t.value === '=>') return i;
        if (stopPuncts.has(t.value)) return i;
        if (t.value === '=>') {
          // Function type return arrow (e.g. `(x: number) => Promise<void>`)
          expectTypeContinuation = true;
          i += 1;
          continue;
        }
        if (TS_TYPE_END_BINARY_OPERATORS.has(t.value) || t.value === '?') {
          expectTypeContinuation = true;
          i += 1;
          continue;
        }
        if (t.value === ':' && !expectTypeContinuation) {
          return i;
        }
        if (t.value === ':' && expectTypeContinuation) {
          // Wait: e.g. `: { a: string }` handled inside braceDepth; here could be `x is Foo` or ternary end
          return i;
        }
        if (t.value === '.') {
          expectTypeContinuation = true;
          i += 1;
          continue;
        }
      }

      if (t.kind === 'ident') {
        if (
          t.value === 'is' ||
          t.value === 'asserts' ||
          t.value === 'keyof' ||
          t.value === 'readonly' ||
          t.value === 'typeof' ||
          t.value === 'infer' ||
          t.value === 'extends' ||
          t.value === 'unique'
        ) {
          expectTypeContinuation = true;
          i += 1;
          continue;
        }
        // In `as Foo` or `satisfies Foo` inside an expression, stop at expression continuations or new identifiers!
        if (!expectTypeContinuation) {
          if (t.value === 'in' || t.value === 'of' || t.value === 'as' || t.value === 'satisfies' || t.value === 'instanceof') {
            return i;
          }
          return i;
        }
        expectTypeContinuation = false;
        i += 1;
        continue;
      }

      if (t.kind === 'string' || t.kind === 'number' || t.kind === 'template') {
        if (!expectTypeContinuation) return i;
        expectTypeContinuation = false;
        i += 1;
        continue;
      }

      if (t.kind === 'punct' && (t.value === '(' || t.value === '[' || t.value === '{' || t.value === '<')) {
        if (t.value === '<') {
          const match = findMatchingAngle(tokens, i);
          if (match === -1) return i;
          angleDepth += 1;
          i += 1;
          continue;
        }
        // For '[' right after a type (e.g. `string[]` or `Obj['key']`), allowed even when !expectTypeContinuation!
        if (t.value === '[') {
          bracketDepth += 1;
          i += 1;
          continue;
        }
        if (!expectTypeContinuation) return i;
        if (t.value === '(') parenDepth += 1;
        if (t.value === '{') braceDepth += 1;
        i += 1;
        continue;
      }

      if (!expectTypeContinuation) return i;
    }

    // Nested delimiters
    if (t.kind === 'punct') {
      if (t.value === '(') parenDepth += 1;
      else if (t.value === ')') {
        if (parenDepth === 0) return i;
        parenDepth -= 1;
        if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && angleDepth === 0) {
          expectTypeContinuation = false;
        }
      } else if (t.value === '[') bracketDepth += 1;
      else if (t.value === ']') {
        if (bracketDepth === 0) return i;
        bracketDepth -= 1;
        if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && angleDepth === 0) {
          expectTypeContinuation = false;
        }
      } else if (t.value === '{') braceDepth += 1;
      else if (t.value === '}') {
        if (braceDepth === 0) return i;
        braceDepth -= 1;
        if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && angleDepth === 0) {
          expectTypeContinuation = false;
        }
      } else if (t.value === '<' && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        angleDepth += 1;
      } else if (t.value === '>' && angleDepth > 0 && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        angleDepth -= 1;
        if (angleDepth === 0) expectTypeContinuation = false;
      }
    }
    i += 1;
  }
  return i;
}

function renderTokens(tokens: Token[]): string {
  let out = '';
  const appendChunk = (chunk: string) => {
    if (!chunk) return;
    if (
      out.length > 0 &&
      isIdentPart(out[out.length - 1]) &&
      isIdentPart(chunk[0])
    ) {
      out += ' ';
    }
    out += chunk;
  };

  for (const t of tokens) {
    if (t.kind === 'template' && t.templateParts) {
      let tpl = '`';
      for (const part of t.templateParts) {
        if (part.kind === 'text') {
          tpl += part.value;
        } else {
          const strippedExpr = stripTokenList(part.tokens, { isTopLevel: false, inClassBody: false }).tokens;
          tpl += '${' + renderTokens(strippedExpr) + '}';
        }
      }
      tpl += '`';
      appendChunk(tpl);
    } else {
      appendChunk(t.value);
    }
  }
  return out;
}

interface StripContext {
  isTopLevel: boolean;
  inClassBody: boolean;
}

interface StripOutput {
  tokens: Token[];
  exportedNames: string[];
  exportAliases: Array<{ exported: string; local: string }>;
  hasDefaultExport: boolean;
  defaultExportName?: string;
}

function pushUnique(list: string[], name: string): void {
  if (!name || name.startsWith('#')) return;
  if (!list.includes(name)) list.push(name);
}

/** Collect simple binding names from `const { a, b: c } = ...` or `const x = ...`. */
function collectBindingNames(tokens: Token[], start: number, out: string[]): number {
  let i = nextSigIndex(tokens, start);
  const t = tokens[i];
  if (!t) return i;

  if (t.kind === 'ident') {
    pushUnique(out, t.value);
    return i + 1;
  }
  if (t.kind === 'punct' && t.value === '{') {
    const close = findMatching(tokens, i, '{', '}');
    if (close === -1) return i + 1;
    let j = i + 1;
    let depth = 0;
    while (j < close) {
      const jt = tokens[j];
      if (isTrivia(jt)) {
        j += 1;
        continue;
      }
      if (jt.kind === 'punct' && jt.value === '...') {
        j = collectBindingNames(tokens, j + 1, out);
        continue;
      }
      if (jt.kind === 'ident' && depth === 0) {
        const afterIdent = nextSigIndex(tokens, j + 1);
        if (tokens[afterIdent]?.kind === 'punct' && tokens[afterIdent].value === ':') {
          j = collectBindingNames(tokens, afterIdent + 1, out);
        } else {
          pushUnique(out, jt.value);
          j = afterIdent;
        }
        // Skip default value up to ','
        while (j < close) {
          const kt = tokens[j];
          if (kt.kind === 'punct') {
            if (kt.value === '(' || kt.value === '[' || kt.value === '{') depth += 1;
            else if (kt.value === ')' || kt.value === ']' || kt.value === '}') depth = Math.max(0, depth - 1);
            else if (kt.value === ',' && depth === 0) {
              j += 1;
              break;
            }
          }
          j += 1;
        }
        continue;
      }
      j += 1;
    }
    return close + 1;
  }
  if (t.kind === 'punct' && t.value === '[') {
    const close = findMatching(tokens, i, '[', ']');
    if (close === -1) return i + 1;
    let j = i + 1;
    let depth = 0;
    while (j < close) {
      const jt = tokens[j];
      if (isTrivia(jt)) {
        j += 1;
        continue;
      }
      if (jt.kind === 'punct' && jt.value === '...') {
        j = collectBindingNames(tokens, j + 1, out);
        continue;
      }
      if ((jt.kind === 'ident' || (jt.kind === 'punct' && (jt.value === '{' || jt.value === '['))) && depth === 0) {
        j = collectBindingNames(tokens, j, out);
        while (j < close) {
          const kt = tokens[j];
          if (kt.kind === 'punct') {
            if (kt.value === '(' || kt.value === '[' || kt.value === '{') depth += 1;
            else if (kt.value === ')' || kt.value === ']' || kt.value === '}') depth = Math.max(0, depth - 1);
            else if (kt.value === ',' && depth === 0) {
              j += 1;
              break;
            }
          }
          j += 1;
        }
        continue;
      }
      j += 1;
    }
    return close + 1;
  }
  return i;
}

/**
 * Strip parameter type annotations, optional markers, modifiers, and `this: T` from a parameter list slice.
 * Returns stripped parameter tokens plus any TypeScript constructor parameter property names.
 */
function stripParamList(
  tokens: Token[],
  openParenIdx: number,
  closeParenIdx: number,
  isConstructor: boolean
): { tokens: Token[]; paramProps: string[] } {
  const out: Token[] = [];
  const paramProps: string[] = [];

  // Split params by top-level ','
  const params: Array<Token[]> = [];
  let cur: Token[] = [];
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let angleDepth = 0;

  for (let i = openParenIdx + 1; i < closeParenIdx; i += 1) {
    const t = tokens[i];
    if (t.kind === 'punct') {
      if (t.value === '(') parenDepth += 1;
      else if (t.value === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (t.value === '[') bracketDepth += 1;
      else if (t.value === ']') bracketDepth = Math.max(0, bracketDepth - 1);
      else if (t.value === '{') braceDepth += 1;
      else if (t.value === '}') braceDepth = Math.max(0, braceDepth - 1);
      else if (t.value === '<' && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        const m = findMatchingAngle(tokens, i);
        if (m !== -1) angleDepth += 1;
      } else if (t.value === '>' && angleDepth > 0 && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
        angleDepth -= 1;
      } else if (
        t.value === ',' &&
        parenDepth === 0 &&
        bracketDepth === 0 &&
        braceDepth === 0 &&
        angleDepth === 0
      ) {
        params.push(cur);
        cur = [];
        continue;
      }
    }
    cur.push(t);
  }
  if (cur.length > 0 || params.length > 0) {
    params.push(cur);
  }

  const processedParams: Token[][] = [];
  for (const paramTokens of params) {
    const firstSig = nextSigIndex(paramTokens, 0);
    if (firstSig >= paramTokens.length) continue; // trailing comma

    // Skip `this: SomeType` parameter
    if (paramTokens[firstSig].kind === 'ident' && paramTokens[firstSig].value === 'this') {
      const afterThis = nextSigIndex(paramTokens, firstSig + 1);
      if (paramTokens[afterThis]?.kind === 'punct' && paramTokens[afterThis].value === ':') {
        continue;
      }
    }

    let j = firstSig;
    const prefixTrivia = paramTokens.slice(0, firstSig);
    let isParamProp = false;

    // Strip TS constructor parameter property modifiers (public/private/protected/readonly/override)
    while (
      j < paramTokens.length &&
      paramTokens[j].kind === 'ident' &&
      CLASS_MODIFIERS.has(paramTokens[j].value)
    ) {
      const nextAfterMod = nextSigIndex(paramTokens, j + 1);
      if (nextAfterMod < paramTokens.length && (paramTokens[nextAfterMod].kind === 'ident' || paramTokens[nextAfterMod].kind === 'punct')) {
        if (isConstructor) isParamProp = true;
        j = nextAfterMod;
        continue;
      }
      break;
    }

    const resultParam: Token[] = [...prefixTrivia];

    // Rest parameter `...`
    if (paramTokens[j]?.kind === 'punct' && paramTokens[j].value === '...') {
      resultParam.push(paramTokens[j]);
      j = nextSigIndex(paramTokens, j + 1);
    }

    // Parameter binding pattern: ident or `{...}` or `[...]`
    const bt = paramTokens[j];
    if (bt?.kind === 'ident') {
      resultParam.push(bt);
      if (isParamProp) paramProps.push(bt.value);
      j += 1;
    } else if (bt?.kind === 'punct' && bt.value === '{') {
      const close = findMatching(paramTokens, j, '{', '}');
      if (close !== -1) {
        const inner = stripTokenList(paramTokens.slice(j, close + 1), { isTopLevel: false, inClassBody: false }).tokens;
        resultParam.push(...inner);
        j = close + 1;
      }
    } else if (bt?.kind === 'punct' && bt.value === '[') {
      const close = findMatching(paramTokens, j, '[', ']');
      if (close !== -1) {
        const inner = stripTokenList(paramTokens.slice(j, close + 1), { isTopLevel: false, inClassBody: false }).tokens;
        resultParam.push(...inner);
        j = close + 1;
      }
    }

    // Optional `?` marker on parameter
    let afterBind = nextSigIndex(paramTokens, j);
    if (paramTokens[afterBind]?.kind === 'punct' && paramTokens[afterBind].value === '?') {
      afterBind = nextSigIndex(paramTokens, afterBind + 1);
    }

    // Type annotation `: Type`
    if (paramTokens[afterBind]?.kind === 'punct' && paramTokens[afterBind].value === ':') {
      afterBind = consumeTypeEnd(paramTokens, afterBind + 1, new Set([',']), {
        allowAsi: false,
        stopAtEquals: true,
      });
    }

    // Default value `= expr` (strip TS inside default expr recursively!)
    if (afterBind < paramTokens.length) {
      const wsBefore = paramTokens.slice(j, afterBind).filter((tk) => tk.kind === 'ws' || tk.kind === 'newline' || tk.kind === 'comment');
      if (wsBefore.length > 0 && paramTokens[afterBind]?.kind === 'punct' && paramTokens[afterBind].value === '=') {
        resultParam.push({ kind: 'ws', value: ' ' });
      }
      const rest = stripTokenList(paramTokens.slice(afterBind), { isTopLevel: false, inClassBody: false }).tokens;
      resultParam.push(...rest);
    }

    processedParams.push(resultParam);
  }

  for (let p = 0; p < processedParams.length; p += 1) {
    if (p > 0) out.push({ kind: 'punct', value: ',' });
    out.push(...processedParams[p]);
  }

  return { tokens: out, paramProps };
}

/** Check if an arrow function parameter list `( ... ) [: ReturnType] =>` starts at `openParenIdx`. */
function matchArrowHeader(
  tokens: Token[],
  openParenIdx: number
): { closeParenIdx: number; arrowIdx: number } | null {
  const closeParenIdx = findMatching(tokens, openParenIdx, '(', ')');
  if (closeParenIdx === -1) return null;
  let after = nextSigIndex(tokens, closeParenIdx + 1);
  if (tokens[after]?.kind === 'punct' && tokens[after].value === '=>') {
    return { closeParenIdx, arrowIdx: after };
  }
  if (tokens[after]?.kind === 'punct' && tokens[after].value === ':') {
    const typeEnd = consumeTypeEnd(tokens, after + 1, new Set(['{', ';', ',', ')']), {
      allowAsi: false,
      stopBeforeArrow: true,
    });
    const afterType = nextSigIndex(tokens, typeEnd);
    if (tokens[afterType]?.kind === 'punct' && tokens[afterType].value === '=>') {
      return { closeParenIdx, arrowIdx: afterType };
    }
  }
  return null;
}

/** Skip trailing optional/class heritage clauses `extends ... implements ...` before class `{`. */
function stripClassHeaderClauses(tokens: Token[], startIdx: number): { tokens: Token[]; bodyOpenIdx: number } {
  const out: Token[] = [];
  let i = startIdx;

  while (i < tokens.length) {
    const t = tokens[i];
    if (t.kind === 'punct' && t.value === '{') {
      return { tokens: out, bodyOpenIdx: i };
    }
    if (t.kind === 'punct' && t.value === '<') {
      const close = findMatchingAngle(tokens, i);
      if (close !== -1) {
        i = close + 1;
        continue;
      }
    }
    if (t.kind === 'ident' && t.value === 'implements') {
      // Drop everything from `implements` until `{`
      while (i < tokens.length && !(tokens[i].kind === 'punct' && tokens[i].value === '{')) {
        i += 1;
      }
      // Trim trailing whitespace before `{` and keep one space
      while (out.length > 0 && out[out.length - 1].kind === 'ws') out.pop();
      out.push({ kind: 'ws', value: ' ' });
      return { tokens: out, bodyOpenIdx: i };
    }
    out.push(t);
    i += 1;
  }
  return { tokens: out, bodyOpenIdx: i };
}

function stripClassBody(tokens: Token[], openBraceIdx: number): { tokens: Token[]; nextIdx: number } {
  const closeBraceIdx = findMatching(tokens, openBraceIdx, '{', '}');
  if (closeBraceIdx === -1) {
    return { tokens: tokens.slice(openBraceIdx), nextIdx: tokens.length };
  }

  const out: Token[] = [{ kind: 'punct', value: '{' }];
  let i = openBraceIdx + 1;
  let atMemberStart = true;

  while (i < closeBraceIdx) {
    const t = tokens[i];
    if (isTrivia(t)) {
      out.push(t);
      i += 1;
      continue;
    }

    if (t.kind === 'punct' && t.value === ';') {
      out.push(t);
      i += 1;
      atMemberStart = true;
      continue;
    }

    if (atMemberStart) {
      // Strip TS index signature `[key: string]: unknown;`
      if (t.kind === 'punct' && t.value === '[') {
        const closeBracket = findMatching(tokens, i, '[', ']');
        if (closeBracket !== -1) {
          const afterBracket = nextSigIndex(tokens, closeBracket + 1);
          if (tokens[afterBracket]?.kind === 'punct' && tokens[afterBracket].value === ':') {
            const end = consumeTypeEnd(tokens, afterBracket + 1, new Set([';']), { allowAsi: true });
            i = tokens[end]?.kind === 'punct' && tokens[end].value === ';' ? end + 1 : end;
            continue;
          }
        }
      }

      // Strip class modifiers (`public`, `private`, `protected`, `readonly`, `override`, `abstract`, `declare`)
      let isAbstract = false;
      let isStatic = false;
      let isAsync = false;
      let accessorKind: 'get' | 'set' | null = null;
      let m = i;
      while (m < closeBraceIdx && tokens[m].kind === 'ident') {
        const w = tokens[m].value;
        const nextAfterW = nextSigIndex(tokens, m + 1);
        if (nextAfterW >= closeBraceIdx) break;
        const nextTok = tokens[nextAfterW];
        const followedByMember =
          nextTok.kind === 'ident' ||
          (nextTok.kind === 'punct' && (nextTok.value === '[' || nextTok.value === '*'));
        if (!followedByMember) break;

        if (w === 'declare') {
          const end = consumeTypeEnd(tokens, m + 1, new Set([';']), { allowAsi: true });
          i = tokens[end]?.kind === 'punct' && tokens[end].value === ';' ? end + 1 : end;
          m = -1;
          break;
        }
        if (CLASS_MODIFIERS.has(w)) {
          if (w === 'abstract') isAbstract = true;
          m = nextAfterW;
          continue;
        }
        if (w === 'static') {
          isStatic = true;
          m = nextAfterW;
          continue;
        }
        if (w === 'async') {
          isAsync = true;
          m = nextAfterW;
          continue;
        }
        if ((w === 'get' || w === 'set') && nextTok.kind === 'ident') {
          accessorKind = w;
          m = nextAfterW;
          break;
        }
        break;
      }
      if (m === -1) continue;

      if (isAbstract) {
        // Skip abstract field/method signature completely
        let k = m;
        while (k < closeBraceIdx) {
          if (tokens[k].kind === 'punct' && tokens[k].value === ';') {
            k += 1;
            break;
          }
          if (tokens[k].kind === 'newline') {
            const nxt = nextSigIndex(tokens, k + 1);
            if (nxt >= closeBraceIdx || tokens[nxt].kind === 'ident') {
              k += 1;
              break;
            }
          }
          k += 1;
        }
        i = k;
        continue;
      }

      if (isStatic) {
        out.push({ kind: 'ident', value: 'static' }, { kind: 'ws', value: ' ' });
      }
      if (isAsync) {
        out.push({ kind: 'ident', value: 'async' }, { kind: 'ws', value: ' ' });
      }
      if (accessorKind) {
        out.push({ kind: 'ident', value: accessorKind }, { kind: 'ws', value: ' ' });
      }

      // Member name (optional `*` generator, ident, or computed `[expr]`)
      if (tokens[m]?.kind === 'punct' && tokens[m].value === '*') {
        out.push(tokens[m]);
        m = nextSigIndex(tokens, m + 1);
      }

      const memberNameTok = tokens[m];
      if (!memberNameTok) {
        i = m + 1;
        continue;
      }

      let afterNameIdx: number;
      const isConstructor = memberNameTok.kind === 'ident' && memberNameTok.value === 'constructor';
      if (memberNameTok.kind === 'punct' && memberNameTok.value === '[') {
        const closeComp = findMatching(tokens, m, '[', ']');
        if (closeComp !== -1) {
          out.push(...stripTokenList(tokens.slice(m, closeComp + 1), { isTopLevel: false, inClassBody: false }).tokens);
          afterNameIdx = nextSigIndex(tokens, closeComp + 1);
        } else {
          out.push(memberNameTok);
          afterNameIdx = nextSigIndex(tokens, m + 1);
        }
      } else {
        out.push(memberNameTok);
        afterNameIdx = nextSigIndex(tokens, m + 1);
      }

      // Optional `!` or `?` on field/method
      if (tokens[afterNameIdx]?.kind === 'punct' && (tokens[afterNameIdx].value === '!' || tokens[afterNameIdx].value === '?')) {
        afterNameIdx = nextSigIndex(tokens, afterNameIdx + 1);
      }

      // Generic params `<T>` on method
      if (tokens[afterNameIdx]?.kind === 'punct' && tokens[afterNameIdx].value === '<') {
        const closeG = findMatchingAngle(tokens, afterNameIdx);
        if (closeG !== -1) {
          afterNameIdx = nextSigIndex(tokens, closeG + 1);
        }
      }

      // Method / constructor!
      if (tokens[afterNameIdx]?.kind === 'punct' && tokens[afterNameIdx].value === '(') {
        const closeP = findMatching(tokens, afterNameIdx, '(', ')');
        if (closeP !== -1) {
          const strippedParams = stripParamList(tokens, afterNameIdx, closeP, isConstructor);
          let afterParams = nextSigIndex(tokens, closeP + 1);
          // Return type annotation
          if (tokens[afterParams]?.kind === 'punct' && tokens[afterParams].value === ':') {
            afterParams = consumeTypeEnd(tokens, afterParams + 1, new Set(['{', ';']), { allowAsi: true });
            afterParams = nextSigIndex(tokens, afterParams);
          }

          // Method overload signature ending with ';' (no body) -> drop completely!
          if (tokens[afterParams]?.kind === 'punct' && tokens[afterParams].value === ';') {
            // Also remove pushed member name token by rolling back? Simple: slice back before name!
            const rollbackTarget = out.length - 1;
            if (rollbackTarget >= 0) {
              out.pop();
              if (accessorKind) out.splice(Math.max(0, out.length - 2), 2);
              if (isAsync) out.splice(Math.max(0, out.length - 2), 2);
              if (isStatic) out.splice(Math.max(0, out.length - 2), 2);
            }
            i = afterParams + 1;
            atMemberStart = true;
            continue;
          }

          out.push({ kind: 'punct', value: '(' }, ...strippedParams.tokens, { kind: 'punct', value: ')' });
          if (tokens[afterParams]?.kind === 'punct' && tokens[afterParams].value === '{') {
            const closeBody = findMatching(tokens, afterParams, '{', '}');
            if (closeBody !== -1) {
              out.push({ kind: 'ws', value: ' ' }, { kind: 'punct', value: '{' });
              if (strippedParams.paramProps.length > 0) {
                for (const prop of strippedParams.paramProps) {
                  out.push({ kind: 'ws', value: ' ' });
                  out.push(
                    { kind: 'ident', value: 'this' },
                    { kind: 'punct', value: '.' },
                    { kind: 'ident', value: prop },
                    { kind: 'ws', value: ' ' },
                    { kind: 'punct', value: '=' },
                    { kind: 'ws', value: ' ' },
                    { kind: 'ident', value: prop },
                    { kind: 'punct', value: ';' }
                  );
                }
              }
              const bodyStripped = stripTokenList(tokens.slice(afterParams + 1, closeBody), {
                isTopLevel: false,
                inClassBody: false,
              }).tokens;
              out.push(...bodyStripped, { kind: 'punct', value: '}' });
              i = closeBody + 1;
              atMemberStart = true;
              continue;
            }
          }
          i = afterParams;
          atMemberStart = false;
          continue;
        }
      }

      // Field type annotation `: Type`
      if (tokens[afterNameIdx]?.kind === 'punct' && tokens[afterNameIdx].value === ':') {
        afterNameIdx = consumeTypeEnd(tokens, afterNameIdx + 1, new Set([';', '}']), {
          allowAsi: true,
          stopAtEquals: true,
        });
        if (tokens[afterNameIdx]?.kind === 'punct' && tokens[afterNameIdx].value === '=') {
          out.push({ kind: 'ws', value: ' ' });
        }
      }

      // Field initializer up to ';' or newline
      if (tokens[afterNameIdx]?.kind === 'punct' && tokens[afterNameIdx].value === '=') {
        let k = afterNameIdx;
        let pd = 0;
        let bd = 0;
        let cd = 0;
        while (k < closeBraceIdx) {
          const kt = tokens[k];
          if (kt.kind === 'punct') {
            if (kt.value === '(') pd += 1;
            else if (kt.value === ')') pd = Math.max(0, pd - 1);
            else if (kt.value === '[') bd += 1;
            else if (kt.value === ']') bd = Math.max(0, bd - 1);
            else if (kt.value === '{') cd += 1;
            else if (kt.value === '}') cd = Math.max(0, cd - 1);
            else if (kt.value === ';' && pd === 0 && bd === 0 && cd === 0) break;
          } else if (kt.kind === 'newline' && pd === 0 && bd === 0 && cd === 0) {
            const nxt = nextSigIndex(tokens, k + 1);
            const nt = tokens[nxt];
            if (
              nxt >= closeBraceIdx ||
              (nt?.kind === 'ident' &&
                (CLASS_MODIFIERS.has(nt.value) ||
                  nt.value === 'static' ||
                  nt.value === 'async' ||
                  nt.value === 'constructor' ||
                  nt.value === 'get' ||
                  nt.value === 'set'))
            ) {
              break;
            }
          }
          k += 1;
        }
        const initStripped = stripTokenList(tokens.slice(afterNameIdx, k), {
          isTopLevel: false,
          inClassBody: false,
        }).tokens;
        out.push(...initStripped);
        i = k;
        atMemberStart = true;
        continue;
      }

      i = afterNameIdx;
      atMemberStart = tokens[i]?.kind === 'punct' && tokens[i].value === ';';
      continue;
    }

    out.push(t);
    i += 1;
  }

  out.push({ kind: 'punct', value: '}' });
  return { tokens: out, nextIdx: closeBraceIdx + 1 };
}

function stripTokenList(tokens: Token[], ctx: StripContext): StripOutput {
  const out: Token[] = [];
  const exportedNames: string[] = [];
  const exportAliases: Array<{ exported: string; local: string }> = [];
  let hasDefaultExport = false;
  let defaultExportName: string | undefined;

  let i = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let atStatementStart = true;

  const isTopLevelStmt = () => ctx.isTopLevel && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0;

  while (i < tokens.length) {
    const t = tokens[i];

    if (isTrivia(t)) {
      out.push(t);
      i += 1;
      continue;
    }

    // Track `export` keyword at top level
    if (isTopLevelStmt() && atStatementStart && t.kind === 'ident' && t.value === 'export') {
      const next1 = nextSigIndex(tokens, i + 1);
      const nt = tokens[next1];
      if (!nt) {
        i += 1;
        continue;
      }

      // `export type Foo = ...` or `export type { ... };`
      if (nt.kind === 'ident' && nt.value === 'type') {
        const next2 = nextSigIndex(tokens, next1 + 1);
        if (tokens[next2]?.kind === 'punct' && tokens[next2].value === '{') {
          const close = findMatching(tokens, next2, '{', '}');
          if (close !== -1) {
            let end = nextSigIndex(tokens, close + 1);
            if (tokens[end]?.kind === 'ident' && tokens[end].value === 'from') {
              end = nextSigIndex(tokens, end + 2);
            }
            i = tokens[end]?.kind === 'punct' && tokens[end].value === ';' ? end + 1 : end;
            continue;
          }
        }
        // export type Alias = ...
        i = next1;
        continue;
      }

      // `export interface ...`
      if (nt.kind === 'ident' && nt.value === 'interface') {
        i = next1;
        continue;
      }

      // `export { foo, bar as baz };`
      if (nt.kind === 'punct' && nt.value === '{') {
        const close = findMatching(tokens, next1, '{', '}');
        if (close !== -1) {
          let j = next1 + 1;
          while (j < close) {
            const jt = tokens[j];
            if (isTrivia(jt) || (jt.kind === 'punct' && jt.value === ',')) {
              j += 1;
              continue;
            }
            if (jt.kind === 'ident' && jt.value === 'type') {
              j = nextSigIndex(tokens, j + 1);
              if (tokens[j]?.kind === 'ident') j += 1;
              continue;
            }
            if (jt.kind === 'ident') {
              const local = jt.value;
              const after = nextSigIndex(tokens, j + 1);
              if (tokens[after]?.kind === 'ident' && tokens[after].value === 'as') {
                const aliasIdx = nextSigIndex(tokens, after + 1);
                const exported = tokens[aliasIdx]?.value ?? local;
                exportAliases.push({ exported, local });
                j = aliasIdx + 1;
              } else {
                pushUnique(exportedNames, local);
                j = after;
              }
              continue;
            }
            j += 1;
          }
          const afterClose = nextSigIndex(tokens, close + 1);
          i = tokens[afterClose]?.kind === 'punct' && tokens[afterClose].value === ';' ? afterClose + 1 : afterClose;
          continue;
        }
      }

      // `export default ...`
      if (nt.kind === 'ident' && nt.value === 'default') {
        hasDefaultExport = true;
        const next2 = nextSigIndex(tokens, next1 + 1);
        const dt = tokens[next2];
        if (dt?.kind === 'ident' && (dt.value === 'function' || dt.value === 'class')) {
          const nameIdx = nextSigIndex(tokens, next2 + 1);
          if (tokens[nameIdx]?.kind === 'ident') {
            defaultExportName = tokens[nameIdx].value;
            i = next2;
            continue;
          }
        }
        if (dt?.kind === 'ident' && dt.value === 'async') {
          const fnIdx = nextSigIndex(tokens, next2 + 1);
          const nameIdx = nextSigIndex(tokens, fnIdx + 1);
          if (tokens[fnIdx]?.value === 'function' && tokens[nameIdx]?.kind === 'ident') {
            defaultExportName = tokens[nameIdx].value;
            i = next2;
            continue;
          }
        }
        defaultExportName = '__bm_default_export';
        out.push(
          { kind: 'ident', value: 'const' },
          { kind: 'ws', value: ' ' },
          { kind: 'ident', value: '__bm_default_export' },
          { kind: 'ws', value: ' ' },
          { kind: 'punct', value: '=' },
          { kind: 'ws', value: ' ' }
        );
        i = next2;
        atStatementStart = false;
        continue;
      }

      // `export function / async function / class / abstract class / const / let / var / declare`
      i = next1;
      continue;
    }

    // Strip `import type ...;`
    if (isTopLevelStmt() && atStatementStart && t.kind === 'ident' && t.value === 'import') {
      const next1 = nextSigIndex(tokens, i + 1);
      if (tokens[next1]?.kind === 'ident' && tokens[next1].value === 'type') {
        let j = next1 + 1;
        while (j < tokens.length) {
          if (tokens[j].kind === 'punct' && tokens[j].value === ';') {
            j += 1;
            break;
          }
          if (tokens[j].kind === 'newline') {
            const nxt = nextSigIndex(tokens, j + 1);
            if (tokens[nxt]?.kind === 'ident' && tokens[nxt].value !== 'from') {
              j += 1;
              break;
            }
          }
          j += 1;
        }
        i = j;
        continue;
      }
    }

    // Strip `declare ...;`
    if (isTopLevelStmt() && atStatementStart && t.kind === 'ident' && t.value === 'declare') {
      let j = i + 1;
      let bd = 0;
      while (j < tokens.length) {
        if (tokens[j].kind === 'punct') {
          if (tokens[j].value === '{') bd += 1;
          else if (tokens[j].value === '}') {
            bd = Math.max(0, bd - 1);
            if (bd === 0) {
              j += 1;
              break;
            }
          } else if (tokens[j].value === ';' && bd === 0) {
            j += 1;
            break;
          }
        }
        j += 1;
      }
      i = j;
      continue;
    }

    // Strip `interface Foo ... { ... }`
    if (atStatementStart && t.kind === 'ident' && t.value === 'interface') {
      const next1 = nextSigIndex(tokens, i + 1);
      if (tokens[next1]?.kind === 'ident') {
        let j = next1 + 1;
        while (j < tokens.length && !(tokens[j].kind === 'punct' && tokens[j].value === '{')) {
          j += 1;
        }
        const close = findMatching(tokens, j, '{', '}');
        if (close !== -1) {
          let after = nextSigIndex(tokens, close + 1);
          if (tokens[after]?.kind === 'punct' && tokens[after].value === ';') after += 1;
          i = after;
          continue;
        }
      }
    }

    // Strip `type Foo<...> = ...;`
    if (atStatementStart && t.kind === 'ident' && t.value === 'type') {
      const nameIdx = nextSigIndex(tokens, i + 1);
      if (tokens[nameIdx]?.kind === 'ident') {
        let j = nextSigIndex(tokens, nameIdx + 1);
        if (tokens[j]?.kind === 'punct' && tokens[j].value === '<') {
          const closeG = findMatchingAngle(tokens, j);
          if (closeG !== -1) j = nextSigIndex(tokens, closeG + 1);
        }
        if (tokens[j]?.kind === 'punct' && tokens[j].value === '=') {
          const end = consumeTypeEnd(tokens, j + 1, new Set([';']), { allowAsi: true });
          i = tokens[end]?.kind === 'punct' && tokens[end].value === ';' ? end + 1 : end;
          continue;
        }
      }
    }

    // Strip `abstract` before `class`
    if (atStatementStart && t.kind === 'ident' && t.value === 'abstract') {
      const next1 = nextSigIndex(tokens, i + 1);
      if (tokens[next1]?.kind === 'ident' && tokens[next1].value === 'class') {
        i = next1;
        continue;
      }
    }

    // Class declaration / expression
    if (t.kind === 'ident' && t.value === 'class') {
      const isDecl = isTopLevelStmt() && atStatementStart;
      out.push(t);
      let j = nextSigIndex(tokens, i + 1);
      if (tokens[j]?.kind === 'ident' && tokens[j].value !== 'extends' && tokens[j].value !== 'implements') {
        out.push({ kind: 'ws', value: ' ' }, tokens[j]);
        if (isDecl) pushUnique(exportedNames, tokens[j].value);
        j += 1;
      }
      const header = stripClassHeaderClauses(tokens, j);
      out.push(...header.tokens);
      if (header.bodyOpenIdx < tokens.length) {
        const body = stripClassBody(tokens, header.bodyOpenIdx);
        out.push(...body.tokens);
        i = body.nextIdx;
        atStatementStart = true;
        continue;
      }
      i = header.bodyOpenIdx;
      continue;
    }

    // Function declaration / expression (including `async function` and `function*`)
    if (t.kind === 'ident' && t.value === 'function') {
      const prevIdx = prevSigIndex(tokens, i - 1);
      const isAsyncFn = prevIdx >= 0 && tokens[prevIdx].kind === 'ident' && tokens[prevIdx].value === 'async';
      const isDecl = isTopLevelStmt() && (atStatementStart || (isAsyncFn && out.length > 0));
      let j = nextSigIndex(tokens, i + 1);
      let starTok: Token | null = null;
      if (tokens[j]?.kind === 'punct' && tokens[j].value === '*') {
        starTok = tokens[j];
        j = nextSigIndex(tokens, j + 1);
      }

      let fnNameTok: Token | null = null;
      if (tokens[j]?.kind === 'ident') {
        fnNameTok = tokens[j];
        if (isDecl) pushUnique(exportedNames, fnNameTok.value);
        j = nextSigIndex(tokens, j + 1);
      }

      // Generic type params `<T>`
      if (tokens[j]?.kind === 'punct' && tokens[j].value === '<') {
        const closeG = findMatchingAngle(tokens, j);
        if (closeG !== -1) j = nextSigIndex(tokens, closeG + 1);
      }

      if (tokens[j]?.kind === 'punct' && tokens[j].value === '(') {
        const closeP = findMatching(tokens, j, '(', ')');
        if (closeP !== -1) {
          let afterP = nextSigIndex(tokens, closeP + 1);
          if (tokens[afterP]?.kind === 'punct' && tokens[afterP].value === ':') {
            afterP = consumeTypeEnd(tokens, afterP + 1, new Set(['{', ';']), { allowAsi: true });
            afterP = nextSigIndex(tokens, afterP);
          }

          // Function overload signature with no body -> drop!
          if (tokens[afterP]?.kind === 'punct' && tokens[afterP].value === ';') {
            if (isAsyncFn) {
              while (out.length > 0 && isTrivia(out[out.length - 1])) out.pop();
              if (out[out.length - 1]?.kind === 'ident' && out[out.length - 1].value === 'async') {
                out.pop();
              }
            }
            i = afterP + 1;
            atStatementStart = true;
            continue;
          }

          out.push(t);
          if (starTok) out.push(starTok);
          if (fnNameTok) out.push({ kind: 'ws', value: ' ' }, fnNameTok);
          const strippedParams = stripParamList(tokens, j, closeP, false);
          out.push({ kind: 'punct', value: '(' }, ...strippedParams.tokens, { kind: 'punct', value: ')' });
          if (tokens[afterP]?.kind === 'punct' && tokens[afterP].value === '{') {
            out.push({ kind: 'ws', value: ' ' });
          }
          i = afterP;
          atStatementStart = false;
          continue;
        }
      }
    }

    // Variable declarations (`const`, `let`, `var`) with optional type annotations
    if (t.kind === 'ident' && (t.value === 'const' || t.value === 'let' || t.value === 'var')) {
      const isDecl = isTopLevelStmt() && atStatementStart;
      out.push(t);
      let j = nextSigIndex(tokens, i + 1);

      while (j < tokens.length) {
        const startBinding = j;
        if (isDecl) {
          collectBindingNames(tokens, startBinding, exportedNames);
        }
        // Emit binding pattern cleanly (stripping any nested TS in default values)
        const bt = tokens[j];
        if (!bt) break;
        out.push({ kind: 'ws', value: ' ' });
        if (bt.kind === 'ident') {
          out.push(bt);
          j = nextSigIndex(tokens, j + 1);
        } else if (bt.kind === 'punct' && (bt.value === '{' || bt.value === '[')) {
          const closeB = findMatching(tokens, j, bt.value, bt.value === '{' ? '}' : ']');
          if (closeB !== -1) {
            out.push(...stripTokenList(tokens.slice(j, closeB + 1), { isTopLevel: false, inClassBody: false }).tokens);
            j = nextSigIndex(tokens, closeB + 1);
          } else {
            out.push(bt);
            j = nextSigIndex(tokens, j + 1);
          }
        } else {
          break;
        }

        // Definite assignment `!`
        if (tokens[j]?.kind === 'punct' && tokens[j].value === '!') {
          j = nextSigIndex(tokens, j + 1);
        }

        // Type annotation `: Type`
        if (tokens[j]?.kind === 'punct' && tokens[j].value === ':') {
          j = consumeTypeEnd(tokens, j + 1, new Set([',', ';']), {
            allowAsi: true,
            stopAtEquals: true,
          });
          j = nextSigIgnoreComments(tokens, j, false);
        }

        // Stop if no `=` or `,` (e.g., `for (const x of arr)` or `let y;`)
        if (tokens[j]?.kind === 'punct' && tokens[j].value === '=') {
          out.push({ kind: 'ws', value: ' ' }, tokens[j], { kind: 'ws', value: ' ' });
          i = nextSigIndex(tokens, j + 1);
          atStatementStart = false;
          break;
        }
        if (tokens[j]?.kind === 'punct' && tokens[j].value === ',') {
          out.push(tokens[j]);
          j = nextSigIndex(tokens, j + 1);
          continue;
        }
        i = j;
        atStatementStart = tokens[j]?.kind === 'punct' && tokens[j].value === ';';
        break;
      }
      continue;
    }

    // `catch (err: unknown)` -> `catch (err)`
    if (t.kind === 'ident' && t.value === 'catch') {
      out.push(t);
      const next1 = nextSigIndex(tokens, i + 1);
      if (tokens[next1]?.kind === 'punct' && tokens[next1].value === '(') {
        const closeP = findMatching(tokens, next1, '(', ')');
        if (closeP !== -1) {
          const stripped = stripParamList(tokens, next1, closeP, false);
          out.push({ kind: 'ws', value: ' ' }, { kind: 'punct', value: '(' }, ...stripped.tokens, { kind: 'punct', value: ')' });
          i = closeP + 1;
          continue;
        }
      }
      i += 1;
      continue;
    }

    // Type assertions `as Type` / `as const` / `satisfies Type`
    if (t.kind === 'ident' && (t.value === 'as' || t.value === 'satisfies')) {
      const prevIdx = prevSigIndex(tokens, i - 1);
      const prevTok = prevIdx >= 0 ? tokens[prevIdx] : null;
      const next1 = nextSigIndex(tokens, i + 1);
      const nextTok = tokens[next1];
      const isPropAccess = prevTok?.kind === 'punct' && prevTok.value === '.';
      const isObjKey = nextTok?.kind === 'punct' && nextTok.value === ':';
      const canFollowExpr =
        prevTok !== null &&
        (prevTok.kind === 'ident' ||
          prevTok.kind === 'number' ||
          prevTok.kind === 'string' ||
          prevTok.kind === 'template' ||
          prevTok.kind === 'regex' ||
          (prevTok.kind === 'punct' &&
            (prevTok.value === ')' || prevTok.value === ']' || prevTok.value === '}' || prevTok.value === '!')));

      if (canFollowExpr && !isPropAccess && !isObjKey) {
        // Trim trailing whitespace before `as`/`satisfies`
        while (out.length > 0 && out[out.length - 1].kind === 'ws') out.pop();
        if (t.value === 'as' && nextTok?.kind === 'ident' && nextTok.value === 'const') {
          i = next1 + 1;
          continue;
        }
        const end = consumeTypeEnd(tokens, i + 1, STATEMENT_CONTINUE_AFTER_TYPE, {
          allowAsi: true,
        });
        i = end;
        continue;
      }
    }

    // Generic arrow function `<T>(x: T): T => ...`
    if (t.kind === 'punct' && t.value === '<') {
      const prevIdx = prevSigIndex(tokens, i - 1);
      const prevTok = prevIdx >= 0 ? tokens[prevIdx] : null;
      const canStartGenericArrow =
        prevTok === null ||
        (prevTok.kind === 'punct' &&
          (prevTok.value === '=' ||
            prevTok.value === '(' ||
            prevTok.value === ',' ||
            prevTok.value === ';' ||
            prevTok.value === '{' ||
            prevTok.value === '[' ||
            prevTok.value === ':' ||
            prevTok.value === '?' ||
            prevTok.value === '=>')) ||
        (prevTok.kind === 'ident' &&
          (prevTok.value === 'return' || prevTok.value === 'async'));

      if (canStartGenericArrow) {
        const closeG = findMatchingAngle(tokens, i);
        if (closeG !== -1) {
          const afterG = nextSigIndex(tokens, closeG + 1);
          if (tokens[afterG]?.kind === 'punct' && tokens[afterG].value === '(') {
            const arrow = matchArrowHeader(tokens, afterG);
            if (arrow) {
              i = afterG;
              continue;
            }
          }
        }
      }

      // Generic call/constructor args: `new Map<string, number>()`, `fn<User>(x)`
      const closeG = findMatchingAngle(tokens, i);
      if (closeG !== -1 && looksLikeGenericCallArgs(tokens, i, closeG)) {
        i = closeG + 1;
        continue;
      }
    }

    // Arrow function header `(x: number): string => ...`
    if (t.kind === 'punct' && t.value === '(') {
      const arrow = matchArrowHeader(tokens, i);
      if (arrow) {
        const strippedParams = stripParamList(tokens, i, arrow.closeParenIdx, false);
        out.push(
          { kind: 'punct', value: '(' },
          ...strippedParams.tokens,
          { kind: 'punct', value: ')' },
          { kind: 'ws', value: ' ' },
          { kind: 'punct', value: '=>' }
        );
        i = arrow.arrowIdx + 1;
        atStatementStart = false;
        continue;
      }
    }

    // Object literal method shorthand: `{ async fetch(id: string): Promise<number> { ... } }`
    if (braceDepth > 0 && t.kind === 'ident') {
      const next1 = nextSigIndex(tokens, i + 1);
      const prevIdx = prevSigIndex(tokens, i - 1);
      const prevTok = prevIdx >= 0 ? tokens[prevIdx] : null;
      const isAfterObjSep =
        prevTok?.kind === 'punct' && (prevTok.value === '{' || prevTok.value === ',' || prevTok.value === ';');
      const isAfterAsync =
        prevTok?.kind === 'ident' && prevTok.value === 'async';
      if (isAfterObjSep || isAfterAsync) {
        let paramStart = next1;
        if (tokens[paramStart]?.kind === 'punct' && tokens[paramStart].value === '<') {
          const closeG = findMatchingAngle(tokens, paramStart);
          if (closeG !== -1) paramStart = nextSigIndex(tokens, closeG + 1);
        }
        if (tokens[paramStart]?.kind === 'punct' && tokens[paramStart].value === '(') {
          const closeP = findMatching(tokens, paramStart, '(', ')');
          if (closeP !== -1) {
            let afterP = nextSigIndex(tokens, closeP + 1);
            let hasReturnType = false;
            if (tokens[afterP]?.kind === 'punct' && tokens[afterP].value === ':') {
              hasReturnType = true;
              afterP = consumeTypeEnd(tokens, afterP + 1, new Set(['{']), { allowAsi: false });
              afterP = nextSigIndex(tokens, afterP);
            }
            if (tokens[afterP]?.kind === 'punct' && tokens[afterP].value === '{') {
              const strippedParams = stripParamList(tokens, paramStart, closeP, false);
              out.push(
                t,
                { kind: 'punct', value: '(' },
                ...strippedParams.tokens,
                { kind: 'punct', value: ')' },
                { kind: 'ws', value: ' ' }
              );
              i = afterP;
              void hasReturnType;
              continue;
            }
          }
        }
      }
    }

    // Non-null assertion operator `!` (postfix on expression, NOT prefix `!x` and NOT `!=`/`!==`)
    if (t.kind === 'punct' && t.value === '!') {
      const prevIdx = prevSigIndex(tokens, i - 1);
      const prevTok = prevIdx >= 0 ? tokens[prevIdx] : null;
      const isPostfix =
        prevTok !== null &&
        !hasNewlineBetween(tokens, prevIdx, i) &&
        (prevTok.kind === 'ident' ||
          prevTok.kind === 'number' ||
          prevTok.kind === 'string' ||
          prevTok.kind === 'template' ||
          (prevTok.kind === 'punct' && (prevTok.value === ')' || prevTok.value === ']' || prevTok.value === '!')));
      // Note: `if (a) !b` wouldn't happen as JS without semicolon; guard keyword like `return`, `throw`, `await`
      const prevIsKeyword =
        prevTok?.kind === 'ident' && REGEX_PRECEDING_KEYWORDS.has(prevTok.value);
      if (isPostfix && !prevIsKeyword) {
        i += 1;
        continue;
      }
    }

    // Update nesting depths and statement-start tracking
    if (t.kind === 'punct') {
      if (t.value === '{') {
        braceDepth += 1;
        atStatementStart = true;
      } else if (t.value === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        atStatementStart = braceDepth === 0;
      } else if (t.value === '(') {
        parenDepth += 1;
        atStatementStart = false;
      } else if (t.value === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        atStatementStart = false;
      } else if (t.value === '[') {
        bracketDepth += 1;
        atStatementStart = false;
      } else if (t.value === ']') {
        bracketDepth = Math.max(0, bracketDepth - 1);
        atStatementStart = false;
      } else if (t.value === ';') {
        atStatementStart = true;
      } else {
        atStatementStart = false;
      }
    } else {
      atStatementStart = false;
    }

    out.push(t);
    i += 1;
  }

  return { tokens: out, exportedNames, exportAliases, hasDefaultExport, defaultExportName };
}

/**
 * Strip TypeScript type annotations, interfaces, type aliases, `as`/`satisfies` assertions,
 * generics, non-null assertions, and `export` keywords while preserving strings, templates,
 * regexes, comments, object literals, and ternaries.
 */
export function stripTypeScriptTypes(code: string): string {
  const { tokens } = tokenizeRange(eraseTypesWithSucrase(code), 0, false);
  const stripped = stripTokenList(tokens, { isTopLevel: true, inClassBody: false });
  return renderTokens(stripped.tokens);
}

/**
 * Strip TypeScript types and wrap user code inside an async function body that
 * auto-exports all top-level function/class/const/let/var declarations while also
 * honoring explicit `exports.foo = ...` assignments.
 */
export function wrapTypeScriptForEval(code: string): {
  jsCode: string;
  exportedNames: string[];
} {
  const { tokens } = tokenizeRange(eraseTypesWithSucrase(code), 0, false);
  const stripped = stripTokenList(tokens, { isTopLevel: true, inClassBody: false });
  const body = renderTokens(stripped.tokens);

  const exportEntries: string[] = [];
  for (const name of stripped.exportedNames) {
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) {
      exportEntries.push(`if (typeof ${name} !== 'undefined') __bm_out[${JSON.stringify(name)}] = ${name};`);
    }
  }
  for (const alias of stripped.exportAliases) {
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(alias.local)) {
      exportEntries.push(
        `if (typeof ${alias.local} !== 'undefined') __bm_out[${JSON.stringify(alias.exported)}] = ${alias.local};`
      );
    }
  }
  if (stripped.hasDefaultExport && stripped.defaultExportName) {
    exportEntries.push(
      `if (typeof ${stripped.defaultExportName} !== 'undefined') __bm_out.default = ${stripped.defaultExportName};`
    );
  }

  const jsCode = `${body}\nconst __bm_out = {};\n${exportEntries.join('\n')}\nif (exports && typeof exports === 'object') Object.assign(__bm_out, exports);\nreturn __bm_out;\n`;

  return { jsCode, exportedNames: stripped.exportedNames };
}
