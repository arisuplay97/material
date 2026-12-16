export function mapDbfFieldNames(keys: string[]) {
  const mapping = new Map<string, string>();
  const used = new Set<string>();
  for (const key of [...new Set(keys)].sort()) {
    const normalized = key.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_]/g, '_');
    let field = normalized.slice(0, 10);
    if (normalized.length > 10 || used.has(field)) {
      let hash = 2166136261;
      for (const character of key) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
      const suffix = hash.toString(36).toUpperCase().padStart(7, '0');
      let attempt = 0;
      do {
        const collision = attempt.toString(36).toUpperCase();
        const tail = `${suffix.slice(-Math.max(1, 3 - collision.length))}${collision}`;
        field = `${normalized.slice(0, 9 - tail.length)}_${tail}`;
        attempt += 1;
      } while (used.has(field));
    }
    used.add(field);
    mapping.set(key, field);
  }
  return mapping;
}
