/**
 * Normaliza texto para búsquedas insensibles a acentos, tildes, diacríticos y mayúsculas/minúsculas.
 * Ej: "María José - Salón 1A" -> "maria jose - salon 1a"
 */
export const normalizeSearchText = (text?: string | null): string =>
    (text ?? '')
        .toString()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

/**
 * Evalúa si al menos uno de los campos contiene el término buscado
 * de forma insensible a acentos, tildes y mayúsculas/minúsculas.
 */
export const matchesAnyField = (
    query: string | null | undefined,
    fields: Array<string | number | null | undefined>
): boolean => {
    const normalizedQuery = normalizeSearchText(query).trim();
    if (!normalizedQuery) return true;
    return fields.some(field =>
        normalizeSearchText(field == null ? '' : String(field)).includes(normalizedQuery)
    );
};
