export function parseEnvelope(raw) {
    try {
        const v = JSON.parse(raw);
        if (typeof v !== "object" || v === null || typeof v.type !== "string")
            return null;
        return v;
    }
    catch {
        return null;
    }
}
