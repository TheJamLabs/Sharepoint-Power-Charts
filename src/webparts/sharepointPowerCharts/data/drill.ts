/**
 * WS-E drill URL contract (US12, fixes ADR-0016 decision 4).
 *
 * A block with `drill` configured becomes a link to a detail page. The URL is
 * built from a template with `{Token}` placeholders:
 *
 *  - a token named after a column resolves to the column's effective filter
 *    value — the block's own `eq`/`in` filter clauses first, then the shared
 *    linked-filter store (the caller supplies the resolved map);
 *  - `{instanceId}` resolves to the instance id (the caller puts it in the map);
 *  - a token the caller did not resolve is replaced with '' (the template may
 *    safely include an optional segment for a currently-unselected column);
 *  - a placeholder NOT present in the template's token spelling is left
 *    literal, so a template typo stays visible in the URL for diagnosis.
 *
 * Values are URL-encoded at insertion, so they are safe in path segments and
 * query values alike. `carryFilters` appends every non-empty linked-filter
 * value as `Column=value` query parameters; the receiving page's instances
 * opt into `applyQueryParams` to re-apply the same selection on load.
 *
 * All functions here are pure and ES5-safe (no Object.entries/Set iteration),
 * so the URL contract is unit-testable without a browser.
 */

/** Replace `{name}` placeholders with their resolved, URL-encoded values. */
export function applyTokens(template: string, tokens: Record<string, string>): string {
  return template.replace(/\{([^{}]+)\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(tokens, name)) {
      return match; // template typo: keep the placeholder visible
    }
    const value = tokens[name];
    if (value === '' || value === null || value === undefined) {
      return '';
    }
    try {
      return encodeURIComponent(value);
    } catch {
      return value; // un-encodable value (lone surrogate etc.): keep raw
    }
  });
}

/**
 * Serialize non-empty column→value pairs as an encoded query string
 * (`a=1&b=2`). Empty values are dropped — an unselected filter carries nothing.
 */
export function serializeCarryParams(values: Record<string, string>): string {
  const parts: string[] = [];
  for (const col in values) {
    if (!Object.prototype.hasOwnProperty.call(values, col)) {
      continue;
    }
    const v = values[col];
    if (v === null || v === undefined || String(v) === '') {
      continue;
    }
    parts.push(encodeURIComponent(col) + '=' + encodeURIComponent(String(v)));
  }
  return parts.join('&');
}

/**
 * Build the drill URL: apply the token map to the template, then append the
 * carried linked-filter values as query parameters when `carry` is given.
 * An existing `?` in the template is respected (`&` is used instead).
 */
export function buildDrillUrl(
  urlTemplate: string,
  tokens: Record<string, string>,
  carry?: Record<string, string>
): string {
  let url = applyTokens(urlTemplate, tokens);
  const params = serializeCarryParams(carry || {});
  if (params !== '') {
    url += url.indexOf('?') === -1 ? '?' : '&';
    url += params;
  }
  return url;
}

/**
 * Parse `?Column=value[&…]` pairs from a URL search string. `+` is treated as
 * a space (standard form encoding), malformed `%`-escapes skip that pair, and
 * the first occurrence of a duplicate column wins. Empty values are dropped —
 * there is nothing to re-apply.
 */
export function parseDrillParams(search: string): Record<string, string> {
  const out: Record<string, string> = {};
  const query = String(search || '').replace(/^[?#]/, '');
  if (query === '') {
    return out;
  }
  const parts = query.split('&');
  for (let i = 0; i < parts.length; i++) {
    const segment = parts[i];
    if (segment === '') {
      continue;
    }
    const eq = segment.indexOf('=');
    const rawKey = eq === -1 ? segment : segment.slice(0, eq);
    const rawValue = eq === -1 ? '' : segment.slice(eq + 1);
    if (rawKey === '') {
      continue;
    }
    let key: string;
    let value: string;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      value = decodeURIComponent(rawValue.replace(/\+/g, ' '));
    } catch {
      continue; // malformed escape: never crash the page over a URL param
    }
    if (key !== '' && value !== '' && !Object.prototype.hasOwnProperty.call(out, key)) {
      out[key] = value;
    }
  }
  return out;
}