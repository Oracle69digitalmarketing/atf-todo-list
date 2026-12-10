/**
 * pgvector accepts the textual form `[v1,v2,...]` which is also valid JSON for
 * an array of numbers. Sending an explicit string avoids ambiguity between
 * PostgREST JSON arrays and the PostgreSQL `vector` type.
 */
export function toVectorLiteral(vector: number[]): string {
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new Error('Cannot serialise an empty embedding vector.');
  }
  return `[${vector.map((value) => {
    if (!Number.isFinite(value)) {
      throw new Error('Cannot serialise a non-finite embedding value.');
    }
    return Number(value).toString();
  }).join(',')}]`;
}
